/* Music comparison lab. Runs entirely in the browser: audio files are never uploaded.
   Produces separate, labelled measurements and human annotations. It never combines
   them into an overall "copying percentage". */
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SR = 22050, N = 2048, HOP = 512, MAX_SECONDS = 90;
  const DIMS = ['Melody', 'Main hook', 'Rhythm and beat', 'Chord progression', 'Bass line', 'Instrumentation', 'Arrangement', 'Vocal melody', 'Lyrics', 'Tempo', 'Musical structure', 'Sampling', 'Background score', 'Cross-language comparison', 'Source attribution'];
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const tracks = { A: null, B: null };
  const notes = [];
  let ctx = null;
  const actx = () => (ctx = ctx || new (window.AudioContext || window.webkitAudioContext)());

  /* ---------- DSP ---------- */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  function toMono(buf) {
    const ch = buf.numberOfChannels, len = buf.length, out = new Float32Array(len);
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) out[i] += d[i] / ch; }
    return out;
  }
  function resample(x, from) {
    if (from === SR) return x;
    const ratio = from / SR, n = Math.floor(x.length / ratio), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = i * ratio, j = Math.floor(p), f = p - j; y[i] = (x[j] || 0) * (1 - f) + (x[j + 1] || 0) * f; }
    return y;
  }
  function analyse(sig) {
    const win = new Float32Array(N).map((_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
    const frames = Math.max(0, Math.floor((sig.length - N) / HOP) + 1);
    const bins = N / 2, maxBin = Math.floor(5000 / (SR / N));
    const spec = [], pitch = new Float32Array(frames), flux = new Float32Array(frames), chroma = new Float64Array(12);
    let prev = null;
    for (let f = 0; f < frames; f++) {
      const re = new Float64Array(N), im = new Float64Array(N);
      let energy = 0;
      for (let i = 0; i < N; i++) { const v = sig[f * HOP + i] * win[i]; re[i] = v; energy += v * v; }
      fft(re, im);
      const mag = new Float32Array(maxBin);
      const pre = new Float64Array(N), pim = new Float64Array(N);
      for (let k = 0; k < N; k++) { const p = re[k] * re[k] + im[k] * im[k]; pre[k] = p; if (k < maxBin) mag[k] = Math.log10(1e-9 + Math.sqrt(p)); }
      spec.push(mag);
      // spectral flux (onsets)
      if (prev) { let s = 0; for (let k = 0; k < maxBin; k++) { const d = mag[k] - prev[k]; if (d > 0) s += d; } flux[f] = s; }
      prev = mag;
      // chroma 55 Hz to 2 kHz
      for (let k = 1; k < bins; k++) {
        const hz = k * SR / N; if (hz < 55 || hz > 2000) continue;
        const midi = 69 + 12 * Math.log2(hz / 440); chroma[((Math.round(midi) % 12) + 12) % 12] += Math.sqrt(pre[k]);
      }
      // pitch: autocorrelation = IFFT(power spectrum)
      if (energy > 1e-3) {
        fft(pre, pim); // forward FFT of a real, even sequence gives the autocorrelation (scaled)
        const r0 = pre[0];
        let best = 0, lag = 0;
        for (let L = Math.floor(SR / 1000); L <= Math.floor(SR / 60); L++) { const v = pre[L] / r0; if (v > best) { best = v; lag = L; } }
        pitch[f] = best > 0.5 && lag ? SR / lag : 0;
      }
    }
    // tempo from flux autocorrelation, 60 to 200 BPM
    const fps = SR / HOP, mean = flux.reduce((a, b) => a + b, 0) / (flux.length || 1);
    const fl = flux.map((v) => v - mean), lagMin = Math.floor(fps * 60 / 200), lagMax = Math.ceil(fps * 60 / 60);
    const ac = [];
    for (let L = lagMin; L <= lagMax; L++) { let s = 0; for (let i = 0; i + L < fl.length; i++) s += fl[i] * fl[i + L]; ac.push(s); }
    const bi = ac.indexOf(Math.max(...ac));
    const bpm = ac.length && Math.max(...ac) > 0 ? 60 * fps / (lagMin + bi) : null;
    const cs = chroma.reduce((a, b) => a + b, 0) || 1;
    return { spec, pitch, flux, bpm, rhythm: ac, chroma: Array.from(chroma, (v) => v / cs), frames, fps };
  }

  /* ---------- comparisons (each separate) ---------- */
  const cosine = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return x && y ? d / Math.sqrt(x * y) : null; };
  function contour(p) {
    const st = Array.from(p).filter((v) => v > 0).map((hz) => 12 * Math.log2(hz / 440));
    if (st.length < 20) return null;
    const med = st.slice().sort((a, b) => a - b)[Math.floor(st.length / 2)];
    const c = st.map((v) => v - med), out = [];
    for (let i = 0; i < 200; i++) out.push(c[Math.floor(i * c.length / 200)]);
    return out;
  }
  function pearson(a, b) {
    const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
    let num = 0, da = 0, dbb = 0; for (let i = 0; i < n; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; dbb += (b[i] - mb) ** 2; }
    return da && dbb ? num / Math.sqrt(da * dbb) : null;
  }

  /* ---------- drawing ---------- */
  function drawWave(canvas, sig) {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height; g.fillStyle = '#0C0F13'; g.fillRect(0, 0, W, H); g.strokeStyle = '#F2A93B'; g.beginPath();
    const step = Math.max(1, Math.floor(sig.length / W));
    for (let x = 0; x < W; x++) { let mn = 1, mx = -1; for (let i = x * step; i < (x + 1) * step && i < sig.length; i++) { mn = Math.min(mn, sig[i]); mx = Math.max(mx, sig[i]); } g.moveTo(x, H / 2 - mx * H / 2); g.lineTo(x, H / 2 - mn * H / 2); }
    g.stroke();
  }
  function drawSpec(canvas, a) {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, img = g.createImageData(W, H);
    const bins = a.spec[0] ? a.spec[0].length : 1; let mx = -9, mn = 9;
    a.spec.forEach((m) => m.forEach((v) => { if (v > mx) mx = v; if (v < mn) mn = v; }));
    for (let x = 0; x < W; x++) {
      const m = a.spec[Math.floor(x * a.spec.length / W)]; if (!m) continue;
      for (let y = 0; y < H; y++) {
        const v = (m[Math.floor((H - 1 - y) * bins / H)] - mn) / (mx - mn || 1), i = 4 * (y * W + x);
        img.data[i] = 20 + 230 * v; img.data[i + 1] = 20 + 150 * v * v; img.data[i + 2] = 40 + 40 * (1 - v); img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // pitch overlay
    g.fillStyle = '#7FC8A9';
    a.pitch.forEach((hz, f) => { if (!hz) return; const x = f * W / a.pitch.length, y = H - Math.min(H, hz / 5000 * H); g.fillRect(x, y - 1, 2, 2); });
  }

  /* ---------- UI ---------- */
  const $ = (id) => document.getElementById(id);
  async function sha256(file) { const h = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join(''); }

  async function load(key, file) {
    const st = $(`st${key}`); st.textContent = 'Decoding…';
    try {
      const buf = await actx().decodeAudioData(await file.arrayBuffer());
      tracks[key] = { file, name: file.name, duration: buf.duration, mono: resample(toMono(buf), buf.sampleRate), hash: await sha256(file), buf };
      $(`end${key}`).value = Math.min(buf.duration, 30).toFixed(1); $(`start${key}`).value = '0';
      $(`end${key}`).max = $(`start${key}`).max = buf.duration.toFixed(1);
      st.textContent = `${file.name} · ${buf.duration.toFixed(1)} s · SHA-256 ${tracks[key].hash.slice(0, 12)}…`;
      analyseTrack(key);
    } catch (e) { st.textContent = `Could not decode this file (${e.message || e}). Try WAV, MP3 or OGG.`; }
  }
  function analyseTrack(key) {
    const t = tracks[key]; if (!t) return;
    let s = Math.max(0, +$(`start${key}`).value || 0), e = Math.min(t.duration, +$(`end${key}`).value || t.duration);
    if (e <= s) e = Math.min(t.duration, s + 10);
    if (e - s > MAX_SECONDS) e = s + MAX_SECONDS;
    $(`start${key}`).value = s.toFixed(1); $(`end${key}`).value = e.toFixed(1);
    t.seg = [s, e]; t.sig = t.mono.subarray(Math.floor(s * SR), Math.floor(e * SR));
    t.a = analyse(t.sig);
    drawWave($(`wave${key}`), t.sig); drawSpec($(`spec${key}`), t.a);
    const top = t.a.chroma.map((v, i) => [NOTES[i], v]).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([n, v]) => `${n} ${(100 * v).toFixed(0)}%`).join(', ');
    const voiced = Array.from(t.a.pitch).filter((v) => v > 0);
    $(`m${key}`).innerHTML = `<div class="srow"><span>Segment</span><span>${s.toFixed(1)}–${e.toFixed(1)} s</span></div>
      <div class="srow"><span>Estimated tempo</span><span>${t.a.bpm ? t.a.bpm.toFixed(0) + ' BPM' : 'Not detected'}<span class="nd">Half or double tempo is common in estimates</span></span></div>
      <div class="srow"><span>Strongest pitch classes</span><span>${esc(top)}</span></div>
      <div class="srow"><span>Voiced frames (pitch found)</span><span>${voiced.length} of ${t.a.frames}</span></div>`;
    compare();
  }
  function compare() {
    const A = tracks.A, B = tracks.B, out = $('cmp');
    if (!(A && A.a && B && B.a)) { out.innerHTML = '<p class="nd">Load and analyse both recordings to see comparisons.</p>'; return; }
    const ca = contour(A.a.pitch), cb = contour(B.a.pitch);
    const mel = ca && cb ? pearson(ca, cb) : null;
    const chroma = cosine(A.a.chroma, B.a.chroma), rhythm = cosine(A.a.rhythm, B.a.rhythm);
    const fmt = (v) => v == null ? '<span class="nd">Not measurable</span>' : v.toFixed(2);
    A.metrics = B.metrics = { melody_contour_correlation: mel, pitch_class_profile_cosine: chroma, rhythm_periodicity_cosine: rhythm, tempo_bpm: [A.a.bpm, B.a.bpm] };
    out.innerHTML = `<div class="table-box"><table><thead><tr><th scope="col">Measurement</th><th scope="col" class="num">Value</th><th scope="col">What it does and does not show</th></tr></thead><tbody>
      <tr><td>Melodic contour correlation <span class="kind kind-analytical">Analytical</span></td><td class="num">${fmt(mel)}</td><td>Shape of the dominant pitch line after removing key. Range −1 to 1. Generic scales and common phrases also correlate.</td></tr>
      <tr><td>Pitch-class profile similarity <span class="kind kind-analytical">Analytical</span></td><td class="num">${fmt(chroma)}</td><td>How similarly the 12 pitch classes are used. A shared raga, scale or key produces high values on its own.</td></tr>
      <tr><td>Rhythmic periodicity similarity <span class="kind kind-analytical">Analytical</span></td><td class="num">${fmt(rhythm)}</td><td>Similarity of beat periodicity. Shared tempo, taal or genre produces high values on its own.</td></tr>
      <tr><td>Tempo <span class="kind kind-analytical">Analytical</span></td><td class="num">${A.a.bpm ? A.a.bpm.toFixed(0) : '—'} / ${B.a.bpm ? B.a.bpm.toFixed(0) : '—'} BPM</td><td>Estimated for each segment. Not evidence of copying.</td></tr>
      </tbody></table></div>
      <div class="caveat">These measurements are kept separate on purpose. They are not combined into an overall similarity or copying percentage. Melody, hook, lyrics, arrangement and sampling questions need a trained listener's annotation and human review before any finding is published.</div>`;
  }
  function addNote(e) {
    e.preventDefault();
    const n = { track: $('nTrack').value, start: +$('nStart').value || 0, end: +$('nEnd').value || 0, dimension: $('nDim').value, observation: $('nText').value.trim(), analyst: $('nWho').value.trim(), created: new Date().toISOString() };
    if (!n.observation) return;
    notes.push(n); $('nText').value = ''; drawNotes();
  }
  function drawNotes() {
    $('notes').innerHTML = notes.length ? `<ul class="updates">${notes.map((n, i) => `<li class="update"><div class="when"><strong>Track ${esc(n.track)}</strong>${n.start.toFixed(1)}–${n.end.toFixed(1)} s</div><div><h3 style="font-size:18px">${esc(n.dimension)}</h3><p>${esc(n.observation)}</p><div class="meta"><span>${esc(n.analyst || 'Analyst not named')}</span><button class="chip" type="button" data-del="${i}">Remove</button></div></div></li>`).join('')}</ul>` : '<p class="nd">No annotations yet.</p>';
  }
  function exportJSON() {
    const rec = {
      tool: '1value Cinema music comparison lab', exported: new Date().toISOString(), status: 'draft: requires human review before publication',
      film_id: $('film').value || null,
      tracks: ['A', 'B'].filter((k) => tracks[k]).map((k) => ({ key: k, file_name: tracks[k].name, sha256: tracks[k].hash, duration_s: +tracks[k].duration.toFixed(2), analysed_segment_s: tracks[k].seg, lawful_source: $(`src${k}`).value || null })),
      measurements: tracks.A && tracks.A.metrics ? tracks.A.metrics : null,
      note: 'Measurements are reported separately and must not be combined into a copying percentage.',
      annotations: notes
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(rec, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `music-comparison-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function play(key) {
    const t = tracks[key]; if (!t) return;
    const src = actx().createBufferSource(); src.buffer = t.buf; src.connect(actx().destination); src.start(0, t.seg[0], t.seg[1] - t.seg[0]);
  }

  function init() {
    OV.chrome('music-lab.html');
    OV.loadAll().then((db) => { $('film').innerHTML = '<option value="">Not linked to a film</option>' + db.films.map((f) => `<option value="${esc(f.film_id)}">${esc(f.title)}</option>`).join(''); }).catch(() => {});
    $('nDim').innerHTML = DIMS.map((d) => `<option>${d}</option>`).join('');
    ['A', 'B'].forEach((k) => {
      $(`file${k}`).addEventListener('change', (e) => e.target.files[0] && load(k, e.target.files[0]));
      $(`go${k}`).addEventListener('click', () => analyseTrack(k));
      $(`play${k}`).addEventListener('click', () => play(k));
    });
    $('noteForm').addEventListener('submit', addNote);
    $('notes').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) { notes.splice(+b.dataset.del, 1); drawNotes(); } });
    $('export').addEventListener('click', exportJSON);
    compare(); drawNotes();
  }
  window.OVMusicLab = { analyse, contour, pearson, cosine, SR };
  document.addEventListener('DOMContentLoaded', init);
})();
