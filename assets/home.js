/* Homepage: renders record-driven sections into #records and wires search. */
(function () {
  'use strict';
  const { esc, fmtDate, byDateDesc, byDateAsc, todayISO } = OV;
  const root = document.getElementById('records');
  const year = document.getElementById('year'); if (year) year.textContent = new Date().getFullYear();
  const state = { industry: 'all', shown: 8, trendWin: '30d', peopleWin: '30d' };

  OV.loadAll().then((db) => {
    const today = todayISO();
    renderSpecimen(db);
    root.innerHTML = `
      <section id="glance" class="section" style="padding-bottom:24px"><div class="wrap">
        <p class="eyebrow mono">Cinema at a glance</p>
        <div class="head-row"><h2 class="h2 serif">What the desk is tracking right now.</h2>
          <p>Every count comes straight from the published records. Each film profile has its own statistics dashboard. <a class="link-arrow" href="method.html#statistics">How we label statistics</a></p></div>
        ${window.OVStats ? OVStats.glance(db) + OVStats.platformActivity(db) : ''}
      </div></section>
      <section id="latest" class="section"><div class="wrap">
        <p class="eyebrow mono">Latest cinema updates</p>
        <div class="head-row"><h2 class="h2 serif">What happened, with the source attached.</h2>
          <p>Each development is one record linked to its films, people and original articles. Publication and event dates are kept separate.</p></div>
        <div class="chips" role="group" aria-label="Filter by industry" id="indChips"></div>
        <ul class="updates" id="latestList"></ul>
        <div class="more" style="display:flex;flex-wrap:wrap;gap:12px"><button class="btn" id="loadMore" type="button">Load more</button><a class="btn" href="updates.html">All updates and filters →</a></div>
      </div></section>

      <section id="recent" class="section band"><div class="wrap">
        <p class="eyebrow mono">Recently updated films</p>
        <div class="head-row"><h2 class="h2 serif">Films with new information on record.</h2><a class="link-arrow" href="films.html">All films →</a></div>
        <div class="grid" id="recentGrid"></div>
      </div></section>

      <section id="trending" class="section"><div class="wrap">
        <p class="eyebrow mono">Trending films</p>
        <div class="head-row"><h2 class="h2 serif">Ranked by documented activity.</h2>
          <p>Scores count distinct developments, independent sources and milestones. They measure how much is happening on record, not audience popularity. <a class="link-arrow" href="method.html#activity">How the score works</a></p></div>
        <div class="chips" role="group" aria-label="Time window" id="trendChips"></div>
        <div id="trendList"></div>
      </div></section>

      <section id="upcoming" class="section band"><div class="wrap">
        <p class="eyebrow mono">Upcoming releases</p>
        <div class="head-row"><h2 class="h2 serif">Confirmed dates, expected dates and changes.</h2>
          <p>An unconfirmed date is never shown as confirmed. Vacated dates stay on the record.</p></div>
        <div id="upcomingBox"></div>
      </div></section>

      <section id="trending-people" class="section"><div class="wrap">
        <p class="eyebrow mono">Trending people</p>
        <div class="head-row"><h2 class="h2 serif">People in documented developments.</h2>
          <p>Direct mentions count fully; developments on films they are credited on count at half weight. This is not a measure of fame or success.</p></div>
        <div class="chips" role="group" aria-label="Time window" id="peopleChips"></div>
        <div class="grid" id="peopleGrid"></div>
      </div></section>

      <section id="stats" class="section"><div class="wrap">
        <p class="eyebrow mono">Industry, research and evidence statistics</p>
        <div class="head-row"><h2 class="h2 serif">How much is documented, and how solid it is.</h2>
          <p>Observed counts come straight from records; confidence levels are our analysis. <a class="link-arrow" href="compare.html">Compare films</a></p></div>
        ${window.OVStats ? OVStats.homeStats(db) : ''}
      </div></section>

      <section id="industry" class="section band"><div class="wrap">
        <p class="eyebrow mono">Cinema industry developments</p>
        <div class="head-row"><h2 class="h2 serif">Rights, courts and the business around films.</h2>
          <p>Legal records name the exact stage reached. An allegation or interim order is never presented as a finding.</p></div>
        <ul class="updates" id="industryList"></ul>
      </div></section>`;

    // A. Latest updates with industry filters and load-more
    const inds = Object.entries(db.taxonomy.industries);
    const chips = document.getElementById('indChips');
    chips.innerHTML = [['all', 'All']].concat(inds).map(([k, v]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === 'all'}">${esc(v.replace(' cinema', ''))}</button>`).join('');
    const sorted = db.updates.slice().sort((a, b) => byDateDesc('publication_date')(a, b) || byDateDesc('event_date')(a, b));
    const list = document.getElementById('latestList'), more = document.getElementById('loadMore');
    function drawLatest() {
      const rows = sorted.filter((u) => state.industry === 'all' || u.industries.includes(state.industry));
      list.innerHTML = rows.length ? rows.slice(0, state.shown).map((u) => OV.updateItem(db, u)).join('')
        : `<li class="empty">No updates on record yet for ${esc(db.taxonomy.industries[state.industry])}.</li>`;
      more.hidden = rows.length <= state.shown;
    }
    chips.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      state.industry = b.dataset.k; state.shown = 8;
      chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
      drawLatest();
    });
    more.addEventListener('click', () => { state.shown += 8; drawLatest(); });
    drawLatest();

    // B. Recently updated films
    const recent = db.films.filter((f) => db.lastUpdated[f.film_id]).sort((a, b) => (db.lastUpdated[b.film_id] || '').localeCompare(db.lastUpdated[a.film_id] || '')).slice(0, 6);
    document.getElementById('recentGrid').innerHTML = recent.map((f) => OV.filmCard(db, f)).join('');

    // C. Trending films
    const winLabels = { '7d': '7 days', '30d': '30 days', '1y': '1 year', 'all': 'All time' };
    function windowChips(el, key, onPick) {
      el.innerHTML = Object.entries(winLabels).map(([k, v]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === state[key]}">${v}</button>`).join('');
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        state[key] = b.dataset.k; el.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); onPick();
      });
    }
    function drawTrending() {
      const rows = db.films.map((f) => ({ f, a: OV.filmActivity(db, f.film_id, state.trendWin, today) }))
        .filter((r) => r.a.score > 0).sort((x, y) => y.a.score - x.a.score).slice(0, 6);
      const top = rows.length ? rows[0].a.score : 1;
      document.getElementById('trendList').innerHTML = rows.length ? `<div class="grid">${rows.map((r, i) =>
        OV.filmCard(db, r.f, `<div style="display:flex;align-items:center;gap:14px"><span class="rank">${i + 1}</span><div style="flex:1"><div class="bar"><i style="width:${Math.round(100 * r.a.score / top)}%"></i></div>
          <div class="score" style="margin-top:6px">Score ${r.a.score.toFixed(1)} · ${r.a.events} development${r.a.events === 1 ? '' : 's'} · ${r.a.sources} source${r.a.sources === 1 ? '' : 's'}${r.a.milestones ? ` · ${r.a.milestones} milestone${r.a.milestones === 1 ? '' : 's'}` : ''}</div></div></div>`, true)).join('')}</div>`
        : `<div class="empty">No documented developments in the last ${winLabels[state.trendWin]}. Try a longer window.</div>`;
    }
    windowChips(document.getElementById('trendChips'), 'trendWin', drawTrending); drawTrending();

    // D. Upcoming releases
    const upcoming = db.films.filter((f) => f.release_date && f.release_date >= today && f.release_status !== 'released').sort(byDateAsc('release_date'));
    const tba = db.films.filter((f) => f.release_date_status === 'tba');
    const changes = db.timeline_events.filter((e) => e.event_type === 'release' && e.verification_status === 'superseded').sort(byDateDesc('event_date'));
    const statusText = { confirmed: 'Confirmed', expected: 'Expected, not confirmed' };
    document.getElementById('upcomingBox').innerHTML = `
      <div class="table-box"><table><thead><tr><th scope="col">Date</th><th scope="col">Film</th><th scope="col">Industry</th><th scope="col">Release</th><th scope="col">Date status</th></tr></thead><tbody>
      ${upcoming.map((f) => `<tr><td class="num">${esc(fmtDate(f.release_date))}</td><td><a href="${OV.filmHref(f.film_id)}">${esc(f.title)}</a></td><td>${esc(db.taxonomy.industries[f.industry])}</td><td>${esc(f.release_type)}</td>
        <td>${f.release_date_status === 'confirmed' ? OV.vlabel(db, 'official').replace('Officially confirmed', 'Confirmed') : `<span class="vlabel v-unverified">${esc(statusText[f.release_date_status] || f.release_date_status)}</span>`}</td></tr>`).join('')}
      </tbody></table></div>
      ${tba.length ? `<h3 class="mono" style="margin:32px 0 12px;color:var(--dim)">Postponed, no new date</h3><ul class="updates">${tba.map((f) => {
        const last = (db.filmUpdates[f.film_id] || []).slice().sort(byDateDesc('publication_date'))[0];
        return `<li class="update"><div class="when"><strong>Date TBA</strong></div><div><h3><a href="${OV.filmHref(f.film_id)}">${esc(f.title)}</a></h3>${last ? `<p>${esc(last.headline)}</p><div class="meta">${OV.vlabel(db, last.verification_status)}<span>Source: ${OV.sourceLinks(db, last.source_ids)}</span></div>` : ''}</div></li>`;
      }).join('')}</ul>` : ''}
      ${changes.length ? `<h3 class="mono" style="margin:32px 0 12px;color:var(--dim)">Vacated release dates</h3><ul class="updates">${changes.map((e) =>
        `<li class="update is-superseded"><div class="when"><strong>${esc(fmtDate(e.event_date))}</strong>Former date</div><div><h3><a href="${OV.filmHref(e.film_id)}">${esc(db.film[e.film_id].title)}</a></h3><p>${esc(e.description)} Now: ${esc(OV.releaseText(db.film[e.film_id]).date)}.</p><div class="meta">${OV.vlabel(db, 'superseded')}<span>Source: ${OV.sourceLinks(db, e.source_ids)}</span></div></div></li>`).join('')}</ul>` : ''}`;

    // E. Trending people
    function drawPeople() {
      const rows = db.people.map((p) => ({ p, a: OV.personActivity(db, p.person_id, state.peopleWin, today) }))
        .filter((r) => r.a.score > 0).sort((x, y) => y.a.score - x.a.score).slice(0, 8);
      document.getElementById('peopleGrid').innerHTML = rows.length ? rows.map((r) => {
        const credits = (db.personCredits[r.p.person_id] || []).map((c) => db.film[c.film_id].title);
        return `<a class="card" href="${OV.personHref(r.p.person_id)}"><div class="person-row">${OV.avatar(db, r.p, 56)}<div><div class="sub mono" style="font-size:11px">${esc(r.p.professions.join(' · '))}</div>
          <h3>${esc(r.p.name)}</h3></div></div><p>${esc(credits.join(', ') || 'No credits recorded')}</p>
          <div class="foot"><span>Score ${r.a.score.toFixed(1)}</span><span>${r.a.direct} direct · ${r.a.events} total</span></div></a>`;
      }).join('') : `<div class="empty">No documented developments for people in this window.</div>`;
    }
    windowChips(document.getElementById('peopleChips'), 'peopleWin', drawPeople); drawPeople();

    // F. Industry developments
    const indCats = new Set(db.taxonomy.industry_developments_categories);
    const ind = db.updates.filter((u) => indCats.has(u.category)).sort(byDateDesc('publication_date'));
    document.getElementById('industryList').innerHTML = ind.length ? ind.map((u) => {
      const c = u.legal_case_id && db.case[u.legal_case_id];
      return OV.updateItem(db, u, { extra: c ? `<div class="caveat"><strong>Stage: ${esc(db.taxonomy.legal_stages[c.current_stage])}.</strong> ${esc(c.caveat)}</div>` : '' });
    }).join('') : '<li class="empty">No industry developments on record yet.</li>';

    if (window.OVStats) OVStats.mountPlatform(db);
    wireSearch(db);
  }).catch((e) => { OV.fail(root, e); wireSearch(null); });

  function renderSpecimen(db) {
    const d = db.discrepancies.find((x) => x.resolution_status === 'unresolved' && /budget|gross|collection/i.test(x.topic));
    if (!d) return;
    const f = db.film[d.entity_id];
    const set = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
    const a = document.getElementById('spec-film'); if (a && f) { a.textContent = f.title; a.href = OV.filmHref(f.film_id); }
    set('spec-claim', `${esc(d.topic)}: ${esc(d.claim_a)} <span style="color:#8C93A0">or</span> ${esc(d.claim_b)}`);
    set('spec-sources', [...d.source_a, ...d.source_b].map((id) => esc(db.source[id].publisher)).join(' · '));
    set('spec-disc', 'Unresolved: both claims kept');
  }

  function wireSearch(db) {
    const form = document.getElementById('searchForm'), input = document.getElementById('q');
    const out = document.getElementById('searchResults');
    const tiles = [].slice.call(document.querySelectorAll('#pillars .tile')), empty = document.getElementById('empty');
    function run(scroll) {
      const q = input.value.trim().toLowerCase(); let shown = 0;
      tiles.forEach((t) => { const m = !q || t.textContent.toLowerCase().includes(q); t.classList.toggle('hidden', !m); if (m) shown++; });
      if (empty) empty.style.display = shown ? 'none' : 'block';
      if (!db || !q) { out.classList.remove('open'); out.innerHTML = ''; if (scroll && q) document.getElementById('research').scrollIntoView({ behavior: 'smooth' }); return; }
      const hit = (s) => String(s || '').toLowerCase().includes(q);
      const films = db.films.filter((f) => hit(f.title) || f.alternative_titles.some(hit) || hit(f.language)).map((f) => [OV.filmHref(f.film_id), f.title, 'Film']);
      const people = db.people.filter((p) => hit(p.name)).map((p) => [OV.personHref(p.person_id), p.name, p.professions.join(', ')]);
      const ups = db.updates.filter((u) => hit(u.headline) || hit(u.summary)).slice(0, 5).map((u) => [OV.filmHref(u.film_ids[0]) + '#updates', u.headline, 'Update']);
      const rows = films.concat(people, ups).slice(0, 10);
      out.innerHTML = rows.length ? `<ul>${rows.map(([h, t, k]) => `<li><a href="${h}"><span>${esc(t)}</span><span class="mono note" style="font-size:11px">${esc(k)}</span></a></li>`).join('')}</ul>`
        : `<p class="note">No films, people or updates match. ${shown ? 'Matching research areas are highlighted below.' : ''}</p>`;
      out.classList.add('open');
      if (scroll && !rows.length && shown) document.getElementById('research').scrollIntoView({ behavior: 'smooth' });
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); run(true); });
    input.addEventListener('input', () => run(false));
  }
})();
