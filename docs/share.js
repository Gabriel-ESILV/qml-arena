/* share.js — shareable links for the demos.
 * Each demo gets a "Copy link" button. The link holds only that demo's settings, e.g.
 *   ?loc.mode=all&loc.n=8&loc.seed=12#loclab
 * and opening it puts the demo back in the same state (random seeds included, and the points
 * drawn in the arena). Values read from the URL are only used to press existing buttons or move
 * sliders within their range: nothing from the URL is ever inserted into the page. */
(() => {
  "use strict";
  const EN = document.documentElement.lang === "en";
  const T = EN ? { copy: "Copy link", done: "Link copied", fail: "Copy this link:" }
               : { copy: "Copier le lien", done: "Lien copié", fail: "Copiez ce lien :" };
  const $ = (id) => document.getElementById(id);

  // control kinds: ["range", inputId] | ["seg", groupId, dataAttr] | ["seed", elementId]
  const DEMOS = [
    { key: "lab", anchor: "top", after: "ctlReset",
      ctl: { ds: ["seg", "ctlDs", "ds"], l: ["seg", "ctlL", "l"], noise: ["range", "ctlNoise"], shots: ["range", "ctlShots"] } },
    { key: "qubit", anchor: "bases", after: "theta", ctl: { theta: ["range", "theta"] } },
    { key: "draw", anchor: "draw", after: "drawFight", ctl: {}, points: true },
    { key: "kmx", anchor: "kmatrix", after: "kmxPlay", ctl: { n: ["range", "kmxN"] } },
    { key: "loc", anchor: "loclab", after: "locNew", ctl: { mode: ["seg", "locMode", "mode"], n: ["range", "locN"], seed: ["seed", "locSvg"] } },
    { key: "land", anchor: "landscape", after: "landNew", ctl: { n: ["range", "landN"], cfg: ["seg", "landCfg", "cfg"], seed: ["seed", "landCanvas"] } },
  ];

  /* ---------- points of the drawing arena: x, y on 7 bits, class on 1 bit -> 3 base64url characters */
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const q = (v) => Math.max(0, Math.min(127, Math.round((v + 1) / 2 * 127)));
  const encodePts = (pts) => pts.map(([x, y, c]) => {
    const v = (q(x) << 8) | (q(y) << 1) | (c > 0 ? 1 : 0);
    return B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + B64[v & 63];
  }).join("");
  const decodePts = (s) => {
    const out = [];
    for (let i = 0; i + 2 < s.length && out.length < 260; i += 3) {
      const d = [0, 1, 2].map((k) => B64.indexOf(s[i + k]));
      if (d.some((v) => v < 0)) return [];
      const v = (d[0] << 12) | (d[1] << 6) | d[2];
      const x = ((v >> 8) & 127) / 127 * 2 - 1, y = ((v >> 1) & 127) / 127 * 2 - 1;
      out.push([Math.max(-0.98, Math.min(0.98, x)), Math.max(-0.98, Math.min(0.98, y)), v & 1 ? 1 : -1]);
    }
    return out;
  };

  /* ---------- read the current state of a demo */
  function state(d) {
    const p = new URLSearchParams();
    for (const [k, [kind, id, attr]] of Object.entries(d.ctl)) {
      const el = $(id); if (!el) continue;
      if (kind === "range") p.set(`${d.key}.${k}`, el.value);
      else if (kind === "seg") { const b = el.querySelector('button[aria-pressed="true"]'); if (b) p.set(`${d.key}.${k}`, b.dataset[attr]); }
      else if (kind === "seed" && el.dataset.seed) p.set(`${d.key}.${k}`, el.dataset.seed);
    }
    if (d.points && window.ArenaDraw) { const pts = window.ArenaDraw.get(); if (pts.length) p.set(`${d.key}.pts`, encodePts(pts)); }
    return p;
  }

  /* ---------- put a demo back in the state described by the URL */
  function restore(d, params) {
    let touched = false;
    for (const [k, [kind, id, attr]] of Object.entries(d.ctl)) {
      const v = params.get(`${d.key}.${k}`), el = $(id);
      if (v === null || !el || kind === "seed") continue;      // seeds are read by the demos themselves
      if (kind === "range") {
        const x = Number(v);
        if (!Number.isFinite(x)) continue;
        el.value = String(Math.min(+el.max, Math.max(+el.min, x)));
        el.dispatchEvent(new Event("input", { bubbles: true })); touched = true;
      } else {
        const b = [...el.querySelectorAll("button")].find((x) => x.dataset[attr] === v);
        if (b && b.getAttribute("aria-pressed") !== "true") { b.click(); touched = true; }
      }
    }
    const s = params.get(`${d.key}.pts`);
    if (d.points && s && window.ArenaDraw) {
      const pts = decodePts(s);
      if (pts.length) { window.ArenaDraw.set(pts); touched = true; }
    }
    return touched;
  }

  /* ---------- buttons */
  async function copy(d, btn) {
    const url = `${location.origin}${location.pathname}?${state(d).toString()}#${d.anchor}`;
    const label = btn.textContent;
    try {
      await navigator.clipboard.writeText(url);
      btn.textContent = `✓ ${T.done}`;
      setTimeout(() => { btn.textContent = label; }, 2000);
    } catch (e) {          // no clipboard access: show the link so it can be copied by hand
      let box = btn.parentNode.querySelector(".share-box");
      if (!box) {
        box = document.createElement("label"); box.className = "share-box";
        box.append(T.fail, document.createElement("input"));
        btn.parentNode.appendChild(box);
      }
      const inp = box.querySelector("input"); inp.readOnly = true; inp.value = url; inp.focus(); inp.select();
    }
  }

  DEMOS.forEach((d) => {
    const ref = $(d.after); if (!ref) return;
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "ghost share-btn"; btn.textContent = `🔗 ${T.copy}`;
    btn.addEventListener("click", () => copy(d, btn));
    ref.insertAdjacentElement("afterend", btn);
  });

  const params = new URLSearchParams(location.search);
  if ([...params.keys()].length) DEMOS.forEach((d) => {
    if (restore(d, params) && d.points && params.get("draw.pts") && $("drawFight")) setTimeout(() => $("drawFight").click(), 400);
  });

  window.QAShare = { encodePts, decodePts };   // for the tests
})();
