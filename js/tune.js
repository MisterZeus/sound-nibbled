// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0: https://mozilla.org/MPL/2.0/
// ---------- Sounds made in code ----------
function make(kind, RATE = 44100) {
  const secs = kind === 'drums' ? 7.68 : 15.36, L = Math.round(secs * RATE), o = new Float32Array(L), d2 = new Float32Array(L), beat = .48;
  let r = 9; const rnd = () => (r = r * 16807 % 2147483647) / 1073741823.5 - 1;
  const add = (t, d, f, pan = 0) => { const a = Math.round(t * RATE), n = Math.min(L - a, Math.round(d * RATE)); for (let i = 0; i < n; i++) { const v = f(i / RATE) * Math.min(1, (n - i) / 400); o[a + i] += v; d2[a + i] += v * pan; } };
  const mf = m => 440 * 2 ** ((m - 69) / 12), T = 2 * Math.PI;
  const kick = t => add(t, .3, s => .62 * Math.sin(T * (48 * s + 5.5 * (1 - Math.exp(-s * 28)))) * Math.exp(-s * 11));
  const snare = t => add(t, .25, s => (.26 * rnd() * Math.exp(-s * 20) + .22 * Math.sin(T * 190 * s) * Math.exp(-s * 26)));
  const hat = (t, v) => { let p = 0; add(t, .09, s => { const w = rnd(), h = w - p; p = w; return v * h * Math.exp(-s * 60); }, .45); };
  const pluck = (t, m, v) => { const f = mf(m); add(t, 1.1, s => { let y = 0; for (let h = 1; h < 8 && h * f < 16000; h++) y += Math.sin(T * f * h * s) / h * Math.exp(-s * (2.6 + h * 1.5)); return v * y * Math.min(1, s * 300); }, m % 2 ? .5 : -.35); };
  const beats = Math.round(secs / beat);
  for (let b = 0; b < beats; b++) {
    const t = b * beat, drums = kind === 'drums';
    if (b % 4 === 0 || b % 8 === 6 || (drums && b % 8 === 3)) kick(t + (drums && b % 8 === 3 ? beat / 2 : 0)); if (b % 4 === 2) snare(t);
    hat(t, .07); hat(t + beat / 2, .12); if (drums && b % 4 === 3) { hat(t + beat / 4, .06); hat(t + beat * .75, .06); }
  }
  if (kind !== 'drums') {
    const ch = [[50, 57, 62, 66, 69], [47, 57, 62, 66, 71], [43, 55, 62, 67, 71], [45, 57, 61, 64, 71]];
    const tune = [78, 0, 76, 74, 0, 69, 71, 74, 78, 0, 81, 78, 76, 0, 74, 0, 79, 0, 78, 74, 0, 71, 74, 76, 73, 0, 76, 81, 79, 0, 76, 73];
    for (let c = 0; c < 8; c++) {
      const t = c * 4 * beat, n = ch[c % 4];
      n.slice(1).forEach((m, i) => { const f = mf(m); add(t, 4 * beat, s => { const e = Math.min(1, s * 5) * Math.min(1, (4 * beat - s) * 5); return e * .036 * (Math.sin(T * f * s) + Math.sin(T * f * 1.004 * s + i) + .4 * Math.sin(T * f * 2 * s) + .18 * Math.sin(T * f * 3 * s)); }, i * .5 - .75); });
      for (const k of [0, 1.5, 2, 3.5]) { const f = mf(n[0] - 12); add(t + k * beat, .42, s => .2 * (Math.sin(T * f * s) + .5 * Math.sin(T * f * 2 * s) + .2 * Math.sin(T * f * 3 * s)) * Math.exp(-s * 4) * Math.min(1, s * 200)); }
    }
    for (let i = 0; i < 64; i++) { const m = tune[i % 32]; if (m) pluck(i * beat / 2, m, i % 2 ? .11 : .15); }
  }
  let p = 0; for (let i = 0; i < L; i++) p = Math.max(p, Math.abs(o[i]) + Math.abs(d2[i])); for (let i = 0; i < L; i++) { o[i] *= .9 / p; d2[i] *= .9 / p; }
  return {mid: o, side: d2}; // left = mid + side, right = mid - side
}
