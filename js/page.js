// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0: https://mozilla.org/MPL/2.0/
{
const {N, RATE, hz, bark} = ULC, $ = id => document.getElementById(id), root = document.documentElement;
const fmt = n => Math.round(n).toLocaleString('en-GB'), HEX = '0123456789ABCDEF';
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
const css = (v, el = root) => { const s = document.createElement('i'); s.style.color = `var(--${v})`; el.append(s); const c = getComputedStyle(s).color; s.remove(); return c; };

// The security policy forbids style attributes, so templates carry data-css and this applies it
const dress = el => { for (const e of el.querySelectorAll('[data-css]')) { e.style.cssText = e.dataset.css; delete e.dataset.css; } };

// ---------- The worker ----------
// Opened straight from a folder, some browsers refuse workers. Then the same jobs run here instead.
let worker, calls = 0; const waiting = {};
const here = () => { worker = null; for (const id in waiting) { const {args, ok} = waiting[id]; delete waiting[id]; const [job, ...rest] = args; setTimeout(() => ok(JOBS[job](...rest))); } };
try { worker = new Worker('js/worker.js'); worker.onmessage = e => { const [id, v] = e.data; waiting[id].ok(v); delete waiting[id]; }; worker.onerror = here; } catch { worker = null; }
const ask = (...args) => new Promise(ok => { waiting[++calls] = {args, ok}; if (worker) worker.postMessage([calls, ...args]); else here(); });
const made = {}, music = kind => made[kind] ||= ask('make', kind);
const breathe = () => new Promise(ok => setTimeout(ok));

// ---------- State ----------
let pcm, side, blocks, enc, dec, ulc, edits = [], cur = 8, sel = -1, mapImg, seedAt = [];
let b = 34, kbps = 48;
const say = t => { $('msg').textContent = t || 'Your sounds stay on this device. They’re never uploaded or kept.'; };
let loads = 0, turns = 0;
async function load(sound) { const me = ++loads, p = await sound; if (me !== loads) return; ask('sound', p.mid, p.side); await squeeze(p); }
async function squeeze(p) {
  const me = ++turns, {enc: e, thr} = await ask('encode', kbps); if (me !== turns) return;
  let s = 1234567; const starts = [], d2 = []; for (let i = 0; i < e.length; i++) { starts[i] = s; const d = ULC.decode(e[i], s); s = d.seed; d2.push(d); if (i % 60 === 59) { await breathe(); if (me !== turns) return; } }
  if (p) { const B = ULC.analyse(p.mid); await breathe(); if (me !== turns) return; pcm = p.mid; side = p.side; blocks = B; for (const id of ['blk', 'blk3']) $(id).max = Math.max(1, B.length - 2); b = Math.min(b, B.length - 2); }
  enc = e; enc.thr = thr; dec = d2; seedAt = starts; edits = [];
  ulc = ULC.synth(i => dec[i].X, 0, blocks.length - 1).subarray(N, N + pcm.length);
  let n = 0, kept = 0; dec.forEach((d, i) => { n += enc[i].length; for (const k of d.kind) kept += k === 1; });
  $('fPct').textContent = (n * 4 / (blocks.length * N * 16) * 100).toFixed(1) + '%';
  $('fNyb').textContent = fmt(n / dec.length); $('fKept').textContent = fmt(kept / dec.length);
  document.querySelector('main').inert = false; buildMap(); swapUlc(); await breathe(); if (me !== turns) return; pick(b); later();
}
function buildMap() { mapImg = paint(dec); drawMap(); }
function paint(dec, want = 3) { // want: 1 waves, 2 hiss, 3 both
  const R = 72, W = dec.length, c = document.createElement('canvas'); c.width = W; c.height = R;
  const g = c.getContext('2d'), im = g.createImageData(W, R), top = bark(20000), edge = [];
  for (let r = 0; r <= R; r++) edge.push(Math.min(N, Math.floor(600 * Math.sinh(r / R * top / 6) / (RATE / 2) * N)));
  for (let x = 0; x < W; x++) for (let r = 0; r < R; r++) {
    let w = 0, h = 0; const a = edge[r], z = Math.max(a + 1, edge[r + 1]), d = dec[x];
    for (let k = a; k < z; k++) { const v = Math.abs(d.X[k]); if (!(d.kind[k] & want)) continue; if (d.kind[k] === 1) w = Math.max(w, v); else if (d.kind[k]) h = Math.max(h, v); }
    const i = ((R - 1 - r) * W + x) * 4, v = w || h, l = v ? Math.max(.16, Math.min(1, (20 * Math.log10(v) + 96) / 74)) : 0, col = w ? [63, 220, 196] : [255, 110, 175];
    for (let j = 0; j < 3; j++) im.data[i + j] = [19, 15, 43][j] * (1 - l) + col[j] * l; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); return c;
}

// ---------- Drawing ----------
function ctx(id) { const c = $(id), r = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
  const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
function drawMap() { if (!mapImg) return; const sec = Math.floor(shown(pos())); if ($('map').ariaValueNow !== String(sec)) { $('map').ariaValueNow = String(sec); $('map').ariaValueMax = String(Math.floor(pcm.length / RATE)); $('map').ariaValueText = sec + ' seconds'; } const [g, w, h] = ctx('map'); g.imageSmoothingEnabled = false; g.drawImage(mapImg, 0, 0, w, h);
  g.fillStyle = '#ffd04a'; g.fillRect(shown(pos()) / (pcm.length / RATE) * w - 1.5, 0, 3, h); }
let ovImg;
function drawOv() { const [g, w, h] = ctx('ov'); g.fillStyle = css('zero'); const s = pcm.length / w;
  for (let x = 0; x < w; x++) { let m = 0; for (let i = x * s | 0; i < (x + 1) * s; i += 5) m = Math.max(m, Math.abs(pcm[i] || 0)); g.fillRect(x, h / 2 - m * h / 2, 1, Math.max(1, m * h)); }
  g.strokeStyle = css('ink'); g.lineWidth = 2; const ww = Math.max(5, 2 * N / s); g.strokeRect(Math.min(w - ww - 1, Math.max(1, (b - 1) * N / s)), 1, ww, h - 2); }
function spec(id, orig, layers) { // layers: [{X, test, col}]
  const [g, w, h] = ctx(id), top = bark(20000), B = h - 22, x = k => 6 + (w - 12) * bark(k * RATE / 2 / N) / top, y = v => Math.max(0, Math.min(1, (20 * Math.log10(v + 1e-12) + 100) / 95)) * (B - 8);
  const bars = (X, test, col) => { g.fillStyle = col; let px = -1, m = 0;
    for (let k = 0; k <= N; k++) { const p = k < N ? Math.floor(x(k)) : 1e9; if (p > w) { if (m) g.fillRect(px, B - m, 1, m); break; }
      const v = test(k) ? y(Math.abs(X[k])) : 0, wide = x(k + 1) - x(k);
      if (wide > 1.5) { if (v) g.fillRect(x(k), B - v, Math.max(1, wide - 1), v); continue; }
      if (p !== px) { if (m) g.fillRect(px, B - m, 1, m); px = p; m = 0; } m = Math.max(m, v); } };
  g.globalAlpha = .32; bars(orig, () => true, css('zero')); g.globalAlpha = 1;
  for (const l of layers) bars(l.X, l.test, l.col);
  g.fillStyle = css('soft'); g.font = '13px system-ui,sans-serif'; g.textAlign = 'center';
  for (const f of w < 480 ? [200, 1000, 4000, 12000] : [100, 300, 1000, 2000, 5000, 10000]) g.fillText(f < 1000 ? f + ' Hz' : f / 1000 + ' kHz', 6 + (w - 12) * bark(f) / top, h - 5);
}
const topN = () => { const v = +$('top').value; return Math.max(1, Math.round(2 ** (v / 10))); };
function keepTop(X, n) { if (n >= N) return X; const m = Float32Array.from(X, Math.abs).sort(), t = m[N - n], o = new Float32Array(N); for (let k = 0; k < N; k++) if (Math.abs(X[k]) >= t) o[k] = X[k]; return o; }
function draw2() {
  const n = topN(); $('topO').textContent = n === 1 ? '1 wave' : n >= N ? 'all 2,048 waves' : fmt(n) + ' waves';
  drawOv(); const K = keepTop(blocks[b], n);
  spec('sp2', blocks[b], [{X: K, test: k => K[k], col: css('wave')}]);
  const y = ULC.synth(i => blocks[i] && keepTop(blocks[i], n), b - 1, b + 1).subarray(N, 3 * N), o = (b - 1) * N, [g, w, h] = ctx('wav');
  let m = .05; for (let i = 0; i < 2 * N; i++) m = Math.max(m, Math.abs(pcm[o + i] || 0), Math.abs(y[i]));
  const line = (f, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < 2 * N; i += 2) g.lineTo(i / (2 * N) * w, h / 2 - f(i) / m * (h / 2 - 8)); g.stroke(); };
  g.globalAlpha = .75; line(i => pcm[o + i] || 0, css('zero'), 3.5); g.globalAlpha = 1; line(i => y[i], css('wave'), 1.6);
}

// ---------- The nybble reader ----------
const D = () => dec[b], tokAt = i => D().toks.findIndex(t => i >= t.at && i < t.at + t.len);
function pick(v) { b = Math.max(1, Math.min(blocks.length - 2, v)); for (const id of ['blk', 'blk3']) { $(id).value = b; $(id + 'O').textContent = `${b} of ${blocks.length - 2}`; }
  stop3(); edits = edits.filter(e => e.b === b); cur = Math.min(8, D().toks.length - 1); sel = -1; draw2(); tape(); show(); }
function tape() {
  let h = ''; const e = enc[b], changed = new Set(edits.map(x => x.i));
  D().toks.forEach((t, j) => { for (let i = t.at; i < t.at + t.len; i++) h += `<button tabindex="-1" data-i="${i}" data-t="${j}" class="k-${t.type}${i === t.at ? ' a' : ''}${i === t.at + t.len - 1 ? ' e' : ''}${changed.has(i) ? ' ed' : ''}" aria-label="Nybble ${i + 1}: ${HEX[e[i]]}">${HEX[e[i]]}</button>`; });
  $('tape').innerHTML = h;
}
const NAME = {head: 'Header', wave: 'Wave', zero: 'Skip', noise: 'Hiss', tail: 'Fading hiss, then stop', step: 'Volume step', stop: 'Stop', bad: 'Lost!', left: 'Left over'};
const pitchOf = (k, M = N, R = RATE) => { const f = (Math.min(M - 1, k) + .5) * R / 2 / M; return f < 1000 ? Math.round(f) + ' Hz' : (f / 1000).toFixed(1) + ' kHz'; };
function words(t, src = enc[b], N = 2048, R = RATE) {
  const pitch = k => pitchOf(k, N, R), code = [...src.slice(t.at, t.at + t.len)].map(v => HEX[v]).join(' '), pow = q => '1/' + fmt(2 ** q);
  const span = `${fmt(t.n)} wave${t.n === 1 ? '' : 's'}, ${pitch(t.k0)} to ${pitch(t.k0 + t.n - 1)}`;
  switch (t.type) {
    case 'head': return [code, 'The slice opens by saying how it overlaps its neighbours. 0 means one long slice with a full overlap, and this prototype always uses that.'];
    case 'step': return [code, `${t.first ? 'Before any waves, ULC sets a volume step' : 'The volume step changes'}: each step is now worth ${pow(t.qi)}. ${t.first ? 'The first one needs no F in front.' : 'F says “command”, the rest says which step.'}`];
    case 'wave': { const a = Math.abs(t.c); return [code, `Wave ${fmt(t.k0 + 1)}, at ${pitch(t.k0)}. ${t.c < 0 ? `${code} stands for −${a}, so the wave goes in upside down. ` : ''}Loudness is squared: ${a} × ${a} = ${a * a} volume steps of ${pow(t.qi)}.`]; }
    case 'zero': return [code, t.n === 1 ? `Leave one wave silent, at ${pitch(t.k0)}.` : `Leave ${span}, silent. ${t.len === 3 ? 'Three nybbles can skip up to 288 waves.' : 'Two nybbles can skip up to 16 waves.'}`];
    case 'noise': return [code, `Fill ${span}, with random hiss. Your ear only notices roughly how loud it is here, so ULC stores the loudness and nothing else.`];
    case 'tail': return [code, `Nothing else is worth writing down. Fill the last ${span}, with hiss${t.r < 1 ? ' that fades towards the top' : ''}. That finishes the slice.`];
    case 'stop': return [code, t.n >= N ? 'The whole slice is silent.' : `Stop. The last ${span}, stay silent.`];
    case 'left': return ['', 'The slice is already full, so these nybbles are never reached. A real player would take them as the start of the next slice and go wrong from there.'];
    default: return ['', t.why === 'code' ? 'That code has no meaning in ULC. The rest of this slice stays silent.' : t.why === 'long' ? 'This code runs past the end of the slice, so it can’t be right. The rest stays silent.' : 'The nybbles ran out before the slice was full. A real player would carry on into the next slice and lose its place.'];
  }
}
function show(scroll = true) {
  const T = D().toks; cur = Math.max(0, Math.min(T.length - 1, cur)); const t = T[cur], [c, w] = words(t);
  if (sel < t.at || sel >= t.at + t.len) sel = t.at;
  for (const e of $('tape').children) { const j = +e.dataset.t; e.classList.toggle('d', j < cur); e.classList.toggle('cur', j === cur); e.classList.toggle('sel', +e.dataset.i === sel); e.tabIndex = +e.dataset.i === sel ? 0 : -1; }
  const s = $('say'); s.className = 'k-' + t.type; s.innerHTML = `<h3>${NAME[t.type]}${c ? ': ' + c : ''}</h3><p>${w}</p>`;
  const end = t.type === 'stop' ? N : t.k0 + t.n, k = D().kind, X = D().X;
  spec('sp3', blocks[b], [{X, test: i => i < end && k[i] === 2, col: css('noise')}, {X, test: i => i < end && k[i] === 1, col: css('wave')}]);
  const lock = sel === 0, op = sel === t.at && !['head', 'left', 'bad'].includes(t.type) && !t.first;
  $('padL').textContent = lock ? 'The header can’t be changed yet' : 'Change the outlined nybble';
  $('pad').innerHTML = [...HEX].map((h, v) => `<button data-v="${v}" ${lock ? 'disabled' : ''} aria-pressed="${enc[b][sel] === v}" ${op ? `class="k-${v < 2 ? 'zero' : v === 8 ? 'noise' : v === 15 ? 'step' : 'wave'}"` : ''}>${h}</button>`).join('');
  $('bck').disabled = cur === 0; $('stp').disabled = $('end').disabled = cur === T.length - 1; $('und').disabled = $('clr').disabled = !edits.length;
  $('n3').textContent = `Code ${cur + 1} of ${T.length}. ` + (edits.length ? `${edits.length} change${edits.length > 1 ? 's' : ''} made in this slice.` : 'Hold plays only the codes you’ve read so far.');
  if (scroll) { const e = $('tape').querySelector('.cur'), p = $('tape'); if (e) { const y = e.offsetTop; if (y < p.scrollTop || y > p.scrollTop + p.clientHeight - 60) p.scrollTop = y - 60; } }
}
function redo(i) { // decode the changed slice and patch the sound around it
  dec[b] = ULC.decode(enc[b], seedAt[b]);
  const y = ULC.synth(j => dec[j]?.X, b - 1, b + 1); for (let n = N; n < 3 * N; n++) { const p = (b - 2) * N + n; if (p >= 0 && p < ulc.length) ulc[p] = y[n]; }
  sel = i; cur = Math.max(0, tokAt(i)); tape(); show(); buildMap(); swapUlc();
}
// Arrow keys walk along a tape, so it's one Tab stop rather than hundreds
const arrows = (id, go) => { $(id).onkeydown = e => { const d = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1}[e.key]; if (!d) return; e.preventDefault(); const all = [...$(id).querySelectorAll('button')], t = all[Math.max(0, Math.min(all.length - 1, all.indexOf(document.activeElement) + d))]; go(t); t.focus(); }; };
arrows('tape', t => { stop3(); sel = +t.dataset.i; cur = +t.dataset.t; show(false); });
let timer = 0; const stop3 = () => { $('say').setAttribute('aria-live', 'polite'); clearInterval(timer); timer = 0; $('run').textContent = 'Run'; };
$('stp').onclick = () => { stop3(); cur++; sel = -1; show(); };
$('bck').onclick = () => { stop3(); cur--; sel = -1; show(); };
$('rst').onclick = () => { stop3(); cur = 0; sel = -1; show(); };
$('end').onclick = () => { stop3(); cur = 1e9; sel = -1; show(); };
$('run').onclick = () => { if (timer) return stop3(); if (cur >= D().toks.length - 1) cur = 0; if (still) { cur = 1e9; sel = -1; return show(); }
  $('say').setAttribute('aria-live', 'off'); $('run').textContent = 'Pause'; timer = setInterval(() => { cur++; sel = -1; show(); if (cur >= D().toks.length - 1) stop3(); }, 60); };
$('tape').onclick = e => { const t = e.target.closest('button'); if (!t) return; stop3(); sel = +t.dataset.i; cur = +t.dataset.t; show(false); };
$('pad').onclick = e => { const t = e.target.closest('button'); if (!t || t.disabled) return; const v = +t.dataset.v; if (enc[b][sel] === v) return; stop3(); edits.push({b, i: sel, was: enc[b][sel]}); enc[b][sel] = v; redo(sel); $('pad').children[v].focus({preventScroll: true}); };
const undo = () => { const e = edits.pop(); enc[b][e.i] = e.was; return e.i; };
$('und').onclick = () => { if (edits.length) redo(undo()); };
$('clr').onclick = () => { let i; while (edits.length) i = undo(); if (i != null) redo(i); };
$('blk').oninput = $('blk3').oninput = e => { while (edits.length) { const i = undo(); if (!edits.length) redo(i); } pick(+e.target.value); };
$('top').oninput = draw2;
$('ov').onclick = e => { $('blk').value = Math.round(e.offsetX / $('ov').clientWidth * pcm.length / N); $('blk').oninput({target: $('blk')}); };

// ---------- Playing ----------
let live = null; // the switcher that is playing
let ac, gO, gU, sO, sU, t0 = 0, off = 0, on = false, useU = true, one, oneBtn;
const audio = () => { if (!ac) { ac = new (window.AudioContext || webkitAudioContext)({sampleRate: RATE}); gO = ac.createGain(); gU = ac.createGain(); gO.connect(ac.destination); gU.connect(ac.destination); ab(useU); } if (ac.state !== 'running') ac.resume(); return ac; };
const buf = (p, rate = RATE) => { const c = Array.isArray(p) ? p : [p], x = ac.createBuffer(c.length, c[0].length, rate); c.forEach((d, i) => x.copyToChannel(d, i)); return x; };
const pos = () => on ? (off + Math.max(0, ac.currentTime - t0)) % (pcm.length / RATE) : off;
// Wireless and USB headphones play late, so draw where the ear is, not where the audio clock is
const shown = t => Math.max(0, t - (ac && (on || live) ? ac.outputLatency || ac.baseLatency || 0 : 0));
// Some headphone adapters fall asleep in silence and swallow the next sound. A 25 Hz hum at -60 dB keeps them awake.
let hum; setInterval(() => { if (!ac) return; if (!hum) { const o = ac.createOscillator(); hum = ac.createGain(); hum.gain.value = 0; o.frequency.value = 25; o.connect(hum).connect(ac.destination); o.start(); } hum.gain.setTargetAtTime(on || live || one ? .001 : 0, ac.currentTime, .1); }, 200);
const src = (p, g) => { const s = ac.createBufferSource(); s.buffer = buf(p); s.loop = true; s.connect(g); s.start(t0, off); return s; };
function start() { if (!dec) return; audio(); quiet(); stopSw(); halt(); t0 = ac.currentTime + .03; sO = src(pcm, gO); sU = src(ulc, gU); on = true; $('play').textContent = 'Pause'; tick(); }
function halt() { if (!on) return; off = pos(); sO.stop(); sU.stop(); on = false; $('play').textContent = 'Play'; }
function swapUlc() { if (on) start(); else drawMap(); }
function ab(u) { useU = u; $('abU').setAttribute('aria-pressed', u); $('abO').setAttribute('aria-pressed', !u); if (ac) { gU.gain.setTargetAtTime(+u, ac.currentTime, .006); gO.gain.setTargetAtTime(+!u, ac.currentTime, .006); } }
function tick() { drawMap(); if (on) requestAnimationFrame(tick); }
function quiet() { if (!one) return; const o = one; one = null; o.g.gain.setTargetAtTime(0, ac.currentTime, .015); o.s.stop(ac.currentTime + .1); oneBtn.textContent = oneBtn.dataset.l; oneBtn.style.minWidth = ''; }
function once(btn, make, loop) { // tap again to stop
  audio(); const same = one && oneBtn === btn; quiet(); if (same) return; stopSw(); halt(); drawMap();
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf(make()); s.loop = !!loop; g.gain.value = 0; g.gain.setTargetAtTime(1, ac.currentTime, .01); s.connect(g).connect(ac.destination); s.start();
  if (loop) { g.gain.setTargetAtTime(0, ac.currentTime + 2.6, .12); s.stop(ac.currentTime + 3.3); }
  oneBtn = btn; btn.dataset.l ||= btn.textContent; btn.style.minWidth = btn.getBoundingClientRect().width + 'px'; /* so nothing moves */ btn.textContent = 'Stop'; const me = one = {s, g}; s.onended = () => { if (one === me) { one = null; btn.textContent = btn.dataset.l; btn.style.minWidth = ''; } };
}
// The waves simply carry on: after 2N samples they repeat upside down, so 4N makes a seamless loop
function held(X) { const y = ULC.imdct(X), o = new Float32Array(4 * N); o.set(y); for (let i = 0; i < 2 * N; i++) o[2 * N + i] = -y[i]; let m = .5; for (const v of o) m = Math.max(m, Math.abs(v)); return o.map(v => v * .5 / m); }
$('play').onclick = () => on ? (halt(), drawMap()) : start();
$('abO').onclick = () => ab(false); $('abU').onclick = () => ab(true);
$('map').onclick = e => { if (!dec) return; const was = on; if (was) halt(); off = e.offsetX / $('map').clientWidth * pcm.length / RATE; if (was) start(); else drawMap(); };
$('map').onkeydown = e => { const d = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1}[e.key]; if (!d || !dec) return; e.preventDefault(); const was = on, L = pcm.length / RATE; if (was) halt(); off = (off + d + L) % L; if (was) start(); else drawMap(); };
$('hold2').onclick = () => once($('hold2'), () => held(keepTop(blocks[b], topN())), true);
$('play2').onclick = () => once($('play2'), () => { const n = topN(), a = Math.max(0, b - 8), z = Math.min(blocks.length - 1, a + 90); return ULC.synth(i => keepTop(blocks[i], n), a, z).subarray(N); });
$('hold3').onclick = () => once($('hold3'), () => { const t = D().toks[cur], end = t.type === 'stop' ? N : t.k0 + t.n; return held(D().X.map((v, i) => i < end ? v : 0)); }, true);
$('play3').onclick = () => once($('play3'), () => { const a = Math.max(0, (b - 1) * N - RATE * .7 | 0), p = ulc.slice(a, (b + 1) * N + RATE * .7 | 0); for (let i = 0; i < 500; i++) { p[i] *= i / 500; p[p.length - 1 - i] *= i / 500; } return p; });

const setRate = v => { kbps = v; for (const i of ['rate', 'rate5']) { $(i).value = v; $(i + 'O').textContent = v; } };
let deb; $('rate').oninput = () => { setRate(+$('rate').value); clearTimeout(deb); deb = setTimeout(() => squeeze(), 160); };
$('rate5').oninput = () => { $('rate').value = $('rate5').value; $('rate').oninput(); };
$('src').onchange = () => { halt(); off = 0; say(); load($('src').value === 'own' ? ownPcm : music($('src').value)); };
let ownPcm;
$('own').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; halt(); say('Reading your file…');
  try { const a = await audio().decodeAudioData(await f.arrayBuffer()), n = Math.min(a.length, RATE * 20), p = new Float32Array(n), sd = new Float32Array(n);
    for (let c = 0; c < a.numberOfChannels; c++) { const d = a.getChannelData(c); for (let i = 0; i < n; i++) p[i] += d[i] / a.numberOfChannels; }
    if (a.numberOfChannels > 1) { const l = a.getChannelData(0), q = a.getChannelData(1); for (let i = 0; i < n; i++) { p[i] = (l[i] + q[i]) / 2; sd[i] = (l[i] - q[i]) / 2; } }
    if (n < N * 4) throw 0;
    ownPcm = {mid: p, side: sd}; $('src').options[2].hidden = false; $('src').value = 'own'; off = 0; await load(ownPcm); say((a.length > n ? 'Using the first 20 seconds. ' : '') + 'Your sounds stay on this device. They’re never uploaded or kept.');
  } catch { say('This browser couldn’t read that file, or it’s too short. Try an MP3, WAV or FLAC.'); } };

// ---------- Sections 4 to 7: worked out only when you scroll near them ----------
const switches = [];
function stopSw() { if (!live) return; const s = live; live = null; s.nodes.forEach(n => n.stop()); s.btn.textContent = 'Play'; }
// Play plus a row of versions that swap instantly while it plays
function switcher(id, names, first, make, onPick) {
  const el = $(id), me = {now: first, nodes: [], at: 0, t: 0, len: 1, el, cache: null};
  me.label = (names, order = names.map((_, i) => i)) => { el.innerHTML = `<button class="go">${live === me ? 'Pause' : 'Play'}</button>` + names.map((n, j) => `<button data-i="${order[j]}" aria-pressed="${order[j] === me.now}">${n}</button>`).join(''); me.btn = el.firstChild; };
  me.label(names); me.rate = RATE;
  me.play = () => { audio(); quiet(); halt(); drawMap(); stopSw(); const p = me.cache ||= make(); if (!p) return; me.len = (Array.isArray(p[0]) ? p[0][0] : p[0]).length / me.rate; me.at %= me.len; me.t = ac.currentTime + .03;
    me.gains = p.map((_, i) => { const g = ac.createGain(); g.gain.value = +(i === me.now); g.connect(ac.destination); return g; });
    me.nodes = p.map((d, i) => { const s = ac.createBufferSource(); s.buffer = buf(d, me.rate); s.loop = true; s.connect(me.gains[i]); s.start(me.t, me.at); return s; }); live = me; me.btn.textContent = 'Pause'; };
  me.pos = () => (me.at + Math.max(0, ac.currentTime - me.t)) % me.len;
  me.pause = () => { me.at = me.pos(); stopSw(); };
  me.fresh = () => { me.cache = null; if (live === me) { me.pause(); me.play(); } };
  el.onclick = e => { const t = e.target.closest('button'); if (!t) return; if (t === me.btn) return live === me ? me.pause() : me.play();
    me.now = +t.dataset.i; [...el.children].slice(1).forEach(c => c.setAttribute('aria-pressed', +c.dataset.i === me.now)); if (live === me) me.gains.forEach((g, i) => g.gain.setTargetAtTime(+(i === me.now), ac.currentTime, .006)); onPick?.(); };
  switches.push(me); return me;
}
const seen = {}, stale = {}, jobs = {};
const near = new IntersectionObserver(es => es.forEach(e => { seen[e.target.id] = e.isIntersecting; go(e.target.id); }), {rootMargin: '400px'});
function go(id) { if (!seen[id] || !stale[id] || !dec) return; const full = stale[id] === 2; stale[id] = 0; jobs[id](full); }
// The sound or the data rate changed (or only the size and colours, when looks is true)
function later(looks) { for (const id in jobs) { stale[id] = Math.max(stale[id] || 0, looks ? 1 : 2); go(id); } if (!looks) switches.forEach(s => !s.own && s.fresh()); }
const cut = p => p.subarray(N, N + pcm.length);

// 4. Even steps against squares, on a loudness (dB) ruler
const EVEN = [1, 2, 3, 4, 5, 6, 7].map(v => [v, v / 7]), SQ = [2, 3, 4, 5, 6, 7].map(v => [v, v * v / 49]);
function rulers() {
  const d = +$('lou').value / 10, v = 10 ** (d / 20), at = x => Math.max(0, (20 * Math.log10(x) + 30) / 30 * 100); $('louO').textContent = (v * 100).toFixed(v < .1 ? 1 : 0) + '% of the loudest';
  for (const [id, set, t] of [['rE', EVEN, 'tE'], ['rS', SQ, 'tS']]) {
    let near = set[0]; for (const s of set) if (Math.abs(s[1] - v) < Math.abs(near[1] - v)) near = s; const lost = v < near[1] / 2;
    $(id).innerHTML = set.map(s => `<i data-css="left:${at(s[1])}%"${s === near && !lost ? ' class="on"' : ''}><b>${s[0]}</b></i>`).join('') + `<u data-css="left:${at(v)}%"></u>`; dress($(id));
    const off = Math.round((near[1] / v - 1) * 100); $(t).textContent = lost ? 'Too quiet for any code, so it vanishes.' : `Code ${near[0]} is closest: ${off === 0 ? 'almost exact' : Math.abs(off) + '% too ' + (off > 0 ? 'loud' : 'quiet')}.`;
  }
}
$('lou').oninput = rulers;
function coarse(X, set) { let m = 0, n = 0; for (const v of X) m = Math.max(m, Math.abs(v)); const o = new Float32Array(N); if (m < 1e-5) return [o, 0];
  for (let k = 0; k < N; k++) { const v = Math.abs(X[k]) / m; if (v < set[0][1] / 2) continue; let a = set[0][1]; for (const s of set) if (Math.abs(s[1] - v) < Math.abs(a - v)) a = s[1]; o[k] = Math.sign(X[k]) * a * m; n++; } return [o, n]; }
let c4;
const work4 = () => c4 ||= [EVEN, SQ].map(set => { let n = 0; const X = blocks.map(B => { const [o, c] = coarse(B, set); n += c; return o; }); return {X, n: n / blocks.length}; });
switcher('sw4', ['Original', 'Even steps', 'Squares'], 2, () => [pcm, ...work4().map(w => cut(ULC.synth(i => w.X[i], 0, blocks.length - 1)))]);
jobs.s4 = full => { rulers(); if (full) c4 = null; const [e, q] = work4(); $('c4E').textContent = fmt(e.n); $('c4S').textContent = fmt(q.n); };

// 5. Noise fill
const only = want => cut(ULC.synth(i => dec[i].X.map((v, k) => dec[i].kind[k] & want ? v : 0), 0, dec.length - 1));
const draw5 = () => { const [g, w, h] = ctx('cv5'); g.imageSmoothingEnabled = false; g.drawImage(paint(dec, [3, 1, 2][sw5.now]), 0, 0, w, h); };
const sw5 = switcher('sw5', ['With hiss', 'No hiss', 'Only the hiss'], 0, () => [ulc.slice(), only(1), only(2)], draw5);
jobs.s5 = () => { draw5(); let c = 0, w = 0, t = 0; dec.forEach((d, i) => { t += enc[i].length; for (const x of d.toks) if (x.type === 'noise' || x.type === 'tail') { c += x.len; w += x.n; } });
  $('p5D').textContent = (c / t * 100).toFixed(1) + '%'; $('p5W').textContent = Math.round(w / dec.length / N * 100) + '%'; };

// 6. One hit in slice 6 of 24, everything else left long
const ROOM = 220, LEN6 = 24 * N; let pat = 1, sc6, hitAt, res6;
function hitSound() { const p = new Float32Array(LEN6); let r = 5; hitAt = 5.5 * N + (+$('hit').value) * 256 + 60;
  for (let i = 0; i < 9000; i++) { r = r * 16807 % 2147483647; const s = i / RATE; p[hitAt + i] = .55 * (r / 1073741823.5 - 1) * Math.exp(-s * 70) + .35 * Math.sin(2 * Math.PI * 820 * s) * Math.exp(-s * 45); } return p; }
const run6 = (p, l) => ULC.decodeSwitched(ULC.encodeSwitched(p, Array.from({length: 25}, (_, i) => i === 6 ? l : {pat: 1, scale: 0}), {room: ROOM}), LEN6).pcm;
const sw6 = switcher('sw6', ['Original', 'One long slice', 'This layout'], 2, () => [res6.p, run6(res6.p, {pat: 1, scale: 0}), res6.y]);
sw6.own = true;
function work6() { const p = hitSound(), y = run6(p, {pat, scale: +$('ovl').value}); let s = 0, q = 0; const G = 88; // the last 2 ms is hidden by the hit itself
  for (let i = hitAt - 1500; i < hitAt - G; i++) s += y[i] ** 2; for (let i = hitAt; i < hitAt + 1500 - G; i++) q += p[i] ** 2;
  res6 = {p, y, smear: Math.sqrt(s / q) * 100}; sw6.fresh(); draw6(); }
function draw6() {
  const {sizes, star} = ULC.layout(pat), sc = +$('ovl').value, [g, w, h] = ctx('cv6'), a = 5 * N, x = i => (i - a) / (2 * N) * w, mid = 44 + (h - 44) / 2, A = (h - 60) / 2 / .9;
  let at = 5.5 * N; g.font = '13px system-ui,sans-serif'; g.textAlign = 'center';
  sizes.forEach((S, i) => { g.fillStyle = css(i === star ? 'step' : 'zero'); g.fillRect(x(at) + 1, 10, x(at + S) - x(at) - 2, 20); g.globalAlpha = .1; g.fillRect(x(at) + 1, 30, x(at + S) - x(at) - 2, h - 30); g.globalAlpha = 1; at += S; });
  g.fillStyle = css('soft'); g.fillText('before', x(a + N / 4), 25); g.fillText('after', x(a + N * 1.75), 25);
  const wave = (p, col, lw, from, to, k = 1) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let i = from; i < to; i++) g.lineTo(x(i), mid - Math.max(-.95, Math.min(.95, p[i] * k)) * A); g.stroke(); };
  g.globalAlpha = .7; wave(res6.p, css('zero'), 3, a, a + 2 * N); g.globalAlpha = 1; wave(res6.y, css('stop'), 1.5, a, hitAt - 88, 4); wave(res6.y, css('wave'), 1.4, hitAt - 88, a + 2 * N);
  $('p6S').textContent = res6.smear.toFixed(1) + '%'; $('p6C').textContent = ULC.head({pat, scale: sc}).map(v => HEX[v]).join(' ');
  $('hitO').textContent = `part ${+$('hit').value + 1} of 8`; $('ovlO').textContent = sc ? `to 1/${2 ** sc}` : 'not at all';
  for (const e of $('lays').children) e.setAttribute('aria-pressed', +e.dataset.p === pat);
}
$('lays').innerHTML = Array.from({length: 15}, (_, i) => { const {sizes, star} = ULC.layout(i + 1); return `<button data-p="${i + 1}" aria-label="${i ? HEX[i + 1] : 'none'}: ${sizes.map((s, j) => (s === N ? 'whole slice' : '1/' + N / s) + (j === star ? ' marked' : '')).join(', ')}"><span>${sizes.map((s, j) => `<i data-css="flex:${s}"${j === star ? ' class="st"' : ''}></i>`).join('')}</span>${i ? HEX[i + 1] : 'none'}</button>`; }).join(''); dress($('lays'));
$('lays').onclick = e => { const t = e.target.closest('button'); if (t) { pat = +t.dataset.p; work6(); } };
$('hit').oninput = $('ovl').oninput = work6;
$('best6').onclick = () => { let best = 1e9, bp = 1; for (let q = 1; q < 16; q++) { pat = q; const p = hitSound(), y = run6(p, {pat, scale: +$('ovl').value}); let s = 0; for (let i = hitAt - 1500; i < hitAt - 88; i++) s += y[i] ** 2; if (s < best) { best = s; bp = q; } } pat = bp; work6(); };
let auto6; const total = () => enc.reduce((a, e) => a + e.length, 0);
switcher('sw6b', ['Original', 'Long slices only', 'Short when needed'], 2, () => { const c = ULC.chooseLayouts(pcm, blocks.length); auto6 = c.filter(x => x.pat > 1).length;
  $('n6').textContent = auto6 ? `${auto6} of ${c.length} slices were split, using the same total data.` : 'Nothing sudden enough here to need a short window.'; return [pcm, ulc.slice(), ULC.decodeSwitched(ULC.encodeSwitched(pcm, c, {total: total()}), pcm.length).pcm]; });
jobs.s6 = () => res6 ? draw6() : work6();

// 7. Middle and side
let c7, turn7 = 0; const width = () => +$('wid').value / 100;
const coded = (B, thr) => { let sd = 7654321; const D = B.map(X => { const d = ULC.decode(ULC.encode(X, ULC.importance(X), thr), sd); sd = d.seed; return d.X; }); return cut(ULC.synth(i => D[i], 0, B.length - 1)); };
const sw7 = switcher('sw7', ['Stereo', 'Middle only', 'Side only'], 0, () => { const k = width(), m = coded(blocks, enc.thr ?? -20), s = coded(ULC.analyse(side).map(X => X.map(v => v * k)), enc.thr ?? -20); let pk = 1; for (let i = 0; i < m.length; i++) pk = Math.max(pk, Math.abs(m[i]) + Math.abs(s[i]));
  const f = g => m.map((v, i) => g(v, s[i]) / pk); return [[f((a, z) => a + z), f((a, z) => a - z)], [f(a => a), f(a => a)], [f((a, z) => z), f((a, z) => -z)]] /* the side adds to the left ear and takes away from the right */; });
function draw7() { const [g, w, h] = ctx('cv7'), q = pcm.length / w, k = width(); for (let x = 0; x < w; x++) { let m = 0, s = 0; for (let i = x * q | 0; i < (x + 1) * q; i += 7) { m = Math.max(m, Math.abs(pcm[i] || 0)); s = Math.max(s, Math.abs(side[i] || 0) * k); }
  g.fillStyle = css7.w; g.fillRect(x, h / 2 - 1 - Math.min(1, m) * (h / 2 - 8), 1, Math.min(1, m) * (h / 2 - 8)); g.fillStyle = css7.n; g.fillRect(x, h / 2 + 1, 1, Math.min(1, s) * (h / 2 - 8)); } }
let css7;
jobs.s7 = async full => { if (full) c7 = null; css7 = {w: css('wave'), n: css('noise')}; draw7(); const me = ++turn7; if (!c7) { const v = await ask('sides', width(), enc.thr ?? -20); if (me !== turn7) return; c7 = v; } const c = c7;
  const lr = c.l + c.r + c.head, ms = c.m + c.s + c.head, top = Math.max(lr, ms), kb = n => Math.round(n * 4 / (blocks.length * N / RATE) / 1000) + ' kbps', bar = (v, col) => `<i data-css="width:${v / top * 100}%;background:var(--${col})"></i>`;
  $('bLR').innerHTML = bar(c.l, 'step') + bar(c.r, 'stop'); $('bMS').innerHTML = bar(c.m, 'wave') + bar(c.s, 'noise'); dress($('s7')); $('vLR').textContent = kb(lr); $('vMS').textContent = kb(ms);
  $('widO').textContent = width() === 0 ? 'not at all' : width() === 1 ? 'as recorded' : width() + ' times as recorded';
  let any = 0; for (let i = 0; i < side.length; i += 50) any = Math.max(any, Math.abs(side[i])); const d = Math.round((1 - ms / lr) * 100);
  $('t7').textContent = any < 1e-4 ? 'This sound is mono, so the side is silent and costs almost nothing.' : d >= 2 ? `Middle and side need ${d}% less data here.` : d <= -2 ? `Left and right now differ so much that middle and side need ${-d}% more data.` : 'There’s hardly any difference in cost here.'; };
let deb7; $('wid').oninput = () => { $('widO').textContent = width() + ' times as recorded'; clearTimeout(deb7); deb7 = setTimeout(() => { c7 = null; jobs.s7(false); sw7.fresh(); }, 120); };

// 8. The real encoder against Opus and MP3
const FMT = ['ulc', 'opus', 'mp3'], LABEL = ['Original', 'ULC', 'Opus', 'MP3']; let kb8 = 32, s8 = 'tune', got8 = {}, order = null, spec8 = {};
const bytesOf = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
let clipsJob; const clips = () => clipsJob ||= new Promise((ok, no) => { if (window.CLIPS) return ok(window.CLIPS); const e = document.createElement('script'); e.src = 'js/clips.js'; e.onload = () => window.CLIPS ? ok(window.CLIPS) : no(); e.onerror = () => { clipsJob = null; no(); }; document.body.append(e); });
function readAll(nyb, h, tally, max = 1e9) { const S = []; let p = 0, seed = 1234567, bad = ''; for (let i = 0; i < Math.min(max, h.slices); i++) { const q = ULC.readSlice(nyb, p, seed, h, tally); if (q.bad) { bad = q.bad; break; } q.at = p; S.push(q); p = q.end; seed = q.seed; } return {S, bad, end: p}; }
// Formats add a little silence at the start: slide each one until it lines up, then trim
function delayOf(ch, ref) { const a = 6000, W = 30000, R = 6000; let best = -2, lag = 0;
  const sum = (c, i) => (c[0][i] || 0) + ((c[1] || c[0])[i] || 0), mid = c => i => sum(c, i) - sum(c, i - 1), m = mid(ch), q = mid(ref), Q = Float32Array.from({length: W}, (_, i) => q(a + i)), M = Float32Array.from({length: W + 2 * R}, (_, i) => m(a - R + i));
  // Compare changes, not levels, so a drum's slow bass cycles can't match one cycle out.
  // Divide by loudness, or a loud passage in the wrong place can beat the true match
  const score = (l, st) => { let s = 0, e = 1e-9; for (let i = 0; i < W; i += st) { const v = M[i + l]; s += Q[i] * v; e += v * v; } return s / Math.sqrt(e); };
  const look = (from, to, by, st) => { best = -1e9; for (let l = Math.max(0, from); l <= Math.min(2 * R, to); l += by) { const s = score(l, st); if (s > best) { best = s; lag = l; } } };
  look(0, 2 * R, 1, 7); look(lag - 3, lag + 3, 1, 1); return lag - R; }
function trim(ch, lag, L) {
  return [ch[0], ch[1] || ch[0]].map(c => { const o = new Float32Array(L); for (let i = 0; i < L; i++) o[i] = Math.max(-1, Math.min(1, c[i + lag] || 0)); return o; }); }
const refs = {}, refOf = s => refs[s] ||= (async () => { const m = await music(s), L = Math.round((s === 'tune' ? 7.68 : 3.84) * RATE); return [0, 1].map(c => m.mid.slice(0, L).map((v, i) => c ? v - m.side[i] : v + m.side[i])); })();
// A format's delay is the same whatever the sound, so measure it on the tune: drums are too repetitive to match safely
const lags = {}; async function native(C, s, k, f) { const a = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(bytesOf(C[s][k][f]).buffer); return Array.from({length: a.numberOfChannels}, (_, i) => a.getChannelData(i)); }
async function get8() { const s = s8, k = kb8, key = s + k; if (got8[key]) return got8[key];
  const C = await clips(), ref = await refOf(s), L = ref[0].length, out = [ref], sizes = [];
  for (const f of FMT) { const by = bytesOf(C[s][k][f]); sizes.push(by.length); let ch = null;
    try { if (f === 'ulc') { const {h, nyb} = ULC.openFile(by); ch = trim(ULC.render(readAll(nyb, h).S, h), h.size, L); }
      else { const lag = lags[f + k] ??= delayOf(await native(C, 'tune', k, f), await refOf('tune')); ch = trim(await native(C, s, k, f), lag, L); } } catch {}
    out.push(ch || [new Float32Array(L), new Float32Array(L)]); if (!ch) out.missing = f; }
  out.sizes = sizes; return got8[key] = out; }
const sw8 = switcher('sw8', LABEL, 1, () => got8[s8 + kb8], () => draw8()); sw8.own = true;
function draw8() { const p = got8[s8 + kb8], [g, w, h] = ctx('cv8'); if (!p) return; if (order) { g.fillStyle = '#cfc8f3'; g.font = '600 16px system-ui,sans-serif'; g.textAlign = 'center'; g.fillText('Map hidden while you listen', w / 2, h / 2 + 5); return; }
  const key = s8 + kb8 + sw8.now, im = spec8[key] ||= paint(ULC.analyse(p[sw8.now][0].map((v, i) => (v + p[sw8.now][1][i]) / 2)).map(X => ({X, kind: new Uint8Array(N).fill(1)}))); g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, w, h); }
async function show8() { const want = s8 + kb8; try { const p = await get8(); if (want !== s8 + kb8) return; const k = Math.round(p.sizes.reduce((a, v) => a + v) / 3 / 1000), sec = p[0][0].length / RATE;
    $('n8').textContent = `Each file is about ${k} KB for ${sec.toFixed(1)} seconds: ULC ${(p.sizes[0] / 125 / sec).toFixed(0)}, Opus ${(p.sizes[1] / 125 / sec).toFixed(0)} and MP3 ${(p.sizes[2] / 125 / sec).toFixed(0)} kbps. Dark areas at the top of the map are high sounds that were thrown away.` + (p.missing ? ` This browser can’t play the ${p.missing === 'mp3' ? 'MP3' : 'Opus'} clip.` : '');
    sw8.fresh(); draw8(); if (!dOpen || dKey !== s8 + kb8) damage(); } catch { $('n8').textContent = 'The comparison clips didn’t load. Reload the page to try again.'; } }
const press = (id, v) => { for (const e of $(id).children) e.setAttribute('aria-pressed', Object.values(e.dataset)[0] === String(v)); };
$('kb8').onclick = e => { const t = e.target.closest('button'); if (t) { kb8 = +t.dataset.k; press('kb8', kb8); show8(); } };
$('snd8').onclick = e => { const t = e.target.closest('button'); if (t) { s8 = t.dataset.s; press('snd8', s8); sw8.at = 0; show8(); } };
$('blind').onclick = () => { if (order) { const was = order; order = null; sw8.label(LABEL); $('blind').textContent = 'Hide the names'; $('guess').textContent = was.map((v, i) => `${'ABC'[i]} was ${LABEL[v]}`).join(', ') + '.'; }
  else { order = [1, 2, 3].map(v => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(v => v[1]); sw8.now = 0; if (live === sw8) sw8.gains.forEach((g, i) => g.gain.setTargetAtTime(+!i, ac.currentTime, .006)); sw8.label(['Original', 'A', 'B', 'C'], [0, ...order]); $('blind').textContent = 'Show the names'; $('guess').textContent = 'Which sounds closest to the original?'; } draw8(); };
jobs.s8 = full => { if (full && got8[s8 + kb8]) return draw8(), drawD(); show8(); };

// Damage: read on from the broken nybble exactly as a player would
let dOpen, dKey, dGood, dBad, dAt = 0, dSpot, dInfo;
const swD = switcher('swD', ['Undamaged', 'Damaged'], 1, () => { if (!dOpen) return null; const L = dOpen.h.slices, pad = S => { const o = ULC.render(S, dOpen.h); return o.map(c => { const q = new Float32Array(L * N); q.set(c); return q.map(v => Math.max(-.9, Math.min(.9, v))); }); }; return [pad(dGood.S), pad(dBad.S)]; }); swD.own = true;
async function damage(spot, flip) { const C = await clips(), key = s8 + kb8; if (dKey !== key) { dOpen = ULC.openFile(bytesOf(C[s8][kb8].ulc)); dGood = readAll(dOpen.nyb, dOpen.h); dKey = key; }
  const total = dGood.end, i = spot ?? Math.min(total - 1, Math.floor(+$('dmg').value / 1000 * total)), z = dOpen.nyb.slice(), was = z[i]; z[i] ^= flip || 1 + i * 7 % 15; dBad = readAll(z, dOpen.h); dSpot = i;
  let a = 0; while (a + 1 < dGood.S.length && dGood.S[a + 1].at <= i) a++; let back = dBad.S.findIndex((s, j) => j > a && s.at === dGood.S[j]?.at), heard = dBad.S.length, L = dGood.S.length; if (back < 0 && !dBad.bad && a === L - 1) back = L;
  dInfo = {a, back, heard, L}; const pct = n => (n * N / RATE).toFixed(1) + ' seconds'; $('dmgO').textContent = `${fmt(i + 1)} of ${fmt(total)}`;
  $('tD').textContent = `${HEX[was]} became ${HEX[z[i]]} in slice ${a + 1} of ${L}. ` + (dBad.bad ? `The player lost its place${heard > a ? `, read ${heard - a} slice${heard - a > 1 ? 's' : ''} of nonsense` : ''}, then met a code that made no sense and gave up. The last ${pct(L - heard)} are gone.` : back === a + 1 || back === L ? 'The slice kept its length, so only that slice sounds wrong. You may not even notice.' : back > 0 ? `The player read ${back - a} slices wrongly, then found its place again by luck.` : 'The player lost its place and read nonsense to the end.');
  swD.at = Math.max(0, a * N / RATE - .8); if (live === swD) { swD.cache = null; stopSw(); swD.play(); } else swD.cache = null; drawD(); }
function drawD() { if (!dInfo) return; const [g, w, h] = ctx('cvD'), {a, back, heard, L} = dInfo, x = i => i / L * w, W = w / L; for (let i = 0; i < L; i++) { const gone = i >= heard, hurt = i >= a && (back < 0 || i < back); g.fillStyle = css8(gone ? 'zero' : hurt ? 'stop' : 'wave'); g.globalAlpha = gone ? .25 : 1; g.fillRect(x(i), gone ? h - 14 : 12, Math.max(1, W - 1), gone ? 6 : h - 20); } g.globalAlpha = 1; }
const css8 = (() => { let k = '', c = {}; return v => { const n = css('bg'); if (n !== k) { k = n; c = {}; } return c[v] ||= css(v); }; })();
let debD; $('dmg').oninput = () => { clearTimeout(debD); debD = setTimeout(() => damage(), 60); };
$('hitN').onclick = () => { $('dmg').value = Math.floor(Math.random() * 1001); damage(dGood ? Math.min(dGood.end - 1, Math.floor(+$('dmg').value / 1000 * dGood.end)) : undefined, 1 + Math.floor(Math.random() * 15)); };

// 9. Open a .ulc file
let f9, turn9 = 0, i9 = 0, t9 = 0, live9 = false; const PLAY9 = 60; // seconds of sound to unpack
let sw9 = null;
async function open9(by, name) { const me = ++turn9; if (sw9 && live === sw9) stopSw(); let o; try { o = ULC.openFile(by); } catch (e) { $('m9').textContent = e.message === 'magic' ? 'That isn’t a ULC file: it doesn’t start with ULC2.' : 'That file’s header doesn’t make sense, so it can’t be opened.'; return; }
  const {h, nyb} = o, tally = {}, keep = Math.min(h.slices, Math.ceil(PLAY9 * h.rate / h.size)), S = [], at = [], pats = []; let p = 0, seed = 1234567, bad = '', split = 0;
  for (let i = 0; i < h.slices; i++) { const q = ULC.readSlice(nyb, p, seed, h, tally); if (q.bad) { bad = q.bad; break; } at.push([p, seed]); pats.push(q.ctrl.pat); if (q.ctrl.pat > 1) split++; if (i < keep) S.push(q); p = q.end; seed = q.seed;
    if (i % 60 === 59) { $('m9').textContent = `Reading slice ${fmt(i + 1)} of ${fmt(h.slices)}…`; await new Promise(r => setTimeout(r)); if (me !== turn9) return; } }
  if (!at.length) { $('m9').textContent = 'The first slice is damaged, so there’s nothing to play.'; return; }
  at.push([p, seed]); const pcm = ULC.render(S, h); for (const c of pcm) for (let i = 0; i < c.length; i++) c[i] = Math.max(-1, Math.min(1, c[i])); f9 = {h, nyb, at, pats, pcm, n: at.length - 1}; i9 = Math.min(f9.n - 1, 11); t9 = 0; $('out9').hidden = false;
  const secs = f9.n * h.size / h.rate, mm = `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
  const facts = [[name, 'file'], [secs < 60 ? secs.toFixed(1) + ' s' : mm, 'length'], [Math.round(p * 4 / secs / 1000) + ' kbps', 'actual data rate'], [h.chans === 1 ? 'Mono' : h.chans === 2 ? 'Stereo' : h.chans + ' channels', 'sound'], [fmt(h.rate) + ' Hz', 'sample rate'], [fmt(h.size), 'waves per slice'], [fmt(f9.n), 'slices'], [fmt(split), 'slices split into short windows'], [(p * 4 / (f9.n * h.size * h.chans * 16) * 100).toFixed(1) + '%', 'of the uncompressed size']];
  $('facts').replaceChildren(...facts.map(([v, l]) => { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = v; d.append(b, l); return d; }));
  const T = [['wave', 'Waves', tally.wave], ['zero', 'Skips', tally.zero], ['noise', 'Hiss', (tally.noise || 0) + (tally.tail || 0)], ['step', 'Volume steps', tally.step], ['stop', 'Stops', tally.stop], ['head', 'The rest', (tally.head || 0) + (tally.pad || 0)]], sum = T.reduce((a, t) => a + (t[2] || 0), 0), top = Math.max(...T.map(t => t[2] || 0));
  $('spend').innerHTML = T.map(([k, l, v = 0]) => `<div class="k-${k}"><span>${l}</span><div><i data-css="width:${v / top * 100}%"></i></div><span>${(v / sum * 100).toFixed(1)}%</span></div>`).join(''); dress($('spend'));
  $('m9').textContent = (bad ? `The file is damaged after slice ${fmt(f9.n)}, so reading stopped there. ` : '') + (h.slices > keep ? `Playing the first ${PLAY9} seconds. ` : '') + 'Your sounds stay on this device. They’re never uploaded or kept.';
  if (!sw9) { sw9 = switcher('sw9', ['Both', 'Middle', 'Side'], 0, () => { const c = f9.pcm; if (c.length < 2) return [c]; const m = c[0].map((v, i) => (v + c[1][i]) / 2), s = c[0].map((v, i) => (v - c[1][i]) / 2); return [[c[0], c[1]], m, [s, s.map(v => -v)]]; }); sw9.own = true; const pl = sw9.play; sw9.play = () => { pl(); run9(); }; }
  sw9.now = 0; sw9.rate = Math.min(192000, Math.max(8000, h.rate)); sw9.cache = null; sw9.at = 0; sw9.label(h.chans > 1 ? ['Both', 'Middle', 'Side'] : ['Sound']); $('sl9').max = f9.n; slice9(i9); }
function draw9() { if (!f9) return; const [g, w, h] = ctx('cv9'), {at, pats, n} = f9; let top = 1; for (let i = 0; i < n; i++) top = Math.max(top, at[i + 1][0] - at[i][0]);
  const cz = css8('wave'), cs = css8('step'), W = w / n; for (let x = 0; x < Math.min(w, n); x++) { const a = n > w ? Math.floor(x * n / w) : x, z = n > w ? Math.max(a + 1, Math.floor((x + 1) * n / w)) : a + 1; let m = 0, sp = false; for (let i = a; i < z; i++) { m = Math.max(m, at[i + 1][0] - at[i][0]); sp ||= pats[i] > 1; } const y = m / top * (h - 12); g.fillStyle = sp ? cs : cz; g.fillRect(n > w ? x : x * W, h - y, n > w ? 1 : Math.max(1, W - 1), y); }
  g.strokeStyle = css8('ink'); g.lineWidth = 2; const s = Math.max(5, W); g.strokeRect(Math.max(1, Math.min(w - s - 1, i9 * W)), 1, s, h - 2);
  if (live === sw9 && sw9) { g.fillStyle = css8('noise'); g.fillRect(shown(sw9.pos()) * f9.h.rate / f9.h.size * W - 1, 0, 3, h); } }
function run9() { if (live9) return; live9 = true; const f = () => { draw9(); if (live === sw9) requestAnimationFrame(f); else live9 = false; }; requestAnimationFrame(f); }
let toks9 = [];
function slice9(i) { i9 = Math.max(0, Math.min(f9.n - 1, i)); $('sl9').value = i9 + 1; $('sl9O').textContent = `${fmt(i9 + 1)} of ${fmt(f9.n)}`; const {h, nyb, at} = f9, q = ULC.readSlice(nyb, ...at[i9], h), sizes = ULC.layout(q.ctrl.pat, h.size).sizes; toks9 = [];
  const tiles = t => { toks9.push(t); let o = ''; for (let k = t.at; k < t.at + t.len; k++) o += `<button tabindex="-1" data-j="${toks9.length - 1}" class="k-${t.type}${k === t.at ? ' a' : ''}${k === t.at + t.len - 1 ? ' e' : ''}">${HEX[nyb[k]]}</button>`; return o; };
  let o = '<h4>Header</h4>' + tiles({type: 'head', at: at[i9][0], len: q.ctrl.pat > 1 ? 2 : 1, ctrl: q.ctrl}); const nm = c => h.chans === 1 ? 'Sound' : (c % 2 ? 'Side' : c === h.chans - 1 ? 'Single channel' : 'Middle') + (h.chans > 2 ? ` ${(c >> 1) + 1}` : '');
  q.chans.forEach((ws, c) => ws.forEach((d, k) => { o += `<h4>${nm(c)}${sizes.length > 1 ? `, window ${k + 1} of ${sizes.length}: ${fmt(sizes[k])} waves` : ''}</h4>`; for (const t of d.toks) if (t.type !== 'left') { t.M = sizes[k]; o += tiles(t); } }));
  $('tape9').innerHTML = o; $('tape9').scrollTop = 0; tell9(0); draw9(); }
function tell9(j) { t9 = j; const t = toks9[j], {h, nyb} = f9; let first = true; for (const e of $('tape9').querySelectorAll('button')) { const on = +e.dataset.j === j; e.classList.toggle('cur', on); e.tabIndex = on && first ? 0 : -1; if (on) first = false; } let c, w;
  if (t.type === 'head') { const {pat, scale} = t.ctrl, L = ULC.layout(pat, h.size); c = ULC.head(t.ctrl).map(v => HEX[v]).join(' '); w = (pat === 1 ? 'One long slice' : `Split into ${L.sizes.length} windows of ${L.sizes.map(fmt).join(', ')} waves`) + `. ${scale ? `The join before ${pat === 1 ? 'it' : 'window ' + (L.star + 1)} is shortened to 1/${2 ** scale}.` : 'The join isn’t shortened.'}`; }
  else [c, w] = words(t, nyb, t.M, h.rate); $('say9').className = 'k-' + t.type; $('say9').innerHTML = `<h3>${NAME[t.type]}${c ? ': ' + c : ''}</h3><p>${w}</p>`; }
arrows('tape9', t => tell9(+t.dataset.j));
$('tape9').onclick = e => { const t = e.target.closest('button'); if (t) tell9(+t.dataset.j); };
$('sl9').oninput = () => slice9(+$('sl9').value - 1);
$('cv9').onclick = e => { if (!f9) return; slice9(Math.floor(e.offsetX / $('cv9').clientWidth * f9.n)); const was = live === sw9; if (was) stopSw(); const t = i9 * f9.h.size / f9.h.rate; sw9.at = t < f9.pcm[0].length / f9.h.rate ? t : 0; if (was) sw9.play(); };
const file9 = async f => { if (f) open9(new Uint8Array(await f.arrayBuffer()), f.name); };
$('ulcIn').onchange = e => { file9(e.target.files[0]); e.target.value = ''; };
$('samp').onclick = async () => { try { open9(bytesOf((await clips()).drums[64].ulc), 'Drums sample'); } catch { $('m9').textContent = 'The sample didn’t load. Reload the page to try again.'; } };
$('s9').ondragover = e => { e.preventDefault(); $('s9').classList.add('over'); }; $('s9').ondragleave = () => $('s9').classList.remove('over'); $('s9').ondrop = e => { e.preventDefault(); $('s9').classList.remove('over'); file9(e.dataTransfer.files[0]); };
jobs.s9 = () => f9 ? draw9() : $('samp').click();
for (const id in jobs) near.observe($(id));

// ---------- Go ----------
const all = () => { if (!dec) return; drawMap(); draw2(); show(false); later(true); };
const sizes = new ResizeObserver(all); sizes.observe(document.body);
const theme = new MutationObserver(all); theme.observe(root, {attributes: true, attributeFilter: ['data-theme']}); matchMedia('(prefers-color-scheme:dark)').addEventListener('change', all);
load(music($('src').value));
}
