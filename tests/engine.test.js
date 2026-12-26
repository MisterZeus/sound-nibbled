// Codec checks. Run: node --test tests/
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
const U = new Function(read('engine.js') + ';return ULC')(), {CLIPS} = new Function('window', read('clips.js') + ';return window')({}), N = U.N;
const noise = n => { let r = 1; return Float32Array.from({length: n}, () => (r = r * 16807 % 2147483647) / 2147483647 - .5); };

test('the transform follows the specification’s formula', () => {
  const p = noise(3 * N), X = U.mdct(p, 100), y = U.imdct(X);
  for (const n of [0, 700, 2048, 4095]) { let s = 0; for (let k = 0; k < N; k++) s -= X[k] * Math.cos((n + .5 + N / 2) * (k + .5) * Math.PI / N); assert.ok(Math.abs(s - y[n]) < 1e-5); }
});
test('any mix of window layouts rebuilds the sound', () => {
  const p = noise(20 * N), out = new Float32Array(p.length), ctrl = Array.from({length: 21}, (_, i) => ({pat: 1 + i * 7 % 15, scale: i * 5 % 8}));
  for (const w of U.tile(ctrl)) U.inverse(U.forward(p, w), w, out);
  assert.ok(p.every((v, i) => Math.abs(v - out[i]) < 1e-6));
});
test('nybbles decode as the specification says', () => {
  const d = U.decode([0, 2, 5, 13, 0, 3, 1, 2, 1, 8, 0, 1, 3, 15, 14, 1, 7, 15, 15, 2, 0, 4]), Q = 2 ** -7;
  assert.equal(d.bad, ''); assert.deepEqual([d.X[0], d.X[1]], [25 * Q, -9 * Q]);
  assert.deepEqual(d.toks.map(t => [t.type, t.n]), [['head', 0], ['step', 0], ['wave', 1], ['wave', 1], ['zero', 4], ['zero', 66], ['noise', 19], ['step', 0], ['wave', 1], ['tail', 1956]]);
});
test('files from ULC’s own encoder read to the last nybble', () => {
  for (const s in CLIPS) for (const k in CLIPS[s]) { const {h, nyb} = U.openFile(new Uint8Array(Buffer.from(CLIPS[s][k].ulc, 'base64'))); let p = 0, seed = 1; for (let i = 0; i < h.slices; i++) { const q = U.readSlice(nyb, p, seed, h); assert.equal(q.bad, ''); p = q.end; seed = q.seed; } assert.equal(p, nyb.length); }
});
test('nonsense never breaks the decoder', () => {
  const r = noise(60 * 3000); for (let t = 0; t < 3000; t++) assert.ok(U.decode(Uint8Array.from(r.subarray(t * 60, t * 60 + 60), v => (v + .5) * 16)).X.every(Number.isFinite));
});
