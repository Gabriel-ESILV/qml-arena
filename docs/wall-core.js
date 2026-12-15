/* wall-core.js — the two IQP embeddings of Figure 10b, simulated in the browser (same maths as qarena.wall).
 * Site embedding: phase Σ x_j s_j + Σ_{j<k} x_j x_k s_j s_k, computed from one number L = Σ x_j s_j as
 *   L + (L² − Σ x_j²) / 2.
 * Own weight on each pair: Σ x_j s_j + Σ_{j<k} w_jk x_j x_k s_j s_k, built qubit by qubit.
 * Bit q of a basis state = qubit q, s = 1 − 2·bit; circuit (H, phase) × 2 from |0…0⟩, phase e^{−i·phase/2}. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WallCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function wht(re, im) {
    const N = re.length;
    for (let h = 1; h < N; h <<= 1)
      for (let i = 0; i < N; i += h << 1)
        for (let j = i; j < i + h; j++) {
          const ar = re[j], ai = im[j], br = re[j + h], bi = im[j + h];
          re[j] = ar + br; im[j] = ai + bi; re[j + h] = ar - br; im[j + h] = ai - bi;
        }
    const s = 1 / Math.sqrt(N);
    for (let i = 0; i < N; i++) { re[i] *= s; im[i] *= s; }
  }

  /* Σ_j c_j s_j for every basis state of len(c) qubits */
  function lin(c) {
    const v = new Float64Array(1 << c.length);
    let size = 1;
    c.forEach((cj) => { for (let b = 0; b < size; b++) { v[b + size] = v[b] - cj; v[b] += cj; } size <<= 1; });
    return v;
  }

  function sitePhase(x) {
    const L = lin(x), x2 = x.reduce((a, v) => a + v * v, 0);
    for (let b = 0; b < L.length; b++) L[b] = L[b] + (L[b] * L[b] - x2) / 2;
    return L;
  }

  function weightedPhase(x, w) {
    const P = new Float64Array(1 << x.length);
    let size = 1;
    x.forEach((xq, q) => {
      const Lq = q ? lin(x.slice(0, q).map((xj, j) => w[j][q] * xj)) : new Float64Array(1);
      for (let b = 0; b < size; b++) { const t = xq * (1 + Lq[b]); P[b + size] = P[b] - t; P[b] += t; }
      size <<= 1;
    });
    return P;
  }

  function state(phase, reps = 2) {
    const N = phase.length, re = new Float64Array(N), im = new Float64Array(N);
    const c = new Float64Array(N), s = new Float64Array(N);
    for (let b = 0; b < N; b++) { c[b] = Math.cos(-0.5 * phase[b]); s[b] = Math.sin(-0.5 * phase[b]); }
    re[0] = 1;
    for (let r = 0; r < reps; r++) {
      wht(re, im);
      for (let b = 0; b < N; b++) { const u = re[b], v = im[b]; re[b] = u * c[b] - v * s[b]; im[b] = u * s[b] + v * c[b]; }
    }
    return { n: Math.log2(N), re, im };
  }

  const siteState = (x) => state(sitePhase(x));
  const weightedState = (x, w) => state(weightedPhase(x, w));

  /* w_jk ~ U(0, 2), fixed for all inputs (mean 1, like the site's embedding) */
  function pairWeights(n, rnd) {
    const w = [];
    for (let j = 0; j < n; j++) { w.push([]); for (let k = 0; k < n; k++) w[j].push(0); }
    for (let j = 0; j < n; j++) for (let k = j + 1; k < n; k++) w[j][k] = w[k][j] = 2 * rnd();
    return w;
  }

  function gram(S) {
    const m = S.length, K = new Float64Array(m * m);
    for (let i = 0; i < m; i++) {
      K[i * m + i] = 1;
      for (let j = i + 1; j < m; j++) {
        const a = S[i], b = S[j]; let r = 0, t = 0;
        for (let k = 0; k < a.re.length; k++) { r += a.re[k] * b.re[k] + a.im[k] * b.im[k]; t += a.re[k] * b.im[k] - a.im[k] * b.re[k]; }
        K[i * m + j] = K[j * m + i] = r * r + t * t;
      }
    }
    return K;
  }

  function offStats(K, m) {
    let s = 0, s2 = 0, c = 0;
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) { const v = K[i * m + j]; s += v; s2 += v * v; c++; }
    const mean = s / c;
    return { mean, sd: Math.sqrt(Math.max(0, s2 / c - mean * mean)) };
  }

  return { lin, sitePhase, weightedPhase, siteState, weightedState, pairWeights, gram, offStats };
});
