/* csv-data.js — a CSV file turned into points for the "Draw your data" arena: two numeric columns become x and y
 * (each rescaled to [-0.95, 0.95]), a third column gives the two classes. Pure functions, no DOM; tests in
 * tests/test_csv_js.py. Everything happens in the page: the file is never uploaded. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CsvData = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const MAX_POINTS = 260;             // the drawing pad's own limit
  const NUM = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

  /** Rows of cells. Handles quotes ("a, b" and "" inside), CRLF, a UTF-8 BOM and the delimiter: comma, semicolon or tab. */
  function parse(text) {
    text = String(text).replace(/^\uFEFF/, "");
    const first = text.split(/\r?\n/).find((l) => l.trim()) || "";
    const count = (ch) => first.replace(/"[^"]*"/g, "").split(ch).length - 1;
    const delim = ["\t", ";", ","].reduce((best, ch) => (count(ch) > count(best) ? ch : best), ",");
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
      } else if (c === '"' && cell === "") q = true;
      else if (c === delim) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some((v) => v.trim() !== "")) rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.some((v) => v.trim() !== "")) rows.push(row);
    const cells = rows.map((r) => r.map((v) => v.trim()));
    return { delim, rows: cells };
  }

  /** A number, or null. With a semicolon delimiter a decimal comma is accepted ("1,5"), as in French spreadsheets. */
  function num(v, delim) {
    if (delim !== "," && /^[+-]?\d+,\d+$/.test(v)) v = v.replace(",", ".");
    return NUM.test(v) ? Number(v) : null;
  }

  /** {header, data, delim}: the first row is a header when one of its cells is text above a numeric column. */
  function table(text) {
    const { delim, rows } = parse(text);
    if (!rows.length) return { header: [], data: [], delim };
    const width = Math.max(...rows.map((r) => r.length));
    const body = rows.slice(1, 21);
    const isHeader = rows.length > 1 && rows[0].some((v, j) => v !== "" && num(v, delim) === null && body.some((r) => num(r[j] || "", delim) !== null));
    const header = isHeader ? Array.from({ length: width }, (_, j) => rows[0][j] || `#${j + 1}`) : Array.from({ length: width }, (_, j) => `#${j + 1}`);
    const data = (isHeader ? rows.slice(1) : rows).map((r) => Array.from({ length: width }, (_, j) => r[j] ?? ""));
    return { header, data, delim };
  }

  /** Columns where at least 90 % of the filled cells are numbers. */
  function numericColumns(t) {
    return t.header.map((_, j) => {
      const filled = t.data.map((r) => r[j]).filter((v) => v !== "");
      return filled.length > 0 && filled.filter((v) => num(v, t.delim) !== null).length >= 0.9 * filled.length;
    });
  }

  const distinct = (t, j) => new Set(t.data.map((r) => r[j]).filter((v) => v !== "")).size;

  /** A row number (1, 2, 3 …) is not a feature. */
  function isIndex(t, j) {
    const v = t.data.map((r) => num(r[j], t.delim));
    return v.length > 2 && v.every((x, i) => x !== null && Number.isInteger(x) && (i === 0 || x === v[i - 1] + 1));
  }

  /** A first choice of columns: the class is the last column with 2 to 20 distinct values (text preferred), x and y the
   *  first two other numeric columns. null when the file cannot give two numeric columns and a class. */
  function guess(t) {
    const numeric = numericColumns(t), cols = t.header.map((_, j) => j);
    const labelOk = (j) => { const d = distinct(t, j); return d >= 2 && d <= 20; };
    const label = [...cols].reverse().find((j) => !numeric[j] && labelOk(j)) ?? [...cols].reverse().find(labelOk);
    if (label === undefined) return null;
    const xy = cols.filter((j) => j !== label && numeric[j] && !isIndex(t, j));
    return xy.length >= 2 ? { x: xy[0], y: xy[1], label } : null;
  }

  function lcg(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  /** Points [x, y, ±1] for the pad, with what was left out and why. */
  function build(t, cols, max = MAX_POINTS) {
    const counts = new Map(), rows = [];
    let missing = 0;
    for (const r of t.data) {
      const x = num(r[cols.x], t.delim), y = num(r[cols.y], t.delim), c = r[cols.label];
      if (x === null || y === null || c === "") { missing++; continue; }
      rows.push([x, y, c]);
      counts.set(c, (counts.get(c) || 0) + 1);
    }
    if (counts.size < 2) return { error: "oneClass", classes: [...counts.keys()] };
    // the two most frequent classes, in order of first appearance; the others are left out
    const keep = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
    const order = [...counts.keys()].filter((c) => keep.includes(c));
    const other = [...counts.keys()].filter((c) => !keep.includes(c));
    let kept = rows.filter((r) => keep.includes(r[2]));
    const total = kept.length;
    if (kept.length > max) {               // same share of each class, in a fixed pseudo-random order
      const u = lcg(kept.length * 31 + 7), out = [];
      for (const c of order) {
        const of = kept.filter((r) => r[2] === c).map((r) => [u(), r]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
        out.push(...of.slice(0, Math.max(4, Math.round((of.length / total) * max))));
      }
      kept = out.slice(0, max);
    }
    const scale = (k) => {
      const v = kept.map((r) => r[k]), lo = Math.min(...v), hi = Math.max(...v);
      return (a) => (hi > lo ? -0.95 + (1.9 * (a - lo)) / (hi - lo) : 0);
    };
    const sx = scale(0), sy = scale(1);
    const points = kept.map((r) => [sx(r[0]), sy(r[1]), r[2] === order[0] ? 1 : -1]);
    return { points, classes: order, other, otherRows: rows.length - total, missing, sampledFrom: total > max ? total : 0,
      counts: order.map((c) => points.filter((p) => p[2] === (c === order[0] ? 1 : -1)).length) };
  }

  return { parse, table, numericColumns, guess, build, MAX_POINTS };
});
