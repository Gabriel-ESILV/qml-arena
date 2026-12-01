/* qsimn.js — exact n-qubit statevector simulator for the barren-plateau landscape.
 *
 * Circuit: the "hardware-efficient" ansatz of qarena/plateaus.py, layer after layer:
 *   RY(θ[l,q,0]) · RZ(θ[l,q,1]) on every qubit, then a ladder of CZ(q, q+1).
 * Costs: global C = 1 − |⟨0…0|ψ⟩|²  ·  local C = ⟨Z₀⟩.
 *
 * Trick: the two landscape axes are the RY angles of qubits 0 and 1 in the FIRST layer.
 * Layer 0 acting on |0…0⟩ gives a product state, so the whole circuit reduces to a
 * 2×2 tensor (global cost) or a 4×4 Hermitian matrix (local cost) acting on two
 * single-qubit vectors. One reduction = 1 backward (global) or 4 forward (local)
 * simulations; after that, every point of the landscape costs a few multiplications.
 * Same trick gives the exact parameter-shift gradient ∂C/∂θ₁ for free.
 *
 * Index convention: bit q of the basis index = qubit q. No dependencies; runs in Node,
 * the page, or a Web Worker.
 */
(function (root) {
  "use strict";

  function zero(n) { const N = 1 << n, re = new Float64Array(N), im = new Float64Array(N); re[0] = 1; return { n, re, im }; }

  function ry(s, q, t) {
    const c = Math.cos(t / 2), sn = Math.sin(t / 2), m = 1 << q, N = s.re.length, re = s.re, im = s.im;
    for (let i = 0; i < N; i++) {
      if (i & m) continue;
      const j = i | m, ar = re[i], ai = im[i], br = re[j], bi = im[j];
      re[i] = c * ar - sn * br; im[i] = c * ai - sn * bi;
      re[j] = sn * ar + c * br; im[j] = sn * ai + c * bi;
    }
  }

  function rz(s, q, t) {
    const c = Math.cos(t / 2), sn = Math.sin(t / 2), m = 1 << q, N = s.re.length, re = s.re, im = s.im;
    for (let i = 0; i < N; i++) {
      const g = i & m ? sn : -sn, r = re[i], x = im[i];      // e^{∓iθ/2}
      re[i] = r * c - x * g; im[i] = x * c + r * g;
    }
  }

  function czLadder(s) {
    const n = s.n, N = s.re.length, re = s.re, im = s.im;
    for (let i = 0; i < N; i++) {
      let par = 0;
      for (let q = 0; q < n - 1; q++) if (((i >> q) & 3) === 3) par ^= 1;
      if (par) { re[i] = -re[i]; im[i] = -im[i]; }
    }
  }

  const idx = (n, l, q, k) => (l * n + q) * 2 + k;

  /* Full forward simulation (used by tests and as a reference). */
  function run(n, L, th) {
    const s = zero(n);
    for (let l = 0; l < L; l++) {
      for (let q = 0; q < n; q++) { ry(s, q, th[idx(n, l, q, 0)]); rz(s, q, th[idx(n, l, q, 1)]); }
      czLadder(s);
    }
    return s;
  }
  function costOf(s, cost) {
    if (cost === "global") return 1 - (s.re[0] * s.re[0] + s.im[0] * s.im[0]);
    let e = 0; for (let i = 0; i < s.re.length; i++) e += (i & 1 ? -1 : 1) * (s.re[i] * s.re[i] + s.im[i] * s.im[i]);
    return e;
  }

  /* Layers 1..L-1 (plus layer 0's CZ ladder) applied forward to a state. */
  function applyRest(s, n, L, th) {
    czLadder(s);
    for (let l = 1; l < L; l++) {
      for (let q = 0; q < n; q++) { ry(s, q, th[idx(n, l, q, 0)]); rz(s, q, th[idx(n, l, q, 1)]); }
      czLadder(s);
    }
  }

  /* Single-qubit state RZ(c)·RY(a)|0⟩ = [e^{-ic/2}cos(a/2), e^{ic/2}sin(a/2)] as [re0, im0, re1, im1]. */
  function qvec(a, c) {
    const ca = Math.cos(a / 2), sa = Math.sin(a / 2), cc = Math.cos(c / 2), sc = Math.sin(c / 2);
    return [ca * cc, -ca * sc, sa * cc, sa * sc];
  }

  /* Build a fast evaluator C(a0, a1) for fixed θ (θ[0,0,0] and θ[0,1,0] are overridden). */
  function reduce(n, L, th, cost) {
    const N = 1 << n, rest = [];
    for (let q = 2; q < n; q++) rest.push(qvec(th[idx(n, 0, q, 0)], th[idx(n, 0, q, 1)]));
    const c0 = th[idx(n, 0, 0, 1)], c1 = th[idx(n, 0, 1, 1)];
    // weight of a basis index on the fixed qubits (product of their amplitudes)
    const restAmp = (i) => {
      let wr = 1, wi = 0;
      for (let q = 2; q < n; q++) {
        const v = rest[q - 2], b = (i >> q) & 1, vr = v[2 * b], vi = v[2 * b + 1];
        const r = wr * vr - wi * vi; wi = wr * vi + wi * vr; wr = r;
      }
      return [wr, wi];
    };
    if (cost === "global") {
      // χ = A†|0⟩ by running the inverse circuit backwards
      const s = zero(n);
      for (let l = L - 1; l >= 1; l--) {
        czLadder(s);
        for (let q = 0; q < n; q++) { rz(s, q, -th[idx(n, l, q, 1)]); ry(s, q, -th[idx(n, l, q, 0)]); }
      }
      czLadder(s);
      // M[b] = Σ conj(χ_x)·restAmp(x) over x with low bits b
      const M = new Float64Array(8);
      for (let i = 0; i < N; i++) {
        const [wr, wi] = restAmp(i), cr = s.re[i], ci = -s.im[i], b = i & 3;
        M[2 * b] += cr * wr - ci * wi; M[2 * b + 1] += cr * wi + ci * wr;
      }
      return (a0, a1) => {
        const v0 = qvec(a0, c0), v1 = qvec(a1, c1);
        let ar = 0, ai = 0;
        for (let b = 0; b < 4; b++) {
          const x = v0[2 * (b & 1)], xi = v0[2 * (b & 1) + 1], y = v1[2 * (b >> 1)], yi = v1[2 * (b >> 1) + 1];
          const ur = x * y - xi * yi, ui = x * yi + xi * y;
          ar += M[2 * b] * ur - M[2 * b + 1] * ui; ai += M[2 * b] * ui + M[2 * b + 1] * ur;
        }
        return 1 - (ar * ar + ai * ai);
      };
    }
    // local cost: G[j][k] = ⟨A y_j| Z0 |A y_k⟩ with y_k = e_k ⊗ (fixed qubits)
    const out = [];
    for (let k = 0; k < 4; k++) {
      const s = { n, re: new Float64Array(N), im: new Float64Array(N) };
      for (let i = 0; i < N; i++) if ((i & 3) === k) { const [wr, wi] = restAmp(i); s.re[i] = wr; s.im[i] = wi; }
      applyRest(s, n, L, th);
      out.push(s);
    }
    const G = new Float64Array(32);
    for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
      let gr = 0, gi = 0; const A = out[j], B = out[k];
      for (let i = 0; i < N; i++) {
        const z = i & 1 ? -1 : 1, ar = A.re[i], ai = -A.im[i], br = B.re[i], bi = B.im[i];
        gr += z * (ar * br - ai * bi); gi += z * (ar * bi + ai * br);
      }
      G[2 * (4 * j + k)] = gr; G[2 * (4 * j + k) + 1] = gi;
    }
    return (a0, a1) => {
      const v0 = qvec(a0, c0), v1 = qvec(a1, c1), u = new Float64Array(8);
      for (let b = 0; b < 4; b++) {
        const x = v0[2 * (b & 1)], xi = v0[2 * (b & 1) + 1], y = v1[2 * (b >> 1)], yi = v1[2 * (b >> 1) + 1];
        u[2 * b] = x * y - xi * yi; u[2 * b + 1] = x * yi + xi * y;
      }
      let e = 0;
      for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
        const gr = G[2 * (4 * j + k)], gi = G[2 * (4 * j + k) + 1];
        const pr = u[2 * j] * u[2 * k] + u[2 * j + 1] * u[2 * k + 1];   // conj(u_j)·u_k
        const pi = u[2 * j] * u[2 * k + 1] - u[2 * j + 1] * u[2 * k];
        e += gr * pr - gi * pi;
      }
      return e;
    };
  }

  /* Seeded RNG and parameter initialisation, as in qarena.plateaus. */
  function rng(seed) {
    let s = seed >>> 0 || 1;
    const u = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    const g = () => { let a = 0; while (!a) a = u(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * u()); };
    return { u, g };
  }
  function params(n, L, init, r) {
    const th = new Float64Array(L * n * 2);
    for (let i = 0; i < th.length; i++) th[i] = init === "small" ? 0.1 * r.g() : 2 * Math.PI * r.u();
    return th;
  }

  /* Exact parameter-shift gradient ∂C/∂θ[0,0,0] from a reduced evaluator. */
  function gradient(f, a0, a1) { return 0.5 * (f(a0 + Math.PI / 2, a1) - f(a0 - Math.PI / 2, a1)); }

  const api = { zero, ry, rz, czLadder, run, costOf, reduce, params, rng, gradient, idx };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.QSimN = api;
})(typeof self !== "undefined" ? self : globalThis);
