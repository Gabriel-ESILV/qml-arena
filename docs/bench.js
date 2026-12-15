/* bench.js — renders the QML-Bench leaderboard from data/leaderboard.json (rebuilt by the CI bot). */
(() => {
  "use strict";
  const box = document.getElementById("lbTable");
  if (!box) return;
  const EN = document.documentElement.lang === "en", LOC = EN ? "en-US" : "fr-FR";
  const T = EN ? { model: "Model", by: "by", overall: "Overall", fam: { quantum: "quantum", classical: "classical", hybrid: "hybrid" },
                   ds: { moons: "Moons", circles: "Circles", iris_hard: "Iris (hard)", breast_cancer: "Breast cancer", quantum_teacher: "Quantum data" },
                   fail: "The leaderboard loads from the published site. Open it on GitHub Pages, or see LEADERBOARD.md in the repository.",
                   upd: (v, p, d, n) => `QML-Bench v${v} · protocol v${p} · ${n} models · updated ${d}`, isNew: "new", waiting: (s) => `Waiting for evaluation: ${s}`,
                   tabs: "Datasets: open the detail", foldsLbl: (n, k) => k > 1 ? `Each dot is one of the ${n} test folds (5 splits × ${k} shuffles); the bar is the mean.` : `Each dot is one of the ${n} test folds; the bar is the mean.`,
                   desc: { moons: "Two interleaved half-moons with noise. The boundary is curved but smooth.",
                           circles: "One ring inside another. No straight line separates them, which is why the linear model fails.",
                           iris_hard: "Versicolor versus virginica, the two Iris species that overlap. Real measurements of flowers.",
                           breast_cancer: "Tumour diagnosis: 30 measurements compressed to 4 principal components. Real medical data.",
                           quantum_teacher: "Labels produced by a random quantum circuit. The only dataset where the literature expects a quantum advantage: it is the control." },
                   size: (n, k) => `${n} examples · ${k} features, so ${k} qubits`,
                   verdict: (q, c, w, l, t, gap, lo, hi) => `Everyone gets the same folds, so the two best models can be compared fold by fold: best quantum <b>${q}</b> against best classical <b>${c}</b>. Quantum ahead: ${w} · classical ahead: ${l} · level: ${t}.` + (w + l ? ` Average gap, quantum minus classical: ${gap} (from ${lo} to ${hi} depending on the fold).` : ""),
                   read: { q: "The quantum lead holds on every fold.", c: "The classical lead holds on every fold.", tie: "Identical on every fold: a true tie.", leanQ: "The quantum model is ahead on most folds where they differ, not all: a clear lean, not a sure win.", leanC: "The classical model is ahead on most folds where they differ, not all: a clear lean, not a sure win.", mix: "Neither side leads consistently from one fold to the next: read it as a tie." },
                   fold: (k, v) => `Fold ${k}: ${v}`, foldH: (k) => `Fold ${k}`, repH: (k) => `Shuffle ${k}`, spread: "spread across shuffles", mean: "mean", table: "Show the numbers fold by fold", tableR: "Show the numbers shuffle by shuffle",
                   modeLbl: "How the quantum models are read", exact: "Perfect simulator", shotsBtn: (n) => `${n.toLocaleString("en-US")} shots`,
                   exactNote: "Quantum models read with exact probabilities, as only a simulator can.",
                   shotsNote: (n) => `On a real processor nothing comes out exact: every kernel entry, every Pauli expectation and every output ⟨Z⟩ is estimated from ${n.toLocaleString("en-US")} measurements. Same folds, same trained models. Classical models measure nothing, so their scores do not move.`,
                   notMeasured: (s) => `Not measured in this track (no shots support declared): ${s}.` }
               : { model: "Modèle", by: "par", overall: "Global", fam: { quantum: "quantique", classical: "classique", hybrid: "hybride" },
                   ds: { moons: "Lunes", circles: "Cercles", iris_hard: "Iris (difficile)", breast_cancer: "Cancer du sein", quantum_teacher: "Données quantiques" },
                   fail: "Le classement se charge depuis le site publié. Ouvrez-le sur GitHub Pages, ou consultez LEADERBOARD.md dans le dépôt.",
                   upd: (v, p, d, n) => `QML-Bench v${v} · protocole v${p} · ${n} modèles · mis à jour le ${d}`, isNew: "nouveau", waiting: (s) => `En attente d'évaluation : ${s}`,
                   tabs: "Jeux de données : ouvrir le détail", foldsLbl: (n, k) => k > 1 ? `Chaque point est l'un des ${n} plis de test (5 découpages × ${k} mélanges) ; la barre est la moyenne.` : `Chaque point est l'un des ${n} plis de test ; la barre est la moyenne.`,
                   desc: { moons: "Deux demi-lunes imbriquées, avec du bruit. La frontière est courbe mais régulière.",
                           circles: "Un anneau dans un autre. Aucune droite ne les sépare, d'où l'échec du modèle linéaire.",
                           iris_hard: "Versicolor contre virginica, les deux espèces d'Iris qui se chevauchent. De vraies mesures de fleurs.",
                           breast_cancer: "Diagnostic de tumeurs : 30 mesures compressées en 4 composantes principales. De vraies données médicales.",
                           quantum_teacher: "Étiquettes produites par un circuit quantique aléatoire. Le seul jeu où la littérature attend un avantage quantique : c'est le témoin." },
                   size: (n, k) => `${n} exemples · ${k} variables, donc ${k} qubits`,
                   verdict: (q, c, w, l, t, gap, lo, hi) => `Tout le monde a les mêmes plis, donc les deux meilleurs modèles se comparent pli par pli : meilleur quantique <b>${q}</b> contre meilleur classique <b>${c}</b>. Quantique devant : ${w} · classique devant : ${l} · égalité : ${t}.` + (w + l ? ` Écart moyen, quantique moins classique : ${gap} (de ${lo} à ${hi} selon le pli).` : ""),
                   read: { q: "L'avance quantique tient sur tous les plis.", c: "L'avance classique tient sur tous les plis.", tie: "Identiques sur chaque pli : une vraie égalité.", leanQ: "Le modèle quantique est devant sur la plupart des plis où ils diffèrent, pas sur tous : une tendance nette, pas une victoire certaine.", leanC: "Le modèle classique est devant sur la plupart des plis où ils diffèrent, pas sur tous : une tendance nette, pas une victoire certaine.", mix: "Aucun des deux ne mène de façon régulière d'un pli à l'autre : lisez-le comme une égalité." },
                   fold: (k, v) => `Pli ${k} : ${v}`, foldH: (k) => `Pli ${k}`, repH: (k) => `Mélange ${k}`, spread: "écart entre mélanges", mean: "moyenne", table: "Voir les chiffres pli par pli", tableR: "Voir les chiffres mélange par mélange",
                   modeLbl: "Lecture des modèles quantiques", exact: "Simulateur parfait", shotsBtn: (n) => `${String(n).replace(/\B(?=(\d{3})+$)/g, "\u202f")} mesures`,
                   exactNote: "Modèles quantiques lus avec des probabilités exactes, ce que seul un simulateur permet.",
                   shotsNote: (n) => `Sur un vrai processeur, rien ne sort exact : chaque case du noyau, chaque valeur moyenne de Pauli et chaque sortie ⟨Z⟩ est estimée à partir de ${String(n).replace(/\B(?=(\d{3})+$)/g, "\u202f")} mesures. Mêmes plis, mêmes modèles entraînés. Les modèles classiques ne mesurent rien : leurs scores ne bougent pas.`,
                   notMeasured: (s) => `Non mesurés dans cette piste (pas de prise en charge des mesures déclarée) : ${s}.` };
  const f3 = (v) => v.toLocaleString(LOC, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const url = box.dataset.src;
  // Fetched and drawn only when the leaderboard comes near the screen (39 KB of folds and ~150 ms of work on a slow phone,
  // for a section far down the page). Scroll anchoring keeps the reader in place if it renders above them.
  const load = () => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).then((raw) => {
    const ds = raw.datasets;
    // two readings of the same evaluation: exact simulator, or every quantum quantity measured with N shots
    const derive = (mode) => {
      if (mode !== "shots") return raw;
      const entries = raw.entries.filter((e) => e.meta.family === "classical" || e.shots).map((e) => e.meta.family === "classical" ? e : {
        ...e, overall: e.shots.overall,
        datasets: Object.fromEntries(Object.entries(e.datasets).map(([d, r]) => [d, { ...r, ...(e.shots.datasets[d] || {}) }])) });
      entries.sort((a, b) => b.overall - a.overall);
      const best = {};
      ds.forEach((d) => ["quantum", "classical", "hybrid"].forEach((f) => {
        const sc = entries.filter((e) => e.meta.family === f && e.datasets[d]).map((e) => e.datasets[d].accuracy);
        if (sc.length) (best[d] = best[d] || {})[f] = Math.max(...sc);
      }));
      return { ...raw, entries, best, missing: raw.entries.filter((e) => !entries.includes(e) && !e.shots && e.meta.family !== "classical").map((e) => e.meta.name) };
    };
    let data = raw;
    const duel = document.getElementById("lbDuel"), view = document.getElementById("lbView");
    // mode switch, only when the evaluation has a shots track
    let note = null;
    if (raw.entries.some((e) => e.shots)) {
      const sw = document.createElement("div");
      sw.className = "lb-mode"; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", T.modeLbl);
      sw.innerHTML = `<button type="button" data-mode="exact" aria-pressed="true">${T.exact}</button><button type="button" data-mode="shots" aria-pressed="false">${T.shotsBtn(raw.shots || 1024)}</button>`;
      note = document.createElement("p"); note.className = "lb-mode-note"; note.id = "lbModeNote";
      duel.parentNode.insertBefore(sw, duel.previousElementSibling); sw.after(note);
      sw.addEventListener("click", (ev) => {
        const b = ev.target.closest("button[data-mode]"); if (!b) return;
        sw.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        data = derive(b.dataset.mode); paint(b.dataset.mode);
      });
    }
    duel.setAttribute("role", "tablist"); duel.setAttribute("aria-label", T.tabs);
    duel.innerHTML = ds.map((d, i) => `<button type="button" role="tab" id="lbt-${d}" aria-controls="lbView" aria-selected="false" tabindex="${i ? -1 : 0}" class="lbd" data-ds="${d}"></button>`).join("");
    const ctl = view ? setupView(() => data, ds, duel, view) : null;
    function paint(mode) {
      const top = {};
      ds.forEach((d) => { top[d] = Math.max(...data.entries.map((e) => (e.datasets[d] ? e.datasets[d].accuracy : 0))); });
      const head = `<tr><th>#</th><th>${T.model}</th>${ds.map((d) => `<th class="num">${T.ds[d] || d}</th>`).join("")}<th class="num">${T.overall}</th></tr>`;
      const rows = data.entries.map((e, i) => {
        const fam = e.meta.family;
        const cells = ds.map((d) => {
          const r = e.datasets[d]; if (!r) return `<td class="num">—</td>`;
          return `<td class="num${r.accuracy === top[d] ? " best" : ""}" title="± ${f3(r.std)}">${f3(r.accuracy)}</td>`;
        }).join("");
        const name = e.meta.url ? `<a href="${esc(e.meta.url)}">${esc(e.meta.name)}</a>` : esc(e.meta.name);
        return `<tr><td>${i + 1}</td><td><span class="pill ${fam === "quantum" ? "q" : fam === "classical" ? "c" : "h"}">${T.fam[fam]}</span> <b>${name}</b>${e.meta.since && e.meta.since === data.version ? ` <span class="lb-new">${T.isNew} v${esc(data.version)}</span>` : ""}<span class="lb-by">${T.by} ${esc(e.meta.author)}</span></td>${cells}<td class="num hl">${f3(e.overall)}</td></tr>`;
      }).join("");
      box.innerHTML = `<table class="lb"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
      document.getElementById("lbMeta").textContent = T.upd(raw.version || "1.0", raw.protocol, raw.generated_at, raw.entries.length) + (raw.stale.length ? ` · ${T.waiting(raw.stale.join(", "))}` : "");
      if (note) note.innerHTML = mode === "shots" ? T.shotsNote(raw.shots || 1024) + (data.missing && data.missing.length ? " " + T.notMeasured(data.missing.map(esc).join(", ")) : "") : T.exactNote;
      // best quantum vs best classical, per dataset: each tile is a tab that opens the dataset view
      duel.querySelectorAll("[role=tab]").forEach((t) => {
        const d = t.dataset.ds, b = data.best[d] || {}, q = b.quantum ?? 0, c = b.classical ?? 0, w = Math.abs(q - c) < 0.01 ? "tie" : q > c ? "q" : "c";
        t.className = "lbd " + w;
        t.innerHTML = `<span>${T.ds[d] || d}</span><b><i class="c">${f3(c)}</i> · <i class="q">${f3(q)}</i></b>`;
      });
      if (ctl) ctl.refresh();
    }
    paint("exact");
  }).catch(() => { box.innerHTML = `<p class="note">${T.fail}</p>`; });
  if ("IntersectionObserver" in window)
    new IntersectionObserver((es, ob) => { if (es.some((e) => e.isIntersecting)) { ob.disconnect(); load(); } }, { rootMargin: "1200px 0px" }).observe(box);
  else load();

  function setupView(getData, ds, duel, view) {
    let current = null;
    const tabs = [...duel.querySelectorAll("[role=tab]")];
    const sgn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "±") + f3(Math.abs(v));
    const famCls = (f) => (f === "quantum" ? "q" : f === "classical" ? "c" : "h");
    function render(d) {
      const data = getData(); current = d;
      const rows = data.entries.filter((e) => e.datasets[d]).map((e) => ({ e, r: e.datasets[d] }))
        .sort((a, b) => b.r.accuracy - a.r.accuracy || a.r.std - b.r.std);
      const all = rows.flatMap(({ r }) => r.folds || [r.accuracy]);
      const lo = Math.max(0, Math.floor((Math.min(...all) - 0.02) * 10) / 10), span = 1 - lo;
      const x = (v) => (((v - lo) / span) * 100).toFixed(2) + "%";
      const step = span > 0.45 ? 0.2 : 0.1, ticks = [];
      for (let t = 1; t >= lo - 1e-9; t -= step) ticks.unshift(Math.round(t * 100) / 100);
      const first = rows[0].r;
      let html = `<h3 class="lbv-title">${T.ds[d] || d}</h3><p class="lbv-desc">${T.desc[d] || ""} <span class="muted">${first.n ? T.size(first.n, first.qubits) : ""}</span></p>`;
      // paired comparison of the best quantum and the best classical model, fold by fold
      const bestOf = (fam) => rows.find(({ e }) => e.meta.family === fam);
      const bq = bestOf("quantum"), bc = bestOf("classical");
      if (bq && bc && bq.r.folds && bc.r.folds) {
        const diff = bq.r.folds.map((v, k) => v - bc.r.folds[k]);
        const wins = diff.filter((v) => v > 1e-9).length, losses = diff.filter((v) => v < -1e-9).length;
        const mean = diff.reduce((a, b) => a + b, 0) / diff.length;
        const level = diff.length - wins - losses;
        const read = wins === diff.length ? T.read.q : losses === diff.length ? T.read.c : level === diff.length ? T.read.tie : wins >= 0.8 * (wins + losses) ? T.read.leanQ : losses >= 0.8 * (wins + losses) ? T.read.leanC : T.read.mix;
        html += `<p class="lbv-verdict">${T.verdict(esc(bq.e.meta.name), esc(bc.e.meta.name), wins, losses, level, sgn(mean), sgn(Math.min(...diff)), sgn(Math.max(...diff)))} ${read}</p>`;
      }
      const K = data.repeats || 1;
      html += `<p class="lbv-key">${T.foldsLbl(first.folds ? first.folds.length : 5, K)}</p><div class="lbv-plot${K > 1 ? " many" : ""}" role="img" aria-label="${esc(T.ds[d] || d)}: ${rows.map(({ e, r }) => `${esc(e.meta.name)} ${f3(r.accuracy)}`).join(", ")}">`;
      html += `<div class="lbv-row lbv-axis"><span></span><div class="lbv-track">${ticks.map((t) => `<i style="left:${x(t)}">${t.toLocaleString(LOC, { minimumFractionDigits: 1 })}</i>`).join("")}</div><span></span></div>`;
      html += rows.map(({ e, r }) => {
        const k = famCls(e.meta.family), f = r.folds || [], a = Math.min(...f, r.accuracy), b = Math.max(...f, r.accuracy);
        return `<div class="lbv-row"><span class="lbv-name"><i class="dot ${k}" title="${T.fam[e.meta.family]}"></i>${esc(e.meta.name)}</span>`
          + `<div class="lbv-track">${ticks.map((t) => `<u style="left:${x(t)}"></u>`).join("")}`
          + `<s class="${k}" style="left:${x(a)};width:calc(${x(b)} - ${x(a)})"></s>`
          + f.map((v, j) => `<b class="${k}" style="left:${x(v)};top:${K > 1 ? 4 + Math.floor(j / 5) * 3 : 5 + j * 2}px" data-tip="${esc(e.meta.name)} · ${T.fold(K > 1 ? `${Math.floor(j / 5) + 1}.${(j % 5) + 1}` : j + 1, f3(v))}"></b>`).join("")
          + `<em style="left:${x(r.accuracy)}" data-tip="${esc(e.meta.name)} · ${T.mean} ${f3(r.accuracy)} ± ${f3(r.std)}"></em></div>`
          + `<span class="lbv-val">${f3(r.accuracy)}</span></div>`;
      }).join("") + `</div>`;
      html += `<p class="lbv-legend"><span><i class="dot c"></i>${T.fam.classical}</span><span><i class="dot q"></i>${T.fam.quantum}</span>${rows.some(({ e }) => e.meta.family === "hybrid") ? `<span><i class="dot h"></i>${T.fam.hybrid}</span>` : ""}</p>`;
      const cols = K > 1 ? Array.from({ length: K }, (_, k) => T.repH(k + 1)) : [1, 2, 3, 4, 5].map((k) => T.foldH(k));
      const cells = (r) => K > 1 ? Array.from({ length: K }, (_, k) => r.folds.slice(5 * k, 5 * k + 5)).map((g) => g.reduce((u, v) => u + v, 0) / g.length) : r.folds || [];
      html += `<details class="lbv-table"><summary>${K > 1 ? T.tableR : T.table}</summary><div class="lb-scroll"><table class="lb"><thead><tr><th scope="col">${T.model}</th>${cols.map((c) => `<th scope="col" class="num">${c}</th>`).join("")}<th scope="col" class="num">${T.mean}</th>${K > 1 ? `<th scope="col" class="num">${T.spread}</th>` : ""}</tr></thead><tbody>`
        + rows.map(({ e, r }) => `<tr><th scope="row">${esc(e.meta.name)}</th>${cells(r).map((v) => `<td class="num">${f3(v)}</td>`).join("")}<td class="num hl">${f3(r.accuracy)}</td>${K > 1 ? `<td class="num">± ${f3(r.repeat_std ?? 0)}</td>` : ""}</tr>`).join("")
        + `</tbody></table></div></details>`;
      view.innerHTML = html;
      view.setAttribute("aria-labelledby", "lbt-" + d);
    }
    function select(d, focus, link) {
      tabs.forEach((t) => { const on = t.dataset.ds === d; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
      render(d);
      if (link) try { history.replaceState(null, "", "#bench-" + d); } catch (_) {}
    }
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => select(t.dataset.ds, false, true));
      t.addEventListener("keydown", (ev) => {
        const n = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
        const j = n ? (i + n + tabs.length) % tabs.length : ev.key === "Home" ? 0 : ev.key === "End" ? tabs.length - 1 : -1;
        if (j < 0) return;
        ev.preventDefault(); select(tabs[j].dataset.ds, true, true);
      });
    });
    // shareable link: #bench-<dataset> opens that dataset and scrolls to it
    const fromHash = () => { const m = /^#bench-([a-z_]+)$/.exec(location.hash); return m && ds.includes(m[1]) ? m[1] : null; };
    const h = fromHash();
    select(h || ds[ds.length - 1], false, false);
    if (h) requestAnimationFrame(() => duel.scrollIntoView({ block: "start" }));
    window.addEventListener("hashchange", () => { const k = fromHash(); if (k) select(k, false, false); });
    // tooltips on the fold dots and the mean bar
    const tip = document.getElementById("tip");
    if (tip) {
      view.addEventListener("pointerover", (ev) => { const el = ev.target.closest("[data-tip]"); if (!el) return; tip.textContent = el.dataset.tip; tip.style.display = "block"; });
      view.addEventListener("pointermove", (ev) => { if (tip.style.display === "block") { tip.style.left = Math.min(ev.clientX + 14, innerWidth - 290) + "px"; tip.style.top = ev.clientY + 14 + "px"; } });
      view.addEventListener("pointerout", (ev) => { if (ev.target.closest("[data-tip]")) tip.style.display = "none"; });
    }
    return { refresh: () => current && render(current) };
  }
})();
