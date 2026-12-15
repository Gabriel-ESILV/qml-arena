/* glossary.js — underlines the first use of each glossary term in every part of the page and shows its
   definition on hover, tap or keyboard focus. The definitions live in the page itself (#glossary), so the
   page reads the same without JavaScript: each underlined term is a link to its entry. */
(() => {
  "use strict";
  const dl = document.querySelector("#glossary dl.gloss");
  if (!dl) return;
  const FR = document.documentElement.lang === "fr";
  const terms = [...dl.querySelectorAll("dt[data-match]")].map((dt) => {
    let re = null;
    try { re = new RegExp(dt.dataset.match, "iu"); } catch (_) { /* old browser: no lookbehind */ }
    return { id: dt.id, name: dt.textContent, def: dt.nextElementSibling.textContent, re };
  }).filter((t) => t.re)
    // longest patterns first, so "fidelity kernel" is matched before "kernel"
    .sort((a, b) => b.re.source.length - a.re.source.length);
  const SKIP = "a, code, pre, h1, h2, h3, h4, button, svg, script, style, figcaption, table, label, select, textarea, .gl, .part-label, .tip, .lbv, #lbTable, nav, .legend, .dm-head";

  function firstMatch(root, re) {
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (!n.nodeValue.trim() || n.parentElement.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const m = re.exec(n.nodeValue);
      if (m && m[0].trim()) return { node: n, index: m.index, text: m[0] };
    }
    return null;
  }

  function mark() {
    const parts = document.querySelectorAll("header.hero, main section.part:not(#glossary)");
    parts.forEach((part) => {
      terms.forEach((t) => {
        const hit = firstMatch(part, t.re);
        if (!hit) return;
        const after = hit.node.splitText(hit.index);
        after.splitText(hit.text.length);
        const a = document.createElement("a");
        a.className = "gl"; a.href = "#" + t.id; a.dataset.gl = t.id;
        a.setAttribute("aria-describedby", "glTip");
        a.textContent = after.nodeValue;
        after.replaceWith(a);
      });
      // the opening of the page stays light: only its first 3 terms
      if (part.matches("header.hero")) [...part.querySelectorAll("a.gl")].slice(3).forEach((a) => a.replaceWith(a.textContent));
    });
  }

  // one shared popover
  const tip = document.createElement("div");
  tip.id = "glTip"; tip.className = "gl-tip"; tip.setAttribute("role", "tooltip"); tip.hidden = true;
  document.body.appendChild(tip);
  const byId = Object.fromEntries(terms.map((t) => [t.id, t]));
  let owner = null, hideTimer = 0;

  function show(a) {
    const t = byId[a.dataset.gl];
    if (!t) return;
    clearTimeout(hideTimer);
    owner = a;
    tip.innerHTML = "";
    const b = document.createElement("b"); b.textContent = t.name;
    const p = document.createElement("span"); p.textContent = " " + t.def;
    const more = document.createElement("a"); more.href = "#" + t.id; more.textContent = FR ? "Tout le glossaire" : "Full glossary";
    tip.append(b, p, document.createElement("br"), more);
    tip.hidden = false;
    // place under the term, inside the viewport
    const r = a.getBoundingClientRect(), w = Math.min(340, innerWidth - 24);
    tip.style.width = w + "px";
    const left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 12));
    tip.style.left = left + scrollX + "px";
    const h = tip.offsetHeight, below = r.bottom + 8, above = r.top - h - 8;
    tip.style.top = (below + h > innerHeight - 8 && above > 8 ? above : below) + scrollY + "px";
  }
  function hide(now) {
    clearTimeout(hideTimer);
    const go = () => { tip.hidden = true; owner = null; };
    if (now) go(); else hideTimer = setTimeout(go, 180);
  }

  function wire() {
    document.addEventListener("pointerover", (e) => {
      const a = e.target.closest && e.target.closest("a.gl");
      if (a && e.pointerType === "mouse") show(a);
      else if (e.target.closest && e.target.closest("#glTip")) clearTimeout(hideTimer);
    });
    document.addEventListener("pointerout", (e) => {
      if (e.pointerType !== "mouse") return;
      if (e.target.closest && (e.target.closest("a.gl") || e.target.closest("#glTip"))) hide(false);
    });
    document.addEventListener("focusin", (e) => { const a = e.target.closest && e.target.closest("a.gl"); if (a) show(a); });
    document.addEventListener("focusout", (e) => { if (e.target.closest && e.target.closest("a.gl") && !tip.contains(e.relatedTarget)) hide(false); });
    // a tap or Enter opens the definition instead of jumping to the glossary; a second tap closes it.
    // Whether it was open is read before the tap, because the tap's own focus already opens it.
    let wasOpen = false;
    document.addEventListener("pointerdown", (e) => { const a = e.target.closest && e.target.closest("a.gl"); wasOpen = !!a && owner === a && !tip.hidden; }, true);
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a.gl");
      if (a) {
        e.preventDefault();
        if (wasOpen && e.pointerType === "touch") hide(true); else show(a);
        wasOpen = false;
        return;
      }
      if (!tip.contains(e.target)) hide(true);
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !tip.hidden) { const o = owner; hide(true); if (o) o.focus(); } });
    addEventListener("scroll", () => { if (!tip.hidden && owner && owner.matches(":hover") === false && document.activeElement !== owner) hide(true); }, { passive: true });
    tip.addEventListener("click", (e) => { if (e.target.closest("a")) hide(true); });
  }

  const start = () => { mark(); wire(); };
  ("requestIdleCallback" in window) ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 300);
})();
