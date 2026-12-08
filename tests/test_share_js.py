"""share.js: drawn points survive the trip through a link, and a corrupted link is ignored."""
import json
import os
import shutil
import subprocess

import pytest

SHARE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs", "share.js"))
NODE = shutil.which("node")

SCRIPT = """
global.window = {}; global.location = { search: "" };
global.document = { documentElement: { lang: "en" }, getElementById: () => null };
require(process.argv[1]);
const S = window.QAShare;
let a = 12345; const r = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648; };
const pts = []; for (let i = 0; i < 260; i++) pts.push([r() * 1.96 - 0.98, r() * 1.96 - 0.98, r() < 0.5 ? 1 : -1]);
const s = S.encodePts(pts), back = S.decodePts(s);
console.log(JSON.stringify({ len: s.length, n: back.length,
  err: Math.max(...pts.map((p, i) => Math.max(Math.abs(p[0] - back[i][0]), Math.abs(p[1] - back[i][1])))),
  cls: pts.every((p, i) => p[2] === back[i][2]), bad: S.decodePts("<>!").length, tooMany: S.decodePts(s + s).length,
  urlSafe: /^[A-Za-z0-9_-]*$/.test(s) }));
"""


@pytest.mark.skipif(NODE is None, reason="Node.js not installed")
def test_points_round_trip():
    out = json.loads(subprocess.run([NODE, "-e", SCRIPT, SHARE], capture_output=True, text=True, check=True).stdout)
    assert out["n"] == 260 and out["len"] == 780 and out["urlSafe"]
    assert out["cls"] and out["err"] <= 2 / 127 / 2 + 1e-9      # half a quantisation step
    assert out["bad"] == 0 and out["tooMany"] == 260               # garbage is dropped, the count is capped
