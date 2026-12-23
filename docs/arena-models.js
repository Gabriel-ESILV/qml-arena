/* arena-models.js — the six arena models, in plain JavaScript, mirroring qarena/models.py.
 *   classical : logistic regression (L2, C = 1), RBF SVM (gamma = "scale", C = 1, SMO), MLP (25 parameters)
 *   quantum   : VQC (angle embedding + StronglyEntanglingLayers), data re-uploading, IQP quantum-kernel SVM
 * Quantum models run on an exact 2-qubit statevector simulator and are trained with the
 * parameter-shift rule, as on real hardware. Inputs are points in [-1, 1]²; labels are ±1.
 * Every model exposes: step() → true when training is finished, decision(x) → real score.
 * No dependencies; runs in Node (tests) and in the page.
 */
(function (root) {
  "use strict";

  /* ---------------- 2-qubit statevector: amplitudes a[i], i = b0 + 2·b1 (b0 = wire 0) */
  const S = () => new Float64Array([1, 0, 0, 0, 0, 0, 0, 0]);   // [re0, im0, re1, im1, …]
  function u1(s, q, m00r, m00i, m01r, m01i, m10r, m10i, m11r, m11i) {
    const m = 1 << q;
    for (let i = 0; i < 4; i++) {
      if (i & m) continue;
      const j = i | m, ar = s[2 * i], ai = s[2 * i + 1], br = s[2 * j], bi = s[2 * j + 1];
      s[2 * i] = m00r * ar - m00i * ai + m01r * br - m01i * bi; s[2 * i + 1] = m00r * ai + m00i * ar + m01r * bi + m01i * br;
      s[2 * j] = m10r * ar - m10i * ai + m11r * br - m11i * bi; s[2 * j + 1] = m10r * ai + m10i * ar + m11r * bi + m11i * br;
    }
  }
  const RY = (s, q, t) => { const c = Math.cos(t / 2), n = Math.sin(t / 2); u1(s, q, c, 0, -n, 0, n, 0, c, 0); };
  const RZ = (s, q, t) => { const c = Math.cos(t / 2), n = Math.sin(t / 2); u1(s, q, c, -n, 0, 0, 0, 0, c, n); };
  const H = (s, q) => { const r = Math.SQRT1_2; u1(s, q, r, 0, r, 0, r, 0, -r, 0); };
  function CNOT(s, c, t) {
    const mc = 1 << c, mt = 1 << t;
    for (let i = 0; i < 4; i++) if (i & mc && !(i & mt)) {
      const j = i | mt;
      let x = s[2 * i]; s[2 * i] = s[2 * j]; s[2 * j] = x;
      x = s[2 * i + 1]; s[2 * i + 1] = s[2 * j + 1]; s[2 * j + 1] = x;
    }
  }
  function ZZ(s, t) {                         // MultiRZ(t) on (0, 1) = exp(-i t/2 Z⊗Z)
    for (let i = 0; i < 4; i++) {
      const par = ((i & 1) ^ (i >> 1)) ? 1 : -1, c = Math.cos(t / 2), n = Math.sin(t / 2) * par;
      const r = s[2 * i], m = s[2 * i + 1];
      s[2 * i] = r * c - m * n; s[2 * i + 1] = m * c + r * n;
    }
  }
  const Rot = (s, q, a, b, c) => { RZ(s, q, a); RY(s, q, b); RZ(s, q, c); };
  const Z0 = (s) => s[0] * s[0] + s[1] * s[1] - s[2] * s[2] - s[3] * s[3] + s[4] * s[4] + s[5] * s[5] - s[6] * s[6] - s[7] * s[7];

  const toAngle = (x) => [((x[0] + 1) / 2) * Math.PI, ((x[1] + 1) / 2) * Math.PI];   // [-1,1] → [0, π], as in Python

  function lcg(seed) { let st = seed >>> 0 || 1; const u = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296); const g = () => { let a = 0; while (!a) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); }; return { u, g }; }

  /* ---------------- variational circuits (angle list → ⟨Z0⟩) */
  // VQC: AngleEmbedding(RY) then L StronglyEntanglingLayers (Rot on each wire, CNOT(0,1), CNOT(1,0)).
  // Each Rot = RZ·RY·RZ → angle index per layer/wire/k; data angles are fixed.
  function vqcOut(w, L, a, shiftIdx = -1, shift = 0) {
    const s = S(); RY(s, 0, a[0]); RY(s, 1, a[1]);
    const W = (i) => w[i] + (i === shiftIdx ? shift : 0);
    for (let l = 0; l < L; l++) {
      for (let q = 0; q < 2; q++) { const o = (l * 2 + q) * 3; Rot(s, q, W(o), W(o + 1), W(o + 2)); }
      CNOT(s, 0, 1); CNOT(s, 1, 0);
    }
    return Z0(s);
  }
  // Re-uploading: per layer and wire RY(w0·x) then Rot(w1, w2, w3); then CNOT(0,1), CNOT(1,0).
  // Gate angles: RY angle = w0·x (shift index 4k+0 shifts the angle, gradient wrt w0 = x·∂angle).
  function reupOut(w, L, a, shiftIdx = -1, shift = 0) {
    const s = S();
    const W = (i) => w[i] + (i === shiftIdx ? shift : 0);
    for (let l = 0; l < L; l++) {
      for (let q = 0; q < 2; q++) {
        const o = (l * 2 + q) * 4;
        RY(s, q, w[o] * a[q] + (o === shiftIdx ? shift : 0));
        Rot(s, q, W(o + 1), W(o + 2), W(o + 3));
      }
      CNOT(s, 0, 1); CNOT(s, 1, 0);
    }
    return Z0(s);
  }

  /* ---------------- the same gradients, computed backwards
   * Parameter shift runs two circuits per angle, as a processor must. A simulator can do better: undo the gates one by
   * one from the end, on the state ψ and on λ = Z0·ψ; the derivative with respect to the angle of exp(-iθP/2) is
   * Im⟨λ|P|ψ⟩. Same values to rounding (tests/test_arena_verdict_js.py), about ten times faster: used for the splits that
   * run in the background, never for the live one. */
  function imP(l, s, q, y) {                    // Im⟨λ|P_q|ψ⟩, P = Y or Z
    const m = 1 << q; let t = 0;
    for (let i = 0; i < 4; i++) {
      if (y) {                                  // Y|0⟩ = i|1⟩, Y|1⟩ = -i|0⟩
        const j = i ^ m, sg = i & m ? 1 : -1;   // (Yψ)_i = -i·ψ_j when bit q of i is 0, +i·ψ_j when it is 1
        t += sg * (l[2 * i] * s[2 * j] + l[2 * i + 1] * s[2 * j + 1]);
      } else t += (i & m ? -1 : 1) * (l[2 * i] * s[2 * i + 1] - l[2 * i + 1] * s[2 * i]);
    }
    return t;
  }
  /** ⟨Z0⟩ and its gradient with respect to the circuit's angles; g is filled in place (chain rule for RY(w0·x) included). */
  function backward(kind, w, L, a, g) {
    const s = S(), per = kind === "vqc" ? 3 : 4;
    if (kind === "vqc") { RY(s, 0, a[0]); RY(s, 1, a[1]); }
    for (let l = 0; l < L; l++) {
      for (let q = 0; q < 2; q++) {
        let o = (l * 2 + q) * per;
        if (per === 4) RY(s, q, w[o++] * a[q]);
        Rot(s, q, w[o], w[o + 1], w[o + 2]);
      }
      CNOT(s, 0, 1); CNOT(s, 1, 0);
    }
    const lam = Float64Array.from(s, (v, i) => ((i >> 1) & 1 ? -v : v)), f = Z0(s);
    for (let l = L - 1; l >= 0; l--) {
      for (const v of [s, lam]) { CNOT(v, 1, 0); CNOT(v, 0, 1); }
      for (let q = 1; q >= 0; q--) {
        const o = (l * 2 + q) * per, z = per === 4 ? o + 1 : o;
        g[z + 2] = imP(lam, s, q, false); RZ(s, q, -w[z + 2]); RZ(lam, q, -w[z + 2]);
        g[z + 1] = imP(lam, s, q, true); RY(s, q, -w[z + 1]); RY(lam, q, -w[z + 1]);
        g[z] = imP(lam, s, q, false); RZ(s, q, -w[z]); RZ(lam, q, -w[z]);
        if (per === 4) { g[o] = imP(lam, s, q, true) * a[q]; RY(s, q, -w[o] * a[q]); RY(lam, q, -w[o] * a[q]); }
      }
    }
    return f;
  }

  /* Variational classifier trained with Adam on the squared loss, gradients by parameter shift. */
  class Variational {
    constructor(kind, L = 3, steps = 80, lr = 0.1, seed = 0) {
      this.kind = kind; this.L = L; this.steps = steps; this.lr = lr; this.t = 0;
      this.nP = kind === "vqc" ? L * 6 : L * 8;
      const r = lcg(seed + 11);
      this.w = new Float64Array(this.nP).map(() => 0.5 * r.g());
      this.b = 0; this.m = new Float64Array(this.nP + 1); this.v = new Float64Array(this.nP + 1);
      this.circuits = 0; this.out = kind === "vqc" ? vqcOut : reupOut;
    }
    fit(X, Y) { this.A = X.map(toAngle); this.Y = Y; this.t = 0; return this; }
    step() {
      if (this.t >= this.steps) return true;
      const { A, Y, w, L, nP } = this, n = A.length, g = new Float64Array(nP + 1);
      if (this.fast) {
        const dg = new Float64Array(nP);
        for (let k = 0; k < n; k++) {
          const d = (2 * (backward(this.kind, w, L, A[k], dg) + this.b - Y[k])) / n;
          g[nP] += d; for (let i = 0; i < nP; i++) g[i] += d * dg[i];
        }
      } else for (let k = 0; k < n; k++) {
        const a = A[k], f = this.out(w, L, a) + this.b, d = (2 * (f - Y[k])) / n;
        g[nP] += d; this.circuits++;
        for (let i = 0; i < nP; i++) {
          const dg = 0.5 * (this.out(w, L, a, i, Math.PI / 2) - this.out(w, L, a, i, -Math.PI / 2));
          this.circuits += 2;
          const scale = this.kind === "reup" && i % 4 === 0 ? a[((i / 4) | 0) % 2] : 1;   // RY(w0·x): chain rule
          g[i] += d * dg * scale;
        }
      }
      this.t++;
      const b1 = 0.9, b2 = 0.999;
      for (let i = 0; i <= nP; i++) {
        this.m[i] = b1 * this.m[i] + (1 - b1) * g[i];
        this.v[i] = b2 * this.v[i] + (1 - b2) * g[i] * g[i];
        const u = (this.lr * (this.m[i] / (1 - b1 ** this.t))) / (Math.sqrt(this.v[i] / (1 - b2 ** this.t)) + 1e-8);
        if (i === nP) this.b -= u; else w[i] -= u;
      }
      return this.t >= this.steps;
    }
    decision(x) { return this.out(this.w, this.L, toAngle(x)) + this.b; }
    get progress() { return this.t / this.steps; }
    get params() { return this.nP + 1; }
  }

  /* ---------------- IQP feature map (n_repeats = 2) and fidelity kernel */
  function iqp(a) {
    const s = S();
    for (let r = 0; r < 2; r++) { H(s, 0); H(s, 1); RZ(s, 0, a[0]); RZ(s, 1, a[1]); ZZ(s, a[0] * a[1]); }
    return s;
  }
  function fidelity(p, q) {
    let r = 0, i = 0;
    for (let k = 0; k < 4; k++) { r += p[2 * k] * q[2 * k] + p[2 * k + 1] * q[2 * k + 1]; i += p[2 * k] * q[2 * k + 1] - p[2 * k + 1] * q[2 * k]; }
    return r * r + i * i;
  }

  /* ---------------- projected kernel features: the 15 Pauli expectations ⟨P⊗Q⟩ (P, Q ∈ {I,X,Y,Z}, not both I)
   * of the IQP state = its 1- and 2-qubit reduced states (on 2 qubits, the whole state). Huang et al. 2021. */
  function pauliFeat(s) {
    const out = [], P = "IXYZ";
    for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) {
      if (!p && !q) continue;
      let e = 0;
      for (let k = 0; k < 4; k++) {                       // ⟨ψ| P_0 Q_1 |ψ⟩ = Σ_k conj ψ[k] · c(k) · ψ[k ^ M]
        let cr = 1, ci = 0, M = 0;
        for (const [op, bit] of [[P[p], 0], [P[q], 1]]) {
          const v = (k >> bit) & 1;
          if (op === "X") M |= 1 << bit;
          else if (op === "Y") { M |= 1 << bit; const t = cr; if (v) { cr = -ci; ci = t; } else { cr = ci; ci = -t; } }
          else if (op === "Z" && v) { cr = -cr; ci = -ci; }
        }
        const j = k ^ M, vr = cr * s[2 * j] - ci * s[2 * j + 1], vi = cr * s[2 * j + 1] + ci * s[2 * j];
        e += s[2 * k] * vr + s[2 * k + 1] * vi;
      }
      out.push(e);
    }
    return out;
  }

  /* ---------------- SVM (C-SVC) with Platt's SMO on a precomputed kernel */
  class SVM {
    constructor(kind, C = 1) { this.kind = kind; this.C = C; this.done = false; }
    fit(X, Y) {
      this.X = X; this.Y = Y; const n = X.length;
      if (this.kind === "rbf") {
        let m0 = 0, m1 = 0; X.forEach(([a, b]) => { m0 += a; m1 += b; }); m0 /= n; m1 /= n;
        let v = 0; X.forEach(([a, b]) => { v += (a - m0) ** 2 + (b - m1) ** 2; });
        this.gamma = 1 / (2 * (v / (2 * n)) || 1);       // sklearn "scale": 1 / (n_features · X.var())
        this.k = (p, q) => Math.exp(-this.gamma * ((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2));
        this.feat = (x) => x;
      } else if (this.kind === "projected") {
        this.feat = (x) => pauliFeat(iqp(toAngle(x)));
        const F = X.map(this.feat), d = F[0].length;     // gamma = sklearn "scale" on the features, as the RBF SVM on x
        let mu = 0, v = 0; F.forEach((f) => f.forEach((t) => { mu += t; })); mu /= n * d;
        F.forEach((f) => f.forEach((t) => { v += (t - mu) ** 2; })); v /= n * d;
        this.gamma = 1 / (d * v || 1);
        this.k = (p, q) => { let s = 0; for (let i = 0; i < p.length; i++) s += (p[i] - q[i]) ** 2; return Math.exp(-this.gamma * s); };
      } else {
        this.feat = (x) => iqp(toAngle(x)); this.k = fidelity;
      }
      this.F = X.map(this.feat);
      this.K = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => this.k(this.F[i], this.F[j])));
      this.alpha = new Float64Array(n); this.b = 0; this.passes = 0; this.iter = 0; this.done = n < 2;
      this.E = Float64Array.from(Y, (y) => -y);
      return this;
    }
    f(i) { let s = this.b; for (let j = 0; j < this.Y.length; j++) if (this.alpha[j]) s += this.alpha[j] * this.Y[j] * this.K[j][i]; return s; }
    /* One sweep of simplified SMO; done after 5 sweeps without change (or 300 sweeps). */
    step() {
      if (this.done) return true;
      const { Y, K, C, alpha } = this, n = Y.length, tol = 1e-3;
      let changed = 0;
      for (let i = 0; i < n; i++) {
        const Ei = this.f(i) - Y[i];
        if ((Y[i] * Ei < -tol && alpha[i] < C) || (Y[i] * Ei > tol && alpha[i] > 0)) {
          let j = (i + 1 + ((this.iter * 7919 + i * 104729) % (n - 1))) % n; if (j === i) j = (i + 1) % n;
          const Ej = this.f(j) - Y[j], ai = alpha[i], aj = alpha[j];
          const L = Y[i] !== Y[j] ? Math.max(0, aj - ai) : Math.max(0, ai + aj - C);
          const Hh = Y[i] !== Y[j] ? Math.min(C, C + aj - ai) : Math.min(C, ai + aj);
          if (L >= Hh) continue;
          const eta = 2 * K[i][j] - K[i][i] - K[j][j];
          if (eta >= 0) continue;
          let nj = Math.min(Hh, Math.max(L, aj - (Y[j] * (Ei - Ej)) / eta));
          if (Math.abs(nj - aj) < 1e-6) continue;
          const ni = ai + Y[i] * Y[j] * (aj - nj);
          const b1 = this.b - Ei - Y[i] * (ni - ai) * K[i][i] - Y[j] * (nj - aj) * K[i][j];
          const b2 = this.b - Ej - Y[i] * (ni - ai) * K[i][j] - Y[j] * (nj - aj) * K[j][j];
          this.b = ni > 0 && ni < C ? b1 : nj > 0 && nj < C ? b2 : (b1 + b2) / 2;
          alpha[i] = ni; alpha[j] = nj; changed++;
        }
      }
      this.iter++;
      this.passes = changed ? 0 : this.passes + 1;
      if (this.passes >= 5 || this.iter >= 300) this.done = true;
      return this.done;
    }
    decision(x) {
      const p = this.feat(x); let s = this.b;
      for (let j = 0; j < this.Y.length; j++) if (this.alpha[j]) s += this.alpha[j] * this.Y[j] * this.k(this.F[j], p);
      return s;
    }
    get progress() { return this.done ? 1 : Math.min(0.95, this.iter / 60); }
  }

  /* ---------------- logistic regression, L2 (C = 1), Newton's method (same optimum as sklearn) */
  class LogReg {
    fit(X, Y) { this.X = X; this.Y = Y; this.w = [0, 0, 0]; this.t = 0; return this; }
    step() {
      if (this.t >= 25) return true;
      const g = [this.w[0], this.w[1], 0], Hm = [[1, 0, 0], [0, 1, 0], [0, 0, 1e-9]];   // penalty ½‖w‖², intercept free
      this.X.forEach((x, k) => {
        const z = [x[0], x[1], 1], s = this.w[0] * x[0] + this.w[1] * x[1] + this.w[2];
        const p = 1 / (1 + Math.exp(-s)), yb = this.Y[k] > 0 ? 1 : 0;
        for (let a = 0; a < 3; a++) { g[a] += (p - yb) * z[a]; for (let c = 0; c < 3; c++) Hm[a][c] += p * (1 - p) * z[a] * z[c]; }
      });
      const d = solve3(Hm, g); for (let a = 0; a < 3; a++) this.w[a] -= d[a];
      this.t++;
      if (Math.hypot(...d) < 1e-10) this.t = 25;
      return this.t >= 25;
    }
    decision(x) { return this.w[0] * x[0] + this.w[1] * x[1] + this.w[2]; }
    get progress() { return Math.min(1, this.t / 25); }
  }
  function solve3(A, b) {
    const M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < 3; c++) {
      let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < 3; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[3] / r[i]);
  }

  /* ---------------- MLP 2 → 6 (tanh) → 1: 25 parameters, like re-uploading on 2 qubits */
  class MLP {
    constructor(seed = 0, steps = 1500, h = 6) {
      const r = lcg(seed + 5); this.h = h; this.steps = steps; this.t = 0;
      this.p = Float64Array.from({ length: 4 * h + 1 }, (_, i) => (i < 3 * h ? r.g() * (i < 2 * h ? 0.9 : 0.1) : r.g() * 0.4));
      this.m = new Float64Array(this.p.length); this.v = new Float64Array(this.p.length);
    }
    fit(X, Y) { this.X = X; this.Y = Y; return this; }
    fwd(x, cache) {
      const { h, p } = this; let o = p[4 * h];
      for (let u = 0; u < h; u++) {
        const a = Math.tanh(p[u] * x[0] + p[h + u] * x[1] + p[2 * h + u]);
        if (cache) cache[u] = a; o += p[3 * h + u] * a;
      }
      return o;
    }
    step() {
      const { h, p, X, Y } = this, n = X.length, g = new Float64Array(p.length), a = new Float64Array(h);
      for (let rep = 0; rep < 25 && this.t < this.steps; rep++) {
        g.fill(0);
        for (let k = 0; k < n; k++) {
          const x = X[k], o = this.fwd(x, a), d = (2 * (Math.tanh(o) - Y[k]) * (1 - Math.tanh(o) ** 2)) / n;
          g[4 * h] += d;
          for (let u = 0; u < h; u++) {
            g[3 * h + u] += d * a[u];
            const du = d * p[3 * h + u] * (1 - a[u] * a[u]);
            g[u] += du * x[0]; g[h + u] += du * x[1]; g[2 * h + u] += du;
          }
        }
        this.t++;
        for (let i = 0; i < p.length; i++) {
          this.m[i] = 0.9 * this.m[i] + 0.1 * g[i]; this.v[i] = 0.999 * this.v[i] + 0.001 * g[i] * g[i];
          p[i] -= (0.03 * (this.m[i] / (1 - 0.9 ** this.t))) / (Math.sqrt(this.v[i] / (1 - 0.999 ** this.t)) + 1e-8);
        }
      }
      return this.t >= this.steps;
    }
    decision(x) { return Math.tanh(this.fwd(x)); }
    get progress() { return this.t / this.steps; }
  }

  /* ---------------- the seven contestants */
  function contestants(seed = 0) {
    return [
      { id: "logreg", family: "classical", make: () => new LogReg(), params: 3 },
      { id: "svm", family: "classical", make: () => new SVM("rbf"), params: null },
      { id: "mlp", family: "classical", make: () => new MLP(seed), params: 25 },
      { id: "vqc", family: "quantum", make: () => new Variational("vqc", 3, 80, 0.1, seed), params: 19 },
      { id: "reup", family: "quantum", make: () => new Variational("reup", 3, 80, 0.1, seed), params: 25 },
      { id: "qkernel", family: "quantum", make: () => new SVM("quantum"), params: null },
      { id: "projected", family: "quantum", make: () => new SVM("projected"), params: null },
    ];
  }

  const api = { contestants, LogReg, SVM, MLP, Variational, vqcOut, reupOut, backward, iqp, fidelity, pauliFeat, toAngle, lcg };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ArenaModels = api;
})(typeof window !== "undefined" ? window : globalThis);
