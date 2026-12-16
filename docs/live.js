(() => {
  "use strict";
  const EN = document.documentElement.lang === "en";
  const PLATEAU = 120;   // epochs without a 0.5 % better loss before the demo pauses itself
  const LOC = EN ? "en-US" : "fr-FR", PCT = EN ? "%" : " %";
  // number formatters built once: toLocaleString(…, options) builds a new one on every call, every frame
  const NF2 = new Intl.NumberFormat(LOC, { maximumFractionDigits: 2, minimumFractionDigits: 2 }), NF0 = new Intl.NumberFormat(LOC, { maximumFractionDigits: 0 }),
    NF1 = new Intl.NumberFormat(LOC, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const f2 = (v) => NF2.format(v);
  const T = EN ? { out: "Output ⟨Z⟩", len: "· arrow length", ent: "The arrow has moved inside the sphere: the qubit is <b>entangled</b> with the second one.", pure: "Arrow on the surface: the qubit is in a pure state.", rate: "million circuits per second", inf: "infinite (perfect simulator)", pause: "Pause", resume: "Resume", start: "Start training",
      conv: (n) => `Converged: no progress over the last ${PLATEAU} epochs (epoch ${n}). Training paused to save battery; Resume to keep going.` }
    : { out: "Sortie ⟨Z⟩", len: "· longueur de la flèche", ent: "La flèche est rentrée dans la sphère : le qubit est <b>intriqué</b> avec le second.", pure: "Flèche sur la surface : le qubit est dans un état pur.", rate: "million de circuits par seconde", inf: "infini (simulateur parfait)", pause: "Pause", resume: "Reprendre", start: "Lancer l'entraînement",
      conv: (n) => `Convergé : plus de progrès depuis ${PLATEAU} époques (époque ${n}). Entraînement mis en pause pour économiser la batterie ; Reprendre pour continuer.` };
  /* live.js — démo d'ouverture : entraînement en direct d'un classifieur quantique à 2 qubits. */
  const Q = window.QSim;
  const $ = (id) => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const small = matchMedia("(max-width: 700px)").matches;

  const GOLD = [227, 176, 75], VIOLET = [169, 139, 255], BG = [16, 13, 28];
  const SHOTS = [Infinity, 1000, 100, 30, 10];
  const S = { ds: "moons", L: 3, noise: 0, shotsIdx: 0, running: !reduce, converged: 0, best: Infinity, bestEpoch: 0, epoch: 0, acc: 0, loss: 1, hover: [0.25, 0.35], visible: true };
  let data = Q.dataset(S.ds), model = new Q.Model(S.L, 7), t0 = performance.now(), evals0 = 0, rate = 0, phi = 0.6;

  /* ------------------------------------------------ Carte de décision */
  const cv = $("liveMap"), ctx = cv.getContext("2d");
  const G = small ? 40 : 64;
  const off = document.createElement("canvas"); off.width = off.height = G;
  const octx = off.getContext("2d"), img = octx.createImageData(G, G);
  function size() {
    const r = cv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.width * d);
  }
  const toData = (u, v) => [u * 2 - 1, 1 - v * 2];                   // [0,1]² écran → [-1,1]²
  const toIn = (p) => [p[0] * Math.PI * 0.9, p[1] * Math.PI * 0.9];
  /* The map is computed a few rows per frame, within a time budget, so a slow phone never freezes:
     a complete pass is copied to the off-screen canvas, and every frame only repaints from it. */
  let mapRow = 0;
  function mapRows(budgetMs) {
    const shots = SHOTS[S.shotsIdx], t = performance.now();
    do {
      const j = mapRow;
      for (let i = 0; i < G; i++) {
        const p = toData((i + 0.5) / G, (j + 0.5) / G);
        const f = model.predict(toIn(p), S.noise, shots);
        const v = Math.max(-1, Math.min(1, f * 1.25)), a = Math.abs(v) * 0.82, c = v > 0 ? GOLD : VIOLET, k = (j * G + i) * 4;
        img.data[k] = BG[0] + (c[0] - BG[0]) * a; img.data[k + 1] = BG[1] + (c[1] - BG[1]) * a;
        img.data[k + 2] = BG[2] + (c[2] - BG[2]) * a; img.data[k + 3] = 255;
      }
      mapRow = (mapRow + 1) % G;
      if (mapRow === 0) { octx.putImageData(img, 0, 0); if (budgetMs === Infinity) return; }
    } while (performance.now() - t < budgetMs);
  }
  function drawMap(full) {
    if (full) { mapRow = 0; mapRows(Infinity); } else mapRows(8);
    const W = cv.width;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(off, 0, 0, W, W);
    // grille discrète
    ctx.strokeStyle = "rgba(236,230,216,0.06)"; ctx.lineWidth = 1;
    for (let t = 1; t < 8; t++) { const z = (t / 8) * W; ctx.beginPath(); ctx.moveTo(z, 0); ctx.lineTo(z, W); ctx.moveTo(0, z); ctx.lineTo(W, z); ctx.stroke(); }
    // points
    const R = Math.max(3.2, W / 150);
    data.raw.forEach((p, i) => {
      const x = ((p[0] + 1) / 2) * W, y = ((1 - p[1]) / 2) * W, pos = data.Y[i] > 0;
      ctx.beginPath(); ctx.arc(x, y, R, 0, 7);
      ctx.fillStyle = pos ? "#F5C860" : "#BBA6FF"; ctx.fill();
      ctx.lineWidth = R * 0.55; ctx.strokeStyle = "#100D1C"; ctx.stroke();
    });
    // point survolé
    const hx = ((S.hover[0] + 1) / 2) * W, hy = ((1 - S.hover[1]) / 2) * W;
    ctx.beginPath(); ctx.arc(hx, hy, R * 2.6, 0, 7); ctx.lineWidth = R * 0.5; ctx.strokeStyle = "#ECE6D8"; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(hx - R * 4, hy); ctx.lineTo(hx - R * 2.9, hy); ctx.moveTo(hx + R * 2.9, hy); ctx.lineTo(hx + R * 4, hy);
    ctx.moveTo(hx, hy - R * 4); ctx.lineTo(hx, hy - R * 2.9); ctx.moveTo(hx, hy + R * 2.9); ctx.lineTo(hx, hy + R * 4); ctx.stroke();
  }
  function setHover(ev) {
    const r = cv.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), v = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
    S.hover = toData(u, v);
    if (!S.running) frame(true);
  }
  cv.addEventListener("pointermove", setHover);
  cv.addEventListener("pointerdown", setHover);

  /* ------------------------------------------------ Sphère de Bloch */
  const bv = $("bloch3d"), bctx = bv.getContext("2d");
  function bsize() { const r = bv.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); bv.width = Math.round(r.width * d); bv.height = Math.round(r.width * d); }
  function proj(v, W) {                                       // rotation autour de z (phi), inclinaison 18°
    const [x, y, z] = v, c = Math.cos(phi), s = Math.sin(phi);
    const X = c * x - s * y, Y = s * x + c * y, t = 0.32, Yt = Y * Math.cos(t) - z * Math.sin(t), Zt = Y * Math.sin(t) + z * Math.cos(t);
    const r = W * 0.36;
    return [W / 2 + X * r, W / 2 - Zt * r, Yt];
  }
  function drawBloch() {
    const W = bv.width; bctx.clearRect(0, 0, W, W);
    const r = W * 0.36, lw = Math.max(1, W / 260);
    bctx.lineWidth = lw;
    bctx.beginPath(); bctx.arc(W / 2, W / 2, r, 0, 7); bctx.strokeStyle = "rgba(236,230,216,0.28)"; bctx.stroke();
    const ring = (fn, alpha) => {
      bctx.beginPath();
      for (let k = 0; k <= 72; k++) { const a = (k / 72) * 2 * Math.PI, p = proj(fn(a), W); k ? bctx.lineTo(p[0], p[1]) : bctx.moveTo(p[0], p[1]); }
      bctx.strokeStyle = `rgba(236,230,216,${alpha})`; bctx.stroke();
    };
    ring((a) => [Math.cos(a), Math.sin(a), 0], 0.18);
    ring((a) => [Math.cos(a), 0, Math.sin(a)], 0.12);
    ring((a) => [0, Math.cos(a), Math.sin(a)], 0.12);
    const top = proj([0, 0, 1], W), bot = proj([0, 0, -1], W);
    bctx.fillStyle = "#A79FBF"; bctx.font = `${Math.round(W / 17)}px "Atkinson Hyperlegible", sans-serif`; bctx.textAlign = "center";
    bctx.fillText("|0⟩", top[0], top[1] - W * 0.035); bctx.fillText("|1⟩", bot[0], bot[1] + W * 0.075);
    const tr = model.trace(toIn(S.hover));
    // trajectoire
    for (let i = 1; i < tr.length; i++) {
      const a = proj(tr[i - 1], W), b = proj(tr[i], W);
      bctx.beginPath(); bctx.moveTo(a[0], a[1]); bctx.lineTo(b[0], b[1]);
      bctx.strokeStyle = `rgba(227,176,75,${0.35 + 0.65 * (i / (tr.length - 1))})`; bctx.lineWidth = lw * 2.2; bctx.stroke();
    }
    tr.forEach((p, i) => { const q = proj(p, W); bctx.beginPath(); bctx.arc(q[0], q[1], lw * (i === tr.length - 1 ? 0 : 2.6), 0, 7); bctx.fillStyle = "rgba(236,230,216,0.8)"; bctx.fill(); });
    // flèche finale depuis le centre
    const end = tr[tr.length - 1], e = proj(end, W), o = [W / 2, W / 2];
    bctx.beginPath(); bctx.moveTo(o[0], o[1]); bctx.lineTo(e[0], e[1]); bctx.strokeStyle = "#E3B04B"; bctx.lineWidth = lw * 3; bctx.lineCap = "round"; bctx.stroke();
    bctx.beginPath(); bctx.arc(e[0], e[1], lw * 4.5, 0, 7); bctx.fillStyle = "#E3B04B"; bctx.fill();
    const len = Math.hypot(...end);
    $("blochInfo").innerHTML = `${T.out} = <b>${f2(end[2])}</b> ${T.len} ${f2(len)}<br>${len < 0.97 ? T.ent : T.pure}`;
  }

  /* ------------------------------------------------ Boucle */
  const fmt = (n) => NF0.format(Math.round(n));
  function stats() {
    $("stEpoch").textContent = fmt(S.epoch);
    $("stAcc").textContent = `${Math.round(S.acc * 100)}${PCT}`;
    $("stEvals").textContent = fmt(model.evals);
    $("stRate").textContent = rate ? `${NF1.format(rate / 1e6)} ${T.rate}` : "";
  }
  function frame(force) {
    // a training step is spread over frames (10 ms each) on slow devices; on a fast one it fits in one
    if (S.running && S.visible) {
      const r = model.stepChunk(data.X, data.Y, S.noise, SHOTS[S.shotsIdx], 0.018, 10);
      if (r) {
        S.epoch++; S.acc = r.acc; S.loss = r.loss;
        if (r.loss < S.best * 0.995) { S.best = r.loss; S.bestEpoch = S.epoch; }
        else if (S.epoch - S.bestEpoch >= PLATEAU) {          // converged: stop spending the battery on it
          S.running = false; S.converged = S.epoch; setPlay(); note.textContent = T.conv(fmt(S.epoch));
        }
      }
    }
    if ((S.running && S.visible) || force) {          // nothing is computed while the lab is off-screen
      drawMap(force === true); drawBloch(); stats();
      const now = performance.now();
      if (now - t0 > 700) { rate = ((model.evals - evals0) * 1000) / (now - t0); t0 = now; evals0 = model.evals; }
    }
    if (!reduce && S.visible) phi += 0.004;
  }
  function loop() { frame(); requestAnimationFrame(loop); }

  /* ------------------------------------------------ Contrôles */
  function unconverge() { S.converged = 0; S.best = Infinity; S.bestEpoch = S.epoch; note.textContent = ""; }
  function restart() { unconverge(); data = Q.dataset(S.ds); model = new Q.Model(S.L, 7); S.epoch = 0; S.acc = 0; evals0 = 0; t0 = performance.now(); rate = 0; frame(true); }
  function group(id, attr, key, cast) {
    $(id).querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
      S[key] = cast(b.dataset[attr]);
      $(id).querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
      restart();
    }));
  }
  group("ctlDs", "ds", "ds", String);
  group("ctlL", "l", "L", Number);
  $("ctlNoise").addEventListener("input", (e) => { S.noise = +e.target.value; $("ctlNoiseV").textContent = `${Math.round(S.noise * 100)}${PCT}`; resumeIfConverged(); if (!S.running) frame(true); });
  $("ctlShots").addEventListener("input", (e) => { S.shotsIdx = +e.target.value; const s = SHOTS[S.shotsIdx]; $("ctlShotsV").textContent = isFinite(s) ? fmt(s) : T.inf; resumeIfConverged(); if (!S.running) frame(true); });
  const resumeIfConverged = () => { if (S.converged) { unconverge(); S.running = true; setPlay(); } };
  const play = $("ctlPlay");
  const setPlay = () => { play.textContent = S.running ? T.pause : (S.epoch ? T.resume : T.start); };
  const note = document.createElement("p");
  note.className = "rate live-note"; note.setAttribute("aria-live", "polite");
  play.parentElement.after(note);
  play.addEventListener("click", () => { S.running = !S.running; if (S.running) unconverge(); setPlay(); });
  $("ctlReset").addEventListener("click", () => { restart(); });

  new IntersectionObserver((es) => es.forEach((e) => (S.visible = e.isIntersecting)), { threshold: 0.05 }).observe(cv);
  addEventListener("resize", () => { size(); bsize(); frame(true); });
  size(); bsize(); setPlay(); frame(true); loop();
})();
