/* locality-worker.js — runs one locality race off the main thread.
 * In: { n, mode, seed }. Out: { type: "stage", stage } while preparing, then
 * { type: "pt", size, model, acc } point by point, then { type: "done", ms }. */
(function (root) {
  "use strict";
  const isWorker = typeof importScripts === "function" && typeof window === "undefined";
  if (isWorker) importScripts("locality-core.js");
  const SIZES = [25, 50, 100, 200, 400], TEST = 200;
  let post = isWorker ? (m) => postMessage(m) : () => {};

  function race({ n, mode, seed }) {
    const L = root.LocalityCore, t0 = Date.now();
    post({ type: "stage", stage: "data" });
    const d = L.dataset(n, SIZES[SIZES.length - 1] + TEST, seed, mode);
    const P = L.prepare(d.X, n, (st) => post({ type: "stage", stage: st }));
    const N = d.X.length, te = []; for (let i = N - TEST; i < N; i++) te.push(i);
    for (const s of SIZES) {
      const tr = []; for (let i = 0; i < s; i++) tr.push(i);
      for (const k of L.MODELS) post({ type: "pt", size: s, model: k, acc: L.fitPredict(P[k], tr, te, d.y) });
    }
    post({ type: "done", ms: Date.now() - t0 });
  }

  if (isWorker) self.onmessage = (e) => race(e.data);
  else root.LocalityEngine = { SIZES, race, setPost: (f) => { post = f; } };
})(typeof self !== "undefined" ? self : this);
