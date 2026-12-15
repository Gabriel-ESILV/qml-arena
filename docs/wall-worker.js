/* wall-worker.js — the live wall of the kernel-matrix demo, off the main thread.
 * The demo's 48 points (seed 2026, one more coordinate per qubit), both embeddings, 2 to 14 qubits.
 * Out, one message per number of qubits: { n, site: { mean, sd }, wt: { mean, sd } }. */
importScripts("locality-core.js", "wall-core.js");
const L = self.LocalityCore, W = self.WallCore, M = 48;
const r = L.rng(2026), X = [];
for (let i = 0; i < M; i++) { const x = []; for (let j = 0; j < 14; j++) x.push(Math.PI * r()); X.push(x); }
for (let n = 2; n <= 14; n++) {
  const Xn = X.map((x) => x.slice(0, n)), w = W.pairWeights(n, L.rng(700 + n));
  postMessage({
    n,
    site: W.offStats(W.gram(Xn.map((x) => W.siteState(x))), M),
    wt: W.offStats(W.gram(Xn.map((x) => W.weightedState(x, w))), M),
  });
}
