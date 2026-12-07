/* kmatrix.js — watch a kernel matrix fill in, and the quantum one fade to the identity.
 * 48 random points in [0, π]^n. Left: fidelity quantum kernel
 * |⟨φ(x)|φ(x')⟩|² of the IQP embedding. Right: projected kernel on the 1-qubit reduced states
 * (bandwidth set by the median heuristic). Same simulation as the locality demo (locality-core.js). */
(() => {
  "use strict";
  const root = document.getElementById("kmx");
  if (!root || !window.LocalityCore) return;
  const L = window.LocalityCore;
  const EN = document.documentElement.lang === "en", LOC = EN ? "en-US" : "fr-FR";
  const T = EN ? {
    qk: "Fidelity quantum kernel", pk: "Projected kernel, 1-qubit",
    mean: "average similarity", spread: "spread", tip: (i, j, v) => `points ${i + 1} and ${j + 1}: ${v}`,
    verdict: (n, f) => f < 0.015 ? `${n} qubits: off the diagonal the quantum matrix is almost black. Every point looks like a stranger to every other, so the kernel can no longer tell near from far.`
      : f < 0.05 ? `${n} qubits: the quantum similarities are fading. Most pairs already look unrelated.`
      : `${n} qubits: the quantum matrix still has contrast: some pairs look alike, others do not.`,
    play: "Add qubits one by one", stop: "Stop",
  } : {
    qk: "Noyau quantique de fidélité", pk: "Noyau projeté, 1 qubit",
    mean: "similarité moyenne", spread: "dispersion", tip: (i, j, v) => `points ${i + 1} et ${j + 1} : ${v}`,
    verdict: (n, f) => f < 0.015 ? `${n} qubits : hors de la diagonale, la matrice quantique est presque noire. Chaque point semble étranger à tous les autres : le noyau ne distingue plus le proche du lointain.`
      : f < 0.05 ? `${n} qubits : les similarités quantiques s'effacent. La plupart des paires semblent déjà sans rapport.`
      : `${n} qubits : la matrice quantique a encore du contraste : certaines paires se ressemblent, d'autres non.`,
    play: "Ajouter les qubits un par un", stop: "Arrêter",
  };
  const M = 48, $ = (id) => document.getElementById(id);
  const nIn = $("kmxN"), nOut = $("kmxNV"), playBtn = $("kmxPlay"), msg = $("kmxMsg"), tip = $("kmxTip");
  const fmt = (v, d = 3) => v.toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
  playBtn.textContent = T.play;

  // sequential ramp: surface → gold (quantum) / green (projected)
  const ramp = (hex) => { const a = [27, 22, 48], b = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return (v) => a.map((c, k) => Math.round(c + (b[k] - c) * Math.min(1, Math.max(0, v)))); };
  const panels = [
    { key: "qk", cv: $("kmxQ"), stat: $("kmxQs"), hist: $("kmxQh"), col: ramp("#F3C766"), line: "#E3B04B" },
    { key: "pk", cv: $("kmxP"), stat: $("kmxPs"), hist: $("kmxPh"), col: ramp("#7FE0BC"), line: "#5CC8A1" },
  ];
  $("kmxQt").textContent = T.qk; $("kmxPt").textContent = T.pk;

  function compute(n) {
    const r = L.rng(2026), X = [];
    for (let i = 0; i < M; i++) { const x = []; for (let j = 0; j < 14; j++) x.push(Math.PI * r()); X.push(x); }
    const Xn = X.map((x) => x.slice(0, n));   // same points, one more coordinate per added qubit
    const S = Xn.map((x) => L.iqp(x));
    const Kq = L.fidelityGram(S);
    const F = S.map((s) => L.rdmFeatures(s, 1)), D = L.sqDist(F);
    const off = []; for (let i = 0; i < M; i++) for (let j = i + 1; j < M; j++) off.push(D[i * M + j]);
    off.sort((a, b) => a - b); const g = 1 / (off[off.length >> 1] || 1);
    const Kp = new Float64Array(M * M); for (let i = 0; i < M * M; i++) Kp[i] = Math.exp(-g * D[i]);
    return { qk: Kq, pk: Kp };
  }

  function stats(K) {
    let s = 0, s2 = 0, c = 0;
    for (let i = 0; i < M; i++) for (let j = i + 1; j < M; j++) { const v = K[i * M + j]; s += v; s2 += v * v; c++; }
    const mu = s / c; return { mu, sd: Math.sqrt(Math.max(0, s2 / c - mu * mu)) };
  }

  function histogram(p, K) {
    const B = 20, h = new Array(B).fill(0);
    for (let i = 0; i < M; i++) for (let j = i + 1; j < M; j++) h[Math.min(B - 1, Math.floor(K[i * M + j] * B))]++;
    const mx = Math.max(...h), W = 200, H = 46;
    p.hist.setAttribute("viewBox", `0 0 ${W} ${H + 14}`);
    p.hist.innerHTML = h.map((v, b) => { const bh = v ? Math.max(1.5, (v / mx) * H) : 0; return `<rect x="${b * 10 + 1}" y="${H - bh}" width="8" height="${bh}" rx="1.5" fill="${p.line}"/>`; }).join("") +
      `<line x1="0" x2="${W}" y1="${H + .5}" y2="${H + .5}" stroke="#3A3355"/>` +
      `<text x="0" y="${H + 13}" fill="#A79FBF" font-size="10">0</text><text x="${W}" y="${H + 13}" fill="#A79FBF" font-size="10" text-anchor="end">1</text>`;
  }

  let anim = 0, cur = null;
  function render(n, animate) {
    cancelAnimationFrame(anim);
    const K = compute(n); cur = K;
    panels.forEach((p) => {
      const st = stats(K[p.key]);
      p.stat.innerHTML = `${T.mean} <b>${fmt(st.mu)}</b> · ${T.spread} <b>${fmt(st.sd)}</b>`;
      histogram(p, K[p.key]);
      p.cv.width = p.cv.height = M; p.ctx = p.cv.getContext("2d"); p.img = p.ctx.createImageData(M, M);
    });
    msg.textContent = T.verdict(n, stats(K.qk).mu);
    // fill along anti-diagonal waves from the diagonal outward
    const t0 = performance.now(), dur = animate ? 900 : 0;
    const step = (now) => {
      const reach = dur ? Math.min(M, ((now - t0) / dur) * M) : M;
      panels.forEach((p) => {
        const d = p.img.data, KK = K[p.key];
        for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
          const o = 4 * (i * M + j);
          if (Math.abs(i - j) <= reach) { const c = p.col(KK[i * M + j]); d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; } else d[o + 3] = 0;
        }
        p.ctx.putImageData(p.img, 0, 0);
      });
      if (reach < M) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }

  // hover / touch readout
  panels.forEach((p) => {
    const show = (e) => {
      if (!cur) return;
      const r = p.cv.getBoundingClientRect(), pt = e.touches ? e.touches[0] : e;
      const j = Math.floor(((pt.clientX - r.left) / r.width) * M), i = Math.floor(((pt.clientY - r.top) / r.height) * M);
      if (i < 0 || j < 0 || i >= M || j >= M) { tip.hidden = true; return; }
      tip.hidden = false; tip.textContent = `${p.key === "qk" ? T.qk : T.pk} · ${T.tip(i, j, fmt(cur[p.key][i * M + j]))}`;
    };
    p.cv.addEventListener("pointermove", show); p.cv.addEventListener("pointerleave", () => { tip.hidden = true; });
  });

  let tmr = 0, playing = 0;
  const set = (n, animate) => { nIn.value = n; nOut.textContent = n; render(n, animate); };
  nIn.addEventListener("input", () => { stop(); nOut.textContent = nIn.value; clearTimeout(tmr); tmr = setTimeout(() => render(+nIn.value, true), 120); });
  function stop() { clearInterval(playing); playing = 0; playBtn.textContent = T.play; }
  playBtn.addEventListener("click", () => {
    if (playing) return stop();
    let n = 2; set(n, true); playBtn.textContent = T.stop;
    playing = setInterval(() => { n += 1; if (n > 14) return stop(); set(n, true); }, 1400);
  });

  let started = false;
  const start = () => { if (!started) { started = true; set(+nIn.value, true); } };
  if ("IntersectionObserver" in window) new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { start(); ob.disconnect(); } }, { rootMargin: "200px" }).observe(root);
  else start();
})();
