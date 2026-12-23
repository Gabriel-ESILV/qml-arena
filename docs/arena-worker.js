/* arena-worker.js — the other splits of the "Draw your data" fight, off the main thread (arena-verdict.js).
 * In: { pts, from, to }. Out: one message per split, { s, acc: [accuracy of each contestant] }. */
importScripts("arena-models.js", "arena-verdict.js");
onmessage = (e) => { for (let s = e.data.from; s < e.data.to; s++) postMessage({ s, acc: self.ArenaVerdict.evaluate(e.data.pts, s) }); };
