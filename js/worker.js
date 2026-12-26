// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0: https://mozilla.org/MPL/2.0/
// The slow sums, away from the page so that it never freezes
if (typeof importScripts === 'function') importScripts('engine.js', 'tune.js');
const JOBS = (() => {
  let blocks, imps, side, sideBlocks;
  return {
    make: kind => make(kind),
    sound(mid, sd) { blocks = ULC.analyse(mid); imps = blocks.map(X => ULC.importance(X)); side = sd; sideBlocks = null; },
    encode(kbps) { const enc = ULC.encodeAll(blocks, imps, kbps); return {enc: [...enc], thr: enc.thr}; },
    // What left + right and middle + side would each cost, with the side made louder or quieter
    sides(k, thr) {
      sideBlocks ||= ULC.analyse(side); let l = 0, r = 0, m = 0, s = 0; const cost = X => ULC.encode(X, ULC.importance(X), thr).length - 1;
      blocks.forEach((M, b) => { const S = sideBlocks[b].map(v => v * k); m += ULC.encode(M, imps[b], thr).length - 1; s += cost(S); l += cost(M.map((v, i) => v + S[i])); r += cost(M.map((v, i) => v - S[i])); });
      return {l, r, m, s, head: blocks.length};
    },
  };
})();
if (typeof importScripts === 'function') onmessage = e => { const [id, job, ...args] = e.data; postMessage([id, JOBS[job](...args)]); };
