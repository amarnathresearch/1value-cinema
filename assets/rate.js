/* Rating tool: an analyst who has watched the film scores each dimension 0-5
   with timestamped evidence, then exports a session file for editorial review. */
(function () {
  'use strict';
  const esc = OV.esc, $ = (id) => document.getElementById(id);
  OV.chrome('rate.html');
  OV.loadAll().then((db) => {
    const T = db.taxonomy, pre = new URLSearchParams(location.search).get('film');
    $('rfilm').innerHTML = db.films.map((f) => `<option value="${esc(f.film_id)}"${f.film_id === pre ? ' selected' : ''}>${esc(f.title)} (${esc(f.language)})</option>`).join('');
    $('rmethod').innerHTML = Object.entries(T.rating_methods).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    $('rdate').value = OV.todayISO();
    $('rdims').innerHTML = Object.entries(T.rating_groups).map(([g, gl]) => `<h2 class="serif" style="font-size:26px;margin:32px 0 8px">${esc(gl)}</h2>` +
      Object.entries(T.rating_dimensions).filter(([, d]) => d.group === g).map(([k, d]) => `<fieldset class="spanel" data-dim="${k}"><legend class="sr">${esc(d.label)}</legend>
        <header><h3>${esc(d.label)}</h3><span class="kind kind-analytical">0–5</span></header><p style="margin:0 0 8px;color:var(--muted)">${esc(d.question)}</p>
        <p class="nd" style="margin:0 0 10px">0 = ${esc(d.anchors['0'])} · 3 = ${esc(d.anchors['3'])} · 5 = ${esc(d.anchors['5'])}</p>
        <div class="chips" role="radiogroup" aria-label="${esc(d.label)} score">${['', 0, 1, 2, 3, 4, 5].map((v) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${v === ''}">${v === '' ? 'Not assessed' : v}</button>`).join('')}</div>
        <label class="mono note" for="ev-${k}">Evidence: one per line, as timestamp then note (e.g. 01:12:30 Funeral scene, extended score cue)</label>
        <div class="field" style="margin-top:6px"><textarea id="ev-${k}" rows="2" style="flex:1;background:transparent;border:0;color:var(--text);font:inherit;padding:10px 12px;resize:vertical"></textarea></div>
        <p class="nd err" style="color:var(--bad);margin:6px 0 0" hidden></p></fieldset>`).join('')).join('');
    $('rdims').addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (!b) return; b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b)); });
    $('rexport').addEventListener('click', () => {
      const errors = [], scores = [];
      if (!$('rrater').value.trim()) errors.push('Enter the analyst name.');
      document.querySelectorAll('[data-dim]').forEach((fs) => {
        const k = fs.dataset.dim, v = fs.querySelector('[aria-pressed="true"]').dataset.v, msg = fs.querySelector('.err');
        msg.hidden = true; if (v === '') return;
        const ev = $(`ev-${k}`).value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—:]?\s*(.+)$/); return m ? { timestamp: m[1], note: m[2] } : null; });
        if (!ev.length || ev.includes(null)) { msg.textContent = 'Add at least one evidence line starting with a timestamp, e.g. 01:12:30 Funeral scene.'; msg.hidden = false; errors.push(T.rating_dimensions[k].label); return; }
        scores.push({ dimension: k, score: +v, evidence: ev });
      });
      if (!scores.length) errors.push('Rate at least one dimension.');
      $('rstatus').textContent = errors.length ? `Not exported: ${errors.join(' · ')}` : `Exported ${scores.length} score${scores.length === 1 ? '' : 's'}. Send the file to an editor to import.`;
      if (errors.length) return;
      const film = $('rfilm').value, date = $('rdate').value;
      const session = { session_id: `r-${film}-${date}-${$('rrater').value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, film_id: film, rater: $('rrater').value.trim(), rated_on: date, method: $('rmethod').value, version_watched: $('rversion').value.trim() || null, scale_version: 1, scores };
      const url = URL.createObjectURL(new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a'); a.href = url; a.download = `${session.session_id}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }).catch((e) => OV.fail(document.getElementById('main'), e));
})();
