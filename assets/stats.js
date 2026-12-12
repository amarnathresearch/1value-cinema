/* Statistics dashboards: per film and "Cinema at a glance".
   Three kinds of statistic, always labelled:
   observed  = counted directly from our records
   reported  = figures attributed to outside sources
   analytical = produced by our methodology (scores, confidence, comparisons) */
(function (global) {
  'use strict';
  const { esc, fmtDate, todayISO, daysBetween, WINDOWS } = OV;
  const KIND = { observed: 'Observed', reported: 'Reported', analytical: 'Analytical' };
  const kindTag = (k) => `<span class="kind kind-${k}" title="${k === 'observed' ? 'Counted directly from 1value records' : k === 'reported' ? 'Attributed to outside sources; not verified by 1value' : 'Produced by 1value methodology; see Our method'}">${KIND[k]}</span>`;
  const ND = '<span class="nd">Not documented</span>';

  const CAT_GROUPS = {
    production: ['production', 'shooting', 'casting', 'announcement'],
    release: ['release-date', 'promotion'],
    financial: ['box-office'],
    rights: ['distribution', 'ott-satellite', 'music-rights'],
    legal: ['legal'],
    industry: ['awards-industry']
  };
  const DIMENSIONS = [['Story and narrative', 15], ['Screenplay and scenes', 12], ['Music', 15], ['Cross-language sources', 8], ['Attribution and adaptation', 5]];
  const STORY_DIMS = ['Core premise', 'Plot structure', 'Narrative progression', 'Character archetypes', 'Relationships', 'Backstories', 'Central conflict', 'Turning points', 'Climax', 'Ending', 'Narrative devices', 'Unique elements', 'Scene-level similarities', 'Dialogue similarities', 'Source relationship'];
  const SCREEN_DIMS = ['Scene structure', 'Scene sequence', 'Dialogue patterns', 'Character interactions', 'Narrative transitions', 'Conflict construction', 'Setting and context', 'Dramatic devices', 'Scene function', 'Distinctive sequences', 'Repeated scene patterns', 'Contextual differences'];
  const MUSIC_ORIG_DIMS = ['Melody', 'Main hook', 'Rhythm', 'Beat', 'Chord progression', 'Bass line', 'Arrangement', 'Instrumentation', 'Vocal melody', 'Lyrics', 'Musical structure', 'Tempo', 'Sampling', 'Background score', 'Overall composition'];
  const PSYCH_DIMS = ['Character motivation', 'Behavioural patterns depicted', 'Decision-making', 'Moral reasoning', 'Logical fallacies', 'Persuasion techniques', 'Emotional framing', 'Political ideas', 'Religious and philosophical themes', 'Caste and class representation', 'Gender representation', 'Social and cultural themes', 'Stereotypes', 'Contradictions in narrative arguments'];
  const EFFECT_DIMS = ['Audience reception', 'Documented public discussion', 'Measured social effects (credible research only)'];
  const STATUSES = ['Documented adaptation', 'Acknowledged inspiration', 'Similarity identified', 'Under investigation', 'Substantial evidence', 'No conclusion'];
  const FIN_METRICS = [
    ['Production budget', (r) => r.figure_type === 'budget'], ['Pre-production expenditure', null], ['Shooting expenditure', null], ['Post-production expenditure', null],
    ['Actor remuneration', (r) => r.figure_type === 'fee' && /actor/i.test(r.financial_category)], ['Director remuneration', (r) => r.figure_type === 'fee' && /director/i.test(r.financial_category)],
    ['Music rights', (r) => /music|audio/i.test(r.financial_category)], ['Satellite rights', (r) => /satellite/i.test(r.financial_category)], ['OTT rights', (r) => /ott|streaming/i.test(r.financial_category)],
    ['Overseas rights', (r) => /overseas/i.test(r.financial_category)], ['Theatrical rights', (r) => /theatrical rights/i.test(r.financial_category)], ['Marketing expenditure', (r) => /marketing/i.test(r.financial_category)],
    ['Financing (investors, loans, advances)', (r) => /financ|loan|advance|invest/i.test(r.financial_category)],
    ['Gross collection', (r) => r.figure_type === 'gross'], ['Net collection', (r) => r.figure_type === 'net'],
    ['Distributor share', (r) => r.figure_type === 'distributor-share'], ['Theatre share', (r) => /theatre share|exhibitor/i.test(r.financial_category)], ['Recovery', (r) => /recovery/i.test(r.financial_category)]
  ];
  const MUSIC_DIMS = ['Melody', 'Main hook', 'Rhythm and beat', 'Chord progression', 'Bass line', 'Instrumentation', 'Arrangement', 'Vocal melody', 'Lyrics', 'Tempo', 'Musical structure', 'Sampling', 'Background score', 'Cross-language comparison', 'Source attribution'];
  const INVESTIGATION_STATUS = {
    'licensed-adaptation': 'Documented adaptation', 'traditional-source': 'Documented adaptation', 'biographical-source': 'Documented adaptation',
    'credited-inspiration': 'Acknowledged inspiration', 'unexplained-similarity': 'Similarity identified', 'common-trope': 'No conclusion',
    'alleged-unlicensed-use': 'Under investigation'
  };
  const PRIMARY_TYPES = new Set(['official website', 'court record', 'government record', 'official statement']);
  const FIN_TO_LABEL = { official: 'official', reported: 'reported', estimated: 'estimate', unverified: 'unverified' };

  /* ---------- claims and evidence confidence (analytical) ---------- */
  function claimsFor(db, f) {
    const id = f.film_id;
    const disputedSources = new Set((db.entityDisc[id] || []).filter((d) => d.resolution_status === 'unresolved').flatMap((d) => d.source_a.concat(d.source_b)));
    const claims = [];
    (db.filmUpdates[id] || []).forEach((u) => claims.push({ kind: 'Update', label: u.verification_status, src: u.source_ids }));
    (db.filmEvents[id] || []).forEach((e) => claims.push({ kind: 'Timeline event', label: e.verification_status, src: e.source_ids }));
    (db.filmFinance[id] || []).forEach((r) => {
      const label = r.source_ids.some((s) => disputedSources.has(s)) ? 'disputed' : FIN_TO_LABEL[r.confidence_level];
      claims.push({ kind: 'Financial figure', label, src: r.source_ids });
    });
    (db.filmOrig[id] || []).forEach((o) => claims.push({ kind: 'Originality record', label: o.verification_status, src: o.source_ids }));
    (db.filmCases[id] || []).forEach((c) => c.stages.forEach((s) => claims.push({ kind: 'Legal stage', label: c.verification_status, src: s.source_ids })));
    claims.forEach((c) => {
      const origins = OV.independentOrigins(db, c.src).size;
      c.confidence = c.label === 'superseded' ? 'superseded'
        : ['unverified', 'disputed'].includes(c.label) ? 'insufficient'
        : ['official', 'court'].includes(c.label) || (c.label === 'reported' && origins >= 2) ? 'high'
        : c.label === 'reported' || (c.label === 'estimate' && origins >= 2) ? 'medium' : 'low';
    });
    return claims;
  }

  /* ---------- the per-film statistics ---------- */
  function compute(db, f, win, today) {
    today = today || todayISO();
    const w = WINDOWS[win];
    const inWin = (d) => d && d <= today && (w == null || daysBetween(d, today) <= w);
    const allUps = db.filmUpdates[f.film_id] || [];
    const ups = allUps.filter((u) => inWin(u.event_date));
    const srcIds = [...new Set(ups.flatMap((u) => u.source_ids))];
    const byGroup = Object.fromEntries(Object.entries(CAT_GROUPS).map(([g, cats]) => [g, ups.filter((u) => cats.includes(u.category)).length]));
    const spanDays = w || Math.max(1, daysBetween(allUps.map((u) => u.event_date).sort()[0] || today, today));
    const perMonth = ups.length / Math.max(spanDays / 30.4, 1 / 30.4);
    return {
      updates: ups.length,
      articles: ups.reduce((s, u) => s + u.source_ids.length, 0),
      origins: OV.independentOrigins(db, srcIds).size,
      publishers: new Set(srcIds.map((s) => db.source[s].publisher)).size,
      sourceTypes: new Set(srcIds.map((s) => db.source[s].source_type)).size,
      perWeek: perMonth / 4.35, perMonth, byGroup,
      score: OV.filmActivity(db, f.film_id, win, today).score,
      ups
    };
  }

  function releaseHistory(db, f) {
    const rel = (db.filmEvents[f.film_id] || []).filter((e) => e.event_type === 'release');
    const vacated = rel.filter((e) => e.verification_status === 'superseded' && e.counts_as_postponement !== false).sort((a, b) => a.event_date.localeCompare(b.event_date));
    const original = vacated[0] ? vacated[0].event_date : f.release_date;
    const shift = original && f.release_date && vacated.length ? daysBetween(original, f.release_date) : null;
    return { original, current: f.release_date, status: f.release_date_status, postponements: vacated.length, vacated, shift };
  }

  /* ---------- ratings (human analysts, with evidence) ---------- */
  function ratingSummary(db, filmId) {
    const sessions = db.filmRatings[filmId] || [];
    const out = {};
    Object.keys(db.taxonomy.rating_dimensions).forEach((d) => {
      const scores = sessions.flatMap((s) => s.scores.filter((x) => x.dimension === d).map((x) => ({ score: x.score, rater: s.rater, evidence: x.evidence, note: x.note })));
      if (!scores.length) { out[d] = null; return; }
      const v = scores.map((x) => x.score).sort((a, b) => a - b), n = v.length;
      const median = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2, range = v[n - 1] - v[0];
      const confidence = n === 1 ? 'Provisional (one rater)' : range > 2 ? 'Raters disagree' : n >= 3 && range <= 1 ? 'High' : 'Medium';
      out[d] = { median, n, min: v[0], max: v[n - 1], confidence, scores };
    });
    return { sessions, dims: out };
  }
  function radar(db, sum) {
    const keys = Object.entries(db.taxonomy.rating_dimensions).filter(([, d]) => d.radar).map(([k]) => k);
    const R = 90, cx = 130, cy = 115, n = keys.length;
    const pt = (i, r) => [cx + r * Math.sin(2 * Math.PI * i / n), cy - r * Math.cos(2 * Math.PI * i / n)];
    let g = '';
    [1, 2, 3, 4, 5].forEach((lv) => { g += `<polygon points="${keys.map((_, i) => pt(i, R * lv / 5).join(',')).join(' ')}" fill="none" stroke="#EAE3D7"/>`; });
    keys.forEach((k, i) => { const [x, y] = pt(i, R + 16); g += `<line x1="${cx}" y1="${cy}" x2="${pt(i, R)[0]}" y2="${pt(i, R)[1]}" stroke="#EAE3D7"/><text x="${x}" y="${y + 4}" text-anchor="middle" fill="#4E5661" font-size="10">${esc(db.taxonomy.rating_dimensions[k].label.split(' ')[0])}</text>`; });
    const rated = keys.filter((k) => sum.dims[k]);
    if (rated.length === keys.length) g += `<polygon points="${keys.map((k, i) => pt(i, R * sum.dims[k].median / 5).join(',')).join(' ')}" fill="#D9770633" stroke="#D97706" stroke-width="2"/>`;
    else g += `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#646B75" font-size="12">${rated.length ? 'Partly rated' : 'Not rated yet'}</text>`;
    return `<svg viewBox="0 0 260 235" role="img" aria-label="Emotional profile" style="width:100%;max-width:300px;display:block;margin:auto">${g}</svg>`;
  }
  function ratingHeadline(db, f) {
    const sum = ratingSummary(db, f.film_id);
    const raters = new Set(sum.sessions.map((s) => s.rater)).size;
    const rated = Object.values(sum.dims).filter(Boolean).length, total = Object.keys(sum.dims).length;
    return radar(db, sum) + row('Dimensions rated', `${rated} of ${total}`) + row('Independent raters', raters || ND) + `<p class="nd" style="margin:10px 0 0">Emotional profile: median scores from analysts who watched the film. <a href="rate.html?film=${encodeURIComponent(f.film_id)}">Rate this film</a></p>`;
  }
  function ratingsPanel(db, f) {
    const sum = ratingSummary(db, f.film_id);
    const groups = db.taxonomy.rating_groups;
    const bar = (v) => `<span class="rbar" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${v >= i ? 'on' : v >= i - 0.5 ? 'half' : ''}"></i>`).join('')}</span>`;
    const body = Object.entries(groups).map(([g, gl]) => `<h4 class="mono nd" style="margin:16px 0 6px">${esc(gl)}</h4>` + Object.entries(db.taxonomy.rating_dimensions).filter(([, d]) => d.group === g).map(([k, d]) => {
      const r = sum.dims[k];
      return `<div class="srow"><span title="${esc(d.question)} 0 = ${esc(d.anchors['0'])}; 3 = ${esc(d.anchors['3'])}; 5 = ${esc(d.anchors['5'])}">${esc(d.label)}</span><span>${r ? `${bar(r.median)} <strong>${r.median}</strong>/5 <span class="nd">${r.n} rater${r.n === 1 ? '' : 's'} · range ${r.min}–${r.max} · ${esc(r.confidence)}</span>` : '<span class="nd">Not rated</span>'}</span></div>`;
    }).join('')).join('');
    return panel('Ratings: emotion, psychology, reasoning, ideas and intensity', `<p class="nd" style="margin:0 0 6px">${esc(db.taxonomy.rating_scale.note)} Every score comes from a named analyst who watched the film, with timestamped evidence. Hover a dimension for its scale. <a href="method.html#ratings">How ratings work</a> · <a href="rate.html?film=${encodeURIComponent(f.film_id)}">Rate this film</a></p>${body}`, 'analytical');
  }

  /* ---------- film relationship graph ---------- */
  function relGraph(db, f) {
    const id = f.film_id;
    const nodes = [];
    [...new Set((f.credits || []).map((c) => c.person_id))].forEach((pid) => nodes.push({ type: 'Person', label: db.person[pid].name, href: OV.personHref(pid) }));
    (db.filmChars[id] || []).forEach(({ ch }) => nodes.push({ type: 'Character', label: ch.name, href: OV.charHref(ch.character_id) }));
    (db.filmOrig[id] || []).forEach((o) => nodes.push({ type: 'Source material', label: o.subject.replace(/\s*\(.*\)/, '').slice(0, 34), href: '#creative' }));
    (db.filmCases[id] || []).forEach((c) => nodes.push({ type: 'Legal case', label: c.forum, href: '#legal' }));
    f.production_company_ids.forEach((cid) => nodes.push({ type: 'Organisation', label: db.company[cid].name, href: '#production' }));
    if (!nodes.length) return '<div class="empty">No linked records yet.</div>';
    const shown = nodes.slice(0, 36);
    const colors = { Person: '#4E5661', Character: '#D97706', 'Source material': '#1F7A55', 'Legal case': '#B3261E', Organisation: '#2B5C9E' };
    const W = 680, H = 480, cx = W / 2, cy = H / 2;
    let edges = '', dots = '';
    shown.forEach((n, i) => {
      const a = (2 * Math.PI * i) / shown.length - Math.PI / 2, x = cx + 260 * Math.cos(a), y = cy + 195 * Math.sin(a);
      const anchor = x < cx - 20 ? 'end' : x > cx + 20 ? 'start' : 'middle', dx = anchor === 'end' ? -8 : anchor === 'start' ? 8 : 0;
      edges += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${colors[n.type]}" stroke-opacity=".35"/>`;
      dots += `<a href="${n.href}"><circle cx="${x}" cy="${y}" r="5" fill="${colors[n.type]}"><title>${esc(n.type)}: ${esc(n.label)}</title></circle><text x="${x + dx}" y="${y + (anchor === 'middle' ? (y < cy ? -9 : 16) : 4)}" text-anchor="${anchor}" fill="#4E5661" font-size="11">${esc(n.label)}</text></a>`;
    });
    const counts = Object.entries(shown.reduce((m, n) => ((m[n.type] = (m[n.type] || 0) + 1), m), {}));
    return `<div class="chart-box" style="padding:8px"><svg viewBox="-90 0 ${W + 180} ${H}" role="img" aria-label="Records linked to ${esc(f.title)}">${edges}<circle cx="${cx}" cy="${cy}" r="10" fill="#D97706"/><text x="${cx}" y="${cy + 28}" text-anchor="middle" fill="#1E2329" font-size="14" font-family="Newsreader, Georgia, serif">${esc(f.title)}</text>${dots}</svg></div>
      <div class="legend">${counts.map(([t, n]) => `<span><i style="background:${colors[t]}"></i>${t} (${n})</span>`).join('')}${nodes.length > shown.length ? `<span>${nodes.length - shown.length} more not drawn</span>` : ''}</div>`;
  }

  /* ---------- tiny charts ---------- */
  function lineChart(ups, win, today) {
    const w = WINDOWS[win];
    if (!ups.length) return '<div class="empty">No documented developments in this period.</div>';
    const first = ups.map((u) => u.event_date).sort()[0];
    const span = w || Math.max(30, daysBetween(first, today) + 1);
    const n = span <= 31 ? span : span <= 400 ? Math.ceil(span / 7) : Math.ceil(span / 30.4);
    const unit = span <= 31 ? 'day' : span <= 400 ? 'week' : 'month';
    const step = span / n;
    const counts = new Array(n).fill(0);
    ups.forEach((u) => { const i = Math.min(n - 1, Math.floor((span - daysBetween(u.event_date, today)) / step)); if (i >= 0) counts[i]++; });
    const W = 640, H = 160, P = 24, max = Math.max(1, ...counts);
    const x = (i) => P + (W - 2 * P) * (n === 1 ? 0.5 : i / (n - 1)), y = (v) => H - P - (H - 2 * P) * (v / max);
    const pts = counts.map((c, i) => `${x(i).toFixed(1)},${y(c).toFixed(1)}`).join(' ');
    const dots = counts.map((c, i) => c ? `<circle cx="${x(i).toFixed(1)}" cy="${y(c).toFixed(1)}" r="3.5" fill="#D97706"><title>${c} development${c > 1 ? 's' : ''}</title></circle>` : '').join('');
    const startLabel = fmtDate(new Date(Date.parse(today) - span * 86400000).toISOString().slice(0, 10));
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Developments per ${unit}, ${startLabel} to today" style="width:100%;height:auto;display:block">
      <line x1="${P}" x2="${W - P}" y1="${H - P}" y2="${H - P}" stroke="#EAE3D7"/><text x="${P}" y="${H - 6}" fill="#646B75" font-size="11">${esc(startLabel)}</text>
      <text x="${W - P}" y="${H - 6}" fill="#646B75" font-size="11" text-anchor="end">Today</text><text x="${P}" y="14" fill="#646B75" font-size="11">max ${max} per ${unit}</text>
      <polyline points="${pts}" fill="none" stroke="#D97706" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>`;
  }
  function hbars(rows, fmt, wide) {
    const max = Math.max(...rows.map((r) => r.value), 1);
    return `<div class="hbars${wide ? ' wide' : ''}">${rows.map((r) => `<div class="hbar"><div class="hbar-l">${r.label}</div><div class="hbar-t"><i style="width:${(100 * r.value / max).toFixed(1)}%;background:${r.color || '#D97706'}"></i></div><div class="hbar-v">${fmt ? fmt(r) : r.value}</div></div>`).join('')}</div>`;
  }

  /* ---------- render ---------- */
  const tile = (k, label, value, note) => `<div class="stat"><div class="stat-top"><span class="mono">${label}</span>${kindTag(k)}</div><div class="stat-v">${value}</div>${note ? `<div class="stat-n">${note}</div>` : ''}</div>`;
  const panel = (title, body, kind) => `<section class="spanel"><header><h3>${title}</h3>${kind ? kindTag(kind) : ''}</header>${body}</section>`;
  const row = (label, value) => `<div class="srow"><span>${label}</span><span>${value}</span></div>`;

  function filmDashboard(db, f) {
    const today = todayISO();
    const id = f.film_id;
    const rh = releaseHistory(db, f);
    const claims = claimsFor(db, f);
    const conf = ['high', 'medium', 'low', 'insufficient', 'superseded'].map((k) => ({ k, n: claims.filter((c) => c.confidence === k).length }));
    const lab = (k) => claims.filter((c) => c.label === k).length;
    const supported = claims.filter((c) => ['official', 'court', 'reported', 'estimate', 'corrected'].includes(c.label)).length;
    const allSrc = [...new Set(claims.flatMap((c) => c.src).concat(f.overview_source_ids))].map((s) => db.source[s]);
    const primary = allSrc.filter((s) => PRIMARY_TYPES.has(s.source_type)).length;
    const access = allSrc.map((s) => s.access_date).sort();
    const disc = db.entityDisc[id] || [];
    const openDisc = disc.filter((d) => d.resolution_status === 'unresolved').length;
    const fin = (db.filmFinance[id] || []);
    const orig = db.filmOrig[id] || [];
    const cases = db.filmCases[id] || [];
    const credits = f.credits || [];
    const actors = new Set(credits.filter((c) => c.role === 'Actor').map((c) => c.person_id)).size;
    const roles = {}; credits.filter((c) => c.role !== 'Actor').forEach((c) => { roles[c.role] = (roles[c.role] || 0) + 1; });
    Object.keys(f.crew_names || {}).forEach((r) => { roles[r] = (roles[r] || 0) + 1; });
    const allTime = compute(db, f, 'all', today);

    // comparison across tracked films (analytical)
    const ranks = db.films.map((x) => ({ id: x.film_id, n: (db.filmUpdates[x.film_id] || []).length, p: releaseHistory(db, x).postponements })).sort((a, b) => b.n - a.n);
    const myRank = ranks.findIndex((r) => r.id === id) + 1;
    const avgPost = ranks.reduce((s, r) => s + r.p, 0) / ranks.length;

    // money (reported)
    const coll = fin.filter((r) => r.financial_category === 'Theatrical collections');
    const budget = fin.filter((r) => r.figure_type === 'budget');
    const rights = fin.filter((r) => ['rights-value', 'distributor-share'].includes(r.figure_type));
    const confColor = { official: '#1F7A55', reported: '#2B5C9E', estimated: '#B08900', unverified: '#B3261E' };
    const money = (r) => `${OV.money(r)} <span class="nd">${esc(db.taxonomy.confidence_levels[r.confidence_level].split(' (')[0])} · ${OV.sourceLinks(db, r.source_ids)}</span>`;

    // real-world connections (observed counts; not truth scores)
    const rw = [
      ['Real people', orig.filter((o) => o.relation === 'biographical-source').length],
      ['Court cases', cases.length],
      ['Books and literary sources', orig.filter((o) => o.relation === 'licensed-adaptation').length],
      ['Cultural and traditional sources', orig.filter((o) => o.relation === 'traditional-source').length]
    ];
    const statusCounts = {}; orig.forEach((o) => { const s = INVESTIGATION_STATUS[o.relation] || 'No conclusion'; statusCounts[s] = (statusCounts[s] || 0) + 1; });
    const fchars = db.filmChars[id] || [];
    const books = orig.filter((o) => o.relation === 'licensed-adaptation').length;
    const rwAll = [['Real people represented', fchars.filter(({ ch }) => ch.kind === 'real-person').length], ['Characters identified', fchars.length], ['Historical events', 0], ['Incidents', 0], ['Court cases', cases.length],
      ['Organisations', 0], ['Political movements', 0], ['Institutions', 0], ['Books', books], ['Biographical sources', orig.filter((o) => o.relation === 'biographical-source').length], ['Cultural, mythological and traditional sources', orig.filter((o) => o.relation === 'traditional-source').length]];
    const links = orig.map((o) => o.verification_status).concat(cases.map((c) => c.verification_status)).concat(fchars.filter(({ ch }) => ch.inspiration).map(({ ch }) => ch.inspiration.verification_status));
    const crossFilm = fchars.filter(({ ch }) => new Set(ch.portrayals.map((x) => x.film_id)).size > 1).length;
    const rwMeasures = [['Confirmed connections', links.filter((l) => ['official', 'court'].includes(l)).length], ['Reported connections', links.filter((l) => l === 'reported').length],
      ['Claimed but unverified', links.filter((l) => l === 'unverified').length], ['Disputed connections', links.filter((l) => l === 'disputed').length],
      ['Fictionalised representations', null], ['Historical discrepancies', null], ['Chronological discrepancies', null],
      ['Unresolved questions', disc.filter((d) => d.resolution_status === 'unresolved').length], ['Cross-film portrayals of the same person or figure', crossFilm]];
    const finRows = FIN_METRICS.map(([label, test]) => { const rs = test ? fin.filter(test) : []; return row(label, rs.length ? rs.map(money).join('<br>') : ND); }).join('');
    const filmRecIds = new Set([id].concat((db.filmUpdates[id] || []).map((u) => u.update_id), (db.filmEvents[id] || []).map((e) => e.event_id), fin.map((r) => r.financial_record_id)));
    const corrN = db.corrections.filter((c) => filmRecIds.has(c.entity_id)).length;
    const completed = orig.filter((o) => ['Documented adaptation', 'Acknowledged inspiration'].includes(INVESTIGATION_STATUS[o.relation])).length + disc.filter((d) => d.resolution_status !== 'unresolved').length;
    const pending = orig.length + disc.length - completed;

    const html = `<div class="dash" id="dash-${esc(id)}">
      <div class="stat-legend"><span class="kind kind-observed">Observed</span> counted from our records <span class="kind kind-reported">Reported</span> from outside sources <span class="kind kind-analytical">Analytical</span> from our methodology · "Not documented" means we have no sourced record yet</div>
      <div class="stat-grid">
        ${tile('observed', 'Developments', allTime.updates, `${allTime.articles} source article${allTime.articles === 1 ? '' : 's'} attached`)}
        ${tile('observed', 'Independent sources', allTime.origins, `${allTime.publishers} publisher${allTime.publishers === 1 ? '' : 's'} · ${allTime.sourceTypes} source type${allTime.sourceTypes === 1 ? '' : 's'}`)}
        ${tile('observed', 'Open discrepancies', openDisc, `${disc.length - openDisc} resolved or explained`)}
        ${tile('observed', 'Postponements', rh.postponements, rh.shift != null ? `${rh.shift > 0 ? '+' : ''}${rh.shift} days from the original date` : (rh.status === 'tba' ? 'New date not announced' : 'None on record'))}
        ${tile('analytical', 'Activity score, 30 days', OV.filmActivity(db, id, '30d', today).score.toFixed(1), `Rank ${myRank} of ${ranks.length} tracked films by developments (all time)`)}
        ${tile('observed', 'Last development', fmtDate(db.lastUpdated[id]), db.lastUpdated[id] ? (() => { const n = daysBetween(db.lastUpdated[id], today); return n === 0 ? 'today' : `${n} day${n === 1 ? '' : 's'} ago`; })() : '')}
      </div>

      ${panel('Activity over time', `<div class="chips" role="group" aria-label="Time window" data-role="win">${[['7d', '7 days'], ['30d', '30 days'], ['1y', '1 year'], ['5y', '5 years'], ['all', 'All time']].map(([k, v]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === 'all'}">${v}</button>`).join('')}</div><div data-role="act"></div>`)}

      <div class="panel-grid">
        ${panel('Release', row('Original date', rh.original ? fmtDate(rh.original) : ND) + row('Current date', rh.current ? `${fmtDate(rh.current)} <span class="nd">${esc(OV.releaseText(f).status)}</span>` : 'Not announced') + row('Postponements', rh.postponements) + rh.vacated.map((e) => row('Vacated date', `${fmtDate(e.event_date)} <span class="nd">${OV.sourceLinks(db, e.source_ids)}</span>`)).join('') + row('Compared with tracked films', `average ${avgPost.toFixed(1)} postponements ${kindTag('analytical')}`), 'observed')}
        ${panel('Cast, crew and languages', row('Principal actors credited', actors) + row('Other named cast', (f.other_cast_names || []).length) + Object.entries(roles).map(([r, n]) => row(esc(r), n)).join('') + row('Original language', esc(f.language)) + row('Release languages', (f.release_languages || []).length ? `${f.release_languages.length} <span class="nd">${esc(f.release_languages.join(', '))}</span>` : ND), 'observed')}
        ${panel('Production', row('Production duration', ND) + row('Shooting days', ND) + row('Documented locations', (f.production_locations || []).length || ND) + row('Delays and reshoots', ND) + row('Marketing developments', (db.filmUpdates[id] || []).filter((u) => u.category === 'promotion').length) + row('Awards, nominations and selections', (db.filmAwards[id] || []).length ? (db.filmAwards[id] || []).map((a) => `${esc(db.taxonomy.award_kinds[a.kind])}: ${esc(a.event)}`).join('<br>') : ND), 'observed')}
        ${panel('Rights and distribution', row('Theatrical, overseas, OTT, satellite or music deals', rights.length ? rights.map(money).join('<br>') : ND) + row('Rights developments on record', allTime.byGroup.rights), 'reported')}
      </div>

      ${panel('Box office and budget', `
        ${coll.length ? Object.entries(coll.reduce((m, r) => ((m[r.metric_key] = m[r.metric_key] || []).push(r), m), {})).map(([k, rs]) => `<h4 class="mono nd" style="margin:14px 0 8px">${esc(db.taxonomy.metric_keys[k])}</h4>` + hbars(rs.map((r) => ({ label: `${esc(r.scope)}`, value: r.amount, color: confColor[r.confidence_level], r })), (x) => money(x.r), true)).join('') : `<p class="nd">No collection figures recorded.</p>`}
        <div class="srow" style="margin-top:12px"><span>Reported budget</span><span>${budget.length ? budget.map(money).join('<br>') : ND}</span></div>
        <div class="srow"><span>Profitability</span><span>Not calculated <span class="nd">Gross collection minus a reported budget is not profit; full costs and revenue shares are not disclosed.</span></span></div>
        <p class="nd" style="margin:10px 0 0">Colour shows confidence: <span style="color:#1F7A55">official</span> · <span style="color:#2B5C9E">reported</span> · <span style="color:#B08900">tracker estimate</span> · <span style="color:#B3261E">unverified</span>. Each group has its own scale; figures in different groups are not comparable.</p>`, 'reported')}

      <details class="spanel dims-wide"><summary><h3 style="display:inline">All financial metrics</h3> ${kindTag('reported')}</summary><div style="margin-top:12px">${finRows}${row('Profitability', 'Not calculated <span class="nd">Published only where sufficiently supported financial information exists.</span>')}${row('Financial discrepancies', disc.filter((d) => /budget|collection|gross|net/i.test(d.topic)).length)}</div></details>

      <div class="panel-grid">
        ${panel('Evidence quality', `
          ${row('Claims recorded', claims.length)}${row('Supported', supported)}${row('Disputed', lab('disputed'))}${row('Unverified', lab('unverified'))}${row('Superseded (kept on record)', lab('superseded'))}
          ${row('Primary sources', `${primary} <span class="nd">official documents, court or government records</span>`)}${row('Secondary sources', allSrc.length - primary)}${row('Independent sources', OV.independentOrigins(db, allSrc.map((x) => x.source_id)).size)}${row('Corrections to this film', corrN)}${row('Research completion', `${completed} completed · ${pending} pending`)}
          ${row('Source freshness', access.length ? `checked ${fmtDate(access[access.length - 1])} <span class="nd">oldest check ${Math.max(0, daysBetween(access[0], today))} days ago</span>` : ND)}`, 'observed')}
        ${panel('Evidence confidence', hbars(conf.map((c) => ({ label: { high: 'High', medium: 'Medium', low: 'Low', insufficient: 'Insufficient evidence', superseded: 'Superseded' }[c.k], value: c.n, color: { high: '#1F7A55', medium: '#2B5C9E', low: '#B08900', insufficient: '#B3261E', superseded: '#A8AFB8' }[c.k] }))) + `<p class="nd" style="margin:10px 0 0">Counts claims, not sources: many weak sources do not add up to one strong one. <a href="method.html#confidence">Criteria</a></p>`, 'analytical')}
      </div>

      <div class="panel-grid">
        ${panel('Originality research', DIMENSIONS.map(([n, total]) => row(n, `0 of ${total} analysed`)).join('')
          + `<details class="dims"><summary>Story and narrative dimensions (15)</summary><ul class="dimlist">${STORY_DIMS.map((d) => `<li>${d}<span>Not analysed</span></li>`).join('')}</ul></details>`
          + `<details class="dims"><summary>Screenplay and scene dimensions (12)</summary><ul class="dimlist">${SCREEN_DIMS.map((d) => `<li>${d}<span>Not analysed</span></li>`).join('')}</ul></details>`
          + `<details class="dims"><summary>Music similarity dimensions (15)</summary><ul class="dimlist">${MUSIC_ORIG_DIMS.map((d) => `<li>${d}<span>Not analysed</span></li>`).join('')}</ul></details>`
          + `<h4 class="mono nd" style="margin:14px 0 6px">Investigation status</h4>` + STATUSES.map((st) => row(st, statusCounts[st] || 0)).join('')
          + `<p class="nd" style="margin:10px 0 0">Of 170 proposed research dimensions, the 55 listed above are specified; the other 115 await definition and an overlap review. No similarity score is shown until an analysis is published, and similarity is never presented as proof of copying.</p>`, 'analytical')}
        ${panel('Music analysis status', `<p class="nd" style="margin:0 0 8px">Audio comparisons use lawfully obtained recordings in the <a href="music-lab.html">music comparison lab</a>. No overall copying percentage is produced.</p><ul class="dimlist">${MUSIC_DIMS.map((d) => `<li>${d}<span>Not analysed</span></li>`).join('')}</ul>${orig.some((o) => o.kind === 'music') ? `<p class="nd" style="margin:10px 0 0">${orig.filter((o) => o.kind === 'music').length} music record(s) concern licensing, not similarity. See Music originality below.</p>` : ''}`, 'analytical')}
      </div>

      <div class="panel-grid">
        ${panel('Real-world connections', rwAll.map(([l, n]) => row(l, n || ND)).join('') + `<h4 class="mono nd" style="margin:14px 0 6px">Additional measures</h4>` + rwMeasures.map(([l, n]) => row(l, n === null ? ND : n)).join('') + `<p class="nd" style="margin:10px 0 0">A connection count is not a truth score; each link has its own evidence and verification status.</p>`, 'observed')}
        ${panel('Legal', row('Linked legal cases', cases.length || ND) + cases.map((c) => row(`· ${esc(c.title)}`, esc(db.taxonomy.legal_stages[c.current_stage]))).join('') + row('Proceedings under way', cases.filter((c) => !['final-judgment', 'acquittal', 'settled'].includes(c.current_stage)).length) + row('Judgments', cases.filter((c) => c.current_stage === 'final-judgment').length || ND), 'observed')}
      </div>
      <div class="panel-grid">
        ${panel('Emotional profile', ratingHeadline(db, f), 'analytical')}
        ${panel('Audience and social impact', EFFECT_DIMS.map((d) => row(d, ND)).join('') + `<p class="nd" style="margin:10px 0 0">Evidence of real-world effects is kept separate from interpretation of the film, and is recorded only where credible research exists.</p>`, 'observed')}
      </div>
      ${ratingsPanel(db, f)}
      ${panel('Relationship graph', relGraph(db, f), 'observed')}
      <div>
      </div>
    </div>`;
    return html;
  }

  function mountFilm(db, f) {
    const root = document.getElementById(`dash-${f.film_id}`); if (!root) return;
    const box = root.querySelector('[data-role="act"]'), chips = root.querySelector('[data-role="win"]');
    const today = todayISO();
    function draw(win) {
      const s = compute(db, f, win, today);
      const g = s.byGroup;
      box.innerHTML = `<div class="stat-grid small">
        ${tile('observed', 'Developments', s.updates, `${s.articles} article${s.articles === 1 ? '' : 's'}`)}
        ${tile('observed', 'Frequency', win === '7d' || win === '30d' ? `${s.perWeek.toFixed(1)}/wk` : `${s.perMonth.toFixed(1)}/mo`, 'distinct developments')}
        ${tile('observed', 'Source diversity', s.origins, `${s.publishers} publishers · ${s.sourceTypes} types`)}
        ${tile('analytical', 'Activity score', s.score.toFixed(1), '')}
      </div>
      <div class="act-split"><div>${lineChart(s.ups, win, today)}</div><div>${hbars([['Production', g.production], ['Release and marketing', g.release], ['Financial', g.financial], ['Rights', g.rights], ['Legal', g.legal], ['Industry and awards', g.industry]].map(([label, value]) => ({ label, value })))}</div></div>`;
    }
    chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(b.dataset.k); });
    draw('all');
  }

  /* ---------- homepage: cinema at a glance (all observed) ---------- */
  function glance(db) {
    const today = todayISO();
    const recent = db.films.filter((f) => (db.filmUpdates[f.film_id] || []).some((u) => u.event_date <= today && daysBetween(u.event_date, today) <= 30)).length;
    const n = (st) => db.films.filter((f) => st.includes(f.release_status)).length;
    const rwEntities = db.originality.filter((o) => ['biographical-source', 'traditional-source', 'licensed-adaptation'].includes(o.relation)).length + db.legal_cases.length;
    const done = db.originality.filter((o) => ['Documented adaptation', 'Acknowledged inspiration'].includes(INVESTIGATION_STATUS[o.relation])).length;
    const t = (label, v, note) => tile('observed', label, v, note);
    return `<div class="stat-grid">
      ${t('Films tracked', db.films.length, `${n(['in-production'])} in production · ${n(['upcoming', 'postponed'])} awaiting release · ${n(['released'])} released`)}
      ${t('Films with recent developments', recent, 'last 30 days')}
      ${t('People tracked', db.people.length, `${db.characters.length} characters · ${db.characters.reduce((n, c) => n + c.portrayals.length, 0)} portrayals`)}
      ${t('Documented updates', db.updates.length, `${db.sources.length} sources collected`)}
      ${t('Research investigations', db.originality.length + db.legal_cases.length, `${done} with a documented relationship`)}
      ${t('Real-world connections', rwEntities, 'people, cases, books and traditional sources')}
      ${t('Open discrepancies', db.discrepancies.filter((d) => d.resolution_status === 'unresolved').length, `${db.discrepancies.length} recorded in total`)}
      ${t('Investigations completed', db.originality.filter((o) => ['Documented adaptation', 'Acknowledged inspiration'].includes(INVESTIGATION_STATUS[o.relation])).length + db.discrepancies.filter((d) => d.resolution_status !== 'unresolved').length, `of ${db.originality.length + db.discrepancies.length} investigations and discrepancies`)}
      ${t('Recently corrected or updated', db.updates.filter((u) => u.updated_at <= today && daysBetween(u.updated_at, today) <= 30).length + db.corrections.filter((c) => daysBetween(c.date, today) <= 30).length, `records changed in the last 30 days · ${db.corrections.length} log entries`)}
    </div>`;
  }


  /* ---------- shared chart helpers ---------- */
  const PALETTE = ['#D97706', '#2B5C9E', '#1F7A55', '#6D4AA8', '#B3261E', '#B08900', '#A8AFB8', '#4E5661'];
  function donut(rows, label) {
    rows = rows.filter((r) => r.value > 0);
    const total = rows.reduce((s, r) => s + r.value, 0);
    if (!total) return `<p class="nd">No records.</p>`;
    const R = 60, C = 2 * Math.PI * R; let off = 0;
    const arcs = rows.map((r, i) => { const len = C * r.value / total; const a = `<circle r="${R}" cx="80" cy="80" fill="none" stroke="${PALETTE[i % PALETTE.length]}" stroke-width="26" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 80 80)"><title>${esc(r.label)}: ${r.value}</title></circle>`; off += len; return a; }).join('');
    return `<div class="donut"><svg viewBox="0 0 160 160" role="img" aria-label="${esc(label)}">${arcs}<text x="80" y="86" text-anchor="middle" fill="#1E2329" font-size="22" font-family="Newsreader, Georgia, serif">${total}</text></svg>
      <ul>${rows.map((r, i) => `<li><i style="background:${PALETTE[i % PALETTE.length]}"></i>${esc(r.label)}<span>${r.value} · ${Math.round(100 * r.value / total)}%</span></li>`).join('')}</ul></div>`;
  }
  const countBy = (arr, fn) => arr.reduce((m, x) => { [].concat(fn(x)).filter(Boolean).forEach((k) => { m[k] = (m[k] || 0) + 1; }); return m; }, {});
  const toRows = (m) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));

  /* ---------- collaboration network ---------- */
  function network(db, personId) {
    const me = db.person[personId];
    const collab = db.collaborators[personId] || {};
    const films = [...new Set(Object.values(collab).flat())];
    if (!films.length) return `<div class="empty">No shared credits recorded.</div>`;
    const people = Object.keys(collab).sort((a, b) => collab[b].length - collab[a].length || db.person[a].name.localeCompare(db.person[b].name)).slice(0, 24);
    const W = 640, H = 460, cx = W / 2, cy = H / 2;
    const filmPos = {}; films.forEach((f, i) => { const a = (2 * Math.PI * i) / films.length - Math.PI / 2; filmPos[f] = [cx + 110 * Math.cos(a), cy + 90 * Math.sin(a)]; });
    if (films.length === 1) filmPos[films[0]] = [cx, cy - 70];
    const pPos = {}; people.forEach((p, i) => { const a = (2 * Math.PI * i) / people.length - Math.PI / 2; pPos[p] = [cx + 250 * Math.cos(a), cy + 195 * Math.sin(a)]; });
    const col = {}; films.forEach((f, i) => { col[f] = PALETTE[i % PALETTE.length]; });
    let edges = films.map((f) => `<line x1="${cx}" y1="${cy}" x2="${filmPos[f][0]}" y2="${filmPos[f][1]}" stroke="${col[f]}" stroke-width="2"/>`).join('');
    people.forEach((p) => collab[p].forEach((f) => { edges += `<line x1="${filmPos[f][0]}" y1="${filmPos[f][1]}" x2="${pPos[p][0]}" y2="${pPos[p][1]}" stroke="${col[f]}" stroke-opacity=".45"/>`; }));
    const fNodes = films.map((f) => `<a href="${OV.filmHref(f)}"><rect x="${filmPos[f][0] - 62}" y="${filmPos[f][1] - 13}" width="124" height="26" rx="13" fill="#FFFFFF" stroke="${col[f]}"/><text x="${filmPos[f][0]}" y="${filmPos[f][1] + 4}" text-anchor="middle" fill="#1E2329" font-size="11">${esc(db.film[f].title.slice(0, 20))}</text></a>`).join('');
    const pNodes = people.map((p) => { const [x, y] = pPos[p]; const anchor = x < cx - 20 ? 'end' : x > cx + 20 ? 'start' : 'middle'; const dx = anchor === 'end' ? -8 : anchor === 'start' ? 8 : 0;
      return `<a href="${OV.personHref(p)}"><circle cx="${x}" cy="${y}" r="5" fill="#4E5661"/><text x="${x + dx}" y="${y + (anchor === 'middle' ? (y < cy ? -9 : 16) : 4)}" text-anchor="${anchor}" fill="#4E5661" font-size="11">${esc(db.person[p].name)}</text></a>`; }).join('');
    const more = Object.keys(collab).length - people.length;
    return `<div class="chart-box" style="padding:8px"><svg viewBox="-60 0 ${W + 120} ${H}" role="img" aria-label="Collaboration network of ${esc(me.name)}">${edges}${fNodes}${pNodes}
      <circle cx="${cx}" cy="${cy}" r="9" fill="#D97706"/><text x="${cx}" y="${cy + 26}" text-anchor="middle" fill="#1E2329" font-size="13" font-family="Newsreader, Georgia, serif">${esc(me.name)}</text></svg></div>
      <p class="nd">${Object.keys(collab).length} collaborators through ${films.length} film${films.length === 1 ? '' : 's'} on record${more > 0 ? `; ${more} more not drawn` : ''}. Built only from shared credits in 1value records.</p>`;
  }

  /* ---------- person career dashboard ---------- */
  function personDashboard(db, p) {
    const today = todayISO();
    const credits = (db.personCredits[p.person_id] || []).map((c) => ({ ...c, f: db.film[c.film_id] }));
    const released = credits.filter((c) => c.f.release_date && c.f.release_date <= today).sort((a, b) => a.f.release_date.localeCompare(b.f.release_date));
    const upcoming = credits.filter((c) => !c.f.release_date || c.f.release_date > today);
    const active = credits.filter((c) => (db.filmUpdates[c.film_id] || []).some((u) => u.event_date <= today && daysBetween(u.event_date, today) <= 90));
    const awards = (db.personAwards[p.person_id] || []).concat(credits.flatMap((c) => (db.filmAwards[c.film_id] || []).filter((a) => !a.person_ids.includes(p.person_id))));
    const cases = db.personCases[p.person_id] || [];
    const collabN = Object.keys(db.collaborators[p.person_id] || {}).length;
    const chars = db.personChars[p.person_id] || [];
    const byYear = countBy(credits, (c) => c.f.release_date ? c.f.release_date.slice(0, 4) : 'Date TBA');
    const byLang = countBy(credits, (c) => c.f.language);
    const byGenre = countBy(credits, (c) => c.f.genre.length ? c.f.genre : ['Not recorded']);
    const byRole = countBy(credits, (c) => [...new Set(c.roles)]);
    const tl = [];
    credits.forEach((c) => { if (c.f.release_date) tl.push({ date: c.f.release_date, text: `${c.f.release_date > today ? 'Scheduled release' : 'Release'}: ${c.f.title} (${[...new Set(c.roles)].join(', ')})`, href: OV.filmHref(c.film_id) }); });
    awards.forEach((a) => tl.push({ date: a.date, text: `${db.taxonomy.award_kinds[a.kind]}: ${a.event}, ${db.film[a.film_id].title}`, href: OV.filmHref(a.film_id) }));
    (db.personUpdates[p.person_id] || []).forEach((u) => tl.push({ date: u.event_date, text: u.headline, href: OV.filmHref(u.film_ids[0]) + '#updates' }));
    tl.sort((a, b) => a.date.localeCompare(b.date));
    const ft = (c) => c ? `<a href="${OV.filmHref(c.film_id)}">${esc(c.f.title)}</a> <span class="nd">${esc(fmtDate(c.f.release_date))}</span>` : ND;
    return `<div class="dash">
      <p class="nd" style="margin:0 0 12px">All counts cover films in the 1value records only, not a complete career. Media mentions are not a measure of career quality or popularity.</p>
      <div class="stat-grid">
        ${tile('observed', 'Films on record', credits.length, toRows(byRole).map((r) => `${r.value} as ${r.label.toLowerCase()}`).join(' · '))}
        ${tile('observed', 'Upcoming films', upcoming.length, upcoming.map((c) => esc(c.f.title)).join(', ') || 'None on record')}
        ${tile('observed', 'Active projects', active.length, 'films with a development in the last 90 days')}
        ${tile('observed', 'Collaborators', collabN, 'people sharing a film credit')}
        ${tile('observed', 'Awards and selections', awards.length, awards.length ? 'including selections of their films' : 'None documented')}
        ${tile('observed', 'Legal records', cases.length, cases.length ? esc(cases.map((c) => db.taxonomy.legal_stages[c.current_stage]).join(', ')) : 'None on record')}
      </div>
      <div class="panel-grid">
        ${panel('Career span', row('First film on record', ft(released[0])) + row('Latest released film', ft(released[released.length - 1])) + row('Next scheduled', upcoming.length ? upcoming.sort((a, b) => (a.f.release_date || '9999').localeCompare(b.f.release_date || '9999')).map((c) => `<a href="${OV.filmHref(c.film_id)}">${esc(c.f.title)}</a> <span class="nd">${esc(OV.releaseText(c.f).date)} · ${esc(OV.releaseText(c.f).status)}</span>`).join('<br>') : ND) + row('Characters portrayed', chars.length ? chars.map(({ ch }) => `<a href="${OV.charHref(ch.character_id)}">${esc(ch.name)}</a>`).join(', ') : ND), 'observed')}
        ${panel('Films by year', hbars(toRows(byYear).sort((a, b) => a.label.localeCompare(b.label))), 'observed')}
      </div>
      <div class="panel-grid">
        ${panel('Films by language', donut(toRows(byLang), 'Films by language'), 'observed')}
        ${panel('Genre distribution', hbars(toRows(byGenre)), 'observed')}
      </div>
      ${panel('Career timeline', tl.length ? `<ol class="timeline">${tl.map((t) => `<li class="${t.date > today ? 'future' : ''}"><span class="t-date">${esc(fmtDate(t.date))}</span><p><a href="${t.href}">${esc(t.text)}</a></p></li>`).join('')}</ol>` : ND, 'observed')}
      ${panel('Collaboration network', network(db, p.person_id), 'observed')}
    </div>`;
  }

  /* ---------- homepage: industry, research and evidence statistics ---------- */
  function homeStats(db) {
    const today = todayISO();
    const inW = (u, d) => u.event_date <= today && (d == null || daysBetween(u.event_date, today) <= d);
    const groups = Object.entries(CAT_GROUPS);
    const label = { production: 'Production', release: 'Release and marketing', financial: 'Financial', rights: 'Rights and distribution', legal: 'Legal', industry: 'Awards and industry' };
    const claims = db.films.flatMap((f) => claimsFor(db, f));
    const lab = (k) => claims.filter((c) => c.label === k).length;
    const conf = ['high', 'medium', 'low', 'insufficient', 'superseded'];
    const statuses = countBy(db.originality, (o) => INVESTIGATION_STATUS[o.relation] || 'No conclusion');
    return `<div class="panel-grid">
      ${panel('Industry statistics', `<div class="table-box"><table><thead><tr><th scope="col">Developments</th><th scope="col" class="num">30 days</th><th scope="col" class="num">1 year</th><th scope="col" class="num">5 years</th><th scope="col" class="num">All time</th></tr></thead><tbody>
        ${groups.map(([g, cats]) => { const u = db.updates.filter((x) => cats.includes(x.category)); return `<tr><td>${label[g]}</td><td class="num">${u.filter((x) => inW(x, 30)).length}</td><td class="num">${u.filter((x) => inW(x, 365)).length}</td><td class="num">${u.filter((x) => inW(x, 1825)).length}</td><td class="num">${u.filter((x) => inW(x, null)).length}</td></tr>`; }).join('')}
        </tbody></table></div><p class="nd">Counted by event date. Repeat reports of one announcement count once.</p>`, 'observed')}
      ${panel('Research statistics', row('Originality investigations', db.originality.length) + Object.entries(statuses).map(([k, v]) => row(`· ${esc(k)}`, v)).join('') + row('Research dimensions analysed', `0 of ${55 * db.films.length} <span class="nd">55 dimensions × ${db.films.length} films</span>`) + row('Characters tracked', db.characters.length) + row('Real-world connections', db.originality.filter((o) => ['biographical-source', 'traditional-source', 'licensed-adaptation'].includes(o.relation)).length + db.legal_cases.length) + row('Interpretations published', 0) + row('Films rated by analysts', `${new Set(db.ratings.map((r) => r.film_id)).size} of ${db.films.length}`), 'analytical')}
      ${panel('Evidence and discrepancies', row('Claims recorded', claims.length) + row('Supported', claims.length - lab('disputed') - lab('unverified') - lab('superseded')) + row('Disputed', lab('disputed')) + row('Unverified', lab('unverified')) + row('Superseded, kept on record', lab('superseded')) + row('Open discrepancies', `<a href="method.html#discrepancies">${db.discrepancies.filter((d) => d.resolution_status === 'unresolved').length}</a>`) + `<div style="margin-top:12px">${hbars(conf.map((k) => ({ label: { high: 'High confidence', medium: 'Medium', low: 'Low', insufficient: 'Insufficient evidence', superseded: 'Superseded' }[k], value: claims.filter((c) => c.confidence === k).length, color: { high: '#1F7A55', medium: '#2B5C9E', low: '#B08900', insufficient: '#B3261E', superseded: '#A8AFB8' }[k] })))}</div>`, 'analytical')}
    </div>`;
  }

  /* ---------- comparison and benchmarking ---------- */
  function compare(db) {
    const today = todayISO();
    const films = db.films.slice();
    const t = (f) => `<a href="${OV.filmHref(f.film_id)}">${esc(f.title)}</a>`;
    const devRows = films.map((f) => { const u = db.filmUpdates[f.film_id] || []; return { f, dev: u.length, art: u.reduce((s, x) => s + x.source_ids.length, 0), orig: OV.independentOrigins(db, [...new Set(u.flatMap((x) => x.source_ids))]).size, disc: (db.entityDisc[f.film_id] || []).length, rh: releaseHistory(db, f) }; }).sort((a, b) => b.dev - a.dev);
    const metricPanels = Object.entries(db.taxonomy.metric_keys).map(([k, name]) => {
      const recs = db.financial_records.filter((r) => r.metric_key === k);
      if (!recs.length) return '';
      const dates = [...new Set(recs.map((r) => r.as_of))];
      return panel(esc(name), hbars(recs.sort((a, b) => b.amount - a.amount).map((r) => ({ label: `${esc(db.film[r.film_id].title)} <span class="nd">${esc(r.scope)}</span>`, value: r.amount, color: { official: '#1F7A55', reported: '#2B5C9E', estimated: '#B08900', unverified: '#B3261E' }[r.confidence_level], r })), (x) => `${OV.money(x.r)} <span class="nd">${esc(db.taxonomy.confidence_levels[x.r.confidence_level].split(' (')[0])} · ${OV.sourceLinks(db, x.r.source_ids)}</span>`, true)
        + `<p class="nd" style="margin:10px 0 0">${dates.length > 1 ? `Figures are as of different dates (${dates.map((d) => fmtDate(d)).join(', ')}), so films are at different points in their runs. ` : ''}Same film appearing twice means sources disagree.</p>`, 'reported');
    }).join('');
    const byYear = countBy(db.updates.filter((u) => u.event_date <= today), (u) => u.event_date.slice(0, 4));
    const charKinds = countBy(db.characters, (c) => db.taxonomy.character_kinds[c.kind]);
    return `
      ${panel('Developments per film', hbars(devRows.map((r) => ({ label: t(r.f), value: r.dev })), (x) => `${x.value}`) + `<div class="table-box" style="margin-top:16px"><table><thead><tr><th scope="col">Film</th><th scope="col" class="num">Developments</th><th scope="col" class="num">Source articles</th><th scope="col" class="num">Independent origins</th><th scope="col" class="num">Discrepancies</th></tr></thead><tbody>${devRows.map((r) => `<tr><td>${t(r.f)}</td><td class="num">${r.dev}</td><td class="num">${r.art}</td><td class="num">${r.orig}</td><td class="num">${r.disc}</td></tr>`).join('')}</tbody></table></div>`, 'observed')}
      ${panel('Release postponements', `<div class="table-box"><table><thead><tr><th scope="col">Film</th><th scope="col">Industry</th><th scope="col">Original date</th><th scope="col">Current date</th><th scope="col" class="num">Postponements</th><th scope="col" class="num">Shift</th></tr></thead><tbody>${devRows.slice().sort((a, b) => b.rh.postponements - a.rh.postponements || (b.rh.shift || 0) - (a.rh.shift || 0)).map(({ f, rh }) => `<tr><td>${t(f)}</td><td>${esc(db.taxonomy.industries[f.industry])}</td><td class="num">${rh.original ? esc(fmtDate(rh.original)) : 'TBA'}</td><td class="num">${f.release_date ? esc(fmtDate(f.release_date)) : 'TBA'}</td><td class="num">${rh.postponements}</td><td class="num">${rh.shift != null ? `${rh.shift} days` : (rh.status === 'tba' && rh.postponements ? 'Open' : '—')}</td></tr>`).join('')}</tbody></table></div>`, 'observed')}
      <div class="panel-grid">
        ${panel('Films by industry', donut(toRows(countBy(films, (f) => db.taxonomy.industries[f.industry])), 'Films by industry'), 'observed')}
        ${panel('Films by release status', donut(toRows(countBy(films, (f) => ({ released: 'Released', upcoming: 'Upcoming', postponed: 'Postponed, no date', 'in-production': 'In production' }[f.release_status]))), 'Films by status'), 'observed')}
      </div>
      <div class="panel-grid">
        ${panel('Genres across films', hbars(toRows(countBy(films, (f) => f.genre.length ? f.genre : ['Not recorded']))), 'observed')}
        ${panel('Developments by year', hbars(toRows(byYear).sort((a, b) => a.label.localeCompare(b.label))), 'observed')}
      </div>
      <h2 class="serif" style="font-size:30px;margin:40px 0 8px">Reported figures, compared only like with like</h2>
      <p class="nd" style="margin:0 0 16px">Each chart holds one definition (opening day India net, worldwide gross to date, budget). Gross and net, day-one and lifetime, are never mixed in one chart. All amounts are in Indian rupees as reported.</p>
      <div class="panel-grid">${metricPanels}</div>
      <div class="panel-grid">
        ${panel('Originality records by type', hbars(toRows(countBy(db.originality, (o) => db.taxonomy.originality_relations[o.relation]))) + row('Similarity investigations published', 0) + row('Music similarity investigations published', 0), 'observed')}
        ${panel('Characters and representation', donut(toRows(charKinds), 'Characters by kind') + row('Real people portrayed', db.characters.filter((c) => c.kind === 'real-person').length) + row('Films portraying the same person or event', ND), 'observed')}
      </div>
      ${panel('Ratings across films', (() => { const rated = db.films.filter((x) => (db.filmRatings[x.film_id] || []).length); if (!rated.length) return '<div class="empty">No films have been rated yet. Ratings appear here once analysts submit them.</div>';
        const keys = Object.keys(db.taxonomy.rating_dimensions);
        return `<div class="table-box"><table><thead><tr><th scope="col">Dimension</th>${rated.map((x) => `<th scope="col" class="num">${esc(x.title)}</th>`).join('')}</tr></thead><tbody>${keys.map((k) => `<tr><td>${esc(db.taxonomy.rating_dimensions[k].label)}</td>${rated.map((x) => { const r = ratingSummary(db, x.film_id).dims[k]; return `<td class="num">${r ? `${r.median} <span class="nd">(${r.n})</span>` : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div><p class="nd">Median score (number of raters). Compare only films rated with the same scale version.</p>`; })(), 'analytical')}
      ${panel('Actor and director filmographies', filmographyTable(db), 'observed')}
      ${panel('Not yet comparable', row('Production duration across films', ND) + row('Rights disclosures (OTT, satellite, audio, overseas)', ND) + row('Budgets by language and genre', `${db.financial_records.filter((r) => r.metric_key === 'budget').length} budget claims for ${new Set(db.financial_records.filter((r) => r.metric_key === 'budget').map((r) => r.film_id)).size} films: too few to compare`) + row('Source attribution practices', ND), 'observed')}`;
  }

  /* ---------- platform activity (homepage) ---------- */
  function platformActivity(db) {
    return `<div class="spanel" id="platform-activity"><header><h3>Activity over time</h3>${kindTag('observed')}</header>
      <div class="chips" role="group" aria-label="Activity window" data-role="win">${[['7d', '7 days'], ['30d', '30 days'], ['1y', '1 year'], ['5y', '5 years'], ['all', 'All time']].map(([k, v]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === '30d'}">${v}</button>`).join('')}</div>
      <div data-role="out"></div></div>`;
  }
  function mountPlatform(db) {
    const root = document.getElementById('platform-activity'); if (!root) return;
    const today = todayISO();
    const out = root.querySelector('[data-role="out"]'), chips = root.querySelector('[data-role="win"]');
    function draw(win) {
      const w = WINDOWS[win];
      const inW = (d) => d && d <= today && (w == null || daysBetween(d, today) <= w);
      const published = db.updates.filter((u) => inW(u.publication_date));
      const happened = db.updates.filter((u) => inW(u.event_date));
      const src = [...new Set(happened.flatMap((u) => u.source_ids))];
      const articles = happened.reduce((n, u) => n + u.source_ids.length, 0);
      const span = w || Math.max(1, daysBetween(db.updates.map((u) => u.event_date).sort()[0], today));
      const freq = span <= 31 ? `${(happened.length / Math.max(span / 7, 1)).toFixed(1)}/wk` : `${(happened.length / (span / 30.4)).toFixed(1)}/mo`;
      const g = (cats) => happened.filter((u) => cats.includes(u.category)).length;
      const research = db.originality.filter((o) => inW(o.recorded_on)).length + db.discrepancies.filter((d) => inW(d.recorded_on)).length + db.legal_cases.flatMap((c) => c.stages).filter((st) => inW(st.date)).length;
      const finDisc = db.financial_records.filter((r) => inW(r.date_reported)).length;
      out.innerHTML = `<div class="stat-grid small">
        ${tile('observed', 'Updates published', published.length, 'by publication date')}
        ${tile('observed', 'New developments', happened.length, `distinct events · ${articles} articles`)}
        ${tile('observed', 'Update frequency', freq, 'developments')}
        ${tile('observed', 'Source diversity', OV.independentOrigins(db, src).size, `${new Set(src.map((x) => db.source[x].publisher)).size} publishers · ${new Set(src.map((x) => db.source[x].source_type)).size} source types`)}
        ${tile('observed', 'Film activity', new Set(happened.flatMap((u) => u.film_ids)).size, 'films with developments')}
        ${tile('observed', 'People activity', new Set(happened.flatMap((u) => u.person_ids)).size, 'people named in developments')}
        ${tile('observed', 'Production activity', g(CAT_GROUPS.production), 'production developments')}
        ${tile('observed', 'Financial activity', finDisc, 'financial disclosures recorded')}
        ${tile('observed', 'Legal activity', g(CAT_GROUPS.legal) + db.legal_cases.flatMap((c) => c.stages).filter((st) => inW(st.date)).length, 'legal developments and stages')}
        ${tile('observed', 'Research activity', research, 'investigations and discrepancies recorded')}
      </div>${lineChart(happened, win, today)}<p class="nd" style="margin:8px 0 0">Ten outlets repeating one announcement count as one development; their articles are counted separately.</p>`;
    }
    chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(b.dataset.k); });
    draw('30d');
  }

  /* ---------- filmography comparison ---------- */
  function filmographyTable(db) {
    const rows = db.people.map((p) => ({ p, c: db.personCredits[p.person_id] || [] })).filter((r) => r.c.length).sort((a, b) => b.c.length - a.c.length || a.p.name.localeCompare(b.p.name));
    return `<div class="table-box"><table><thead><tr><th scope="col">Person</th><th scope="col" class="num">Films</th><th scope="col">Roles</th><th scope="col">Languages</th><th scope="col">Latest film</th></tr></thead><tbody>${rows.slice(0, 25).map(({ p, c }) => {
      const fs = c.map((x) => db.film[x.film_id]).sort((a, b) => (b.release_date || '9999').localeCompare(a.release_date || '9999'));
      return `<tr><td><a href="${OV.personHref(p.person_id)}">${esc(p.name)}</a></td><td class="num">${c.length}</td><td>${esc([...new Set(c.flatMap((x) => x.roles))].join(', '))}</td><td>${esc([...new Set(fs.map((f) => f.language))].join(', '))}</td><td><a href="${OV.filmHref(fs[0].film_id)}">${esc(fs[0].title)}</a></td></tr>`;
    }).join('')}</tbody></table></div><p class="nd">Top ${Math.min(25, rows.length)} of ${rows.length} people by films on record. Counts cover 1value records only.</p>`;
  }

  global.OVStats = { ratingSummary, platformActivity, mountPlatform, filmographyTable, filmDashboard, mountFilm, glance, personDashboard, homeStats, compare };
})(window);
