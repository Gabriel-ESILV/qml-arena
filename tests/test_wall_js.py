"""The live wall in the browser (docs/wall-core.js) must reproduce qarena.wall exactly: the site's IQP state, the
state with its own weight on each pair, the kernel and its mean; and the site state must equal locality-core.js."""
import json
import os
import shutil
import subprocess

import numpy as np
import pytest

from qarena.wall import iqp_state, iqp_weighted_state

DOCS = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs"))
NODE = shutil.which("node")

SCRIPT = """
const W = require(process.argv[1]), L = require(process.argv[2]); const out = [];
for (const n of [2, 3, 6, 9]) {
  const r = L.rng(50 + n), X = [];
  for (let i = 0; i < 5; i++) { const x = []; for (let j = 0; j < n; j++) x.push(Math.PI * r()); X.push(x); }
  const w = W.pairWeights(n, r);
  const S = X.map((x) => W.siteState(x)), SW = X.map((x) => W.weightedState(x, w));
  const ref = X.map((x) => L.iqp(x));
  out.push({ n, X, w, re: S.map((s) => Array.from(s.re)), im: S.map((s) => Array.from(s.im)),
             wre: SW.map((s) => Array.from(s.re)), wim: SW.map((s) => Array.from(s.im)),
             lre: ref.map((s) => Array.from(s.re)), lim: ref.map((s) => Array.from(s.im)),
             K: Array.from(W.gram(SW)), mean: W.offStats(W.gram(S), 5).mean });
}
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(NODE is None, reason="node not installed")
def test_wall_core_matches_python():
    out = json.loads(subprocess.run([NODE, "-e", SCRIPT, os.path.join(DOCS, "wall-core.js"), os.path.join(DOCS, "locality-core.js")],
                                    capture_output=True, text=True, check=True).stdout)
    for d in out:
        n, w = d["n"], np.array(d["w"])
        assert np.allclose(w, w.T) and (w >= 0).all() and (w <= 2).all()
        S = np.array([iqp_state(x) for x in d["X"]])
        SW = np.array([iqp_weighted_state(x, w) for x in d["X"]])
        assert np.allclose(np.array(d["re"]) + 1j * np.array(d["im"]), S, atol=1e-10), n
        assert np.allclose(np.array(d["lre"]) + 1j * np.array(d["lim"]), S, atol=1e-10), n
        assert np.allclose(np.array(d["wre"]) + 1j * np.array(d["wim"]), SW, atol=1e-10), n
        K = np.abs(SW.conj() @ SW.T) ** 2
        assert np.allclose(np.array(d["K"]).reshape(5, 5), K, atol=1e-10)
        KS = np.abs(S.conj() @ S.T) ** 2
        assert abs(d["mean"] - KS[np.triu_indices(5, 1)].mean()) < 1e-12
