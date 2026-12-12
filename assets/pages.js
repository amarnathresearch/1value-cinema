/* Inner pages. Each page declares <body data-page="...">. */
(function () {
  'use strict';
  const { esc, fmtDate, byDateDesc, byDateAsc, todayISO } = OV;
  const page = document.body.dataset.page;
  const main = document.getElementById('main');
  const params = new URLSearchParams(location.search);
  OV.chrome({ updates: 'updates.html', films: 'films.html', film: 'films.html', people: 'people.html', person: 'people.html', method: 'method.html', characters: 'characters.html', character: 'characters.html', compare: 'compare.html', insights: 'insights.html' }[page]);

  OV.loadAll().then((db) => {
    ({ updates: updatesPage, films: filmsPage, film: filmPage, people: peoplePage, person: personPage, method: methodPage, characters: charactersPage, character: characterPage, compare: comparePage, insights: insightsPage }[page])(db);
    if (location.hash && !document.querySelector('.tabs')) { const t = document.querySelector(location.hash); if (t) t.scrollIntoView(); }
  }).catch((e) => OV.fail(main, e));

  const head = (eyebrow, title, lede, media) => `<header class="page-head"><div class="wrap head-media"><div><p class="eyebrow mono">${eyebrow}</p><h1 class="serif">${title}</h1>${lede ? `<p class="lede">${lede}</p>` : ''}</div>${media || ''}</div></header>`;
  const chipRow = (id, label, items, current) => `<div class="chips" role="group" aria-label="${esc(label)}" id="${id}">${items.map(([k, v]) => `<button type="button" class="chip" data-k="${esc(k)}" aria-pressed="${k === current}">${esc(v)}</button>`).join('')}</div>`;
  function onChip(id, fn) {
    const el = document.getElementById(id);
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); fn(b.dataset.k); });
  }
  const WIN = [['30d', '30 days'], ['1y', '1 year'], ['5y', '5 years'], ['all', 'All time']];

  /* ---------------- updates feed ---------------- */
  function updatesPage(db) {
    const st = { ind: params.get('industry') || 'all', cat: params.get('category') || 'all', label: 'all', q: '', page: 1 };
    const PER = 10;
    main.innerHTML = head('Latest cinema updates', 'Every development, sourced.', 'One record per real-world development, linked to its films, people and original articles. Repeat reports of the same press release are attached as extra sources, not new updates.') +
      `<div class="wrap" style="padding-top:36px">
        <div class="toolbar"><label class="sr" for="uq">Search updates</label><div class="field"><input id="uq" type="search" placeholder="Search headlines and summaries"></div>
          <label class="sr" for="ucat">Category</label><div class="field" style="flex:0 1 280px"><select id="ucat"><option value="all">All categories</option>${Object.entries(db.taxonomy.categories).map(([k, v]) => `<option value="${k}"${k === st.cat ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
          <label class="sr" for="ulab">Verification</label><div class="field" style="flex:0 1 240px"><select id="ulab"><option value="all">All verification labels</option>${Object.entries(db.taxonomy.verification_labels).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></div></div>
        ${chipRow('uind', 'Industry', [['all', 'All']].concat(Object.entries(db.taxonomy.industries)), st.ind)}
        <p class="note" id="ucount" role="status"></p><ul class="updates" id="ulist"></ul>
        <nav class="toolbar" aria-label="Pages" id="upager" style="margin-top:24px"></nav></div>`;
    const sorted = db.updates.slice().sort(byDateDesc('publication_date'));
    function draw() {
      const q = st.q.toLowerCase();
      const rows = sorted.filter((u) => (st.ind === 'all' || u.industries.includes(st.ind)) && (st.cat === 'all' || u.category === st.cat)
        && (st.label === 'all' || u.verification_status === st.label) && (!q || (u.headline + ' ' + u.summary).toLowerCase().includes(q)));
      const pages = Math.max(1, Math.ceil(rows.length / PER)); st.page = Math.min(st.page, pages);
      document.getElementById('ucount').textContent = `${rows.length} update${rows.length === 1 ? '' : 's'}${pages > 1 ? ` · page ${st.page} of ${pages}` : ''}`;
      document.getElementById('ulist').innerHTML = rows.length ? rows.slice((st.page - 1) * PER, st.page * PER).map((u) => OV.updateItem(db, u)).join('') : '<li class="empty">No updates match these filters.</li>';
      document.getElementById('upager').innerHTML = pages > 1 ? Array.from({ length: pages }, (_, i) => `<button class="chip" type="button" data-p="${i + 1}" aria-pressed="${i + 1 === st.page}">${i + 1}</button>`).join('') : '';
    }
    document.getElementById('uq').addEventListener('input', (e) => { st.q = e.target.value; st.page = 1; draw(); });
    document.getElementById('ucat').addEventListener('change', (e) => { st.cat = e.target.value; st.page = 1; draw(); });
    document.getElementById('ulab').addEventListener('change', (e) => { st.label = e.target.value; st.page = 1; draw(); });
    document.getElementById('upager').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; st.page = +b.dataset.p; draw(); window.scrollTo({ top: document.getElementById('ulist').offsetTop - 120 }); });
    onChip('uind', (k) => { st.ind = k; st.page = 1; draw(); });
    draw();
  }

  /* ---------------- films directory ---------------- */
  function filmsPage(db) {
    const st = { ind: 'all', status: 'all', q: '', sort: 'updated' };
    main.innerHTML = head('Film records', 'Films on the research desk.', 'Each film is a structured profile: timeline, production, money, originality, interpretation and disputes, all sourced.') +
      `<div class="wrap" style="padding-top:36px"><div class="toolbar"><label class="sr" for="fq">Search films</label><div class="field"><input id="fq" type="search" placeholder="Search by title or alternative title"></div>
        <label class="sr" for="fst">Release status</label><div class="field" style="flex:0 1 220px"><select id="fst"><option value="all">Any status</option><option value="upcoming">Upcoming</option><option value="released">Released</option><option value="postponed">Postponed</option></select></div>
        <label class="sr" for="fso">Sort</label><div class="field" style="flex:0 1 220px"><select id="fso"><option value="updated">Recently updated</option><option value="release">Release date</option><option value="title">Title A–Z</option></select></div></div>
        ${chipRow('find', 'Industry', [['all', 'All']].concat(Object.entries(db.taxonomy.industries)), 'all')}
        <p class="note" id="fcount" role="status"></p><div class="grid" id="fgrid"></div></div>`;
    function draw() {
      const q = st.q.toLowerCase();
      const sorters = { updated: (a, b) => (db.lastUpdated[b.film_id] || '').localeCompare(db.lastUpdated[a.film_id] || ''), release: (a, b) => (a.release_date || '9999').localeCompare(b.release_date || '9999'), title: (a, b) => a.title.localeCompare(b.title) };
      const rows = db.films.filter((f) => (st.ind === 'all' || f.industry === st.ind) && (st.status === 'all' || f.release_status === st.status)
        && (!q || [f.title].concat(f.alternative_titles).some((t) => t.toLowerCase().includes(q)))).sort(sorters[st.sort]);
      document.getElementById('fcount').textContent = `${rows.length} film${rows.length === 1 ? '' : 's'}`;
      document.getElementById('fgrid').innerHTML = rows.map((f) => OV.filmCard(db, f)).join('') || '<div class="empty">No films match.</div>';
    }
    document.getElementById('fq').addEventListener('input', (e) => { st.q = e.target.value; draw(); });
    document.getElementById('fst').addEventListener('change', (e) => { st.status = e.target.value; draw(); });
    document.getElementById('fso').addEventListener('change', (e) => { st.sort = e.target.value; draw(); });
    onChip('find', (k) => { st.ind = k; draw(); });
    draw();
  }

  /* ---------------- people directory ---------------- */
  function peoplePage(db) {
    const profs = [...new Set(db.people.flatMap((p) => p.professions))].sort();
    const st = { q: '', prof: 'all' };
    main.innerHTML = head('People directory', 'The people behind the work.', 'Actors, directors, producers, writers, composers and technicians, each linked to a filmography built from film credits.') +
      `<div class="wrap" style="padding-top:36px"><div class="toolbar"><label class="sr" for="pq">Search people</label><div class="field"><input id="pq" type="search" placeholder="Search by name"></div>
        <label class="sr" for="pp">Profession</label><div class="field" style="flex:0 1 260px"><select id="pp"><option value="all">All professions</option>${profs.map((p) => `<option>${esc(p)}</option>`).join('')}</select></div></div>
        <p class="note" id="pcount" role="status"></p><div class="grid" id="pgrid"></div></div>`;
    function draw() {
      const q = st.q.toLowerCase();
      const rows = db.people.filter((p) => (st.prof === 'all' || p.professions.includes(st.prof)) && (!q || p.name.toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name));
      document.getElementById('pcount').textContent = `${rows.length} ${rows.length === 1 ? 'person' : 'people'}`;
      document.getElementById('pgrid').innerHTML = rows.map((p) => {
        const credits = db.personCredits[p.person_id] || [];
        const n = (db.personUpdates[p.person_id] || []).length;
        return `<a class="card" href="${OV.personHref(p.person_id)}"><div class="person-row">${OV.avatar(db, p, 56)}<div><div class="sub mono" style="font-size:11px">${esc(p.professions.join(' · '))}</div><h3>${esc(p.name)}</h3></div></div>
          <p>${esc(credits.map((c) => db.film[c.film_id].title).join(', ') || 'No credits recorded')}</p><div class="foot"><span>${credits.length} film${credits.length === 1 ? '' : 's'}</span><span>${n} update${n === 1 ? '' : 's'}</span></div></a>`;
      }).join('') || '<div class="empty">No people match.</div>';
    }
    document.getElementById('pq').addEventListener('input', (e) => { st.q = e.target.value; draw(); });
    document.getElementById('pp').addEventListener('change', (e) => { st.prof = e.target.value; draw(); });
    draw();
  }

  /* ---------------- shared blocks ---------------- */
  function discBlock(db, list) {
    if (!list.length) return '<div class="empty">No conflicting claims recorded.</div>';
    const st = { unresolved: 'Unresolved', resolved: 'Resolved', explained: 'Explained' };
    return list.map((d) => `<article class="disc"><header><strong>${esc(d.topic)}</strong><span class="vlabel ${d.resolution_status === 'unresolved' ? 'v-disputed' : 'v-reported'}">${st[d.resolution_status]}</span></header>
      <div class="claims"><div><p class="mono note" style="margin:0 0 6px">Claim A</p><p style="margin:0 0 8px">${esc(d.claim_a)}</p><p class="note" style="margin:0">${OV.sourceLinks(db, d.source_a)}</p></div>
      <div><p class="mono note" style="margin:0 0 6px">Claim B</p><p style="margin:0 0 8px">${esc(d.claim_b)}</p><p class="note" style="margin:0">${OV.sourceLinks(db, d.source_b)}</p></div></div>
      <div class="expl">${esc(d.explanation)}${d.resolved_by && d.resolved_by.length ? ` Resolved by: ${OV.sourceLinks(db, d.resolved_by)}.` : ''}</div></article>`).join('');
  }
  function legalBlock(db, cases) {
    if (!cases.length) return '<div class="empty">No legal matters on record.</div>';
    return cases.map((c) => `<article class="disc"><header><strong>${esc(c.title)}</strong><span class="vlabel v-reported">${esc(db.taxonomy.legal_stages[c.current_stage])}</span></header>
      <div class="expl" style="border-top:0"><p style="margin:0 0 12px">Forum: ${esc(c.forum)}</p><ol class="timeline" style="margin-left:6px">${c.stages.map((s) => `<li><span class="t-date">${esc(s.date ? fmtDate(s.date) : 'Date not stated')}</span><span class="t-stage">${esc(db.taxonomy.legal_stages[s.stage])}</span><p>${esc(s.description)}</p><span class="note">Source: ${OV.sourceLinks(db, s.source_ids)}</span></li>`).join('')}</ol>
      <div class="caveat" style="margin-bottom:0">${esc(c.caveat)}</div></div></article>`).join('');
  }
  function chartBlock(db, id, updates) {
    const html = `<div>${chipRow(id + 'w', 'Time window', WIN, 'all')}<div id="${id}"></div><p class="note">Bars compare distinct developments with the number of source articles attached. Many articles about one event still count as one development.</p></div>`;
    setTimeout(() => {
      const draw = (k) => { document.getElementById(id).innerHTML = OV.activityChart(db, updates, k); };
      onChip(id + 'w', draw); draw('all');
    });
    return html;
  }
  function sourcesBlock(db, ids) {
    const list = [...new Set(ids)].map((i) => db.source[i]).filter(Boolean).sort(byDateDesc('publication_date'));
    return `<div class="table-box"><table><thead><tr><th scope="col">Publisher</th><th scope="col">Article</th><th scope="col">Published</th><th scope="col">Type</th><th scope="col">Accessed</th></tr></thead><tbody>
      ${list.map((s) => `<tr><td>${esc(s.publisher)}${s.derived_from ? `<br><span class="note">via ${esc(s.derived_from)}</span>` : ''}</td><td><a href="${esc(s.original_url)}" target="_blank" rel="noopener noreferrer">${esc(s.article_title)}</a></td><td class="num">${esc(fmtDate(s.publication_date, s.date_precision))}</td><td>${esc(s.source_type)}</td><td class="num">${esc(fmtDate(s.access_date))}</td></tr>`).join('')}
      </tbody></table></div>`;
  }
  const sec = (id, title, body) => `<section class="block" id="${id}"><h2>${title}</h2>${body}</section>`;
  const profileShell = (headHtml, toc, body) => `${headHtml}<div class="wrap profile"><div id="tabhost">${body}</div></div>`;
  // Turn a long profile into tabs. groups: [tabId, label, [sectionIds]]
  function tabify(groups) {
    const host = document.getElementById('tabhost'); if (!host) return;
    const bar = document.createElement('div'); bar.className = 'tabs'; bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', 'Sections');
    const panels = groups.map(([id, label, ids]) => {
      const secs = ids.map((x) => document.getElementById(x)).filter(Boolean);
      if (!secs.length) return null;
      const panel = document.createElement('div'); panel.className = 'tabpanel'; panel.id = `tab-${id}`; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', `tabbtn-${id}`);
      secs.forEach((x) => panel.appendChild(x));
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tab'; btn.id = `tabbtn-${id}`; btn.textContent = label; btn.setAttribute('role', 'tab'); btn.setAttribute('aria-controls', panel.id); btn.dataset.ids = ids.join(' ');
      bar.appendChild(btn);
      return { id, panel, btn, ids };
    }).filter(Boolean);
    host.innerHTML = ''; host.appendChild(bar); panels.forEach((t) => host.appendChild(t.panel));
    function show(t, scrollTo) {
      panels.forEach((x) => { const on = x === t; x.panel.hidden = !on; x.btn.setAttribute('aria-selected', on); x.btn.tabIndex = on ? 0 : -1; });
      if (scrollTo) { const el = document.getElementById(scrollTo); if (el) el.scrollIntoView({ block: 'start' }); }
    }
    bar.addEventListener('click', (e) => { const b = e.target.closest('.tab'); if (!b) return; const t = panels.find((x) => x.btn === b); show(t); history.replaceState(null, '', `#${t.id}`); });
    bar.addEventListener('keydown', (e) => {
      const i = panels.findIndex((x) => x.btn === document.activeElement); if (i < 0) return;
      const j = e.key === 'ArrowRight' ? (i + 1) % panels.length : e.key === 'ArrowLeft' ? (i - 1 + panels.length) % panels.length : -1;
      if (j >= 0) { show(panels[j]); panels[j].btn.focus(); e.preventDefault(); }
    });
    function fromHash() {
      const h = location.hash.slice(1);
      const t = panels.find((x) => x.id === h) || panels.find((x) => x.ids.includes(h));
      show(t || panels[0], t && t.id !== h ? h : null);
    }
    window.addEventListener('hashchange', fromHash);
    fromHash();
  }
  const notFound = (what, back) => { main.innerHTML = head('Not found', `No ${what} record with that id.`, `<a class="link-arrow" href="${back}">Back to the directory</a>`); };

  /* ---------------- film profile ---------------- */
  function filmPage(db) {
    const f = db.film[params.get('id')]; if (!f) return notFound('film', 'films.html');
    document.title = `${f.title} | 1value Cinema`;
    const today = todayISO();
    const ups = (db.filmUpdates[f.film_id] || []).slice().sort(byDateDesc('publication_date'));
    const rel = OV.releaseText(f);
    const crew = (role) => (f.credits || []).filter((c) => c.role === role).map((c) => `<a href="${OV.personHref(c.person_id)}">${esc(db.person[c.person_id].name)}</a>`);
    const castLinks = crew('Actor').concat((f.other_cast_names || []).map(esc));
    const fact = (k, v) => `<div><dt class="mono note">${k}</dt><dd>${v || '<span class="note">Not yet recorded</span>'}</dd></div>`;

    // Timeline = stored milestones + every update (fanned out, not copied)
    const stageOf = (u) => db.taxonomy.category_to_stage[u.category];
    const tl = db.filmEvents[f.film_id] ? db.filmEvents[f.film_id].map((e) => ({ date: e.event_date, stage: e.event_type, text: e.description, src: e.source_ids, status: e.verification_status, kind: 'event' })) : [];
    ups.forEach((u) => tl.push({ date: u.event_date, stage: stageOf(u), text: u.headline, src: u.source_ids, status: u.verification_status, kind: 'update' }));
    tl.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'event' ? -1 : 1));

    const fin = (db.filmFinance[f.film_id] || []).slice().sort(byDateAsc('as_of'));
    const orig = db.filmOrig[f.film_id] || [];
    const creative = orig.filter((o) => o.kind === 'creative'), music = orig.filter((o) => o.kind === 'music');
    const disc = db.entityDisc[f.film_id] || [];
    const cases = db.filmCases[f.film_id] || [];
    const prodUps = ups.filter((u) => ['production', 'shooting', 'casting', 'announcement'].includes(u.category));
    const allSources = [].concat(f.overview_source_ids, ups.flatMap((u) => u.source_ids), (db.filmEvents[f.film_id] || []).flatMap((e) => e.source_ids),
      fin.flatMap((r) => r.source_ids), orig.flatMap((o) => o.source_ids), disc.flatMap((d) => d.source_a.concat(d.source_b)));
    const origItem = (o) => `<article class="disc"><header><strong>${esc(o.subject)}</strong><span class="vlabel v-reported">${esc(db.taxonomy.originality_relations[o.relation])}</span></header><div class="expl" style="border-top:0">${esc(o.description)}<p class="note" style="margin:10px 0 0">Source: ${OV.sourceLinks(db, o.source_ids)} · Review: ${esc(o.review_status)}</p></div></article>`;
    const a = OV.filmActivity(db, f.film_id, '30d', today);

    const toc = [['overview', 'Overview'], ['statistics', 'Statistics'], ['timeline', 'Timeline'], ['updates', 'Updates'], ['production', 'Production'], ['finance', 'Financial intelligence'], ['creative', 'Creative originality'], ['music', 'Music originality'], ['themes', 'Themes and interpretation'], ['legal', 'Legal and disputes'], ['discrepancies', 'Discrepancies'], ['activity', 'Activity'], ['sources', 'Sources']];
    toc.splice(4, 0, ['characters', 'Characters'], ['awards', 'Awards']);
    const fchars = db.filmChars[f.film_id] || [];
    const fawards = db.filmAwards[f.film_id] || [];
    main.innerHTML = profileShell(
      head(`${esc(db.taxonomy.industries[f.industry])} · ${esc(f.language)}`, esc(f.title),
        `${f.alternative_titles.length ? `Also: ${esc(f.alternative_titles.join(', '))}. ` : ''}${esc(rel.status)}: ${esc(rel.date)}. Last updated ${esc(fmtDate(db.lastUpdated[f.film_id]))}.`, OV.imageFigure(db, f.image, 'hero-img', true)), toc,
      sec('overview', 'Overview', `<dl class="facts" style="margin:0">
          ${fact('Original title', esc(f.title))}${fact('Alternative titles', esc(f.alternative_titles.join(', ')))}
          ${fact('Language', esc(f.language))}${fact('Release languages', esc((f.release_languages || []).join(', ')))}
          ${fact('Industry', esc(db.taxonomy.industries[f.industry]))}${fact('Genre', esc(f.genre.join(', ')))}
          ${fact('Director', crew('Director').join(', '))}${fact('Screenwriter', crew('Screenwriter').join(', '))}
          ${fact('Producers', [...new Set(crew('Producer').concat((f.producer_names || []).filter((n) => !(f.credits || []).some((c) => c.role === 'Producer' && db.person[c.person_id].name === n)).map(esc)))].join(', '))}
          ${fact('Production companies', esc(f.production_company_ids.map((id) => db.company[id].name).join(', ')))}
          ${fact('Cast', castLinks.join(', '))}${fact('Music', crew('Music director').join(', '))}
          ${fact('Release', `${esc(rel.date)}<br><span class="note">${esc(rel.status)} · ${esc(f.release_type)}</span>`)}
          ${fact('Official links', f.official_links.map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener noreferrer">${esc(new URL(l).hostname)}</a>`).join(', '))}
        </dl><p class="note">Overview sources: ${OV.sourceLinks(db, f.overview_source_ids)}. ${f.image ? '' : 'No image shown: no licensed artwork on file yet.'}</p>`) +
      sec('statistics', 'Statistics', (window.OVStats ? OVStats.filmDashboard(db, f) : '')) +
      sec('timeline', 'Timeline', tl.length ? `<ol class="timeline">${tl.map((t) => {
        const future = t.date > today, cls = t.status === 'superseded' ? 'superseded' : (future ? 'future' : '');
        return `<li class="${cls}"><span class="t-date">${esc(fmtDate(t.date))}${future ? ' · scheduled' : ''}</span><span class="t-stage">${esc(db.taxonomy.timeline_stages[t.stage] || t.stage)}</span><p>${esc(t.text)}</p><span class="note">${OV.vlabel(db, t.status)} ${OV.sourceLinks(db, t.src)}</span></li>`;
      }).join('')}</ol>` : '<div class="empty">No timeline events recorded yet.</div>') +
      sec('updates', `Updates <span class="note">(${ups.length})</span>`, ups.length ? `<ul class="updates">${ups.map((u) => OV.updateItem(db, u, { hideFilms: true })).join('')}</ul>` : '<div class="empty">No updates yet.</div>') +
      sec('characters', `Characters <span class="note">(${fchars.length})</span>`, fchars.length ? `<div class="table-box"><table><thead><tr><th scope="col">Character</th><th scope="col">Played by</th><th scope="col">Kind</th><th scope="col">Source</th></tr></thead><tbody>${fchars.map(({ ch, pt }) => `<tr><td><a href="${OV.charHref(ch.character_id)}">${esc(ch.name)}</a></td><td>${pt.person_id ? `<a href="${OV.personHref(pt.person_id)}">${esc(db.person[pt.person_id].name)}</a>` : '<span class="note">Not stated</span>'}${pt.note ? `<br><span class="note">${esc(pt.note)}</span>` : ''}</td><td>${esc(db.taxonomy.character_kinds[ch.kind])}</td><td>${OV.sourceLinks(db, pt.source_ids)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No characters recorded yet.</div>') +
      sec('awards', 'Awards, nominations and selections', fawards.length ? `<ul class="updates">${fawards.map((a) => `<li class="update"><div class="when"><strong>${esc(fmtDate(a.date))}</strong>${esc(db.taxonomy.award_kinds[a.kind])}</div><div><h3>${esc(a.event)}: ${esc(a.category)}</h3><p>${esc(a.note || '')}</p><div class="meta">${OV.vlabel(db, a.verification_status)}<span>Result: ${esc(a.result)}</span><span>Source: ${OV.sourceLinks(db, a.source_ids)}</span></div></div></li>`).join('')}</ul>` : '<div class="empty">No awards, nominations or festival selections documented.</div>') +
      sec('production', 'Production intelligence', `<dl class="facts" style="margin:0 0 20px">${fact('Production companies', esc(f.production_company_ids.map((id) => db.company[id].name).join(', ')))}${fact('Producers', esc((f.producer_names || []).join(', ')))}${fact('Locations', esc((f.production_locations || []).join('; ')))}${Object.entries(f.crew_names || {}).map(([k, v]) => fact(esc(k), esc(v))).join('')}</dl>
        ${prodUps.length ? `<ul class="updates">${prodUps.map((u) => OV.updateItem(db, u, { hideFilms: true })).join('')}</ul>` : '<div class="empty">No schedules, delays, reshoots or production disputes documented yet.</div>'}`) +
      sec('finance', 'Financial intelligence', `<div class="caveat">Every figure shows its type, scope, source, date and confidence. We do not calculate profit as box-office gross minus a reported budget: gross is not producer revenue, and budgets are rarely disclosed in full.</div>
        ${fin.length ? `<div class="table-box"><table><thead><tr><th scope="col">Category</th><th scope="col">Amount</th><th scope="col">Type</th><th scope="col">Scope</th><th scope="col">Confidence</th><th scope="col">Source</th><th scope="col">Reported</th></tr></thead><tbody>
          ${fin.map((r) => `<tr><td>${esc(r.financial_category)}</td><td class="num">${esc(OV.money(r))}</td><td>${esc(db.taxonomy.figure_types[r.figure_type])}</td><td>${esc(r.scope)}${r.note ? `<br><span class="note">${esc(r.note)}</span>` : ''}</td><td>${esc(db.taxonomy.confidence_levels[r.confidence_level])}</td><td>${OV.sourceLinks(db, r.source_ids)}</td><td class="num">${esc(fmtDate(r.date_reported))}</td></tr>`).join('')}
          </tbody></table></div>` : '<div class="empty">No financial figures recorded yet. Remuneration, rights values and distributor shares are added only when reliably disclosed.</div>'}`) +
      sec('creative', 'Creative originality', `<p class="note">We separate licensed adaptation, credited inspiration, common tropes and unexplained similarities. Similarity alone is never presented as proof of plagiarism or infringement.</p>${creative.length ? creative.map(origItem).join('') : '<div class="empty">No source material, adaptation or similarity questions documented yet.</div>'}`) +
      sec('music', 'Music originality', `<p class="note">A shared raga, scale, chord progression or genre is not evidence of copying. Significant allegations need musical evidence and human review.</p>${music.length ? music.map(origItem).join('') : '<div class="empty">No music originality questions documented yet.</div>'}`) +
      sec('themes', 'Themes and interpretation', '<div class="empty">No interpretation has been published for this film yet. When it is, it will distinguish depiction, endorsement, criticism and ambiguity, and will not diagnose characters, filmmakers or audiences.</div>') +
      sec('legal', 'Legal and disputes', legalBlock(db, cases)) +
      sec('discrepancies', 'Discrepancies', discBlock(db, disc)) +
      sec('activity', 'Activity', chartBlock(db, 'fchart', ups)) +
      sec('sources', 'Sources', sourcesBlock(db, allSources)));
    if (window.OVStats) OVStats.mountFilm(db, f);
    tabify([['overview', 'Overview', ['overview', 'characters', 'awards']], ['statistics', 'Statistics', ['statistics']], ['timeline', 'Timeline', ['timeline', 'updates', 'activity']],
      ['money', 'Money', ['finance', 'production']], ['research', 'Research', ['creative', 'music', 'themes', 'legal', 'discrepancies']], ['sources', 'Sources', ['sources']]]);
  }

  /* ---------------- person profile ---------------- */
  function personPage(db) {
    const p = db.person[params.get('id')]; if (!p) return notFound('person', 'people.html');
    document.title = `${p.name} | 1value Cinema`;
    const credits = (db.personCredits[p.person_id] || []).map((c) => ({ ...c, f: db.film[c.film_id] })).sort((a, b) => (b.f.release_date || '9999').localeCompare(a.f.release_date || '9999'));
    const direct = (db.personUpdates[p.person_id] || []).slice().sort(byDateDesc('publication_date'));
    const directIds = new Set(direct.map((u) => u.update_id));
    const viaFilms = [...new Map(credits.flatMap((c) => db.filmUpdates[c.film_id] || []).filter((u) => !directIds.has(u.update_id)).map((u) => [u.update_id, u])).values()].sort(byDateDesc('publication_date'));
    const cases = db.personCases[p.person_id] || [];
    const disc = db.entityDisc[p.person_id] || [];
    const a = OV.personActivity(db, p.person_id, '30d');
    const toc = [['profile', 'Profile'], ['career', 'Career statistics'], ['filmography', 'Filmography'], ['updates', 'Recent updates'], ['activity', 'Activity'], ['legal', 'Legal matters'], ['sources', 'Sources']];
    main.innerHTML = profileShell(head(esc(p.professions.join(' · ')), esc(p.name), `${credits.length} film${credits.length === 1 ? '' : 's'} on record · ${direct.length} update${direct.length === 1 ? '' : 's'} naming them`, OV.imageFigure(db, p.image, 'portrait', true)), toc,
      sec('profile', 'Profile', `<dl class="facts" style="margin:0"><div><dt class="mono note">Professions</dt><dd>${esc(p.professions.join(', '))}</dd></div><div><dt class="mono note">Photograph</dt><dd>${p.image ? OV.credit(db, p.image, true) : '<span class="note">None on file yet. Only licensed photographs are used.</span>'}</dd></div></dl>
        <p style="margin-top:20px">${p.biography ? esc(p.biography) : '<span class="note">Biography not yet written. We publish biographies only from sourced material.</span>'}</p>`) +
      sec('career', 'Career statistics', window.OVStats ? OVStats.personDashboard(db, p) : '') +
      sec('filmography', 'Filmography', credits.length ? `<div class="table-box"><table><thead><tr><th scope="col">Release</th><th scope="col">Film</th><th scope="col">Role</th><th scope="col">Character</th><th scope="col">Industry</th><th scope="col">Status</th></tr></thead><tbody>${credits.map((c) => `<tr><td class="num">${esc(OV.releaseText(c.f).date)}</td><td><a href="${OV.filmHref(c.film_id)}">${esc(c.f.title)}</a></td><td>${esc([...new Set(c.roles)].join(', '))}</td><td>${(db.personChars[p.person_id] || []).filter((x) => x.pt.film_id === c.film_id).map((x) => `<a href="${OV.charHref(x.ch.character_id)}">${esc(x.ch.name)}</a>`).join(', ') || '<span class="note">—</span>'}</td><td>${esc(db.taxonomy.industries[c.f.industry])}</td><td>${esc(OV.releaseText(c.f).status)}</td></tr>`).join('')}</tbody></table></div><p class="note">This filmography lists only films in the 1value records, not a complete career.</p>` : '<div class="empty">No credits recorded.</div>') +
      sec('updates', 'Recent updates', `<h3 class="mono note" style="margin:0 0 10px">Naming ${esc(p.name)}</h3>${direct.length ? `<ul class="updates">${direct.map((u) => OV.updateItem(db, u, { hidePeople: true })).join('')}</ul>` : '<div class="empty">No updates name this person directly.</div>'}
        ${viaFilms.length ? `<h3 class="mono note" style="margin:32px 0 10px">On their films</h3><ul class="updates">${viaFilms.map((u) => OV.updateItem(db, u)).join('')}</ul>` : ''}`) +
      sec('activity', 'Activity', chartBlock(db, 'pchart', direct.concat(viaFilms))) +
      sec('legal', 'Legal matters', `<p class="note">Allegations, complaints, charges, proceedings, findings and acquittals are kept distinct. An allegation or pending case never implies guilt.</p>${legalBlock(db, cases)}${disc.length ? discBlock(db, disc) : ''}`) +
      sec('sources', 'Sources', sourcesBlock(db, p.source_ids.concat(direct.flatMap((u) => u.source_ids)))));
    tabify([['overview', 'Overview', ['profile', 'filmography']], ['career', 'Career', ['career', 'activity']], ['updates', 'Updates', ['updates']], ['legal', 'Legal', ['legal']], ['sources', 'Sources', ['sources']]]);
  }

  /* ---------------- characters ---------------- */
  function charactersPage(db) {
    const st = { kind: 'all', q: '' };
    main.innerHTML = head('Characters', 'Characters and the people who play them.', 'Fictional characters, mythological figures and real people portrayed on screen, with every portrayal sourced.') +
      `<div class="wrap" style="padding-top:36px"><div class="toolbar"><label class="sr" for="cq">Search characters</label><div class="field"><input id="cq" type="search" placeholder="Search by name"></div></div>
      ${chipRow('ckind', 'Kind', [['all', 'All']].concat(Object.entries(db.taxonomy.character_kinds)), 'all')}<p class="note" id="ccount" role="status"></p><div class="grid" id="cgrid"></div></div>`;
    function draw() {
      const q = st.q.toLowerCase();
      const rows = db.characters.filter((c) => (st.kind === 'all' || c.kind === st.kind) && (!q || [c.name].concat(c.alt_names).some((n) => n.toLowerCase().includes(q))));
      document.getElementById('ccount').textContent = `${rows.length} character${rows.length === 1 ? '' : 's'}`;
      document.getElementById('cgrid').innerHTML = rows.map((c) => `<a class="card" href="${OV.charHref(c.character_id)}"><div class="sub mono" style="font-size:11px">${esc(db.taxonomy.character_kinds[c.kind])}</div><h3>${esc(c.name)}</h3>
        <p>${c.portrayals.map((pt) => `${pt.person_id ? esc(db.person[pt.person_id].name) : 'Actor not stated'} in ${esc(db.film[pt.film_id].title)}`).join('; ')}</p>
        <div class="foot"><span>${new Set(c.portrayals.map((x) => x.film_id)).size} film${new Set(c.portrayals.map((x) => x.film_id)).size === 1 ? '' : 's'}</span><span>${c.portrayals.length} portrayal${c.portrayals.length === 1 ? '' : 's'}</span></div></a>`).join('') || '<div class="empty">No characters match.</div>';
    }
    document.getElementById('cq').addEventListener('input', (e) => { st.q = e.target.value; draw(); });
    onChip('ckind', (k) => { st.kind = k; draw(); });
    draw();
  }
  function characterPage(db) {
    const c = db.character[params.get('id')]; if (!c) return notFound('character', 'characters.html');
    document.title = `${c.name} | 1value Cinema`;
    const films = [...new Set(c.portrayals.map((x) => x.film_id))];
    const actors = [...new Set(c.portrayals.map((x) => x.person_id).filter(Boolean))];
    const insp = c.inspiration;
    const tile = (k, v, n) => `<div class="stat"><div class="stat-top"><span class="mono">${k}</span><span class="kind kind-observed">Observed</span></div><div class="stat-v">${v}</div>${n ? `<div class="stat-n">${n}</div>` : ''}</div>`;
    const toc = [['stats', 'Statistics'], ['portrayals', 'Appearances'], ['relationships', 'Relationships'], ['inspiration', 'Real-world inspiration']];
    main.innerHTML = profileShell(head(esc(db.taxonomy.character_kinds[c.kind]), esc(c.name), `${c.alt_names.length ? `Also: ${esc(c.alt_names.join(', '))}. ` : ''}${c.origin ? `Origin: ${esc(c.origin)}.` : ''}`), toc,
      sec('stats', 'Statistics', `<div class="stat-grid">${tile('Films', films.length)}${tile('Portrayals', c.portrayals.length)}${tile('Actors', actors.length, actors.length < c.portrayals.length ? 'some portrayals do not name the actor' : '')}${tile('Relationships recorded', (c.relationships || []).length)}</div>
        <div class="srow" style="border:0"><span>Narrative importance</span><span>${c.narrative_importance ? `${esc(c.narrative_importance)} <span class="nd">${OV.sourceLinks(db, c.importance_source_ids)}</span>` : '<span class="nd">Not documented</span>'}</span></div><p class="note">Counts cover films in the 1value records only.</p>`) +
      sec('portrayals', 'Appearances and portrayals', `<div class="table-box"><table><thead><tr><th scope="col">Film</th><th scope="col">Release</th><th scope="col">Played by</th><th scope="col">Source</th></tr></thead><tbody>${c.portrayals.map((pt) => `<tr><td><a href="${OV.filmHref(pt.film_id)}">${esc(db.film[pt.film_id].title)}</a></td><td class="num">${esc(OV.releaseText(db.film[pt.film_id]).date)}</td><td>${pt.person_id ? `<a href="${OV.personHref(pt.person_id)}">${esc(db.person[pt.person_id].name)}</a>` : '<span class="note">Not stated</span>'}${pt.note ? `<br><span class="note">${esc(pt.note)}</span>` : ''}</td><td>${OV.sourceLinks(db, pt.source_ids)}</td></tr>`).join('')}</tbody></table></div>`) +
      sec('relationships', 'Relationships', (c.relationships || []).length ? `<ul class="updates">${c.relationships.map((r) => { const o = db.character[r.character_id]; return `<li class="update" style="grid-template-columns:160px 1fr"><div class="when"><strong>${esc(r.relation)}</strong></div><div>${o ? `<a href="${OV.charHref(o.character_id)}">${esc(o.name)}</a>` : esc(r.character_id)}</div></li>`; }).join('')}</ul>${c.relationships_basis ? `<p class="note">${esc(c.relationships_basis)}.</p>` : ''}` : '<div class="empty">No relationships recorded.</div>') +
      sec('inspiration', 'Real-world inspiration', insp ? `<article class="disc"><header><strong>${esc(db.taxonomy.originality_relations[insp.type] || insp.type)}</strong>${OV.vlabel(db, insp.verification_status)}</header><div class="expl" style="border-top:0">${esc(insp.description)}<p class="note" style="margin:10px 0 0">Evidence: ${OV.sourceLinks(db, insp.source_ids)}</p></div></article>` : '<div class="empty">No claimed real-world inspiration documented.</div>'));
  }

  /* ---------------- insights ---------------- */
  function insightsPage(db) {
    const indCats = new Set(db.taxonomy.industry_developments_categories);
    const ind = db.updates.filter((u) => indCats.has(u.category)).sort(byDateDesc('publication_date'));
    main.innerHTML = head('Insights', 'The numbers behind the desk.', 'What we track, how active it is, and how solid the evidence is. Every figure is labelled by kind.') +
      `<div class="wrap">
        <div class="stat-legend"><span class="kind kind-observed">Observed</span> counted from our records <span class="kind kind-reported">Reported</span> from outside sources <span class="kind kind-analytical">Analytical</span> from our methodology</div>
        <h2 class="serif" style="font-size:28px;margin:8px 0 14px">At a glance</h2>${OVStats.glance(db)}
        <h2 class="serif" style="font-size:28px;margin:32px 0 14px">Activity</h2>${OVStats.platformActivity(db)}
        <h2 class="serif" style="font-size:28px;margin:32px 0 14px">Industry, research and evidence</h2>${OVStats.homeStats(db)}
        <h2 class="serif" style="font-size:28px;margin:32px 0 14px">Industry developments</h2>
        <ul class="updates">${ind.map((u) => { const c = u.legal_case_id && db.case[u.legal_case_id]; return OV.updateItem(db, u, { extra: c ? `<div class="caveat"><strong>Stage: ${esc(db.taxonomy.legal_stages[c.current_stage])}.</strong> ${esc(c.caveat)}</div>` : '' }); }).join('') || '<li class="empty">None yet.</li>'}</ul>
        <p style="margin-top:28px"><a class="btn" href="compare.html">Compare films side by side →</a></p>
      </div>`;
    OVStats.mountPlatform(db);
  }

  /* ---------------- compare ---------------- */
  function comparePage(db) {
    main.innerHTML = head('Compare films', 'Benchmarks across tracked films.', 'Comparisons use one definition per chart. Reported figures are never mixed across gross and net, or across different periods, without saying so.') +
      `<div class="wrap" style="padding-top:36px">${window.OVStats ? OVStats.compare(db) : ''}</div>`;
  }

  /* ---------------- method ---------------- */
  function methodPage(db) {
    const L = db.taxonomy.verification_labels;
    const corr = db.corrections.slice().sort(byDateDesc('date'));
    const pillars = [['Production and process', 'How films are made, scheduled and changed.'], ['Money and rights', 'Budgets, collections, fees and rights deals, always with confidence labels.'], ['Creative origins', 'Adaptations, inspirations and similarity questions.'], ['Mind and persuasion', 'Emotion, reasoning and persuasion, rated by analysts with evidence.'], ['Society and ideas', 'Ideas, representation and documented public discussion.'], ['People and careers', 'Filmographies, collaborations and careers.']];
    main.innerHTML = head('About 1value Cinema', 'How a claim gets onto this site.', 'Editorial standards, verification labels, the activity score and the correction log. The records behind every page are public JSON files.') +
      `<div class="wrap" style="max-width:920px">
      ${sec('pillars', 'What we research', `<div class="explore">${pillars.map(([t, d]) => `<div class="stat"><strong class="serif" style="font-size:20px">${t}</strong><p class="note" style="margin:6px 0 0;font-size:14px">${d}</p></div>`).join('')}</div>`)}
      ${sec('labels', 'Verification labels', `<div class="table-box"><table><thead><tr><th scope="col">Label</th><th scope="col">Meaning</th></tr></thead><tbody>${Object.keys(L).map((k) => `<tr><td>${OV.vlabel(db, k)}</td><td>${esc(L[k].description)}</td></tr>`).join('')}</tbody></table></div>
        <p class="note">Conflicting claims are never silently deleted. Superseded records stay visible with a link to what replaced them.</p>`)}
      ${sec('dates', 'Dates', '<p>Every update carries two dates: when the source was published, and when the event happened. A report published on 12 December about a postponement announced on 22 November shows both. Approximate publication dates are marked “c.”.</p>')}
      ${sec('activity', 'Activity score', `<p>Trending lists rank documented activity, not popularity. For each development in the window:</p>
        <div class="caveat"><code>weight = label weight × corroboration × recency</code><br><br>
        <strong>Label weight</strong>: official, court record, reported or corrected 1.0 · estimate or disputed 0.8 · unverified 0.5 · superseded 0.25<br>
        <strong>Corroboration</strong>: 1 + 0.5 for each additional independent source, up to +1.0. Articles that copy the same wire report or tracker (marked “via”) count once.<br>
        <strong>Recency</strong>: from 1.0 for today down to 0.5 at the start of the window (no decay for all time).<br>
        <strong>Milestones</strong>: each non-superseded timeline milestone in the window adds 0.5.</div>
        <p>For people, developments that name them count fully; developments on films they are credited on count at half weight. Charts compare distinct developments with the number of articles, so a burst of coverage about one event does not look like many events.</p>`)}
      ${sec('statistics', 'Three kinds of statistics', `<p>Every number on a dashboard carries one of three labels:</p><ul><li><span class="kind kind-observed">Observed</span> counted directly from our records, such as the number of updates or credits.</li><li><span class="kind kind-reported">Reported</span> attributed to outside sources, such as collections, budgets and fees. We do not verify these ourselves.</li><li><span class="kind kind-analytical">Analytical</span> produced by our methodology, such as activity scores, evidence confidence and comparisons.</li></ul><p>Anything we have not documented is shown as “Not documented”, never as zero.</p>`)}
      ${sec('confidence', 'Evidence confidence', `<p>Each claim (an update, timeline event, financial figure, originality record or legal stage) gets one confidence level:</p><ul><li><strong>High</strong>: officially confirmed or a court record, or independently reported by two or more independent sources.</li><li><strong>Medium</strong>: independently reported by one source, or a tracker estimate confirmed by two independent trackers.</li><li><strong>Low</strong>: a single tracker or analyst estimate.</li><li><strong>Insufficient evidence</strong>: unverified, or contradicted by an unresolved discrepancy.</li><li><strong>Superseded</strong>: replaced by a later development; kept on record and not counted as current.</li></ul><p>Sources that copy the same wire report or tracker count as one. Many weak sources never add up to a strong one.</p>`)}
      ${sec('ratings', 'Ratings', `<p>${esc(db.taxonomy.rating_scale.note)} Scores are given by named analysts who watched the whole film, and every score needs at least one timestamped piece of evidence. Several analysts' scores are combined as a median; the range is always shown.</p>
        <p>Confidence: <strong>High</strong> with three or more raters within 1 point · <strong>Medium</strong> with two or more within 2 points · <strong>Provisional</strong> with one rater · <strong>Raters disagree</strong> when scores are more than 2 points apart.</p>
        <div class="table-box"><table><thead><tr><th scope="col">Dimension</th><th scope="col">Question</th><th scope="col">0</th><th scope="col">3</th><th scope="col">5</th></tr></thead><tbody>${Object.values(db.taxonomy.rating_dimensions).map((d) => `<tr><td>${esc(d.label)}</td><td>${esc(d.question)}</td><td>${esc(d.anchors['0'])}</td><td>${esc(d.anchors['3'])}</td><td>${esc(d.anchors['5'])}</td></tr>`).join('')}</tbody></table></div>
        <p>Analysts use the <a href="rate.html">rating tool</a>. Music comparisons use the <a href="music-lab.html">music comparison lab</a>.</p>`)}
      ${sec('money', 'Financial figures', '<p>Every figure records amount, currency, source, date, confidence (official, reported, estimated or unverified) and type (gross, net, budget, rights value, fee or distributor share). Producer-declared figures are labelled official but are not audited accounts. We do not derive profit from gross collections minus a reported budget.</p>')}
      ${sec('originality', 'Originality and interpretation', '<p>Creative records separate licensed adaptations, credited inspiration, traditional sources, common tropes and unexplained similarities. Music analysis considers melody, hooks, rhythm, bass lines, chord progressions, arrangement, instrumentation, lyrics, samples and background score across Indian classical, folk, devotional and international traditions. A shared raga, scale, progression or genre is not proof of copying. Interpretation separates depiction, endorsement, criticism and ambiguity, and never diagnoses characters, filmmakers or audiences.</p>')}
      ${sec('legal', 'Legal matters', `<p>Each case records the exact stage reached:</p><ul>${Object.values(db.taxonomy.legal_stages).map((s) => `<li>${esc(s)}</li>`).join('')}</ul><p>An allegation, FIR or pending case never implies guilt, and an interim order is not a finding.</p>`)}
      ${sec('workflow', 'Editorial workflow', `<ol><li>Discover an article or announcement.</li><li>Extract headline, dates, source and relevant text.</li><li>Match it to film and person records.</li><li>Check whether it is a new development or a repeat report. Repeats become extra sources on the existing update.</li><li>Extract factual claims, including figures.</li><li>Attach the original source.</li><li>Compare with existing records and flag conflicts as discrepancies.</li><li>Assign a verification label.</li><li>Publish after editor review.</li></ol>
        <p>Software assists with extraction, classification, entity matching and duplicate detection. It never declares a disputed allegation, plagiarism claim, financial figure or legal conclusion true; those decisions are made by an editor.</p>`)}
      ${sec('discrepancies', 'All open and resolved discrepancies', discBlock(db, db.discrepancies.map((d) => ({ ...d, topic: `${db.film[d.entity_id] ? db.film[d.entity_id].title : db.person[d.entity_id].name}: ${d.topic}` }))))}
      ${sec('corrections', 'Correction log', `<div class="table-box"><table><thead><tr><th scope="col">Date</th><th scope="col">Record</th><th scope="col">What changed</th></tr></thead><tbody>${corr.map((c) => `<tr><td class="num">${esc(fmtDate(c.date))}</td><td>${esc(c.entity_type)} ${esc(c.entity_id)}</td><td>${esc(c.description)}</td></tr>`).join('')}</tbody></table></div><p class="note">Every change is also kept in the site's public version history.</p>`)}
      ${sec('data', 'Open data', `<p>All records are published as JSON: ${['films', 'people', 'characters', 'awards', 'ratings', 'updates', 'sources', 'timeline_events', 'financial_records', 'discrepancies', 'originality', 'legal_cases', 'corrections'].map((n) => `<a class="link-arrow" style="min-height:auto;padding:2px 0" href="data/${n}.json">${n}</a>`).join(' · ')}</p>`)}
      </div>`;
  }
})();
