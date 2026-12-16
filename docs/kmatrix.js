/* kmatrix.js — watch a kernel matrix fill in, and the quantum one fade to the identity.
 * 48 random points in [0, π]^n. Left: fidelity quantum kernel
 * |⟨φ(x)|φ(x')⟩|² of the IQP embedding. Right: projected kernel on the 1-qubit reduced states
 * (bandwidth set by the median heuristic). Same simulation as the locality demo (locality-core.js).
 * Embedding switch: the site's IQP embedding, or the same circuit with its own weight on each pair (wall-core.js,
 * same maths as qarena.wall). Below, the live wall: average similarity from 2 to 14 qubits for both embeddings,
 * computed in a worker (wall-worker.js). */
(() => {
  "use strict";
  const root = document.getElementById("kmx");
  if (!root || !window.LocalityCore || !window.WallCore) return;
  const L = window.LocalityCore, W = window.WallCore;
  const SRC = document.currentScript && document.currentScript.src;
  const EN = document.documentElement.lang === "en", LOC = EN ? "en-US" : "fr-FR";
  const T = EN ? {
    qk: "Fidelity quantum kernel", pk: "Projected kernel, 1-qubit",
    mean: "average similarity", spread: "spread", tip: (i, j, v) => `points ${i + 1} and ${j + 1}: ${v}`,
    verdict: (n, f) => f < 0.015 ? `${n} qubits: off the diagonal the quantum matrix is almost black. Every point looks like a stranger to every other, so the kernel can no longer tell near from far.`
      : f < 0.05 ? `${n} qubits: the quantum similarities are fading. Most pairs already look unrelated.`
      : `${n} qubits: the quantum matrix still has contrast: some pairs look alike, others do not.`,
    play: "Add qubits one by one", stop: "Stop",
    qkS: "Fidelity kernel, site's embedding", qkW: "Fidelity kernel, own weight on each pair",
    wallH: "The wall, live: average similarity off the diagonal", xl: "Qubits", yl: "Average similarity (log)",
    lSite: "Site's embedding", lWt: "Own weight on each pair", lRand: "Random states, 1/2ⁿ", wait: "computing…",
    read: (n, a, b, c) => `${n} qubits: site's embedding ${a} · own weight on each pair ${b} · random states ${c}.`,
    why: (k) => ` The site's embedding stays ${k} times above random states: a slope. With its own weight on each pair, it sits on 1/2ⁿ: the exponential wall.`,
    loc: "en-US",
  } : {
    qk: "Noyau quantique de fidélité", pk: "Noyau projeté, 1 qubit",
    mean: "similarité moyenne", spread: "dispersion", tip: (i, j, v) => `points ${i + 1} et ${j + 1} : ${v}`,
    verdict: (n, f) => f < 0.015 ? `${n} qubits : hors de la diagonale, la matrice quantique est presque noire. Chaque point semble étranger à tous les autres : le noyau ne distingue plus le proche du lointain.`
      : f < 0.05 ? `${n} qubits : les similarités quantiques s'effacent. La plupart des paires semblent déjà sans rapport.`
      : `${n} qubits : la matrice quantique a encore du contraste : certaines paires se ressemblent, d'autres non.`,
    play: "Ajouter les qubits un par un", stop: "Arrêter",
    qkS: "Noyau de fidélité, plongement du site", qkW: "Noyau de fidélité, un poids par paire",
    wallH: "Le mur, en direct : similarité moyenne hors de la diagonale", xl: "Qubits", yl: "Similarité moyenne (log)",
    lSite: "Plongement du site", lWt: "Un poids propre à chaque paire", lRand: "États aléatoires, 1/2ⁿ", wait: "calcul en cours…",
    read: (n, a, b, c) => `${n} qubits : plongement du site ${a} · un poids par paire ${b} · états aléatoires ${c}.`,
    why: (k) => ` Le plongement du site reste ${k} fois au-dessus des états aléatoires : une pente. Avec un poids propre à chaque paire, il colle à 1/2ⁿ : le mur exponentiel.`,
    loc: "fr-FR",
  };
  const M = 48, $ = (id) => document.getElementById(id);
  const nIn = $("kmxN"), nOut = $("kmxNV"), playBtn = $("kmxPlay"), msg = $("kmxMsg"), tip = $("kmxTip");
  const NFD = {}, fmt = (v, d = 3) => (NFD[d] || (NFD[d] = new Intl.NumberFormat(LOC, { minimumFractionDigits: d, maximumFractionDigits: d }))).format(v);
  playBtn.textContent = T.play;

  // sequential ramp: surface → gold (quantum) / green (projected)
  const ramp = (hex) => { const a = [27, 22, 48], b = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return (v) => a.map((c, k) => Math.round(c + (b[k] - c) * Math.min(1, Math.max(0, v)))); };
  const SITE = { col: ramp("#F3C766"), line: "#E3B04B" }, WT = { col: ramp("#F5967C"), line: "#F07A5A" };
  let emb = "site";
  const panels = [
    { key: "qk", cv: $("kmxQ"), stat: $("kmxQs"), hist: $("kmxQh"), col: SITE.col, line: SITE.line },
    { key: "pk", cv: $("kmxP"), stat: $("kmxPs"), hist: $("kmxPh"), col: ramp("#7FE0BC"), line: "#5CC8A1" },
  ];
  const qt = $("kmxQt");
  const setTitle = () => { qt.textContent = emb === "site" ? T.qkS : T.qkW; qt.style.color = (emb === "site" ? SITE : WT).line; };
  setTitle(); $("kmxPt").textContent = T.pk;

  const X14 = (() => { const r = L.rng(2026), X = []; for (let i = 0; i < M; i++) { const x = []; for (let j = 0; j < 14; j++) x.push(Math.PI * r()); X.push(x); } return X; })();
  function compute(n) {
    const Xn = X14.map((x) => x.slice(0, n));   // same points, one more coordinate per added qubit
    const w = W.pairWeights(n, L.rng(700 + n));   // same weights as the worker's curve
    const S = Xn.map((x) => (emb === "site" ? W.siteState(x) : W.weightedState(x, w)));
    const Kq = W.gram(S);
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
      const f = (v) => (v > 0 && v < 0.01 ? sci(v) : fmt(v));
      p.stat.innerHTML = `${T.mean} <b>${f(st.mu)}</b> · ${T.spread} <b>${f(st.sd)}</b>`;
      histogram(p, K[p.key]);
      p.cv.width = p.cv.height = M; p.ctx = p.cv.getContext("2d"); p.img = p.ctx.createImageData(M, M);
    });
    msg.textContent = T.verdict(n, stats(K.qk).mu);
    drawWall(n);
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

  // ---------------- embedding switch
  root.querySelectorAll("#kmxEmb button").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.e === emb) return;
    emb = b.dataset.e;
    root.querySelectorAll("#kmxEmb button").forEach((o) => o.setAttribute("aria-pressed", o === b));
    Object.assign(panels[0], emb === "site" ? SITE : WT); setTitle();
    if (started) render(+nIn.value, true);
  }));

  // ---------------- the live wall: average similarity vs qubits, log scale
  const wall = {}, wsvg = $("kmxW"), wread = $("kmxWs"), NS = "http://www.w3.org/2000/svg";
  $("kmxWh").textContent = T.wallH;
  $("kmxWl").innerHTML = [[SITE.line, T.lSite, "line"], [WT.line, T.lWt, "line"], ["#8C84A6", T.lRand, "dash"]]
    .map(([c, l, k]) => `<span><i class="${k}" style="background:${c};border-color:${c}"></i>${l}</span>`).join("");
  const sci = (v) => { const e = Math.floor(Math.log10(v)), m = v / 10 ** e; return e >= -2 ? fmt(v, e >= -1 ? 3 : 4) : `${m.toLocaleString(LOC, { maximumFractionDigits: 1 })} × 10${String(e).replace("-", "⁻").replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d])}`; };
  const G = { L: 54, R: 628, T: 10, B: 196, x0: 1.5, x1: 14.5, y0: -5, y1: 0 };
  const gx = (n) => G.L + ((n - G.x0) / (G.x1 - G.x0)) * (G.R - G.L), gy = (v) => G.T + ((G.y1 - Math.log10(v)) / (G.y1 - G.y0)) * (G.B - G.T);
  function drawWall(n) {
    const Wd = Math.round(Math.max(300, Math.min(640, wsvg.clientWidth || 640))), step = Wd < 420 ? 4 : 2;
    G.R = Wd - 12; wsvg.setAttribute("viewBox", `0 0 ${Wd} 236`);
    let h = "";
    for (let e = G.y0; e <= G.y1; e++) h += `<line x1="${G.L}" x2="${G.R}" y1="${gy(10 ** e)}" y2="${gy(10 ** e)}" stroke="#241F37"/><text x="${G.L - 8}" y="${gy(10 ** e) + 4}" text-anchor="end" font-size="12" fill="#A79FBF">${e ? "10" + String(e).replace("-", "⁻").replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]) : "1"}</text>`;
    for (let q = 2; q <= 14; q += step) h += `<text x="${gx(q)}" y="${G.B + 18}" text-anchor="middle" font-size="12" fill="#A79FBF">${q}</text>`;
    h += `<text x="${(G.L + G.R) / 2}" y="${G.B + 34}" text-anchor="middle" font-size="12" fill="#A79FBF">${T.xl}</text>`;
    h += `<line x1="${gx(n)}" x2="${gx(n)}" y1="${G.T}" y2="${G.B}" stroke="#3A3355" stroke-width="1.5"/>`;
    const ns = []; for (let q = 2; q <= 14; q++) ns.push(q);
    h += `<polyline fill="none" stroke="#8C84A6" stroke-width="1.5" stroke-dasharray="4 4" points="${ns.map((q) => `${gx(q)},${gy(2 ** -q)}`).join(" ")}"/>`;
    [["site", SITE.line, 2.6], ["wt", WT.line, 2]].forEach(([k, c, sw]) => {
      const pts = ns.filter((q) => wall[q]);
      if (pts.length > 1) h += `<polyline fill="none" stroke="${c}" stroke-width="${sw}" points="${pts.map((q) => `${gx(q)},${gy(wall[q][k].mean)}`).join(" ")}"/>`;
      pts.forEach((q) => { const on = q === n && emb === k; h += `<circle cx="${gx(q)}" cy="${gy(wall[q][k].mean)}" r="${on ? 6.5 : q === n ? 5 : 3.5}" fill="${c}" stroke="#171328" stroke-width="${on ? 2.5 : 1.5}"><title>${q} qubits · ${k === "site" ? T.lSite : T.lWt}: ${sci(wall[q][k].mean)}</title></circle>`; });
    });
    wsvg.innerHTML = h;
    const r = wall[n];
    wread.textContent = r ? T.read(n, sci(r.site.mean), sci(r.wt.mean), sci(2 ** -n)) + (n >= 8 ? T.why(Math.round(r.site.mean * 2 ** n).toLocaleString(LOC)) : "") : T.wait;
  }
  let rz = 0;
  window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (started) drawWall(+nIn.value); }, 150); });
  function startWall() {
    const got = (d) => { wall[d.n] = d; if (started) drawWall(+nIn.value); };
    try {
      const wk = new Worker(new URL("wall-worker.js", SRC || location.href));
      wk.onmessage = (e) => got(e.data);
      wk.onerror = (e) => { e.preventDefault(); wk.terminate(); fallback(); };
    } catch (_) { fallback(); }
    function fallback() {   // no worker (file:// page): same computation, one number of qubits per task
      let n = 2;
      const step = () => {
        if (n > 14) return;
        if (!wall[n]) {
          const Xn = X14.map((x) => x.slice(0, n)), w = W.pairWeights(n, L.rng(700 + n));
          got({ n, site: W.offStats(W.gram(Xn.map((x) => W.siteState(x))), M), wt: W.offStats(W.gram(Xn.map((x) => W.weightedState(x, w))), M) });
        }
        n++; setTimeout(step, 30);
      };
      step();
    }
  }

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
  const start = () => { if (!started) { started = true; set(+nIn.value, true); startWall(); } };
  if ("IntersectionObserver" in window) new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { start(); ob.disconnect(); } }, { rootMargin: "200px" }).observe(root);
  else start();
})();
