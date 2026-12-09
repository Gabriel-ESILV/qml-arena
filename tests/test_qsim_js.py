"""Le simulateur JavaScript du site (docs/qsim.js) doit être exact : comparaison avec PennyLane."""
import json
import os
import shutil
import subprocess

import numpy as np
import pennylane as qml
import pytest
from pennylane import numpy as pnp

QSIM = os.path.join(os.path.dirname(__file__), "..", "docs", "qsim.js")
NODE = shutil.which("node")

SCRIPT = """
const Q = require(process.argv[1]); const L = 3; let st = 11;
const r = () => ((st = (st * 1664525 + 1013904223) >>> 0) / 4294967296) * 4 - 2;
const P = Array.from({length: L * 8}, r), x = [0.7, -1.3];
const grads = []; for (let g = 0; g < L * 6; g++) grads.push(0.5 * (Q.circuit(P, L, x, g, Math.PI / 2) - Q.circuit(P, L, x, g, -Math.PI / 2)));
const tr = []; const E = Q.circuit(P, L, x, -1, 0, tr);
const d = Q.dataset("moons"); const m = new Q.Model(3, 7); let res; for (let i = 0; i < 150; i++) res = m.step(d.X, d.Y);
console.log(JSON.stringify({P, x, E, grads, bloch: tr[tr.length - 1], acc: res.acc}));
"""


@pytest.mark.skipif(NODE is None, reason="Node.js absent")
def test_js_simulator_matches_pennylane():
    out = json.loads(subprocess.run([NODE, "-e", SCRIPT, os.path.abspath(QSIM)], capture_output=True, text=True, check=True).stdout)
    L, x, P = 3, out["x"], out["P"]
    th = []
    for l in range(L):
        for q in range(2):
            o = (l * 2 + q) * 4
            th += [P[o] * x[q] + P[o + 1], P[o + 2], P[o + 3]]
    dev = qml.device("default.qubit", wires=2)

    def body(t):
        g = 0
        for _ in range(L):
            for q in range(2):
                qml.RY(t[g], wires=q); qml.RZ(t[g + 1], wires=q); qml.RY(t[g + 2], wires=q); g += 3
            qml.CNOT(wires=[0, 1])

    @qml.qnode(dev)
    def f(t):
        body(t); return qml.expval(qml.PauliZ(0))

    @qml.qnode(dev)
    def rho(t):
        body(t); return qml.density_matrix(wires=[0])

    t = pnp.array(th, requires_grad=True)
    assert abs(out["E"] - float(f(t))) < 1e-10
    assert np.max(np.abs(np.array(out["grads"]) - np.array(qml.grad(f)(t)))) < 1e-10
    r = rho(t)
    assert np.allclose(out["bloch"], [2 * r[0, 1].real, -2 * r[0, 1].imag, (r[0, 0] - r[1, 1]).real], atol=1e-10)
    assert out["acc"] > 0.95          # l'entraînement en direct converge


@pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")
def test_step_spread_over_frames_is_the_same_step():
    """live.js spreads a training step over several frames (stepChunk): same parameters as step()."""
    js = """
    const Q = require(process.argv[1]); const d = Q.dataset("moons");
    const a = new Q.Model(3, 7), b = new Q.Model(3, 7); let calls = 0;
    for (let e = 0; e < 5; e++) { a.step(d.X, d.Y, 0, Infinity, 0.018); while (!b.stepChunk(d.X, d.Y, 0, Infinity, 0.018, 0.05)) calls++; }
    let m = Math.abs(a.bias - b.bias); for (let i = 0; i < a.P.length; i++) m = Math.max(m, Math.abs(a.P[i] - b.P[i]));
    console.log(JSON.stringify({ m, calls }));"""
    out = json.loads(subprocess.run(["node", "-e", js, os.path.abspath(QSIM)], capture_output=True, text=True, check=True).stdout)
    assert out["m"] == 0.0 and out["calls"] > 5
