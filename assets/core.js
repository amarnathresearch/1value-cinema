/* 1value Cinema — data layer, scoring and shared renderers.
   All records live in /data/*.json. Pages never hardcode films or news. */
(function (global) {
  'use strict';

  const FILES = ['taxonomy', 'films', 'people', 'companies', 'sources', 'updates', 'timeline_events',
    'financial_records', 'discrepancies', 'originality', 'legal_cases', 'corrections', 'characters', 'awards', 'ratings'];

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const byDateDesc = (k) => (a, b) => (b[k] || '').localeCompare(a[k] || '');
  const byDateAsc = (k) => (a, b) => (a[k] || '').localeCompare(b[k] || '');
  const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function fmtDate(iso, precision) {
    if (!iso) return precision === 'unknown' ? 'Date not stated' : 'TBA';
    const [y, m, d] = iso.split('-').map(Number);
    const s = `${d} ${MONTHS[m - 1]} ${y}`;
    return precision === 'approx' ? `c. ${s}` : s;
  }

  async function loadAll(base) {
    base = base || 'data/';
    const parts = await Promise.all(FILES.map((f) => fetch(`${base}${f}.json`, { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${f}.json (${r.status})`);
      return r.json();
    })));
    const db = {};
    FILES.forEach((f, i) => { db[f] = parts[i]; });
    return index(db);
  }

  function index(db) {
    const map = (arr, k) => Object.fromEntries(arr.map((x) => [x[k], x]));
    db.film = map(db.films, 'film_id');
    db.person = map(db.people, 'person_id');
    db.company = map(db.companies, 'company_id');
    db.source = map(db.sources, 'source_id');
    db.update = map(db.updates, 'update_id');
    db.case = map(db.legal_cases, 'case_id');

    // Each update is stored once and fanned out to every film and person it touches.
    db.filmUpdates = {}; db.personUpdates = {};
    db.updates.forEach((u) => {
      u.industries = [...new Set(u.film_ids.map((id) => db.film[id] && db.film[id].industry).filter(Boolean))];
      u.film_ids.forEach((id) => (db.filmUpdates[id] = db.filmUpdates[id] || []).push(u));
      u.person_ids.forEach((id) => (db.personUpdates[id] = db.personUpdates[id] || []).push(u));
    });
    const group = (arr, k) => arr.reduce((acc, x) => ((acc[x[k]] = acc[x[k]] || []).push(x), acc), {});
    db.filmEvents = group(db.timeline_events, 'film_id');
    db.filmFinance = group(db.financial_records, 'film_id');
    db.filmOrig = group(db.originality, 'film_id');
    db.entityDisc = group(db.discrepancies, 'entity_id');
    db.filmCases = {}; db.personCases = {};
    db.legal_cases.forEach((c) => {
      c.film_ids.forEach((id) => (db.filmCases[id] = db.filmCases[id] || []).push(c));
      c.person_ids.forEach((id) => (db.personCases[id] = db.personCases[id] || []).push(c));
    });
    // Filmography derived from credits, never typed twice.
    db.personCredits = {};
    db.films.forEach((f) => (f.credits || []).forEach((c) => {
      const list = (db.personCredits[c.person_id] = db.personCredits[c.person_id] || []);
      const ex = list.find((x) => x.film_id === f.film_id);
      if (ex) ex.roles.push(c.role); else list.push({ film_id: f.film_id, roles: [c.role] });
    }));
    // Characters and awards
    db.character = map(db.characters, 'character_id');
    db.filmChars = {}; db.personChars = {};
    db.characters.forEach((ch) => ch.portrayals.forEach((pt) => {
      (db.filmChars[pt.film_id] = db.filmChars[pt.film_id] || []).push({ ch, pt });
      if (pt.person_id) (db.personChars[pt.person_id] = db.personChars[pt.person_id] || []).push({ ch, pt });
    }));
    db.filmAwards = group(db.awards, 'film_id');
    db.filmRatings = group(db.ratings, 'film_id');
    db.personAwards = {};
    db.awards.forEach((a) => a.person_ids.forEach((id) => (db.personAwards[id] = db.personAwards[id] || []).push(a)));
    // Collaboration network: people who share a film credit
    db.collaborators = {};
    db.films.forEach((f) => {
      const ids = [...new Set((f.credits || []).map((c) => c.person_id))];
      ids.forEach((a) => ids.forEach((b) => {
        if (a === b) return;
        const m = (db.collaborators[a] = db.collaborators[a] || {});
        (m[b] = m[b] || []).includes(f.film_id) || m[b].push(f.film_id);
      }));
    });
    db.lastUpdated = {};
    db.films.forEach((f) => {
      // "Last updated" = newest publication date among the film's developments.
      const dates = (db.filmUpdates[f.film_id] || []).map((u) => u.publication_date);
      db.lastUpdated[f.film_id] = dates.sort().pop() || null;
    });
    return db;
  }

  /* ---------- independence and scoring ---------- */
  // Sources that copy the same wire report or tracker count once.
  function independentOrigins(db, sourceIds) {
    return new Set(sourceIds.map((id) => { const s = db.source[id]; return s ? (s.derived_from || s.publisher) : id; }));
  }
  const STATUS_WEIGHT = { official: 1, court: 1, reported: 1, corrected: 1, estimate: 0.8, disputed: 0.8, unverified: 0.5, superseded: 0.25 };
  const WINDOWS = { '7d': 7, '30d': 30, '1y': 365, '5y': 1825, 'all': null };

  function updateWeight(db, u, windowDays, today) {
    const indep = independentOrigins(db, u.source_ids).size;
    const corroboration = 1 + 0.5 * Math.min(Math.max(indep - 1, 0), 2);
    const age = daysBetween(u.event_date, today);
    const recency = windowDays ? 0.5 + 0.5 * Math.max(0, 1 - age / windowDays) : 1;
    return (STATUS_WEIGHT[u.verification_status] ?? 0.5) * corroboration * recency;
  }
  function inWindow(date, windowDays, today) {
    if (!date || date > today) return false;
    return windowDays == null || daysBetween(date, today) <= windowDays;
  }
  function filmActivity(db, filmId, windowKey, today) {
    today = today || todayISO();
    const w = WINDOWS[windowKey];
    const ups = (db.filmUpdates[filmId] || []).filter((u) => inWindow(u.event_date, w, today));
    const sourceSet = new Set(ups.flatMap((u) => u.source_ids));
    const milestones = (db.filmEvents[filmId] || []).filter((e) => e.verification_status !== 'superseded' && inWindow(e.event_date, w, today));
    const score = ups.reduce((s, u) => s + updateWeight(db, u, w, today), 0) + 0.5 * milestones.length;
    return { score, events: ups.length, sources: sourceSet.size, milestones: milestones.length };
  }
  function personActivity(db, personId, windowKey, today) {
    today = today || todayISO();
    const w = WINDOWS[windowKey];
    const direct = (db.personUpdates[personId] || []).filter((u) => inWindow(u.event_date, w, today));
    const directIds = new Set(direct.map((u) => u.update_id));
    const viaFilms = (db.personCredits[personId] || []).flatMap((c) => db.filmUpdates[c.film_id] || [])
      .filter((u) => !directIds.has(u.update_id) && inWindow(u.event_date, w, today));
    const uniqueVia = [...new Map(viaFilms.map((u) => [u.update_id, u])).values()];
    const score = direct.reduce((s, u) => s + updateWeight(db, u, w, today), 0)
      + 0.5 * uniqueVia.reduce((s, u) => s + updateWeight(db, u, w, today), 0);
    return { score, events: direct.length + uniqueVia.length, direct: direct.length };
  }

  /* ---------- small renderers ---------- */
  const filmHref = (id) => `film.html?id=${encodeURIComponent(id)}`;
  const personHref = (id) => `person.html?id=${encodeURIComponent(id)}`;
  const charHref = (id) => `character.html?id=${encodeURIComponent(id)}`;

  function vlabel(db, key) {
    const l = db.taxonomy.verification_labels[key] || { label: key, description: '' };
    return `<span class="vlabel v-${esc(key)}" title="${esc(l.description)}">${esc(l.label)}</span>`;
  }
  function sourceLinks(db, ids) {
    return ids.map((id) => {
      const s = db.source[id]; if (!s) return '';
      const via = s.derived_from ? ` <span class="note">(via ${esc(s.derived_from)})</span>` : '';
      return `<a href="${esc(s.original_url)}" target="_blank" rel="noopener noreferrer">${esc(s.publisher)}</a>${via}`;
    }).join(', ');
  }
  function filmLinks(db, ids) {
    return ids.map((id) => db.film[id] ? `<a href="${filmHref(id)}">${esc(db.film[id].title)}</a>` : '').join(', ');
  }
  function personLinks(db, ids, max) {
    const list = ids.slice(0, max || ids.length).map((id) => db.person[id] ? `<a href="${personHref(id)}">${esc(db.person[id].name)}</a>` : '');
    return list.join(', ') + (max && ids.length > max ? ` +${ids.length - max}` : '');
  }

  function updateItem(db, u, opts) {
    opts = opts || {};
    const pubPrec = (db.source[u.source_ids[0]] || {}).date_precision;
    const eventDiffers = u.event_date !== u.publication_date;
    const cat = db.taxonomy.categories[u.category] || u.category;
    const superseded = u.verification_status === 'superseded' && u.superseded_by && db.update[u.superseded_by]
      ? `<span>Superseded by: ${esc(db.update[u.superseded_by].headline)}</span>` : '';
    return `<li class="update${u.verification_status === 'superseded' ? ' is-superseded' : ''}">
      <div class="when"><strong>${esc(fmtDate(u.publication_date, pubPrec))}</strong>Published${eventDiffers ? `<br>Event: ${esc(fmtDate(u.event_date))}` : ''}</div>
      <div>
        <h3>${esc(u.headline)}</h3>
        <p>${esc(u.summary)}</p>
        <div class="meta">
          ${vlabel(db, u.verification_status)}
          <span class="mono" style="font-size:11px">${esc(cat)}</span>
          ${opts.hideFilms ? '' : `<span>Film: ${filmLinks(db, u.film_ids)}</span>`}
          ${u.person_ids.length && !opts.hidePeople ? `<span>People: ${personLinks(db, u.person_ids, 3)}</span>` : ''}
          <span>Source: ${sourceLinks(db, u.source_ids)}</span>
          ${u.note ? `<span>${esc(u.note)}</span>` : ''}
          ${superseded}
          <span class="rec-updated">Record updated ${esc(fmtDate(u.updated_at))}</span>
        </div>${opts.extra || ''}
      </div>
    </li>`;
  }

  function directorNames(db, f) {
    return (f.credits || []).filter((c) => /^Director/.test(c.role)).map((c) => db.person[c.person_id] && db.person[c.person_id].name).filter(Boolean);
  }
  function castNames(db, f, n) {
    const ids = [...new Set((f.credits || []).filter((c) => c.role === 'Actor').map((c) => c.person_id))];
    return ids.map((id) => db.person[id].name).concat(f.other_cast_names || []).slice(0, n || 3);
  }
  function releaseText(f) {
    const d = f.release_date ? fmtDate(f.release_date) : 'Date not announced';
    const map = { confirmed: 'Confirmed', expected: 'Expected (unconfirmed)', tba: 'To be announced', released: 'Released' };
    return { date: d, status: map[f.release_date_status] || f.release_date_status };
  }

  function filmCard(db, f, extra, compact) {
    const ups = (db.filmUpdates[f.film_id] || []).slice().sort(byDateDesc('publication_date'));
    const latest = ups[0];
    const rel = releaseText(f);
    return `<a class="card" href="${filmHref(f.film_id)}">
      ${compact ? '' : (f.image ? imageFigure(db, f.image, 'poster-img', false) : '<div class="poster" aria-hidden="true"><span class="mono" style="font-size:10px">No licensed image yet</span></div>')}
      <div class="sub mono" style="font-size:11px">${esc(db.taxonomy.industries[f.industry])} · ${esc(f.language)}</div>
      <h3>${esc(f.title)}</h3>
      <div class="sub">Dir. ${esc(directorNames(db, f).join(', ') || 'not recorded')} · ${esc(castNames(db, f).join(', ') || 'Cast not recorded')}</div>
      <div class="sub">${esc(rel.status)}: ${esc(rel.date)}</div>
      ${latest && !compact ? `<p>${esc(latest.headline)}</p>` : ''}
      ${extra || ''}
      <div class="foot"><span>Last updated</span><span>${esc(fmtDate(db.lastUpdated[f.film_id]))}</span></div>
    </a>`;
  }


  /* ---------- licensed images ---------- */
  function licenceName(db, key) { return (db.taxonomy.image_licenses || {})[key] || key; }
  function credit(db, img, linked) {
    const lic = licenceName(db, img.license);
    const src = linked && img.source_url ? `<a href="${esc(img.source_url)}" target="_blank" rel="noopener noreferrer">source</a>` : '';
    return `${esc(img.credit)} · ${esc(lic)}${src ? ' · ' + src : ''}`;
  }
  function imageFigure(db, img, cls, linked) {
    if (!img) return '';
    return `<figure class="media ${cls || ''}"><img src="${esc(img.file)}" alt="${esc(img.alt)}" loading="lazy" decoding="async"><figcaption>${credit(db, img, linked)}</figcaption></figure>`;
  }
  function initials(name) { return name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); }
  function avatar(db, p, size) {
    size = size || 56;
    return p.image
      ? `<img class="avatar" src="${esc(p.image.file)}" alt="${esc(p.image.alt)}" width="${size}" height="${size}" loading="lazy" style="width:${size}px;height:${size}px">`
      : `<span class="avatar avatar-empty" aria-hidden="true" style="width:${size}px;height:${size}px;font-size:${Math.round(size / 2.6)}px">${esc(initials(p.name))}</span>`;
  }

  /* ---------- chart: distinct events vs source articles ---------- */
  function activityChart(db, updates, windowKey, today) {
    today = today || todayISO();
    const w = WINDOWS[windowKey];
    const ups = updates.filter((u) => inWindow(u.event_date, w, today));
    if (!ups.length) return `<div class="empty">No documented developments in this period.</div>`;
    const span = w || Math.max(30, daysBetween(ups.map((u) => u.event_date).sort()[0], today) + 1);
    const byWeek = span <= 90;
    const keyOf = (iso) => {
      if (!byWeek) return iso.slice(0, 7);
      const d = new Date(iso + 'T00:00:00Z'); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day);
      return d.toISOString().slice(0, 10);
    };
    const buckets = [];
    const start = new Date(Date.parse(today) - span * 86400000);
    for (let d = new Date(start); d <= new Date(today); d.setUTCDate(d.getUTCDate() + (byWeek ? 7 : 28))) {
      const k = keyOf(d.toISOString().slice(0, 10)); if (!buckets.includes(k)) buckets.push(k);
    }
    const lastK = keyOf(today); if (!buckets.includes(lastK)) buckets.push(lastK);
    const ev = Object.fromEntries(buckets.map((k) => [k, 0])), src = Object.fromEntries(buckets.map((k) => [k, 0]));
    ups.forEach((u) => { const k = keyOf(u.event_date); if (k in ev) { ev[k] += 1; src[k] += u.source_ids.length; } });
    const W = 720, H = 220, P = { l: 28, r: 8, t: 12, b: 30 };
    const max = Math.max(1, ...Object.values(src));
    const bw = (W - P.l - P.r) / buckets.length;
    const y = (v) => P.t + (H - P.t - P.b) * (1 - v / max);
    let bars = '';
    buckets.forEach((k, i) => {
      const x = P.l + i * bw;
      const half = Math.max(2, bw / 2 - 3);
      bars += `<rect x="${x + 2}" y="${y(ev[k])}" width="${half}" height="${H - P.b - y(ev[k])}" fill="#D97706"><title>${k}: ${ev[k]} event(s)</title></rect>`;
      bars += `<rect x="${x + 2 + half + 1}" y="${y(src[k])}" width="${half}" height="${H - P.b - y(src[k])}" fill="#A8AFB8"><title>${k}: ${src[k]} source article(s)</title></rect>`;
      const every = Math.ceil(buckets.length / 8);
      if (i % every === 0) {
        const lab = byWeek ? fmtDate(k).replace(/ \d{4}$/, '') : `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(2, 4)}`;
        bars += `<text x="${x + bw / 2}" y="${H - 10}" fill="#646B75" font-size="11" text-anchor="middle" font-family="IBM Plex Mono, monospace">${lab}</text>`;
      }
    });
    const grid = [0, Math.ceil(max / 2), max].map((v) => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(v)}" y2="${y(v)}" stroke="#EAE3D7"/><text x="${P.l - 6}" y="${y(v) + 4}" fill="#646B75" font-size="11" text-anchor="end">${v}</text>`).join('');
    return `<div class="chart-box"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Distinct events and source articles per ${byWeek ? 'week' : 'month'}">${grid}${bars}</svg>
      <div class="legend"><span><i style="background:#D97706"></i>Distinct developments (${ups.length})</span><span><i style="background:#A8AFB8"></i>Source articles attached (${ups.reduce((s, u) => s + u.source_ids.length, 0)})</span><span>Per ${byWeek ? 'week' : 'month'}, by event date</span></div></div>`;
  }

  /* ---------- shared header/footer for inner pages ---------- */
  const NAV = [['updates.html', 'Updates'], ['films.html', 'Films'], ['people.html', 'People'], ['insights.html', 'Insights'], ['method.html', 'About']];
  const MORE = [['characters.html', 'Characters'], ['compare.html', 'Compare films'], ['rate.html', 'Rate a film'], ['music-lab.html', 'Music lab']];
  function chrome(active) {
    const cur = (href) => (active === href ? ' aria-current="page"' : '');
    const h = document.getElementById('site-header');
    if (h) h.innerHTML = `<a class="skip" href="#main">Skip to content</a><nav class="wrap" aria-label="Main">
      <a class="brand" href="index.html" aria-label="1value Cinema home"><span class="serif">1value</span><span class="tag">Cinema</span></a>
      <div class="navlinks">${NAV.map(([href, t]) => `<a href="${href}"${cur(href)}>${t}</a>`).join('')}</div>
      <details class="menu"><summary aria-label="Open menu">Menu</summary><div class="menu-panel">
        <a href="index.html"${cur('index.html')}>Home</a>${NAV.map(([href, t]) => `<a href="${href}"${cur(href)}>${t}</a>`).join('')}<hr>${MORE.map(([href, t]) => `<a href="${href}"${cur(href)}>${t}</a>`).join('')}
      </div></details></nav>`;
    const f = document.getElementById('site-footer');
    if (f) f.innerHTML = `<div class="wrap"><div style="max-width:360px"><p class="brand" style="margin-bottom:8px"><span class="serif">1value</span><span class="tag">Cinema</span></p>
      <p class="note">Independent cinema research. Every claim is sourced, every estimate is labelled, and corrections are public.</p></div>
      <div class="footer-links" aria-label="Footer">${NAV.concat(MORE).map(([href, t]) => `<a href="${href}">${t}</a>`).join('')}<a href="method.html#corrections">Corrections</a></div>
      <p class="note" style="flex-basis:100%">© ${new Date().getFullYear()} 1value Cinema</p></div>`;
  }

  function fail(el, e) {
    el.innerHTML = `<div class="empty">The research records could not be loaded (${esc(e.message)}). If you opened this file directly from disk, serve the folder over HTTP instead.</div>`;
  }

  const money = (r) => `${r.currency === 'INR' ? '₹' : r.currency + ' '}${r.amount.toLocaleString('en-IN', { minimumFractionDigits: r.amount % 1 ? 2 : 0, maximumFractionDigits: 2 })} ${r.unit || ''}`.trim();
  global.OV = { money, loadAll, esc, fmtDate, byDateDesc, byDateAsc, todayISO, daysBetween, WINDOWS, filmActivity, personActivity,
    independentOrigins, vlabel, sourceLinks, filmLinks, personLinks, updateItem, filmCard, directorNames, castNames, releaseText,
    activityChart, chrome, filmHref, personHref, charHref, fail, imageFigure, avatar, credit };
})(window);
