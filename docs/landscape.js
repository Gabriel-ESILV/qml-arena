/* landscape.js — 3D loss landscape of a random quantum circuit, from 2 to 18 qubits.
 * The surface is the exact cost C(θ₁, θ₂) computed by qsimn.js (in a Web Worker when possible);
 * a ball runs gradient descent with 1,000-shot measurement noise; a histogram collects
 * gradient samples at fresh random initialisations, exactly like Figure 8. */
(() => {
  "use strict";
  const BASE = (document.currentScript && document.currentScript.src || "").replace(/[^/]*$/, "");
  const cv = document.getElementById("landCanvas");
  if (!cv) return;
  const EN = document.documentElement.lang === "en", LOC = EN ? "en-US" : "fr-FR";
  const T = EN ? {
    amp: (n) => `${(2 ** n).toLocaleString(LOC)} amplitudes`,
    k: (k) => `${k} circuits`,
    shots: (x) => (x < 1e6 ? Math.round(x).toLocaleString(LOC) : x < 1e9 ? `${(x / 1e6).toLocaleString(LOC, { maximumFractionDigits: 1 })} million` : `${(x / 1e9).toLocaleString(LOC, { maximumFractionDigits: 1 })} billion`),
    calc: "computing…", aria: (n, cfg) => `Loss landscape of a random ${n}-qubit circuit (${cfg}). Height is the cost; bright valleys are minima.`,
    ballIdle: "Drop a ball", ballRun: "Ball rolling…", flat: "Flat: the ball can only wander.", valley: "Valley found.", wander: "Searching…",
  } : {
    amp: (n) => `${(2 ** n).toLocaleString(LOC)} amplitudes`,
    k: (k) => `${k} circuits`,
    shots: (x) => (x < 1e6 ? Math.round(x).toLocaleString(LOC) : x < 1e9 ? `${(x / 1e6).toLocaleString(LOC, { maximumFractionDigits: 1 })} million${x >= 2e6 ? "s" : ""}` : `${(x / 1e9).toLocaleString(LOC, { maximumFractionDigits: 1 })} milliard${x >= 2e9 ? "s" : ""}`),
    calc: "calcul…", aria: (n, cfg) => `Paysage de perte d'un circuit aléatoire à ${n} qubits (${cfg}). La hauteur est le coût ; les vallées lumineuses sont les minima.`,
    ballIdle: "Lâcher une bille", ballRun: "La bille roule…", flat: "Plat : la bille ne peut qu'errer.", valley: "Vallée trouvée.", wander: "Recherche…",
  };
  const $ = (id) => document.getElementById(id);
  const nIn = $("landN"), nOut = $("landNV"), cfgBox = $("landCfg"), hist = $("landHist");
  const ctx = cv.getContext("2d"), hctx = hist.getContext("2d");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- engine: worker, or main-thread fallback */
  let worker = null, seed = (() => { const v = parseInt(new URLSearchParams(location.search).get("land.seed"), 10); return Number.isFinite(v) && v >= 0 && v < 1e6 ? v : 1; })();   // a shared link can set the seed (share.js)
  cv.dataset.seed = seed;
  const onMsg = (m) => (m.type === "grid" ? onGrid(m) : onGrads(m));
  try { worker = new Worker(BASE + "landscape-worker.js"); worker.onmessage = (e) => onMsg(e.data); worker.onerror = () => { worker = null; fallback(); }; }
  catch (e) { worker = null; }
  function fallback() {
    if (window.LandscapeEngine) return;
    const s1 = document.createElement("script"); s1.src = BASE + "qsimn.js";
    s1.onload = () => { const s2 = document.createElement("script"); s2.src = BASE + "landscape-worker.js"; s2.onload = () => { window.LandscapeEngine.setPost(onMsg); request(); }; document.head.appendChild(s2); };
    document.head.appendChild(s1);
  }
  if (!worker) fallback();

  let cfg = "global-deep", n = +nIn.value, lastId = 0, grads = [];
  function request() {
    nOut.textContent = n; $("landAmp").textContent = T.amp(n);
    $("landVar").textContent = "…"; $("landShots").textContent = T.calc; $("landK").textContent = "";
    grads = []; drawHist();
    const msg = { n, key: cfg, seed };
    if (worker) worker.postMessage(msg); else if (window.LandscapeEngine) setTimeout(() => window.LandscapeEngine.handle(msg), 0);
  }

  /* ---------- surface state */
  let G = 0, zFrom = null, zTo = null, zNow = null, morph = 1, lo = 0, hi = 1;
  function onGrid(m) {
    lastId = m.id; G = m.G;
    const local = m.key.startsWith("local");
    lo = local ? -1 : 0; hi = 1;
    const z = new Float32Array(G * G);
    for (let i = 0; i < z.length; i++) z[i] = (m.z[i] - lo) / (hi - lo);
    zFrom = zNow && zNow.length === z.length ? Float32Array.from(zNow) : z;
    zTo = z; zNow = Float32Array.from(zFrom); morph = reduce ? 1 : 0;
    if (reduce) zNow = Float32Array.from(zTo);
    cv.setAttribute("aria-label", T.aria(m.n, cfgBox.querySelector('[aria-pressed="true"]').textContent));
    if (ball) resetBall();
    kick();
  }
  function onGrads(m) {
    if (m.id !== lastId) return;
    grads.push(...m.values);
    const k = grads.length, mean = grads.reduce((a, b) => a + b, 0) / k;
    const v = grads.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, k - 1);
    $("landVar").textContent = k > 2 ? (EN ? v.toExponential(1) : v.toExponential(1).replace(".", ",")) : "…";
    $("landShots").textContent = k > 2 ? T.shots(Math.max(1, 1 / v)) : T.calc;
    $("landK").textContent = T.k(k);
    drawHist();
  }

  /* ---------- histogram of gradient samples (fixed x range, so a plateau collapses into a spike) */
  function drawHist() {
    const w = hist.clientWidth, h = hist.clientHeight, dpr = devicePixelRatio || 1;
    if (hist.width !== Math.round(w * dpr)) { hist.width = Math.round(w * dpr); hist.height = Math.round(h * dpr); }
    hctx.setTransform(dpr, 0, 0, dpr, 0, 0); hctx.clearRect(0, 0, w, h);
    const B = 41, R = cfg.startsWith("local") ? 1 : 0.6, bins = new Array(B).fill(0);
    const ax = document.querySelectorAll(".hist-axis span"), lab = (v) => (EN ? String(v) : String(v).replace(".", ","));
    if (ax.length === 3) { ax[0].textContent = `−${lab(R)}`; ax[2].textContent = `+${lab(R)}`; }
    for (const g of grads) bins[Math.max(0, Math.min(B - 1, Math.floor(((g + R) / (2 * R)) * B)))]++;
    const mx = Math.max(1, ...bins), bw = w / B;
    hctx.fillStyle = "#2A2540"; hctx.fillRect(0, h - 1, w, 1);
    hctx.fillRect(w / 2 - 0.5, 0, 1, h);
    hctx.fillStyle = "#E3B04B";
    bins.forEach((c, i) => { const bh = (c / mx) * (h - 6); if (c) hctx.fillRect(i * bw + 1, h - 1 - bh, bw - 2, bh); });
  }

  /* ---------- 3D rendering (painter's algorithm on a canvas, no library) */
  let yaw = -0.75, pitch = 0.62, W = 0, H = 0, raf = 0, visible = true;
  function size() {
    const r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    W = r.width; H = r.height; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); drawHist();
  }
  function project(x, y, z) {               // x, y ∈ [-1, 1], z ∈ [0, 1]
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const X = x * cy - y * sy, Y = x * sy + y * cy, Z = (z - 0.5) * 1.15;
    const yy = Y * cp - Z * sp, zz = Y * sp + Z * cp;   // tilt
    const d = 6, s = Math.min(W, H) * (d / (d + yy));
    return [W / 2 + X * s * 0.3, H * 0.6 - zz * s * 0.3, yy];
  }
  // valley (low cost) → amber glow, mid → mauve, high (plateau) → cold violet
  const STOPS = [[0, [240, 188, 82]], [0.35, [150, 96, 92]], [0.7, [78, 64, 118]], [1, [92, 86, 140]]];
  function colorFor(h, shade) {
    h = Math.max(0, Math.min(1, h));
    let k = 0; while (k < STOPS.length - 2 && h > STOPS[k + 1][0]) k++;
    const [h0, a] = STOPS[k], [h1, b] = STOPS[k + 1], t = (h - h0) / (h1 - h0);
    return `rgb(${((a[0] + (b[0] - a[0]) * t) * shade) | 0},${((a[1] + (b[1] - a[1]) * t) * shade) | 0},${((a[2] + (b[2] - a[2]) * t) * shade) | 0})`;
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (!zNow) return;
    // floor
    const f = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => project(x, y, 0));
    ctx.beginPath(); f.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b))); ctx.closePath();
    ctx.strokeStyle = "#2A2540"; ctx.lineWidth = 1; ctx.stroke();
    const P = new Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const x = (i / (G - 1)) * 2 - 1, y = (j / (G - 1)) * 2 - 1;
      P[j * G + i] = project(x, y, zNow[j * G + i]);
    }
    const quads = [];
    for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) {
      const a = j * G + i, b = a + 1, c = a + G + 1, d = a + G;
      quads.push([a, b, c, d, (P[a][2] + P[c][2]) / 2]);
    }
    quads.sort((p, q) => q[4] - p[4]);
    const step = 2 / (G - 1);
    for (const [a, b, c, d] of quads) {
      const za = zNow[a], zb = zNow[b], zd = zNow[d];
      // normal of the cell from its slopes, light from the upper left
      const nx = -(zb - za) * 1.15 / step, ny = -(zd - za) * 1.15 / step, nl = Math.hypot(nx, ny, 1);
      const shade = 0.55 + 0.45 * Math.max(0, (nx * -0.45 + ny * -0.55 + 0.7) / nl);
      const col = colorFor((za + zb + zNow[c] + zd) / 4, shade);
      ctx.beginPath(); ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); ctx.lineTo(P[c][0], P[c][1]); ctx.lineTo(P[d][0], P[d][1]); ctx.closePath();
      ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 0.7; ctx.stroke();
    }
    if (ball) drawBall();
  }

  /* ---------- the ball: gradient descent with shot noise on the exact landscape */
  let ball = null;
  const zAt = (u, v) => {               // bilinear, u, v ∈ [0, 1] (periodic)
    u = ((u % 1) + 1) % 1; v = ((v % 1) + 1) % 1;
    const x = u * (G - 1), y = v * (G - 1), i = Math.min(G - 2, x | 0), j = Math.min(G - 2, y | 0), fx = x - i, fy = y - j;
    const a = zTo[j * G + i], b = zTo[j * G + i + 1], c = zTo[(j + 1) * G + i], d = zTo[(j + 1) * G + i + 1];
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
  };
  const gauss = () => { let a = 0; while (!a) a = Math.random(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * Math.random()); };
  function resetBall() { ball = { u: Math.random(), v: Math.random(), trail: [], steps: 0 }; }
  function stepBall() {
    if (!ball || !zTo) return;
    const e = 1 / (G - 1), scale = hi - lo;
    const gu = ((zAt(ball.u + e, ball.v) - zAt(ball.u - e, ball.v)) / (2 * e)) * scale / (2 * Math.PI);
    const gv = ((zAt(ball.u, ball.v + e) - zAt(ball.u, ball.v - e)) / (2 * e)) * scale / (2 * Math.PI);
    const noise = 0.022;                   // parameter-shift estimate with 1,000 shots
    const lr = 0.4;
    ball.u -= (lr * (gu + noise * gauss())) / (2 * Math.PI);
    ball.v -= (lr * (gv + noise * gauss())) / (2 * Math.PI);
    ball.u = ((ball.u % 1) + 1) % 1; ball.v = ((ball.v % 1) + 1) % 1;
    ball.trail.push([ball.u, ball.v]); if (ball.trail.length > 90) ball.trail.shift();
    ball.steps++;
    if (ball.steps % 20 === 0) {
      const flat = Math.hypot(gu, gv) < 0.01 && zAt(ball.u, ball.v) > 0.9;
      $("landBallMsg").textContent = flat ? T.flat : zAt(ball.u, ball.v) < 0.25 ? T.valley : T.wander;
    }
  }
  function drawBall() {
    const pt = (u, v) => project(u * 2 - 1, v * 2 - 1, zAt(u, v) + 0.012);
    ctx.lineWidth = 1.6; ctx.strokeStyle = "rgba(236,230,216,0.55)";
    ctx.beginPath();
    ball.trail.forEach(([u, v], i) => {
      const [x, y] = pt(u, v);
      const prev = ball.trail[i - 1];
      if (!i || Math.abs(prev[0] - u) > 0.5 || Math.abs(prev[1] - v) > 0.5) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    const [x, y] = pt(ball.u, ball.v);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 16); g.addColorStop(0, "rgba(255,250,235,0.9)"); g.addColorStop(1, "rgba(255,250,235,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.fill();
    ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill();
  }

  /* ---------- loop */
  let last = 0, dragging = false;
  function frame(t) {
    raf = 0;
    const dt = Math.min(50, t - (last || t)); last = t;
    if (morph < 1) {
      morph = Math.min(1, morph + dt / 900);
      const e = morph < 0.5 ? 2 * morph * morph : 1 - (-2 * morph + 2) ** 2 / 2;
      for (let i = 0; i < zNow.length; i++) zNow[i] = zFrom[i] + (zTo[i] - zFrom[i]) * e;
    }
    if (!reduce && !dragging) yaw += dt * 0.00012;
    if (ball) stepBall();
    draw();
    if (visible && (!reduce || morph < 1 || ball)) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && visible) raf = requestAnimationFrame(frame); }

  /* ---------- interactions */
  let px = 0, py = 0;
  cv.addEventListener("pointerdown", (e) => { dragging = true; px = e.clientX; py = e.clientY; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    yaw += (e.clientX - px) * 0.008; pitch = Math.max(0.2, Math.min(1.4, pitch + (e.clientY - py) * 0.006));
    px = e.clientX; py = e.clientY; kick();
  });
  cv.addEventListener("pointerup", () => { dragging = false; });
  let tmr = 0;
  nIn.addEventListener("input", () => { n = +nIn.value; nOut.textContent = n; $("landAmp").textContent = T.amp(n); clearTimeout(tmr); tmr = setTimeout(request, 120); });
  cfgBox.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    cfg = b.dataset.cfg; cfgBox.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    request();
  });
  $("landNew").addEventListener("click", () => { seed++; cv.dataset.seed = seed; request(); });
  $("landBall").addEventListener("click", () => { resetBall(); $("landBallMsg").textContent = ""; kick(); });

  new ResizeObserver(() => { size(); kick(); }).observe(cv);
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) kick(); }).observe(cv);
  // start computing only when the demo comes near the viewport (lighter page load, especially on mobile)
  let started = false;
  const start = () => { if (!started) { started = true; size(); request(); } };
  if ("IntersectionObserver" in window) new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { start(); ob.disconnect(); } }, { rootMargin: "400px" }).observe(cv);
  else start();
})();
