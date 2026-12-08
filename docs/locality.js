/* locality.js — live demo of the locality rule (Figures 10–12).
 * Pick what the label depends on (1 qubit, 2 qubits, the whole register) and the number of qubits;
 * four kernels are trained in your browser on 25 → 400 examples and their learning curves are
 * drawn as each point is computed (locality-core.js, validated against PennyLane). */
(() => {
  "use strict";
  const BASE = (document.currentScript && document.currentScript.src || "").replace(/[^/]*$/, "");
  const svg = document.getElementById("locSvg");
  if (!svg) return;
  const EN = document.documentElement.lang === "en", LOC = EN ? "en-US" : "fr-FR";
  const T = EN ? {
    m: { qk: "Fidelity quantum kernel", p1: "Projected kernel, 1-qubit", p2: "Projected kernel, 2-qubit", rbf: "Classical RBF kernel" },
    xl: "Training examples", yl: "Test accuracy",
    stage: { data: "Drawing the data and the teacher…", states: "Simulating the quantum states…", p1: "Reading 1-qubit states…", p2: "Reading 2-qubit states…", qk: "Comparing every pair of states…" },
    training: "Training…",
    win: (m, a) => `${m} leads with ${a} on 400 examples.`,
    none: (a) => `Nobody learns: the best model reaches ${a}, close to a coin toss.`,
    mode: { 1: "qubit 0 only", 2: "qubits 0 and 1", all: "the whole register" },
    aria: (n, mode) => `Learning curves of four kernels, ${n} qubits, label depending on ${mode}.`,
    ms: (s) => `computed in your browser in ${s} s`,
  } : {
    m: { qk: "Noyau quantique de fidélité", p1: "Noyau projeté, 1 qubit", p2: "Noyau projeté, 2 qubits", rbf: "Noyau RBF classique" },
    xl: "Exemples d'entraînement", yl: "Précision en test",
    stage: { data: "Tirage des données et du professeur…", states: "Simulation des états quantiques…", p1: "Lecture des états à 1 qubit…", p2: "Lecture des états à 2 qubits…", qk: "Comparaison de toutes les paires d'états…" },
    training: "Entraînement…",
    win: (m, a) => `${m} mène avec ${a} sur 400 exemples.`,
    none: (a) => `Personne n'apprend : le meilleur modèle atteint ${a}, proche du pile ou face.`,
    mode: { 1: "le qubit 0 seulement", 2: "les qubits 0 et 1", all: "tout le registre" },
    aria: (n, mode) => `Courbes d'apprentissage de quatre noyaux, ${n} qubits, étiquette dépendant de ${mode}.`,
    ms: (s) => `calculé dans votre navigateur en ${s} s`,
  };
  const COL = { qk: "#E3B04B", p1: "#F07A5A", p2: "#5CC8A1", rbf: "#6FA3EF" };
  const MODELS = ["qk", "p1", "p2", "rbf"], SIZES = [25, 50, 100, 200, 400];
  const $ = (id) => document.getElementById(id);
  const nIn = $("locN"), nOut = $("locNV"), modeBox = $("locMode"), msg = $("locMsg"), reg = $("locReg"), status = $("locStatus");
  const fmt = (v) => v.toLocaleString(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  let mode = "2", seed = (() => { const v = parseInt(new URLSearchParams(location.search).get("loc.seed"), 10); return Number.isFinite(v) && v >= 0 && v < 1e6 ? v : 11; })(), data = {}, worker = null, runId = 0;   // a shared link can set the seed (share.js)
  svg.dataset.seed = seed;

  /* ---------------- chart */
  const NS = "http://www.w3.org/2000/svg";
  const el = (t, a, p) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
  const W = svg.clientWidth && svg.clientWidth < 480 ? 440 : 640, H = 410, L = 66, R = W - 56, Tp = 22, B = 340;   // narrower coordinates on phones = larger text
  const x = (s) => L + (Math.log2(s / 25) / 4) * (R - L), y = (a) => B - ((a - 0.4) / 0.6) * (B - Tp);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  const axes = el("g", {}, svg);
  [0.5, 0.6, 0.7, 0.8, 0.9, 1.0].forEach((v) => {
    el("line", { x1: L, x2: R, y1: y(v), y2: y(v), stroke: v === 0.5 ? "#8C84A6" : "#241F37", "stroke-dasharray": v === 0.5 ? "4 4" : "" }, axes);
    el("text", { x: L - 10, y: y(v) + 4, "text-anchor": "end", fill: "#A79FBF", "font-size": 17 }, axes).textContent = v.toLocaleString(LOC, { minimumFractionDigits: 1 });
  });
  SIZES.forEach((s) => { el("text", { x: x(s), y: B + 24, "text-anchor": "middle", fill: "#A79FBF", "font-size": 17 }, axes).textContent = s; });
  el("text", { x: (L + R) / 2, y: B + 52, "text-anchor": "middle", fill: "#A79FBF", "font-size": 16 }, axes).textContent = T.xl;
  el("text", { x: 16, y: (Tp + B) / 2, "text-anchor": "middle", fill: "#A79FBF", "font-size": 16, transform: `rotate(-90 14 ${(Tp + B) / 2})` }, axes).textContent = T.yl;
  if (W > 500) el("text", { x: R, y: y(0.5) + 20, "text-anchor": "end", fill: "#8C84A6", "font-size": 15 }, axes).textContent = EN ? "coin toss" : "pile ou face";
  const plot = el("g", {}, svg);
  const lines = {}, dots = {}, tags = {};
  MODELS.forEach((k) => {
    lines[k] = el("polyline", { fill: "none", stroke: COL[k], "stroke-width": k === "rbf" ? 2 : 2.6, "stroke-dasharray": k === "rbf" ? "6 5" : "", "stroke-linejoin": "round" }, plot);
    dots[k] = el("g", {}, plot);
    tags[k] = el("text", { "font-size": 16, "font-weight": 700, fill: COL[k], opacity: 0 }, plot);
  });

  function draw() {
    const last = {};
    MODELS.forEach((k) => {
      const pts = SIZES.filter((s) => data[k] && data[k][s] !== undefined).map((s) => [s, data[k][s]]);
      lines[k].setAttribute("points", pts.map(([s, a]) => `${x(s)},${y(Math.max(0.4, a))}`).join(" "));
      dots[k].replaceChildren();
      pts.forEach(([s, a]) => {
        const c = el("circle", { cx: x(s), cy: y(Math.max(0.4, a)), r: 4.5, fill: COL[k], stroke: "#171328", "stroke-width": 1.5 }, dots[k]);
        el("title", {}, c).textContent = `${T.m[k]} · ${s}: ${fmt(a)}`;
      });
      if (pts.length) last[k] = pts[pts.length - 1];
    });
    // end-of-line value labels, nudged apart
    const done = MODELS.filter((k) => last[k] && last[k][0] === 400).sort((a, b) => last[b][1] - last[a][1]);
    let prev = -1e9;
    MODELS.forEach((k) => tags[k].setAttribute("opacity", 0));
    done.forEach((k) => {
      let yy = y(Math.max(0.4, last[k][1])) + 4; if (yy - prev < 18) yy = prev + 18; prev = yy;
      tags[k].setAttribute("x", R + 8); tags[k].setAttribute("y", yy); tags[k].setAttribute("text-anchor", "start");
      tags[k].textContent = fmt(last[k][1]); tags[k].setAttribute("opacity", 1);
    });
  }

  /* ---------------- register picture: which qubits the label reads */
  function drawRegister() {
    const n = +nIn.value; reg.replaceChildren();
    const w = 280, gap = w / n;
    const s = el("svg", { viewBox: `0 0 ${w} 48`, width: "100%", "aria-hidden": "true" }, reg);
    if (mode === "all") el("path", { d: `M${gap / 2},24 H${w - gap / 2}`, stroke: "#5CC8A1", "stroke-width": 3, opacity: 0.55 }, s);
    if (mode === "2") el("path", { d: `M${gap / 2},24 H${gap * 1.5}`, stroke: "#5CC8A1", "stroke-width": 3 }, s);
    for (let q = 0; q < n; q++) {
      const on = mode === "all" || q === 0 || (mode === "2" && q === 1);
      el("circle", { cx: gap * (q + 0.5), cy: 24, r: Math.min(11, gap / 2.6), fill: on ? "#5CC8A1" : "transparent", stroke: on ? "#5CC8A1" : "#3A3355", "stroke-width": 2 }, s);
    }
  }

  /* ---------------- engine */
  function onMsg(m, id) {
    if (id !== runId) return;
    if (m.type === "stage") { status.textContent = T.stage[m.stage] || T.training; return; }
    if (m.type === "pt") { (data[m.model] = data[m.model] || {})[m.size] = m.acc; status.textContent = T.training; draw(); return; }
    if (m.type === "done") {
      const best = MODELS.map((k) => [k, data[k][400]]).sort((a, b) => b[1] - a[1])[0];
      msg.textContent = best[1] < 0.62 ? T.none(fmt(best[1])) : T.win(T.m[best[0]], fmt(best[1]));
      msg.style.color = best[1] < 0.62 ? "" : COL[best[0]];
      status.textContent = T.ms((m.ms / 1000).toLocaleString(LOC, { maximumFractionDigits: 1 }));
    }
  }
  function run() {
    const id = ++runId, n = +nIn.value;
    data = {}; draw(); msg.textContent = ""; msg.style.color = "";
    svg.setAttribute("aria-label", T.aria(n, T.mode[mode]));
    if (worker) worker.terminate();
    worker = null;
    try {
      worker = new Worker(BASE + "locality-worker.js");
      worker.onmessage = (e) => onMsg(e.data, id);
      worker.onerror = () => { worker = null; fallback(id, n); };
      worker.postMessage({ n, mode, seed: seed + 97 * n });
    } catch (e) { fallback(id, n); }
  }
  function fallback(id, n) {
    const go = () => { window.LocalityEngine.setPost((m) => onMsg(m, id)); setTimeout(() => window.LocalityEngine.race({ n, mode, seed: seed + 97 * n }), 30); };
    if (window.LocalityEngine) return go();
    const s1 = document.createElement("script"); s1.src = BASE + "locality-core.js";
    s1.onload = () => { const s2 = document.createElement("script"); s2.src = BASE + "locality-worker.js"; s2.onload = go; document.head.appendChild(s2); };
    document.head.appendChild(s1);
  }

  /* ---------------- controls */
  let tmr = 0;
  nIn.addEventListener("input", () => { nOut.textContent = nIn.value; drawRegister(); clearTimeout(tmr); tmr = setTimeout(run, 350); });
  modeBox.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mode]"); if (!b) return;
    mode = b.dataset.mode;
    modeBox.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    drawRegister(); run();
  });
  $("locNew").addEventListener("click", () => { seed += 1; svg.dataset.seed = seed; run(); });
  const leg = $("locLeg");
  MODELS.forEach((k) => {
    const s = document.createElement("span");
    s.innerHTML = `<svg width="26" height="10" aria-hidden="true"><line x1="1" x2="25" y1="5" y2="5" stroke="${COL[k]}" stroke-width="2.6" ${k === "rbf" ? 'stroke-dasharray="6 5"' : ""}/></svg>${T.m[k]}`;
    leg.appendChild(s);
  });

  nOut.textContent = nIn.value; drawRegister();
  let started = false;
  const start = () => { if (!started) { started = true; run(); } };
  if ("IntersectionObserver" in window) new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { start(); ob.disconnect(); } }, { rootMargin: "300px" }).observe(svg);
  else start();
})();
