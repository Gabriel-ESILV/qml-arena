/* qsim.js — simulateur quantique exact (vecteur d'état) à 2 qubits + classifieur « data re-uploading »
 * entraîné par la règle du décalage de paramètre (parameter-shift), comme sur un vrai processeur.
 * Aucune dépendance. Utilisé par le site et testable avec Node (module.exports en bas).
 *
 * Convention : index de base i = b0 + 2·b1 (b0 = qubit 0). Sortie du modèle : ⟨Z⟩ du qubit 0.
 */
(function (root) {
  "use strict";

  function newState() { return { re: new Float64Array([1, 0, 0, 0]), im: new Float64Array(4) }; }

  function ry(s, q, t) {
    const c = Math.cos(t / 2), n = Math.sin(t / 2), m = 1 << q;
    for (let i = 0; i < 4; i++) {
      if (i & m) continue;
      const j = i | m, ar = s.re[i], ai = s.im[i], br = s.re[j], bi = s.im[j];
      s.re[i] = c * ar - n * br; s.im[i] = c * ai - n * bi;
      s.re[j] = n * ar + c * br; s.im[j] = n * ai + c * bi;
    }
  }

  function rz(s, q, t) {
    const c = Math.cos(t / 2), n = Math.sin(t / 2), m = 1 << q;
    for (let i = 0; i < 4; i++) {
      const sg = i & m ? 1 : -1;            // e^{-iθ/2} sur |0⟩, e^{+iθ/2} sur |1⟩
      const r = s.re[i], im = s.im[i];
      s.re[i] = r * c - sg * im * n;
      s.im[i] = im * c + sg * r * n;
    }
  }

  function cnot01(s) {                       // contrôle qubit 0, cible qubit 1 : échange |01⟩ (i=1) et |11⟩ (i=3)
    let t = s.re[1]; s.re[1] = s.re[3]; s.re[3] = t;
    t = s.im[1]; s.im[1] = s.im[3]; s.im[3] = t;
  }

  function z0(s) {
    let e = 0;
    for (let i = 0; i < 4; i++) e += (i & 1 ? -1 : 1) * (s.re[i] * s.re[i] + s.im[i] * s.im[i]);
    return e;
  }

  /* Vecteur de Bloch réduit du qubit 0 (trace partielle sur le qubit 1). Longueur < 1 ⇔ intrication. */
  function bloch0(s) {
    let p0 = 0, p1 = 0, cr = 0, ci = 0;
    for (let b1 = 0; b1 < 2; b1++) {
      const i0 = 2 * b1, i1 = 2 * b1 + 1;
      p0 += s.re[i0] ** 2 + s.im[i0] ** 2;
      p1 += s.re[i1] ** 2 + s.im[i1] ** 2;
      cr += s.re[i0] * s.re[i1] + s.im[i0] * s.im[i1];      // Re(a0 · conj(a1))
      ci += s.im[i0] * s.re[i1] - s.re[i0] * s.im[i1];      // Im(a0 · conj(a1))
    }
    return [2 * cr, -2 * ci, p0 - p1];
  }

  /* Paramètres : L couches × 2 qubits × 4 = [échelle a, décalage b, angle RZ c, angle RY d].
   * Chaque couche, pour chaque qubit : RY(a·x_q + b) · RZ(c) · RY(d), puis CNOT(0→1).
   * 3 portes de rotation par qubit et par couche → index de porte g = ((l·2 + q)·3 + k). */
  function circuit(P, L, x, shiftGate, shift, trace) {
    const s = newState();
    if (trace) trace.push(bloch0(s));
    for (let l = 0; l < L; l++) {
      for (let q = 0; q < 2; q++) {
        const o = (l * 2 + q) * 4, g = (l * 2 + q) * 3;
        ry(s, q, P[o] * x[q] + P[o + 1] + (shiftGate === g ? shift : 0));
        rz(s, q, P[o + 2] + (shiftGate === g + 1 ? shift : 0));
        ry(s, q, P[o + 3] + (shiftGate === g + 2 ? shift : 0));
      }
      cnot01(s);
      if (trace) trace.push(bloch0(s));
    }
    return z0(s);
  }

  /* Bruit gaussien de mesure : ⟨Z⟩ estimé avec N tirages (approximation normale du binomial). */
  function gauss(rng) { let u = 0, v = 0; while (!u) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

  class Model {
    constructor(L, seed) { this.reset(L, seed); }
    reset(L, seed) {
      this.L = L;
      let st = seed || 7;
      this.rng = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296);
      this.P = new Float64Array(L * 8).map((_, i) => (i % 4 === 0 ? 1 + 0.3 * gauss(this.rng) : 0.6 * gauss(this.rng)));
      this.bias = 0;
      this.m = new Float64Array(L * 8 + 1); this.v = new Float64Array(L * 8 + 1); this.t = 0;
      this.evals = 0;
    }
    /* Sortie mesurée : bruit dépolarisant global (facteur (1-p)^L) + nombre fini de mesures. */
    measure(E, noise, shots) {
      let e = E * Math.pow(1 - noise, this.L);
      if (shots && isFinite(shots)) e += gauss(this.rng) * Math.sqrt(Math.max(1e-9, 1 - e * e) / shots);
      return Math.max(-1, Math.min(1, e));
    }
    predict(x, noise = 0, shots = Infinity) { this.evals++; return this.measure(circuit(this.P, this.L, x), noise, shots) + this.bias; }
    /* One Adam step on the squared error, gradients by parameter shift (2 circuits per gate). */
    step(X, Y, noise = 0, shots = Infinity, lr = 0.08) {
      this._begin(X.length);
      for (let k = 0; k < X.length; k++) this._point(X[k], Y[k], noise, shots);
      return this._apply(lr);
    }
    /* The same step, spread over several calls: points are processed until budgetMs is spent; the
       parameters change only once every point is in, so the gradient is exactly the full-batch one.
       Returns null while the step is not finished. */
    stepChunk(X, Y, noise = 0, shots = Infinity, lr = 0.08, budgetMs = 10) {
      if (!this._acc || this._acc.n !== X.length) this._begin(X.length);
      const t = performance.now();
      do { this._point(X[this._acc.k], Y[this._acc.k], noise, shots); }
      while (this._acc.k < X.length && performance.now() - t < budgetMs);
      return this._acc.k < X.length ? null : this._apply(lr);
    }
    _begin(n) { this._acc = { n, k: 0, g: new Float64Array(this.L * 8 + 1), loss: 0, correct: 0 }; }
    _point(x, t, noise, shots) {
      const L = this.L, nG = L * 6, nP = L * 8, A = this._acc, g = A.g, n = A.n;
      const f = this.measure(circuit(this.P, L, x), noise, shots) + this.bias;
      this.evals++;
      const r = f - t; A.loss += r * r; if ((f > 0) === (t > 0)) A.correct++;
      const dLdM = (2 * r) / n;                  // M = measured output (noise and finite shots included)
      g[nP] += dLdM;
      for (let gi = 0; gi < nG; gi++) {
        const ep = this.measure(circuit(this.P, L, x, gi, Math.PI / 2), noise, shots);
        const em = this.measure(circuit(this.P, L, x, gi, -Math.PI / 2), noise, shots);
        this.evals += 2;
        const d = 0.5 * (ep - em) * dLdM;
        const lq = (gi / 3) | 0, kk = gi % 3, o = lq * 4, q = lq % 2;
        if (kk === 0) { g[o] += d * x[q]; g[o + 1] += d; } else g[o + 1 + kk] += d;
      }
      A.k++;
    }
    _apply(lr) {
      const nP = this.L * 8, A = this._acc, g = A.g;
      this.t++;
      const b1 = 0.9, b2 = 0.999, eps = 1e-8;
      for (let i = 0; i <= nP; i++) {
        this.m[i] = b1 * this.m[i] + (1 - b1) * g[i];
        this.v[i] = b2 * this.v[i] + (1 - b2) * g[i] * g[i];
        const mh = this.m[i] / (1 - b1 ** this.t), vh = this.v[i] / (1 - b2 ** this.t);
        const u = (lr * mh) / (Math.sqrt(vh) + eps);
        if (i === nP) this.bias -= u; else this.P[i] -= u;
      }
      this._acc = null;
      return { loss: A.loss / A.n, acc: A.correct / A.n };
    }
    trace(x) { const tr = []; circuit(this.P, this.L, x, -1, 0, tr); return tr; }
  }

  /* Jeux de données dans [-1, 1]², étiquettes ±1. */
  function dataset(name, n = 160, seed = 3) {
    let st = seed; const rng = () => ((st = (st * 1103515245 + 12345) >>> 0) / 4294967296);
    const X = [], Y = [];
    for (let i = 0; i < n; i++) {
      const c = i % 2, u = rng(), nz = () => (rng() - 0.5) * 0.18;
      let x, y;
      if (name === "moons") {
        const a = Math.PI * u;
        if (c === 0) { x = Math.cos(a); y = Math.sin(a) - 0.25; } else { x = 1 - Math.cos(a); y = 0.25 - Math.sin(a); }
        x = (x - 0.5) * 0.95 + nz(); y = y * 0.95 + nz();
      } else if (name === "circles") {
        const a = 2 * Math.PI * u, r = c === 0 ? 0.35 : 0.82;
        x = r * Math.cos(a) + nz() * 0.6; y = r * Math.sin(a) + nz() * 0.6;
      } else if (name === "xor") {
        x = (rng() * 2 - 1) * 0.9; y = (rng() * 2 - 1) * 0.9;
        if (Math.abs(x) < 0.08) x += 0.16 * Math.sign(x || 1);
        if (Math.abs(y) < 0.08) y += 0.16 * Math.sign(y || 1);
        X.push([x, y]); Y.push(x * y > 0 ? 1 : -1); continue;
      } else {                                   // spirale
        const t = 0.25 + 2.2 * u, a = t * Math.PI + (c ? Math.PI : 0), r = t / 2.6;
        x = r * Math.cos(a) + nz() * 0.5; y = r * Math.sin(a) + nz() * 0.5;
      }
      X.push([x, y]); Y.push(c ? 1 : -1);
    }
    return { X: X.map(([a, b]) => [a * Math.PI * 0.9, b * Math.PI * 0.9]), raw: X, Y };
  }

  const api = { newState, ry, rz, cnot01, z0, bloch0, circuit, Model, dataset };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.QSim = api;
})(typeof window !== "undefined" ? window : globalThis);
