/* arena-live.js — "Draw your data": paint two classes, then seven models train live on them.
 * 70 % of the points train, 30 % are held out; the score is accuracy on the held-out points. */
(() => {
  "use strict";
  const root = document.getElementById("draw");
  if (!root || !window.ArenaModels) return;
  const EN = document.documentElement.lang === "en", LOC = EN ? "en-US" : "fr-FR";
  const T = EN ? {
    names: { logreg: "Logistic reg.", svm: "RBF SVM", mlp: "MLP", vqc: "VQC", reup: "Re-uploading", qkernel: "Quantum kernel", projected: "Projected kernel" },
    params: (p) => (p ? `${p} params` : "kernel SVM"),
    training: "training…", waiting: "waiting", test: "test",
    need: "Draw at least 4 points of each class.",
    winC: "Classical wins", winQ: "Quantum wins", tie: "Tie",
    circuits: (n) => `${n.toLocaleString(LOC)} quantum circuits simulated`,
    fight: "Start the fight", again: "Fight again",
    verdict: (c, q) => `Best classical ${c} · best quantum ${q} (held-out accuracy)`,
    loaded: (f, n, a, na, b, nb) => `${f}: ${n} points, class A = ${a} (${na}, gold), class B = ${b} (${nb}, violet). Each axis is rescaled to the pad.`,
    other: (n, cs) => ` ${n} row${n > 1 ? "s" : ""} of ${cs} left out: the arena compares two classes.`,
    missing: (n) => ` ${n} row${n > 1 ? "s" : ""} with a missing or non-numeric value skipped.`,
    sampled: (n) => ` ${n} rows: 260 drawn at random, keeping each class's share.`,
    bad: "No usable columns: the file needs two numeric columns and a column with 2 to 20 classes.",
    oneClass: "The class column chosen holds a single class: pick another one.",
    sameXY: "Pick two different columns for x and y.",
    unreadable: "This file could not be read as text.",
  } : {
    names: { logreg: "Régression log.", svm: "SVM RBF", mlp: "MLP", vqc: "VQC", reup: "Re-uploading", qkernel: "Noyau quantique", projected: "Noyau projeté" },
    params: (p) => (p ? `${p} param.` : "SVM à noyau"),
    training: "entraînement…", waiting: "en attente", test: "test",
    need: "Dessinez au moins 4 points de chaque classe.",
    winC: "Le classique gagne", winQ: "Le quantique gagne", tie: "Égalité",
    circuits: (n) => `${n.toLocaleString(LOC)} circuits quantiques simulés`,
    fight: "Lancer le combat", again: "Relancer le combat",
    verdict: (c, q) => `Meilleur classique ${c} · meilleur quantique ${q} (précision sur les points mis de côté)`,
    loaded: (f, n, a, na, b, nb) => `${f} : ${n} points, classe A = ${a} (${na}, or), classe B = ${b} (${nb}, violet). Chaque axe est remis à l'échelle de la zone.`,
    other: (n, cs) => ` ${n} ligne${n > 1 ? "s" : ""} de ${cs} laissée${n > 1 ? "s" : ""} de côté : l'arène compare deux classes.`,
    missing: (n) => ` ${n} ligne${n > 1 ? "s" : ""} avec une valeur manquante ou non numérique ignorée${n > 1 ? "s" : ""}.`,
    sampled: (n) => ` ${n} lignes : 260 tirées au hasard, en gardant la part de chaque classe.`,
    bad: "Aucune colonne utilisable : il faut deux colonnes numériques et une colonne de 2 à 20 classes.",
    oneClass: "La colonne de classe choisie ne contient qu'une classe : choisissez-en une autre.",
    sameXY: "Choisissez deux colonnes différentes pour x et y.",
    unreadable: "Ce fichier n'a pas pu être lu comme du texte.",
  };
  const NF2 = new Intl.NumberFormat(LOC, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), f2 = (v) => NF2.format(v);
  const $ = (id) => document.getElementById(id);
  const pad = $("drawPad"), pctx = pad.getContext("2d");
  const GOLD = [245, 200, 96], VIOLET = [187, 166, 255], BG = [16, 13, 28];
  let pts = [], cls = 1;

  /* ---------- the drawing pad */
  function sizeCanvas(c) { const r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); }
  function drawPoints(ctx, W, list, split) {
    list.forEach((p, i) => {
      const x = ((p[0] + 1) / 2) * W, y = ((1 - p[1]) / 2) * W, r = Math.max(3, W / 95), test = split && split[i];
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
      if (test) { ctx.lineWidth = Math.max(1.5, W / 260); ctx.strokeStyle = p[2] > 0 ? "#F5C860" : "#BBA6FF"; ctx.stroke(); }
      else { ctx.fillStyle = p[2] > 0 ? "#F5C860" : "#BBA6FF"; ctx.fill(); ctx.lineWidth = Math.max(1, W / 400); ctx.strokeStyle = "#100D1C"; ctx.stroke(); }
    });
  }
  function drawPad() {
    const W = pad.width; pctx.fillStyle = "#100D1C"; pctx.fillRect(0, 0, W, W);
    pctx.strokeStyle = "#221D36"; pctx.lineWidth = 1;
    for (let k = 1; k < 8; k++) { const g = (k / 8) * W; pctx.beginPath(); pctx.moveTo(g, 0); pctx.lineTo(g, W); pctx.moveTo(0, g); pctx.lineTo(W, g); pctx.stroke(); }
    drawPoints(pctx, W, pts);
    $("drawCount").textContent = `${pts.filter((p) => p[2] > 0).length} · ${pts.filter((p) => p[2] < 0).length}`;
  }
  let painting = false, lastP = null;
  function addAt(e) {
    const r = pad.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2;
    const c = e.shiftKey || e.button === 2 ? -cls : cls;
    if (lastP && Math.hypot(x - lastP[0], y - lastP[1]) < 0.07) return;
    if (pts.length >= 260) return;
    pts.push([Math.max(-0.98, Math.min(0.98, x)), Math.max(-0.98, Math.min(0.98, y)), c]); lastP = [x, y]; drawPad();
  }
  pad.addEventListener("contextmenu", (e) => e.preventDefault());
  pad.addEventListener("pointerdown", (e) => { painting = true; lastP = null; pad.setPointerCapture(e.pointerId); addAt(e); });
  pad.addEventListener("pointermove", (e) => painting && addAt(e));
  pad.addEventListener("pointerup", () => { painting = false; });
  $("drawClass").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    cls = +b.dataset.c; $("drawClass").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
  });
  $("drawPresets").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    msg.hidden = true; colsBox.hidden = true; csv = null;          // a preset replaces the imported file
    if (b.dataset.p === "clear") pts = [];
    else { const d = QSim.dataset(b.dataset.p, 120, 5); pts = d.raw.map((p, i) => [Math.max(-0.98, Math.min(0.98, p[0])), Math.max(-0.98, Math.min(0.98, p[1])), d.Y[i]]); }
    drawPad();
  });

  /* ---------- your own data: a CSV file (csv-data.js does the parsing; nothing leaves the page) */
  let csv = null;
  const msg = $("csvMsg"), colsBox = $("csvCols"), selX = $("csvX"), selY = $("csvY"), selL = $("csvLabel");
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const short = (v) => (v.length > 24 ? v.slice(0, 23) + "…" : v);
  function say(text, err) { msg.hidden = false; msg.textContent = text; msg.classList.toggle("err", !!err); }
  function applyCsv() {
    const cols = { x: +selX.value, y: +selY.value, label: +selL.value };
    if (cols.x === cols.y) return say(T.sameXY, true);
    const b = CsvData.build(csv.t, cols);
    if (b.error) return say(T.oneClass, true);
    pts = b.points.map((p) => [Math.max(-0.98, Math.min(0.98, p[0])), Math.max(-0.98, Math.min(0.98, p[1])), p[2]]);
    drawPad();
    let text = T.loaded(csv.name, b.points.length, short(b.classes[0]), b.counts[0], short(b.classes[1]), b.counts[1]);
    if (b.otherRows) text += T.other(b.otherRows, b.other.map(short).join(", "));
    if (b.missing) text += T.missing(b.missing);
    if (b.sampledFrom) text += T.sampled(b.sampledFrom);
    say(text, false);
  }
  async function loadCsv(file) {
    if (!file) return;
    let text;
    try { text = await file.text(); } catch (_) { colsBox.hidden = true; return say(T.unreadable, true); }
    const t = CsvData.table(text), g = CsvData.guess(t);
    if (!g) { colsBox.hidden = true; csv = null; return say(T.bad, true); }
    csv = { t, name: file.name };
    const opts = (keep) => t.header.map((h, j) => (keep(j) ? `<option value="${j}">${esc(short(h))}</option>` : "")).join("");
    const numeric = CsvData.numericColumns(t);
    selX.innerHTML = selY.innerHTML = opts((j) => numeric[j]);
    selL.innerHTML = opts(() => true);
    selX.value = g.x; selY.value = g.y; selL.value = g.label;
    colsBox.hidden = false;
    applyCsv();
  }
  [selX, selY, selL].forEach((el) => el.addEventListener("change", () => csv && applyCsv()));
  $("csvFile").addEventListener("change", (e) => { loadCsv(e.target.files[0]); e.target.value = ""; });
  pad.addEventListener("dragover", (e) => { if ([...(e.dataTransfer.types || [])].includes("Files")) { e.preventDefault(); pad.classList.add("drop-over"); } });
  pad.addEventListener("dragleave", () => pad.classList.remove("drop-over"));
  pad.addEventListener("drop", (e) => { e.preventDefault(); pad.classList.remove("drop-over"); loadCsv(e.dataTransfer.files[0]); });

  /* ---------- the seven contestants */
  const grid = $("drawModels");
  const C = ArenaModels.contestants(0);
  const firstQ = C.findIndex((c) => c.family === "quantum");
  grid.innerHTML = C.map((c, i) => `
    <div class="dm ${c.family}${i === firstQ ? " row-start" : ""}" id="dm-${c.id}">
      <canvas aria-hidden="true"></canvas>
      <div class="dm-head"><b>${T.names[c.id]}</b><span class="dm-acc" id="acc-${c.id}">—</span></div>
      <div class="dm-sub"><span>${T.params(c.params)}</span><span id="st-${c.id}">${T.waiting}</span></div>
      <div class="dm-bar"><i id="bar-${c.id}"></i></div>
    </div>`).join("");
  const MG = 34;
  function drawModelMap(c, model, split, data) {
    const cv = document.querySelector(`#dm-${c.id} canvas`), ctx = cv.getContext("2d");
    if (!cv.width || cv.width !== Math.round(cv.getBoundingClientRect().width * Math.min(2, devicePixelRatio || 1))) sizeCanvas(cv);
    const W = cv.width, off = drawModelMap.off || (drawModelMap.off = document.createElement("canvas"));
    off.width = off.height = MG; const octx = off.getContext("2d"), img = octx.createImageData(MG, MG);
    for (let j = 0; j < MG; j++) for (let i = 0; i < MG; i++) {
      const x = ((i + 0.5) / MG) * 2 - 1, y = 1 - ((j + 0.5) / MG) * 2;
      const v = model ? Math.tanh(1.6 * model.decision([x, y])) : 0, a = Math.abs(v) * 0.7, col = v > 0 ? GOLD : VIOLET, k = (j * MG + i) * 4;
      img.data[k] = BG[0] + (col[0] - BG[0]) * a; img.data[k + 1] = BG[1] + (col[1] - BG[1]) * a; img.data[k + 2] = BG[2] + (col[2] - BG[2]) * a; img.data[k + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(off, 0, 0, W, W);
    drawPoints(ctx, W, data, split);
  }

  /* ---------- the fight */
  let run = null, raf = 0;
  function fight() {
    const nA = pts.filter((p) => p[2] > 0).length, nB = pts.length - nA;
    if (nA < 4 || nB < 4) { $("drawVerdict").textContent = T.need; return; }
    cancelAnimationFrame(raf);
    // deterministic stratified 70/30 split
    const r = ArenaModels.lcg(pts.length * 131 + 7), split = pts.map(() => false);
    for (const s of [1, -1]) {
      const idx = pts.map((p, i) => (p[2] === s ? i : -1)).filter((i) => i >= 0).sort(() => r.u() - 0.5);
      idx.slice(0, Math.max(1, Math.round(idx.length * 0.3))).forEach((i) => { split[i] = true; });
    }
    const Xtr = [], Ytr = [];
    pts.forEach((p, i) => { if (!split[i]) { Xtr.push([p[0], p[1]]); Ytr.push(p[2]); } });
    const data = pts.slice();
    run = { split, data, models: C.map((c) => ({ c, m: c.make().fit(Xtr, Ytr), done: false, drawn: 0, acc: null })), circuits: 0 };
    $("drawFight").textContent = T.again; $("drawVerdict").textContent = ""; $("drawWinner").textContent = "";
    root.classList.add("running");
    run.models.forEach((o) => { $(`st-${o.c.id}`).textContent = T.training; $(`acc-${o.c.id}`).textContent = "—"; $(`dm-${o.c.id}`).classList.remove("win"); });
    loop();
  }
  function accuracy(m) {
    let ok = 0, n = 0;
    run.data.forEach((p, i) => { if (run.split[i]) { n++; if ((m.decision([p[0], p[1]]) > 0) === (p[2] > 0)) ok++; } });
    return n ? ok / n : 0;
  }
  function loop() {
    const t0 = performance.now(), active = run.models.filter((o) => !o.done);
    // round-robin: every model gets a slice of each frame
    let k = 0;
    while (active.length && performance.now() - t0 < 14) {
      const o = active[k % active.length];
      o.done = o.m.step();
      k++;
      if (o.done) active.splice(active.indexOf(o), 1);
    }
    let circuits = 0;
    const now = performance.now();
    run.models.forEach((o) => {
      const m = o.m;
      if (m.circuits) circuits += m.circuits;
      if (o.c.id === "qkernel" && m.K) circuits += m.K.length * m.K.length;      // one overlap circuit per pair
      if (o.c.id === "projected" && m.F) circuits += m.F.length;                  // one state per point, then local measurements
      $(`bar-${o.c.id}`).style.width = `${Math.round((o.done ? 1 : m.progress) * 100)}%`;
      if (o.done && o.acc === null) { o.acc = accuracy(m); $(`acc-${o.c.id}`).textContent = f2(o.acc); $(`st-${o.c.id}`).textContent = ""; drawModelMap(o.c, m, run.split, run.data); }
      else if (!o.done && now - o.drawn > 220) { o.drawn = now; drawModelMap(o.c, m, run.split, run.data); }
    });
    run.circuits = circuits;
    $("drawCircuits").textContent = T.circuits(circuits);
    if (run.models.every((o) => o.done)) return finish();
    raf = requestAnimationFrame(loop);
  }
  function finish() {
    root.classList.remove("running");
    const best = (fam) => Math.max(...run.models.filter((o) => o.c.family === fam).map((o) => o.acc));
    const bc = best("classical"), bq = best("quantum");
    const top = Math.max(bc, bq);
    run.models.forEach((o) => { if (o.acc === top) $(`dm-${o.c.id}`).classList.add("win"); });
    const w = Math.abs(bc - bq) < 0.01 ? T.tie : bc > bq ? T.winC : T.winQ;
    $("drawWinner").textContent = w;
    $("drawWinner").className = Math.abs(bc - bq) < 0.01 ? "" : bc > bq ? "c" : "q";
    $("drawVerdict").textContent = T.verdict(f2(bc), f2(bq));
  }
  $("drawFight").addEventListener("click", fight);

  /* ---------- start with the moons, already drawn */
  function init() {
    sizeCanvas(pad);
    const d = QSim.dataset("moons", 120, 5);
    pts = d.raw.map((p, i) => [Math.max(-0.98, Math.min(0.98, p[0])), Math.max(-0.98, Math.min(0.98, p[1])), d.Y[i]]);
    drawPad(); C.forEach((c) => drawModelMap(c, null, null, pts));
  }
  new ResizeObserver(() => { sizeCanvas(pad); drawPad(); if (run && run.models.every((o) => o.done)) run.models.forEach((o) => drawModelMap(o.c, o.m, run.split, run.data)); }).observe(pad);
  init();
  // used by share.js to put drawn points in a link and back
  window.ArenaDraw = { get: () => pts.map((p) => p.slice()), set: (p) => { pts = p.map((x) => x.slice()); drawPad(); } };
})();
