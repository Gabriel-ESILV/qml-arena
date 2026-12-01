"""The n-qubit landscape simulator (docs/qsimn.js) must match PennyLane and qarena.plateaus exactly."""
import json
import os
import shutil
import subprocess

import numpy as np
import pytest

from qarena.plateaus import make_circuit, _cost

QSIMN = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs", "qsimn.js"))
NODE = shutil.which("node")

SCRIPT = """
const Q = require(process.argv[1]); const out = [];
for (const [n, L, cost, init] of [[3, 3, "global", "uniform"], [5, 4, "global", "small"], [4, 4, "local", "uniform"], [6, 2, "local", "uniform"]]) {
  const r = Q.rng(42 + n), th = Q.params(n, L, init, r), f = Q.reduce(n, L, th, cost);
  const pts = [[0.3, 1.1], [2.5, -0.7], [4.0, 5.9]], red = [], full = [];
  for (const [a, b] of pts) {
    red.push(f(a, b));
    const t = Float64Array.from(th); t[Q.idx(n, 0, 0, 0)] = a; t[Q.idx(n, 0, 1, 0)] = b;
    full.push(Q.costOf(Q.run(n, L, t), cost));
  }
  out.push({n, L, cost, th: Array.from(th), pts, red, full, grad: Q.gradient(f, pts[0][0], pts[0][1])});
}
console.log(JSON.stringify(out));
"""


@pytest.mark.skipif(NODE is None, reason="Node.js not installed")
def test_landscape_simulator_matches_pennylane():
    res = json.loads(subprocess.run([NODE, "-e", SCRIPT, QSIMN], capture_output=True, text=True, check=True).stdout)
    for case in res:
        n, L, cost = case["n"], case["L"], case["cost"]
        th = np.array(case["th"]).reshape(L, n, 2)
        circ = make_circuit(n, L, cost)
        batch = []
        for a, b in case["pts"]:
            t = th.copy(); t[0, 0, 0] = a; t[0, 1, 0] = b
            batch.append(t)
        ref = _cost(circ, np.array(batch), cost)
        np.testing.assert_allclose(case["full"], ref, atol=1e-10)
        np.testing.assert_allclose(case["red"], ref, atol=1e-10)
        a, b = case["pts"][0]
        plus, minus = th.copy(), th.copy()
        plus[0, 0, 0], plus[0, 1, 0] = a + np.pi / 2, b
        minus[0, 0, 0], minus[0, 1, 0] = a - np.pi / 2, b
        g = 0.5 * (_cost(circ, plus[None], cost) - _cost(circ, minus[None], cost))[0]
        assert abs(case["grad"] - g) < 1e-10
