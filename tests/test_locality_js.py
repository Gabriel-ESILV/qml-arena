"""The live locality demo (docs/locality-core.js) must reproduce qarena.kernel_study and PennyLane exactly:
IQP states, fidelity kernel, 1- and 2-qubit RDM features, and the three teachers (1 qubit, 2 qubits, whole register)."""
import json
import os
import shutil
import subprocess

import numpy as np
import pennylane as qml
import pytest

from qarena.kernel_study import fidelity_kernel, iqp_states, rdm_features

CORE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs", "locality-core.js"))
NODE = shutil.which("node")

SCRIPT = """
const L = require(process.argv[1]); const out = [];
for (const n of [3, 5]) {
  const r = L.rng(100 + n), X = [];
  for (let i = 0; i < 4; i++) { const x = []; for (let j = 0; j < n; j++) x.push(Math.PI * r()); X.push(x); }
  const S = X.map((x) => L.iqp(x));
  const d = { n, X, re: S.map((s) => Array.from(s.re)), im: S.map((s) => Array.from(s.im)),
              K: Array.from(L.fidelityGram(S)), F2: S.map((s) => L.rdmFeatures(s, 2)), teach: {} };
  const w = []; for (let l = 0; l < 2; l++) { const Lr = []; for (let q = 0; q < n; q++) Lr.push([r.normal(), r.normal(), r.normal()]); w.push(Lr); }
  d.w = w;
  for (const mode of ["1", "2", "all"]) d.teach[mode] = X.map((x) => L.teacherValue(x, w, mode));
  const ds = L.dataset(n, 30, 5, "2"); d.ds = { m: ds.X.length, pos: ds.y.filter((v) => v > 0).length };
  out.push(d);
}
console.log(JSON.stringify(out));
"""


def _pl_teacher(x, w, mode):
    n = len(x)
    dev = qml.device("default.qubit", wires=n)

    @qml.qnode(dev)
    def f():
        qml.IQPEmbedding(x, wires=range(n), n_repeats=2)
        if mode == "all":
            qml.StronglyEntanglingLayers(w, wires=range(n))
        else:
            for layer in range(2):
                for q in range(n):
                    qml.Rot(*w[layer, q], wires=q)
        return qml.expval(qml.PauliZ(0) if mode == "1" else qml.PauliZ(0) @ qml.PauliZ(1))

    return float(f())


@pytest.mark.skipif(NODE is None, reason="Node.js not installed")
def test_locality_core_matches_python_and_pennylane():
    res = json.loads(subprocess.run([NODE, "-e", SCRIPT, CORE], capture_output=True, text=True, check=True).stdout)
    for d in res:
        n, X = d["n"], np.array(d["X"])
        psi = iqp_states(X)
        assert np.allclose(np.array(d["re"]) + 1j * np.array(d["im"]), psi, atol=1e-12)
        assert np.allclose(np.array(d["K"]).reshape(len(X), len(X)), fidelity_kernel(X, X), atol=1e-12)
        assert np.allclose(np.array(d["F2"]), rdm_features(psi, n, order=2), atol=1e-12)
        w = np.array(d["w"])
        for mode in ("1", "2", "all"):
            ref = [_pl_teacher(x, w, mode) for x in X]
            assert np.allclose(d["teach"][mode], ref, atol=1e-10), mode
        assert d["ds"]["m"] == 30 and d["ds"]["pos"] == 15
