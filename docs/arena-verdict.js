/* arena-verdict.js — who wins the "Draw your data" fight, over several random splits of the same points.
 * One split decides nothing: on the example file, changing which points are held out changes the winner. So the seven
 * models train on SPLITS different 70/30 splits, each family is represented by its best model on average, and a winner
 * is declared only if the gap is larger than what changing the split does: Student test on the per-split differences,
 * with the variance corrected for splits that share most of their training points (Nadeau & Bengio, 2003), 5 % level.
 * Pure functions, used by the page (arena-live.js), by the background worker (arena-worker.js) and by the tests. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./arena-models.js"));
  else root.ArenaVerdict = factory(root.ArenaModels);
})(typeof self !== "undefined" ? self : this, function (M) {
  "use strict";
  const SPLITS = 10;
  const T975 = [0, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093];   // by degrees of freedom

  /** Split number s: true for the held-out points, 30 % of each class. Split 0 is the one that plays live. */
  function split(pts, s) {
    const r = M.lcg(pts.length * 131 + 7 + s * 9973), out = pts.map(() => false);
    for (const c of [1, -1]) {
      const idx = pts.map((p, i) => (p[2] === c ? i : -1)).filter((i) => i >= 0);
      for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r.u() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      idx.slice(0, Math.max(1, Math.round(idx.length * 0.3))).forEach((i) => { out[i] = true; });
    }
    return out;
  }
  const training = (pts, held) => { const X = [], Y = []; pts.forEach((p, i) => { if (!held[i]) { X.push([p[0], p[1]]); Y.push(p[2]); } }); return [X, Y]; };
  function accuracy(model, pts, held) {
    let ok = 0, n = 0;
    pts.forEach((p, i) => { if (held[i]) { n++; if ((model.decision([p[0], p[1]]) > 0) === (p[2] > 0)) ok++; } });
    return n ? ok / n : 0;
  }

  /** Accuracy of every contestant on split s, trained from start to end. */
  function evaluate(pts, s) {
    const held = split(pts, s), [X, Y] = training(pts, held);
    return M.contestants(0).map((c) => { const m = c.make(); m.fast = true; m.fit(X, Y); while (!m.step()); return accuracy(m, pts, held); });
  }

  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;

  /** From accs[split][contestant]: mean and range of each contestant, best of each family, and the winner:
   *  "classical", "quantum", "tie" (same average) or "close" (the gap is within what changing the split does). */
  function verdict(pts, accs) {
    const C = M.contestants(0), n = accs.length;
    const models = C.map((c, k) => { const v = accs.map((a) => a[k]); return { id: c.id, family: c.family, mean: mean(v), min: Math.min(...v), max: Math.max(...v) }; });
    const best = (fam) => models.reduce((b, m, k) => (m.family === fam && (b < 0 || m.mean > models[b].mean + 1e-12) ? k : b), -1);
    const c = best("classical"), q = best("quantum"), d = accs.map((a) => a[q] - a[c]), gap = mean(d);
    const held = split(pts, 0).filter(Boolean).length, rho = held / (pts.length - held);
    const v = n > 1 ? d.reduce((s, x) => s + (x - gap) ** 2, 0) / (n - 1) : Infinity;
    const margin = n > 1 ? (T975[n - 1] || 2.09) * Math.sqrt((1 / n + rho) * v) : Infinity;      // the gap must exceed this
    const winner = Math.abs(gap) < 0.005 ? "tie" : Math.abs(gap) > margin ? (gap > 0 ? "quantum" : "classical") : "close";
    return { models, best: { classical: c, quantum: q }, gap, margin, winner, splits: n };
  }

  return { SPLITS, split, training, accuracy, evaluate, verdict };
});
