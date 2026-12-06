/* locality-core.js — the kernel study of Figures 10–12, small enough to run live in a browser.
 *
 * Data: x ∈ [0, π]^n, encoded by the IQP embedding |φ(x)⟩ (PennyLane IQPEmbedding, all pairs,
 * 2 repeats; same as qarena.kernel_study.iqp_states). The label is the sign of a "teacher"
 * observable measured after a random circuit, around its median, with the same margin filter:
 *   "1"   label depends on 1 qubit:   two layers of local Rot, then ⟨Z₀⟩
 *   "2"   label depends on 2 qubits:  two layers of local Rot, then ⟨Z₀Z₁⟩     (Figure 12)
 *   "all" label depends on the whole register: StronglyEntanglingLayers, then ⟨Z₀Z₁⟩ (Figure 11)
 * Models, all kernel ridge classifiers on ±1 targets, hyper-parameters chosen by exact
 * leave-one-out on the training set:
 *   qk  fidelity quantum kernel |⟨φ(x)|φ(x')⟩|²
 *   p1  projected kernel on 1-qubit reduced states (Bloch vectors, 3n features)
 *   p2  projected kernel on 1- and 2-qubit reduced states (3n + 9·n(n−1)/2 features)
 *   rbf classical RBF kernel on x
 *
 * Index convention: bit q of the basis index = qubit q (= PennyLane wire q in the tests).
 * No dependencies; runs in Node, the page, or a Web Worker.
 */
(function (root) {
  "use strict";

  /* ---------------- random numbers (deterministic) */
  function rng(seed) {
    let a = seed >>> 0;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    u.normal = () => { let s = 0, v = 0; while (s === 0) s = u(); v = u(); return Math.sqrt(-2 * Math.log(s)) * Math.cos(2 * Math.PI * v); };
    return u;
  }

  /* ---------------- states: { n, re, im } with Float64Array of length 2^n */
  function wht(re, im, n) {
    const N = 1 << n;
    for (let h = 1; h < N; h <<= 1)
      for (let i = 0; i < N; i += h << 1)
        for (let j = i; j < i + h; j++) {
          const ar = re[j], ai = im[j], br = re[j + h], bi = im[j + h];
          re[j] = ar + br; im[j] = ai + bi; re[j + h] = ar - br; im[j + h] = ai - bi;
        }
    const s = 1 / Math.sqrt(N);
    for (let i = 0; i < N; i++) { re[i] *= s; im[i] *= s; }
  }

  function iqp(x, reps = 2) {
    const n = x.length, N = 1 << n, re = new Float64Array(N), im = new Float64Array(N), ph = new Float64Array(N);
    for (let b = 0; b < N; b++) {
      let a = 0;
      for (let j = 0; j < n; j++) {
        const sj = (b >> j) & 1 ? -1 : 1;
        a += x[j] * sj;
        for (let k = j + 1; k < n; k++) a += x[j] * x[k] * sj * ((b >> k) & 1 ? -1 : 1);
      }
      ph[b] = -0.5 * a;
    }
    re[0] = 1;
    for (let r = 0; r < reps; r++) {
      wht(re, im, n);
      for (let b = 0; b < N; b++) { const c = Math.cos(ph[b]), s = Math.sin(ph[b]), u = re[b], v = im[b]; re[b] = u * c - v * s; im[b] = u * s + v * c; }
    }
    return { n, re, im };
  }

  /* Rot(φ, θ, ω) = RZ(ω) RY(θ) RZ(φ) on qubit q (PennyLane convention) */
  function rot(s, q, phi, th, om) {
    const m = 1 << q, N = s.re.length, re = s.re, im = s.im;
    const c = Math.cos(th / 2), sn = Math.sin(th / 2), ap = (phi + om) / 2, am = (phi - om) / 2;
    // matrix: [[e^{-i ap} c, -e^{i am} s], [e^{-i am} s, e^{i ap} c]]
    const u00r = Math.cos(ap) * c, u00i = -Math.sin(ap) * c, u01r = -Math.cos(am) * sn, u01i = -Math.sin(am) * sn;
    const u10r = Math.cos(am) * sn, u10i = -Math.sin(am) * sn, u11r = Math.cos(ap) * c, u11i = Math.sin(ap) * c;
    for (let i = 0; i < N; i++) {
      if (i & m) continue;
      const j = i | m, ar = re[i], ai = im[i], br = re[j], bi = im[j];
      re[i] = u00r * ar - u00i * ai + u01r * br - u01i * bi; im[i] = u00r * ai + u00i * ar + u01r * bi + u01i * br;
      re[j] = u10r * ar - u10i * ai + u11r * br - u11i * bi; im[j] = u10r * ai + u10i * ar + u11r * bi + u11i * br;
    }
  }

  function cnot(s, c, t) {
    const mc = 1 << c, mt = 1 << t, N = s.re.length, re = s.re, im = s.im;
    for (let i = 0; i < N; i++) {
      if (!(i & mc) || (i & mt)) continue;
      const j = i | mt; let v = re[i]; re[i] = re[j]; re[j] = v; v = im[i]; im[i] = im[j]; im[j] = v;
    }
  }

  function zz(s, qs) {
    let e = 0; const N = s.re.length;
    for (let b = 0; b < N; b++) {
      let sg = 1; for (const q of qs) if ((b >> q) & 1) sg = -sg;
      e += sg * (s.re[b] * s.re[b] + s.im[b] * s.im[b]);
    }
    return e;
  }

  /* teacher value f(x) for weights w[layer][qubit] = [φ, θ, ω] */
  function teacherValue(x, w, mode) {
    const n = x.length, s = iqp(x);
    for (let l = 0; l < w.length; l++) {
      for (let q = 0; q < n; q++) rot(s, q, w[l][q][0], w[l][q][1], w[l][q][2]);
      if (mode === "all" && n > 1) { const r = (l % (n - 1)) + 1; for (let q = 0; q < n; q++) cnot(s, q, (q + r) % n); }
    }
    return zz(s, mode === "1" ? [0] : [0, 1]);
  }

  function median(a) { const b = Float64Array.from(a).sort(); const m = b.length >> 1; return b.length % 2 ? b[m] : 0.5 * (b[m - 1] + b[m]); }

  /* m labelled points, same recipe as qarena.kernel_study.teacher (4m candidates, margin filter) */
  function dataset(n, m, seed, mode) {
    const r = rng(seed), w = [];
    for (let l = 0; l < 2; l++) { const L = []; for (let q = 0; q < n; q++) L.push([r.normal(), r.normal(), r.normal()]); w.push(L); }
    const X = [], f = [];
    for (let i = 0; i < 4 * m; i++) { const x = []; for (let j = 0; j < n; j++) x.push(Math.PI * r()); X.push(x); f.push(teacherValue(x, w, mode)); }
    const med = median(f), mu = f.reduce((p, v) => p + v, 0) / f.length; let sd = 0;   // np.std: spread around the mean for (const v of f) sd += (v - mu) ** 2; sd = Math.sqrt(sd / f.length);
    const keepX = [], keepF = [];
    for (let i = 0; i < X.length && keepX.length < m; i++) if (Math.abs(f[i] - med) > 0.1 * sd) { keepX.push(X[i]); keepF.push(f[i]); }
    const med2 = median(keepF);
    return { X: keepX, y: keepF.map((v) => (v > med2 ? 1 : -1)), w };
  }

  /* ---------------- reduced-density-matrix features: ⟨P_i⟩ and ⟨P_i Q_j⟩, P, Q ∈ {X, Y, Z} */
  // ⟨ψ| P_i Q_j |ψ⟩ = Σ_b conj ψ[b] · c(b) · ψ[b ^ M]
  function pauliExp(s, ops) {   // ops: [[q, "X"|"Y"|"Z"], ...] on distinct qubits
    const re = s.re, im = s.im, N = re.length;
    let M = 0; for (const [q, P] of ops) if (P !== "Z") M |= 1 << q;
    let acc = 0;
    for (let b = 0; b < N; b++) {
      let cr = 1, ci = 0;                       // coefficient c(b), a power of i times a sign
      for (const [q, P] of ops) {
        const bit = (b >> q) & 1;
        if (P === "Z") { if (bit) { cr = -cr; ci = -ci; } }
        else if (P === "Y") { const t = cr; if (bit) { cr = -ci; ci = t; } else { cr = ci; ci = -t; } }   // × (bit ? i : −i)
      }
      const k = b ^ M, vr = cr * re[k] - ci * im[k], vi = cr * im[k] + ci * re[k];
      acc += re[b] * vr + im[b] * vi;           // Re(conj ψ[b] · v)
    }
    return acc;
  }

  /* Same numbers, fast: one pass per qubit pair builds the 2-qubit reduced density matrix ρ_ij,
   * then ⟨P_i Q_j⟩ = Σ_{k,k'} (P⊗Q)[k][k'] ρ[k'][k], with local index k = bit_i + 2·bit_j. */
  const PM = {   // Pauli matrices as [re, im] entries [row][col]
    X: [[[0, 0], [1, 0]], [[1, 0], [0, 0]]],
    Y: [[[0, 0], [0, -1]], [[0, 1], [0, 0]]],
    Z: [[[1, 0], [0, 0]], [[0, 0], [-1, 0]]],
  };
  function rdm2(s, i, j) {   // ρ[k'][k] = Σ_rest ψ[k'] conj ψ[k], stored as re/im 4×4
    const re = s.re, im = s.im, N = re.length, mi = 1 << i, mj = 1 << j, R = new Float64Array(16), I = new Float64Array(16);
    const off = [0, mi, mj, mi | mj];
    for (let b = 0; b < N; b++) {
      if (b & (mi | mj)) continue;
      for (let p = 0; p < 4; p++) {
        const ar = re[b | off[p]], ai = im[b | off[p]];
        for (let q = 0; q < 4; q++) { const br = re[b | off[q]], bi = im[b | off[q]]; R[p * 4 + q] += ar * br + ai * bi; I[p * 4 + q] += ai * br - ar * bi; }
      }
    }
    return [R, I];
  }
  function rdmFeatures(s, order) {
    const n = s.n, P = "XYZ", out = [];
    for (let q = 0; q < n; q++) {                 // 1-qubit Bloch vector from ρ_q
      const m = 1 << q; let r00 = 0, r11 = 0, r10r = 0, r10i = 0;
      for (let b = 0; b < s.re.length; b++) {
        if (b & m) continue;
        const ar = s.re[b], ai = s.im[b], br = s.re[b | m], bi = s.im[b | m];
        r00 += ar * ar + ai * ai; r11 += br * br + bi * bi; r10r += br * ar + bi * ai; r10i += bi * ar - br * ai;   // ρ[1][0] = ψ1 conj ψ0
      }
      out.push(2 * r10r, 2 * r10i, r00 - r11);    // ⟨X⟩, ⟨Y⟩, ⟨Z⟩
    }
    if (order >= 2)
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const [R, I] = rdm2(s, i, j);
        for (const a of P) for (const b of P) {
          let e = 0;
          for (let k = 0; k < 4; k++) for (let kp = 0; kp < 4; kp++) {
            const pa = PM[a][k & 1][kp & 1], pb = PM[b][k >> 1][kp >> 1];
            const or = pa[0] * pb[0] - pa[1] * pb[1], oi = pa[0] * pb[1] + pa[1] * pb[0];
            if (or === 0 && oi === 0) continue;
            e += or * R[kp * 4 + k] - oi * I[kp * 4 + k];   // Re(O[k][k'] ρ[k'][k])
          }
          out.push(e);
        }
      }
    return out;
  }

  /* ---------------- kernels */
  function fidelityGram(S) {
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

  function sqDist(F) {
    const m = F.length, D = new Float64Array(m * m);
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
      let d = 0; const a = F[i], b = F[j]; for (let k = 0; k < a.length; k++) { const e = a[k] - b[k]; d += e * e; }
      D[i * m + j] = D[j * m + i] = d;
    }
    return D;
  }

  /* ---------------- kernel ridge with exact leave-one-out */
  function invSPD(A, m) {   // Cholesky inverse of a symmetric positive-definite m×m matrix (row-major); null if not SPD
    const L = new Float64Array(m * m);
    for (let j = 0; j < m; j++) {
      let d = A[j * m + j]; for (let k = 0; k < j; k++) d -= L[j * m + k] ** 2;
      if (!(d > 1e-300)) return null;
      const ljj = Math.sqrt(d); L[j * m + j] = ljj;
      for (let i = j + 1; i < m; i++) { let s = A[i * m + j]; for (let k = 0; k < j; k++) s -= L[i * m + k] * L[j * m + k]; L[i * m + j] = s / ljj; }
    }
    const Li = new Float64Array(m * m);          // L⁻¹ (lower)
    for (let j = 0; j < m; j++) {
      Li[j * m + j] = 1 / L[j * m + j];
      for (let i = j + 1; i < m; i++) { let s = 0; for (let k = j; k < i; k++) s -= L[i * m + k] * Li[k * m + j]; Li[i * m + j] = s / L[i * m + i]; }
    }
    const I = new Float64Array(m * m);           // A⁻¹ = L⁻ᵀ L⁻¹
    for (let i = 0; i < m; i++) for (let j = 0; j <= i; j++) {
      let s = 0; for (let k = i; k < m; k++) s += Li[k * m + i] * Li[k * m + j];
      I[i * m + j] = I[j * m + i] = s;
    }
    return I;
  }

  const LAMBDAS = [1e-3, 1e-2, 1e-1, 1];
  /* grams: candidate Gram matrices over all points (one per kernel hyper-parameter); tr/te: indices.
   * Picks (kernel, λ) by exact leave-one-out accuracy on tr, returns accuracy on te. */
  function fitPredict(grams, tr, te, y) {
    const m = tr.length; let best = null;
    for (const G of grams) {
      const M = Math.round(Math.sqrt(G.length));
      const K = new Float64Array(m * m);
      for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) K[i * m + j] = G[tr[i] * M + tr[j]];
      for (const lam of LAMBDAS) {
        const A = Float64Array.from(K); for (let i = 0; i < m; i++) A[i * m + i] += lam * m / 100;
        const Ai = invSPD(A, m); if (!Ai) continue;
        const alpha = new Float64Array(m);
        for (let i = 0; i < m; i++) { let s = 0; for (let j = 0; j < m; j++) s += Ai[i * m + j] * y[tr[j]]; alpha[i] = s; }
        let ok = 0; for (let i = 0; i < m; i++) { const loo = y[tr[i]] - alpha[i] / Ai[i * m + i]; if (loo * y[tr[i]] > 0) ok++; }
        if (!best || ok > best.ok) best = { ok, G, M, alpha };
      }
    }
    let hit = 0;
    for (const t of te) { let s = 0; for (let j = 0; j < m; j++) s += best.G[t * best.M + tr[j]] * best.alpha[j]; if ((s > 0 ? 1 : -1) === y[t]) hit++; }
    return hit / te.length;
  }

  const rbfGrams = (D, d, mult) => mult.map((k) => { const g = k / d, K = new Float64Array(D.length); for (let i = 0; i < D.length; i++) K[i] = Math.exp(-g * D[i]); return K; });

  /* Prepare everything once for a dataset of N points (train pool + test set). */
  function prepare(X, n, progress) {
    const S = X.map((x) => iqp(x)); progress && progress("states");
    const F1 = S.map((s) => rdmFeatures(s, 1)); progress && progress("p1");
    const F2 = S.map((s, i) => F1[i].concat(rdmFeatures(s, 2).slice(3 * n))); progress && progress("p2");
    const qk = [fidelityGram(S)]; progress && progress("qk");
    const D1 = sqDist(F1), D2 = sqDist(F2), DX = sqDist(X);
    const mult = [0.5, 2, 8, 32];
    return {
      qk,
      p1: rbfGrams(D1, F1[0].length, mult),
      p2: rbfGrams(D2, F2[0].length, mult),
      rbf: rbfGrams(DX, n, [0.25, 1, 4, 16]),
    };
  }

  const MODELS = ["qk", "p1", "p2", "rbf"];
  const api = { rng, iqp, rot, cnot, teacherValue, dataset, pauliExp, rdmFeatures, fidelityGram, sqDist, invSPD, fitPredict, prepare, MODELS, LAMBDAS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LocalityCore = api;
})(typeof self !== "undefined" ? self : this);
