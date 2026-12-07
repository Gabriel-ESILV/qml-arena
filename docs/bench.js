/* bench.js — renders the QML-Bench leaderboard from data/leaderboard.json (rebuilt by the CI bot). */
(() => {
  "use strict";
  const box = document.getElementById("lbTable");
  if (!box) return;
  const EN = document.documentElement.lang === "en", LOC = EN ? "en-US" : "fr-FR";
  const T = EN ? { model: "Model", by: "by", overall: "Overall", fam: { quantum: "quantum", classical: "classical", hybrid: "hybrid" },
                   ds: { moons: "Moons", circles: "Circles", iris_hard: "Iris (hard)", breast_cancer: "Breast cancer", quantum_teacher: "Quantum data" },
                   fail: "The leaderboard loads from the published site. Open it on GitHub Pages, or see LEADERBOARD.md in the repository.",
                   upd: (v, p, d, n) => `QML-Bench v${v} · protocol v${p} · ${n} models · updated ${d}`, isNew: "new", waiting: (s) => `Waiting for evaluation: ${s}` }
               : { model: "Modèle", by: "par", overall: "Global", fam: { quantum: "quantique", classical: "classique", hybrid: "hybride" },
                   ds: { moons: "Lunes", circles: "Cercles", iris_hard: "Iris (difficile)", breast_cancer: "Cancer du sein", quantum_teacher: "Données quantiques" },
                   fail: "Le classement se charge depuis le site publié. Ouvrez-le sur GitHub Pages, ou consultez LEADERBOARD.md dans le dépôt.",
                   upd: (v, p, d, n) => `QML-Bench v${v} · protocole v${p} · ${n} modèles · mis à jour le ${d}`, isNew: "nouveau", waiting: (s) => `En attente d'évaluation : ${s}` };
  const f3 = (v) => v.toLocaleString(LOC, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const url = box.dataset.src;
  fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).then((data) => {
    const ds = data.datasets, top = {};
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
    document.getElementById("lbMeta").textContent = T.upd(data.version || "1.0", data.protocol, data.generated_at, data.entries.length) + (data.stale.length ? ` · ${T.waiting(data.stale.join(", "))}` : "");
    // best quantum vs best classical, per dataset
    document.getElementById("lbDuel").innerHTML = ds.map((d) => {
      const b = data.best[d] || {}, q = b.quantum ?? 0, c = b.classical ?? 0, w = Math.abs(q - c) < 0.01 ? "tie" : q > c ? "q" : "c";
      return `<div class="lbd ${w}"><span>${T.ds[d] || d}</span><b><i class="c">${f3(c)}</i> · <i class="q">${f3(q)}</i></b></div>`;
    }).join("");
  }).catch(() => { box.innerHTML = `<p class="note">${T.fail}</p>`; });
})();
