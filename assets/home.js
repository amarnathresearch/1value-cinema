/* Homepage: short and simple. Detailed statistics live on insights.html. */
(function () {
  'use strict';
  const { esc, fmtDate, byDateDesc, byDateAsc, todayISO } = OV;
  OV.chrome('index.html');
  const root = document.getElementById('home');
  const state = { industry: 'all', shown: 5, win: '30d' };

  OV.loadAll().then((db) => {
    const today = todayISO();
    const upcoming = db.films.filter((f) => f.release_date && f.release_date >= today && f.release_status !== 'released').sort(byDateAsc('release_date'));
    const stat = (v, label, href) => `<a class="stat" href="${href}" style="color:inherit;text-decoration:none"><div class="stat-v">${v}</div><div class="stat-n" style="font-size:14px;color:var(--muted)">${label}</div></a>`;
    root.innerHTML = `
      <section class="wrap" aria-label="At a glance"><div class="stat-grid">
        ${stat(db.films.length, 'films tracked', 'films.html')}${stat(db.people.length, 'people', 'people.html')}
        ${stat(db.updates.length, 'sourced updates', 'updates.html')}${stat(db.sources.length, 'sources cited', 'method.html#data')}
      </div><p class="note" style="margin:0"><a href="insights.html">See all statistics in Insights →</a></p></section>

      <section id="latest" class="section"><div class="wrap">
        <div class="head-row"><div><p class="eyebrow mono">Latest updates</p><h2 class="h2">What's new, with sources</h2></div><a class="link-arrow" href="updates.html">All updates →</a></div>
        <div class="chips" role="group" aria-label="Filter by industry" id="indChips"></div>
        <ul class="updates" id="latestList"></ul>
        <div class="more"><button class="btn" id="loadMore" type="button">Show more</button></div>
      </div></section>

      <section id="upcoming" class="section band"><div class="wrap">
        <div class="head-row"><div><p class="eyebrow mono">Coming soon</p><h2 class="h2">Upcoming releases</h2></div><p>Confirmed dates only. Unconfirmed dates are always labelled.</p></div>
        <div class="grid">${upcoming.slice(0, 6).map((f) => `<a class="card" href="${OV.filmHref(f.film_id)}">
          <div class="sub mono">${esc(fmtDate(f.release_date))}</div><h3>${esc(f.title)}</h3>
          <div class="sub">${esc(db.taxonomy.industries[f.industry])} · ${esc(OV.castNames(db, f, 2).join(', '))}</div>
          <div style="margin-top:auto">${f.release_date_status === 'confirmed' ? '<span class="vlabel v-official">Date confirmed</span>' : '<span class="vlabel v-unverified">Expected, not confirmed</span>'}</div></a>`).join('') || '<div class="empty">No upcoming releases on record.</div>'}</div>
      </div></section>

      <section id="trending" class="section"><div class="wrap">
        <div class="head-row"><div><p class="eyebrow mono">Trending</p><h2 class="h2">Most active films</h2></div><p>Ranked by documented developments, not popularity. <a href="method.html#activity">How it works</a></p></div>
        <div class="chips" role="group" aria-label="Time window" id="winChips">${[['7d', 'This week'], ['30d', 'This month'], ['1y', 'This year']].map(([k, v]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === state.win}">${v}</button>`).join('')}</div>
        <div class="grid" id="trendGrid"></div>
      </div></section>

      <section class="section band"><div class="wrap">
        <div class="head-row"><div><p class="eyebrow mono">Explore</p><h2 class="h2">Find your way around</h2></div></div>
        <div class="explore">
          <a href="films.html"><strong>Films</strong><span>Profiles with timelines, money, music and disputes</span></a>
          <a href="people.html"><strong>People</strong><span>Actors, directors and crew, with careers and collaborators</span></a>
          <a href="characters.html"><strong>Characters</strong><span>Who played whom, and where characters come from</span></a>
          <a href="compare.html"><strong>Compare films</strong><span>Side-by-side figures, using like-for-like definitions</span></a>
          <a href="insights.html"><strong>Insights</strong><span>Activity, research and evidence statistics</span></a>
          <a href="rate.html"><strong>Rate a film</strong><span>For analysts: score a film with evidence</span></a>
        </div>
      </div></section>

      <section class="section"><div class="wrap">
        <div class="head-row"><div><p class="eyebrow mono">How we work</p><h2 class="h2">Evidence first</h2></div><a class="link-arrow" href="method.html">Our standards →</a></div>
        <div class="principles">
          <div><h3>Every claim is sourced</h3><p>Each update links to the original article or announcement, with its date.</p></div>
          <div><h3>Estimates are labelled</h3><p>Official, reported, estimated and unverified figures are always marked, never mixed.</p></div>
          <div><h3>Conflicts stay visible</h3><p>When sources disagree, we show both claims side by side, and correct in public.</p></div>
        </div>
      </div></section>`;

    // latest updates
    const chips = document.getElementById('indChips');
    chips.innerHTML = [['all', 'All']].concat(Object.entries(db.taxonomy.industries)).map(([k, v]) => `<button type="button" class="chip" data-k="${k}" aria-pressed="${k === 'all'}">${esc(v.replace(' cinema', ''))}</button>`).join('');
    const sorted = db.updates.slice().sort((a, b) => byDateDesc('publication_date')(a, b) || byDateDesc('event_date')(a, b));
    const list = document.getElementById('latestList'), more = document.getElementById('loadMore');
    function drawLatest() {
      const rows = sorted.filter((u) => state.industry === 'all' || u.industries.includes(state.industry));
      list.innerHTML = rows.length ? rows.slice(0, state.shown).map((u) => OV.updateItem(db, u)).join('') : `<li class="empty">No updates yet for ${esc(db.taxonomy.industries[state.industry])}.</li>`;
      more.hidden = rows.length <= state.shown;
    }
    chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.industry = b.dataset.k; state.shown = 5; chips.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); drawLatest(); });
    more.addEventListener('click', () => { state.shown += 5; drawLatest(); });
    drawLatest();

    // trending
    function drawTrend() {
      const rows = db.films.map((f) => ({ f, a: OV.filmActivity(db, f.film_id, state.win, today) })).filter((r) => r.a.score > 0).sort((x, y) => y.a.score - x.a.score).slice(0, 4);
      document.getElementById('trendGrid').innerHTML = rows.length ? rows.map((r, i) => OV.filmCard(db, r.f,
        `<div style="display:flex;align-items:center;gap:12px"><span class="rank">${i + 1}</span><span class="score">${r.a.events} development${r.a.events === 1 ? '' : 's'} · ${r.a.sources} source${r.a.sources === 1 ? '' : 's'}</span></div>`, true)).join('')
        : '<div class="empty">Nothing documented in this period yet. Try a longer window.</div>';
    }
    const wc = document.getElementById('winChips');
    wc.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; state.win = b.dataset.k; wc.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); drawTrend(); });
    drawTrend();
    wireSearch(db);
  }).catch((e) => { OV.fail(root, e); });

  function wireSearch(db) {
    const form = document.getElementById('searchForm'), input = document.getElementById('q'), out = document.getElementById('searchResults');
    function run() {
      const q = input.value.trim().toLowerCase();
      if (!q) { out.classList.remove('open'); out.innerHTML = ''; return; }
      const hit = (s) => String(s || '').toLowerCase().includes(q);
      const rows = db.films.filter((f) => hit(f.title) || f.alternative_titles.some(hit) || hit(f.language)).map((f) => [OV.filmHref(f.film_id), f.title, 'Film'])
        .concat(db.people.filter((p) => hit(p.name)).map((p) => [OV.personHref(p.person_id), p.name, p.professions[0]]))
        .concat(db.characters.filter((c) => hit(c.name)).map((c) => [OV.charHref(c.character_id), c.name, 'Character']))
        .concat(db.updates.filter((u) => hit(u.headline)).slice(0, 4).map((u) => [OV.filmHref(u.film_ids[0]) + '#timeline', u.headline, 'Update'])).slice(0, 10);
      out.innerHTML = rows.length ? `<ul>${rows.map(([h, t, k]) => `<li><a href="${h}"><span>${esc(t)}</span><span class="note">${esc(k)}</span></a></li>`).join('')}</ul>` : '<p class="note">No matches. Try a film title or a name.</p>';
      out.classList.add('open');
    }
    form.addEventListener('submit', (e) => { e.preventDefault(); run(); const first = out.querySelector('a'); if (first) first.focus(); });
    input.addEventListener('input', run);
  }
})();
