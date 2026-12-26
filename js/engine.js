// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0: https://mozilla.org/MPL/2.0/
/* ULC in plain JavaScript, written from FormatSpecs.md and ulcDecoder.c
   (Aikku93/ulc-codec, Unlicense). One channel at a time: stereo is two of these, mid and side.
   Block b covers samples (b-1)N to (b+1)N, so neighbours overlap by half. */
const ULC = (() => {
  const N = 2048, RATE = 44100, LOG = Math.log;

  // --- MDCT: a DCT-IV done with an N/2-point complex FFT ---
  const H = N / 2, tc = new Float64Array(H), ts = new Float64Array(H), win = new Float64Array(N);
  for (let n = 0; n < H; n++) { const a = -Math.PI * (8 * n + 1) / (8 * N); tc[n] = Math.cos(a); ts[n] = Math.sin(a); }
  for (let n = 0; n < N; n++) win[n] = Math.sin(Math.PI * (n + .5) / (2 * N));
  const rev = new Uint16Array(H), bits = Math.log2(H), fc = new Float64Array(H / 2), fs = new Float64Array(H / 2);
  for (let i = 0; i < H; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i >> b & 1) r |= 1 << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < H / 2; i++) { fc[i] = Math.cos(2 * Math.PI * i / H); fs[i] = -Math.sin(2 * Math.PI * i / H); }
  const re = new Float64Array(H), im = new Float64Array(H);
  function dct4(x) {
    for (let n = 0; n < H; n++) {
      const a = x[2 * n], b = x[N - 1 - 2 * n], j = rev[n];
      re[j] = a * tc[n] - b * ts[n]; im[j] = a * ts[n] + b * tc[n];
    }
    for (let s = 2; s <= H; s *= 2) {
      const h = s / 2, st = H / s;
      for (let i = 0; i < H; i += s) for (let k = 0; k < h; k++) {
        const c = fc[k * st], d = fs[k * st], p = i + k, q = p + h;
        const r = re[q] * c - im[q] * d, m = re[q] * d + im[q] * c;
        re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m;
      }
    }
    for (let k = 0; k < H; k++) {
      x[2 * k] = re[k] * tc[k] - im[k] * ts[k];
      x[N - 1 - 2 * k] = -(re[k] * ts[k] + im[k] * tc[k]);
    }
  }
  const tmp = new Float64Array(N);
  // The encoder carries all the scaling, and ULC flips the sign of the usual formula.
  function mdct(pcm, start) {
    const g = i => pcm[start + i] || 0, w = i => i < N ? win[i] : win[2 * N - 1 - i];
    for (let n = 0; n < H; n++) {
      const c = N + H - 1 - n, d = N + H + n, a = n, b = N - 1 - n;
      tmp[n] = -g(c) * w(c) - g(d) * w(d);
      tmp[H + n] = g(a) * w(a) - g(b) * w(b);
    }
    dct4(tmp);
    const X = new Float32Array(N);
    for (let k = 0; k < N; k++) X[k] = -tmp[k] * 2 / N;
    return X;
  }
  // Raw waves, no window: 2N samples
  function imdct(X) {
    for (let k = 0; k < N; k++) tmp[k] = -X[k];
    dct4(tmp);
    const y = new Float32Array(2 * N);
    for (let n = 0; n < H; n++) {
      y[n] = tmp[H + n]; y[N - 1 - n] = -tmp[H + n];
      y[N + H - 1 - n] = -tmp[n]; y[N + H + n] = -tmp[n];
    }
    return y;
  }
  // Overlap-add blocks from..to of X into samples (from-1)N .. (to+1)N
  function synth(get, from, to) {
    const out = new Float32Array((to - from + 2) * N);
    for (let b = from; b <= to; b++) {
      const X = get(b); if (!X) continue;
      const y = imdct(X), o = (b - from) * N;
      for (let n = 0; n < N; n++) { out[o + n] += y[n] * win[n]; out[o + N + n] += y[N + n] * win[N - 1 - n]; }
    }
    return out;
  }
  function analyse(pcm) {
    const blocks = [], count = Math.ceil(pcm.length / N) + 1;
    for (let b = 0; b < count; b++) blocks.push(mdct(pcm, (b - 1) * N));
    return blocks;
  }

  // --- What matters to the ear (deliberately simple) ---
  const hz = k => (k + .5) * RATE / 2 / N, bark = f => 6 * Math.asinh(f / 600);
  const NB = 26, tables = {};
  function table(M) { // which band each wave belongs to, and how hard it is to hear
    if (tables[M]) return tables[M];
    const band = new Uint8Array(M), ath = new Float32Array(M);
    for (let k = 0; k < M; k++) {
      const h = (k + .5) * RATE / 2 / M, f = h / 1000; band[k] = Math.min(NB - 1, bark(h));
      ath[k] = Math.min(70, Math.max(0, 3.64 * f ** -.8 - 6.5 * Math.exp(-.6 * (f - 3.3) ** 2) + .001 * f ** 4));
    }
    return tables[M] = {band, ath};
  }
  function importance(X) {
    const N = X.length, {band: bandOf, ath} = table(N);
    const e = new Float64Array(NB).fill(1e-14), c = new Float64Array(NB), g = new Float64Array(NB), m = new Float64Array(NB), out = new Float32Array(N);
    for (let k = 0; k < N; k++) { e[bandOf[k]] += X[k] * X[k]; c[bandOf[k]]++; g[bandOf[k]] += LOG(X[k] * X[k] + 1e-14); }
    for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
      const d = i - j; m[i] += e[j] / Math.max(1, c[j]) * 10 ** (-(d > 0 ? 1.2 * d : -2.5 * d));
    }
    // Hiss-like bands above 2 kHz count for less: noise fill can stand in for them
    const hiss = e.map((v, i) => i < bark(2000) || !c[i] ? 0 : 12 * Math.min(1, Math.exp(g[i] / c[i]) / (v / c[i]) / .28));
    for (let k = 0; k < N; k++) {
      const p = X[k] * X[k];
      out[k] = p < 1e-10 ? -999 : 10 * Math.log10(p) - 6 * Math.log10(m[bandOf[k]]) - .45 * ath[k] - hiss[bandOf[k]];
    }
    return out;
  }

  // --- Encoder ---
  const level = (v, max) => v >= .5 ? Math.min(max, Math.floor(.5 + Math.sqrt(v - .25))) : 0;
  const quant = v => { const q = level(Math.abs(v), 7); return v < 0 ? -q : q; };
  function geo(X, a, n) { let s = 0; for (let i = a; i < a + n; i++) s += LOG(Math.abs(X[i]) + 1e-9); return Math.exp(s / n); }
  function encode(X, imp, thr, noise = true) {
    return Uint8Array.from([0, ...codes(X, imp, thr, noise)]); // header 0: one long window, full overlap
  }
  function codes(X, imp, thr, noise = true) {
    const N = X.length, o = [];
    let next = 0, prev = -1, zs = -1, lo = 1e9, hi = -1e9;
    const zone = (a, end, qi) => {
      const S = 2 ** qi;
      for (let i = a; i < end; i++) {
        if (imp[i] < thr || Math.abs(X[i] * S) < 2.5) continue;
        let gap = i - next;
        while (gap) {
          if (gap <= 2) {
            const q = []; for (let j = 0; j < gap; j++) q.push(quant(X[next + j] * S));
            if (q.every(v => Math.abs(v) > 1)) { q.forEach(v => o.push(v & 15)); next += gap; break; }
          }
          let n;
          if (noise && gap >= 16) {
            n = Math.min(gap, 527);
            const v = level(geo(X, next, n) * S * 4, 8);
            if (v) { const c = n - 16; o.push(8, c >> 5, c >> 1 & 15, (v - 1) << 1 | c & 1); next += n; gap -= n; continue; }
          }
          if (gap >= 33) { n = Math.min(gap, 288); o.push(1, (n - 33) >> 4, (n - 33) & 15); }
          else { n = Math.min(gap, 16); o.push(0, n - 1); }
          next += n; gap -= n;
        }
        o.push(quant(X[i] * S) & 15); next = i + 1;
      }
    };
    const flush = end => {
      const qi = Math.max(5, Math.min(31, Math.floor(5 - Math.log2(hi * 2 / 3)))), s = qi - 5;
      if (qi !== prev) { if (prev >= 0) o.push(15); if (s < 14) o.push(s); else o.push(14, s - 14); prev = qi; }
      zone(zs, end, qi);
    };
    for (let i = 0; i < N; i++) {
      if (imp[i] < thr) continue;
      const a = Math.abs(X[i]);
      if (zs >= 0 && Math.max(hi, a) > 4 * Math.min(lo, a)) { flush(i); zs = -1; }
      if (zs < 0) { zs = i; lo = hi = a; } else { lo = Math.min(lo, a); hi = Math.max(hi, a); }
    }
    if (zs >= 0) flush(N);
    const n = N - next;
    if (n > 4) {
      if (prev >= 0) o.push(15);
      let v = 0, d = 0;
      if (noise && prev >= 0 && n >= 16) { // fit a fading line to the tail's loudness
        let sx = 0, sy = 0, sxx = 0, sxy = 0;
        for (let i = 0; i < n; i++) { const y = LOG(Math.abs(X[next + i]) + 1e-9); sx += i; sy += y; sxx += i * i; sxy += i * y; }
        const m = (n * sxy - sx * sy) / (n * sxx - sx * sx), c = (sy - m * sx) / n;
        v = level(Math.exp(c) * 2 ** prev * 16, 16);
        d = Math.min(255, Math.round(Math.sqrt((1 - Math.exp(Math.min(0, m))) * 2 ** 19)));
      }
      if (v) o.push(15, v - 1, d >> 4, d & 15); else o.push(14, 15);
    } else if (n > 0) o.push(0, n - 1);
    return o;
  }
  // One cut-off for the whole sound, searched until the average rate fits
  function encodeAll(blocks, imps, kbps) {
    const want = kbps * 1000 / 4 * blocks.length * N / RATE;
    let lo = -120, hi = 60, best = null;
    for (let i = 0; i < 11; i++) {
      const t = (lo + hi) / 2; let size = 0;
      const enc = blocks.map((X, b) => { const e = encode(X, imps[b], t); size += e.length; return e; });
      if (size > want) lo = t; else { hi = t; best = enc; best.thr = t; }
    }
    return best || blocks.map((X, b) => encode(X, imps[b], hi));
  }

  // --- Decoder. Also returns every code it read, so the page can show them. ---
  function decode(nyb, seed = 1234567, from = 0, N = 2048, tally = null) { // from > 0 reads one short window of N waves
    const X = new Float32Array(N), kind = new Uint8Array(N), toks = [];
    let p = from, k = 0, Q = 0, qi = 0, bad = '';
    const rd = () => p < nyb.length ? nyb[p++] : (bad = 'short', 0);
    const flip = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed < 0; };
    const add = (type, at, o) => tally ? tally[type] = (tally[type] || 0) + p - at : toks.push({ type, at, len: p - at, k0: k, n: 0, Q, qi, ...o });
    const setQ = s => { qi = 5 + s; Q = 2 ** -qi; };
    if (!from) { rd(); add('head', 0); }
    let at = p, s = rd(), done = false;
    if (s === 15) { bad = 'code'; }
    else if (s === 14) { s = rd(); if (s === 15) { add('stop', at, { n: N }); done = true; } else if (s > 12) bad = 'code'; else { setQ(14 + s); add('step', at, { first: 1 }); } }
    else { setQ(s); add('step', at, { first: 1 }); }
    while (!done && !bad && k < N) {
      at = p; const v = rd();
      if (bad) break;
      if (v === 0 || v === 1) {
        const n = v ? (rd() << 4 | rd()) + 33 : rd() + 1;
        if (bad) break; if (k + n > N) { bad = 'long'; break; }
        add('zero', at, { n }); k += n;
      } else if (v === 8) {
        const z = rd(), y = rd(), x = rd(), n = (z << 5 | y << 1 | x & 1) + 16, l = ((x >> 1) + 1) ** 2 * Q / 4;
        if (bad) break; if (k + n > N) { bad = 'long'; break; }
        add('noise', at, { n, amp: l });
        let a = l; for (let i = 0; i < n; i++, k++) { if (flip()) a = -a; X[k] = a; kind[k] = 2; }
      } else if (v === 15) {
        const a = rd();
        if (a === 15) {
          const z = rd(), d = rd() << 4 | rd(), amp = (z + 1) ** 2 * Q / 16, r = 1 - d * d * 2 ** -19;
          if (bad) break;
          add('tail', at, { n: N - k, amp, r }); let f = amp;
          for (; k < N; k++) { if (flip()) f = -f; X[k] = f; kind[k] = 2; f *= r; }
        } else if (a === 14) {
          const b = rd(); if (bad) break;
          if (b === 15) { add('stop', at, { n: N - k }); k = N; }
          else if (b > 12) bad = 'code';
          else { setQ(14 + b); add('step', at); }
        } else { if (bad) break; setQ(a); add('step', at); }
      } else {
        const c = v > 7 ? v - 16 : v; X[k] = c * Math.abs(c) * Q; kind[k] = 1;
        add('wave', at, { n: 1, c, val: X[k] }); k++;
      }
    }
    if (tally) return { X, kind, toks, bad, used: p, seed };
    if (bad) toks.push({ type: 'bad', at: Math.min(at, nyb.length - 1), len: Math.max(1, nyb.length - at), k0: k, n: 0, Q, qi, why: bad });
    else if (p < nyb.length) toks.push({ type: 'left', at: p, len: nyb.length - p, k0: N, n: 0, Q, qi });
    return { X, kind, toks, bad, used: p, seed };
  }
  // --- Window switching: a slice can split into 2 to 4 shorter windows ---
  // Second header nybble -> sizes as N >> shift. The starred window is popcount(bits 1-3) - 1.
  const SHIFT = {1: [0], 2: [1, 1], 4: [2, 2, 1], 6: [1, 2, 2], 8: [3, 3, 2, 1], 10: [2, 3, 3, 1], 12: [1, 3, 3, 2], 14: [1, 2, 3, 3]};
  function layout(pat, N = 2048) {
    if (pat === 1) return { sizes: [N], star: 0 };
    const sizes = SHIFT[pat & 14].map(s => N >> s);
    return { sizes, star: (pat >> 3 & 1) + (pat >> 2 & 1) + (pat >> 1 & 1) - 1 + (pat & 1) };
  }
  const plans = {};
  function plan(S) { // the same transform as above, at any size
    if (plans[S]) return plans[S];
    const h = S / 2, lg = Math.log2(h), rv = new Uint16Array(h), c = new Float64Array(h), s = new Float64Array(h), t = new Float64Array(S), R = new Float64Array(h), I = new Float64Array(h);
    for (let n = 0; n < h; n++) { const a = -Math.PI * (8 * n + 1) / (8 * S); c[n] = Math.cos(a); s[n] = Math.sin(a); let q = 0; for (let b = 0; b < lg; b++) if (n >> b & 1) q |= 1 << (lg - 1 - b); rv[n] = q; }
    const wc = Float64Array.from({length: h / 2}, (_, i) => Math.cos(2 * Math.PI * i / h)), ws = Float64Array.from({length: h / 2}, (_, i) => -Math.sin(2 * Math.PI * i / h));
    const run = () => {
      for (let n = 0; n < h; n++) { const a = t[2 * n], b = t[S - 1 - 2 * n], j = rv[n]; R[j] = a * c[n] - b * s[n]; I[j] = a * s[n] + b * c[n]; }
      for (let z = 2; z <= h; z *= 2) { const g = z / 2, st = h / z; for (let i = 0; i < h; i += z) for (let k = 0; k < g; k++) {
        const x = wc[k * st], y = ws[k * st], p = i + k, q = p + g, u = R[q] * x - I[q] * y, v = R[q] * y + I[q] * x; R[q] = R[p] - u; I[q] = I[p] - v; R[p] += u; I[p] += v; } }
      for (let k = 0; k < h; k++) { t[2 * k] = R[k] * c[k] - I[k] * s[k]; t[S - 1 - 2 * k] = -(R[k] * s[k] + I[k] * c[k]); }
    };
    return plans[S] = {t, run};
  }
  const slope = (i, O) => i < 0 ? 0 : i >= O ? 1 : Math.sin(Math.PI / 2 * (i + .5) / O);
  // Lay every window end to end. ctrl[b] = {pat, scale}; slice b starts at (b - 1/2)N.
  function tile(ctrl, N = 2048) {
    const w = []; let last = N;
    ctrl.forEach(({pat, scale}, b) => { const {sizes, star} = layout(pat, N); let at = (b - .5) * N;
      sizes.forEach((S, i) => { w.push({b, S, at, O: Math.min(i === star ? S >> scale : S, last)}); last = S; at += S; }); });
    w.forEach((x, i) => x.R = w[i + 1] ? w[i + 1].O : x.S);
    return w;
  }
  const shape = (x, i) => i < x.S ? slope(i - (x.S - x.O) / 2, x.O) : slope(2 * x.S - 1 - i - (x.S - x.R) / 2, x.R);
  function forward(pcm, x) {
    const S = x.S, h = S / 2, {t, run} = plan(S), g = i => (pcm[x.at - h + i] || 0) * shape(x, i), X = new Float32Array(S);
    for (let n = 0; n < h; n++) { t[n] = -g(S + h - 1 - n) - g(S + h + n); t[h + n] = g(n) - g(S - 1 - n); }
    run(); for (let k = 0; k < S; k++) X[k] = -t[k] * 2 / S; return X;
  }
  function inverse(X, x, out) {
    const S = x.S, h = S / 2, {t, run} = plan(S), a = x.at - h, put = (i, v) => { const p = a + i; if (p >= 0 && p < out.length) out[p] += v * shape(x, i); };
    for (let k = 0; k < S; k++) t[k] = -X[k]; run();
    for (let n = 0; n < h; n++) { put(n, t[h + n]); put(S - 1 - n, -t[h + n]); put(S + h - 1 - n, -t[n]); put(S + h + n, -t[n]); }
  }
  const head = ({pat, scale}) => pat === 1 ? [scale] : [8 | scale, pat];
  // Encode with chosen layouts, each slice given `room` nybbles, or one shared cut-off to reach `total`
  function encodeSwitched(pcm, ctrl, {room, total}) {
    const w = tile(ctrl), by = ctrl.map(() => []);
    for (const x of w) { const X = forward(pcm, x); by[x.b].push([X, importance(X)]); }
    const one = (b, t) => { const o = head(ctrl[b]); for (const [X, m] of by[b]) for (const v of codes(X, m, t)) o.push(v); return o; };
    const seek = (f, size, max, turns) => { let lo = -120, hi = 60, best; for (let i = 0; i < turns; i++) { const t = (lo + hi) / 2, e = f(t); if (size(e) > max) lo = t; else { hi = t; best = e; } } return best || f(hi); };
    if (room) return ctrl.map((_, b) => seek(t => one(b, t), e => e.length, room, 11));
    return seek(t => ctrl.map((_, b) => one(b, t)), e => e.reduce((a, x) => a + x.length, 0), total, 11);
  }
  // Reads its layouts from the codes themselves, as a real player must
  function decodeSwitched(enc, length) {
    const ctrl = enc.map(e => e[0] & 8 ? {scale: e[0] & 7, pat: e[1]} : {scale: e[0], pat: 1}), out = new Float32Array(length), at = enc.map(e => e[0] & 8 ? 2 : 1);
    let seed = 1234567, bad = 0;
    for (const x of tile(ctrl)) { const d = decode(enc[x.b], seed, at[x.b], x.S); at[x.b] = d.used; seed = d.seed; if (d.bad) bad++; inverse(d.X, x, out); }
    return { pcm: out, bad, left: enc.reduce((a, e, b) => a + e.length - at[b], 0) };
  }
  // Look for a sudden jump in each slice's eight parts, and start a short window right there
  function chooseLayouts(pcm, count) {
    const P = N / 8, first = -N / 2, en = new Float64Array(count * 8), g = i => pcm[i] || 0;
    for (let j = 0; j < en.length; j++) { let s = 1e-7; for (let i = 0; i < P; i++) { const p = first + j * P + i; s += (g(p) - g(p - 1)) ** 2; } en[j] = s; }
    return Array.from({length: count}, (_, b) => { let best = 6, slot = -1;
      for (let i = 0; i < 8; i++) { const j = b * 8 + i; let q = 0, c = 0; for (let z = 1; z < 7 && j - z >= 0; z++) { q += en[j - z]; c++; } const r = en[j] / (c ? q / c : en[j]); if (r > best && en[j] > 1e-3) { best = r; slot = i; } }
      return slot < 0 ? {pat: 1, scale: 0} : {pat: 8 + slot, scale: 3}; });
  }
  // --- .ulc files: a 24-byte header the specification doesn't mention, then the slices ---
  function openFile(bytes) {
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.length < 26 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'ULC2') throw Error('magic');
    const h = { size: d.getUint16(4, true), most: d.getUint16(6, true), slices: d.getUint32(8, true), rate: d.getUint32(12, true), chans: d.getUint16(16, true), kbps: d.getUint16(18, true), start: d.getUint32(20, true) };
    if (h.size < 256 || h.size > 32768 || h.size & h.size - 1 || !h.slices || h.rate < 3000 || h.rate > 384000 || !h.chans || h.chans > 8 || h.start < 24 || h.start >= bytes.length) throw Error('header');
    const nyb = new Uint8Array((bytes.length - h.start) * 2); // low half of each byte first
    for (let i = h.start, j = 0; i < bytes.length; i++) { nyb[j++] = bytes[i] & 15; nyb[j++] = bytes[i] >> 4; }
    return { h, nyb };
  }
  // One slice, every channel. Slices start on whole bytes.
  function readSlice(nyb, at, seed, h, tally) {
    let p = at; const a = nyb[p++] || 0, ctrl = a & 8 ? { scale: a & 7, pat: nyb[p++] || 0 } : { scale: a, pat: 1 }, chans = [];
    if (at >= nyb.length) return { ctrl: {scale: 0, pat: 1}, chans, end: at, seed, bad: 'short' };
    if (!ctrl.pat || !SHIFT[ctrl.pat & 14] && ctrl.pat !== 1 || a & 8 && ctrl.pat < 2) return { ctrl: {scale: 0, pat: 1}, chans, end: p, seed, bad: 'code' };
    if (tally) tally.head = (tally.head || 0) + p - at;
    for (let c = 0; c < h.chans; c++) { const wins = [];
      for (const S of layout(ctrl.pat, h.size).sizes) { const d = decode(nyb, seed, p, S, tally); p = d.used; seed = d.seed; wins.push(d); if (d.bad) return { ctrl, chans, end: p, seed, bad: d.bad }; }
      chans.push(wins); }
    if (tally && p & 1) tally.pad = (tally.pad || 0) + 1;
    return { ctrl, chans, end: p + (p & 1), seed, bad: '' };
  }
  // Turn read slices into sound: channels in pairs are middle and side. Starts at the first slice given.
  function render(slices, h, limit = 1e9) {
    const len = Math.min(limit, slices.length) * h.size, w = tile(slices.map(s => s.ctrl), h.size), out = [];
    for (let c = 0; c < h.chans; c++) { const o = new Float32Array(len); let b = -1, i = 0;
      for (const x of w) { if (x.b !== b) { b = x.b; i = 0; } const d = slices[b].chans[c]?.[i++]; if (d) inverse(d.X, x, o); } out.push(o); }
    for (let c = 1; c < h.chans; c += 2) for (let i = 0; i < len; i++) { const m = out[c - 1][i], s = out[c][i]; out[c - 1][i] = m + s; out[c][i] = m - s; }
    return out;
  }
  return { openFile, readSlice, render, layout, tile, forward, inverse, encodeSwitched, decodeSwitched, chooseLayouts, head, N, RATE, hz, bark, mdct, imdct, synth, analyse, importance, encode, encodeAll, decode };
})();
