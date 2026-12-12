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
    const dots = counts.map((c, i) => c ? `<circle cx="${x(i).toFixed(1)}" cy="${y(c).toFixed(1)}" r="3.5" fill="#F2A93B"><title>${c} development${c > 1 ? 's' : ''}</title></circle>` : '').join('');
    const startLabel = fmtDate(new Date(Date.parse(today) - span * 86400000).toISOString().slice(0, 10));
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Developments per ${unit}, ${startLabel} to today" style="width:100%;height:auto;display:block">
      <line x1="${P}" x2="${W - P}" y1="${H - P}" y2="${H - P}" stroke="#2A313C"/><text x="${P}" y="${H - 6}" fill="#8C93A0" font-size="11">${esc(startLabel)}</text>
      <text x="${W - P}" y="${H - 6}" fill="#8C93A0" font-size="11" text-anchor="end">Today</text><text x="${P}" y="14" fill="#8C93A0" font-size="11">max ${max} per ${unit}</text>
      <polyline points="${pts}" fill="none" stroke="#F2A93B" stroke-width="2" stroke-linejoin="round"/>${dots}</svg>`;
  }
  function hbars(rows, fmt, wide) {
    const max = Math.max(...rows.map((r) => r.value), 1);
    return `<div class="hbars${wide ? ' wide' : ''}">${rows.map((r) => `<div class="hbar"><div class="hbar-l">${r.label}</div><div class="hbar-t"><i style="width:${(100 * r.value / max).toFixed(1)}%;background:${r.color || '#F2A93B'}"></i></div><div class="hbar-v">${fmt ? fmt(r) : r.value}</div></div>`).join('')}</div>`;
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
    const confColor = { official: '#7FC8A9', reported: '#8FB8E8', estimated: '#D9C27A', unverified: '#E58C7A' };
    const money = (r) => `${OV.money(r)} <span class="nd">${esc(db.taxonomy.confidence_levels[r.confidence_level].split(' (')[0])} · ${OV.sourceLinks(db, r.source_ids)}</span>`;

    // real-world connections (observed counts; not truth scores)
    const rw = [
      ['Real people', orig.filter((o) => o.relation === 'biographical-source').length],
      ['Court cases', cases.length],
      ['Books and literary sources', orig.filter((o) => o.relation === 'licensed-adaptation').length],
      ['Cultural and traditional sources', orig.filter((o) => o.relation === 'traditional-source').length]
    ];
    const statusCounts = {}; orig.forEach((o) => { const s = INVESTIGATION_STATUS[o.relation] || 'No conclusion'; statusCounts[s] = (statusCounts[s] || 0) + 1; });

    const html = `<div class="dash" id="dash-${esc(id)}">
      <div class="stat-grid">
        ${tile('observed', 'Developments', allTime.updates, `${allTime.articles} source article${allTime.articles === 1 ? '' : 's'} attached`)}
        ${tile('observed', 'Independent sources', allTime.origins, `${allTime.publishers} publisher${allTime.publishers === 1 ? '' : 's'} · ${allTime.sourceTypes} source type${allTime.sourceTypes === 1 ? '' : 's'}`)}
        ${tile('observed', 'Open discrepancies', openDisc, `${disc.length - openDisc} resolved or explained`)}
        ${tile('observed', 'Postponements', rh.postponements, rh.shift != null ? `${rh.shift > 0 ? '+' : ''}${rh.shift} days from the original date` : (rh.status === 'tba' ? 'New date not announced' : 'None on record'))}
        ${tile('analytical', 'Activity score, 30 days', OV.filmActivity(db, id, '30d', today).score.toFixed(1), `Rank ${myRank} of ${ranks.length} tracked films by developments (all time)`)}
        ${tile('observed', 'Last development', fmtDate(db.lastUpdated[id]), db.lastUpdated[id] ? `${daysBetween(db.lastUpdated[id], today)} days ago` : '')}
      </div>

      ${panel('Activity over time', `<div class="chips" role="group" aria-label="Time window" data-role="win">${[['7d', '7 days'], ['30d', '30 days'], ['1y', '1 year'], ['5y', '5 years'], ['all', 'All time']].map(([k, v]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === 'all'}">${v}</button>`).join('')}</div><div data-role="act"></div>`)}

      <div class="panel-grid">
        ${panel('Release', row('Original date', rh.original ? fmtDate(rh.original) : ND) + row('Current date', rh.current ? `${fmtDate(rh.current)} <span class="nd">${esc(OV.releaseText(f).status)}</span>` : 'Not announced') + row('Postponements', rh.postponements) + rh.vacated.map((e) => row('Vacated date', `${fmtDate(e.event_date)} <span class="nd">${OV.sourceLinks(db, e.source_ids)}</span>`)).join('') + row('Compared with tracked films', `average ${avgPost.toFixed(1)} postponements ${kindTag('analytical')}`), 'observed')}
        ${panel('Cast, crew and languages', row('Principal actors credited', actors) + row('Other named cast', (f.other_cast_names || []).length) + Object.entries(roles).map(([r, n]) => row(esc(r), n)).join('') + row('Original language', esc(f.language)) + row('Release languages', (f.release_languages || []).length ? `${f.release_languages.length} <span class="nd">${esc(f.release_languages.join(', '))}</span>` : ND), 'observed')}
        ${panel('Production', row('Production duration', ND) + row('Shooting days', ND) + row('Documented locations', (f.production_locations || []).length || ND) + row('Delays and reshoots', ND) + row('Marketing developments', (db.filmUpdates[id] || []).filter((u) => u.category === 'promotion').length) + row('Awards and nominations', ND), 'observed')}
        ${panel('Rights and distribution', row('Theatrical, overseas, OTT, satellite or music deals', rights.length ? rights.map(money).join('<br>') : ND) + row('Rights developments on record', allTime.byGroup.rights), 'reported')}
      </div>

      ${panel('Box office and budget', `
        ${coll.length ? hbars(coll.map((r) => ({ label: `${esc(r.scope)}`, value: r.amount, color: confColor[r.confidence_level], r })), (x) => money(x.r), true) : `<p class="nd">No collection figures recorded.</p>`}
        <div class="srow" style="margin-top:12px"><span>Reported budget</span><span>${budget.length ? budget.map(money).join('<br>') : ND}</span></div>
        <div class="srow"><span>Profitability</span><span>Not calculated <span class="nd">Gross collection minus a reported budget is not profit; full costs and revenue shares are not disclosed.</span></span></div>
        <p class="nd" style="margin:10px 0 0">Colour shows confidence: <span style="color:#7FC8A9">official</span> · <span style="color:#8FB8E8">reported</span> · <span style="color:#D9C27A">tracker estimate</span> · <span style="color:#E58C7A">unverified</span>. Different scopes (day, net, gross, worldwide) are not comparable with each other.</p>`, 'reported')}

      <div class="panel-grid">
        ${panel('Evidence quality', `
          ${row('Claims recorded', claims.length)}${row('Supported', supported)}${row('Disputed', lab('disputed'))}${row('Unverified', lab('unverified'))}${row('Superseded (kept on record)', lab('superseded'))}
          ${row('Primary sources', `${primary} <span class="nd">official documents, court or government records</span>`)}${row('Secondary sources', allSrc.length - primary)}
          ${row('Source freshness', access.length ? `checked ${fmtDate(access[access.length - 1])} <span class="nd">oldest check ${Math.max(0, daysBetween(access[0], today))} days ago</span>` : ND)}`, 'observed')}
        ${panel('Evidence confidence', hbars(conf.map((c) => ({ label: { high: 'High', medium: 'Medium', low: 'Low', insufficient: 'Insufficient evidence', superseded: 'Superseded' }[c.k], value: c.n, color: { high: '#7FC8A9', medium: '#8FB8E8', low: '#D9C27A', insufficient: '#E58C7A', superseded: '#5B6472' }[c.k] }))) + `<p class="nd" style="margin:10px 0 0">Counts claims, not sources: many weak sources do not add up to one strong one. <a href="method.html#confidence">Criteria</a></p>`, 'analytical')}
      </div>

      <div class="panel-grid">
        ${panel('Originality research', DIMENSIONS.map(([n, total]) => row(n, `0 of ${total} dimensions analysed`)).join('') + row('Investigation records', orig.length ? Object.entries(statusCounts).map(([s, n]) => `${n} ${esc(s)}`).join(', ') : ND) + `<p class="nd" style="margin:10px 0 0">55 proposed research dimensions. No similarity score is shown until an analysis is published, and similarity is never presented as proof of copying.</p>`, 'analytical')}
        ${panel('Music analysis status', `<ul class="dimlist">${MUSIC_DIMS.map((d) => `<li>${d}<span>Not analysed</span></li>`).join('')}</ul>${orig.some((o) => o.kind === 'music') ? `<p class="nd" style="margin:10px 0 0">${orig.filter((o) => o.kind === 'music').length} music record(s) concern licensing, not similarity. See Music originality below.</p>` : ''}`, 'analytical')}
      </div>

      <div class="panel-grid">
        ${panel('Real-world connections', rw.map(([l, n]) => row(l, n || ND)).join('') + row('Historical events, incidents, organisations, movements, institutions', ND) + `<p class="nd" style="margin:10px 0 0">A connection count is not a truth score; each link has its own evidence below.</p>`, 'observed')}
        ${panel('Legal, themes and interpretation', row('Linked legal cases', cases.length ? cases.map((c) => `${esc(db.taxonomy.legal_stages[c.current_stage])}`).join(', ') : ND) + row('Judgments', ND) + row('Themes and interpretation published', ND) + row('Audience or social-effect research', ND) + `<p class="nd" style="margin:10px 0 0">Interpretation of the film is kept separate from evidence of real-world effects.</p>`, 'observed')}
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
      ${t('People tracked', db.people.length, 'Characters: not yet tracked')}
      ${t('Documented updates', db.updates.length, `${db.sources.length} sources collected`)}
      ${t('Research investigations', db.originality.length + db.legal_cases.length, `${done} with a documented relationship`)}
      ${t('Real-world connections', rwEntities, 'people, cases, books and traditional sources')}
      ${t('Open discrepancies', db.discrepancies.filter((d) => d.resolution_status === 'unresolved').length, `${db.discrepancies.length} recorded in total`)}
      ${t('Corrections and log entries', db.corrections.length, 'public correction log')}
    </div>`;
  }

  global.OVStats = { filmDashboard, mountFilm, glance };
})(window);
