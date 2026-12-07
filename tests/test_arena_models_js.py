"""The in-browser arena (docs/arena-models.js) must reproduce the Python models:
circuits identical to PennyLane, logistic regression identical to scikit-learn, SVMs close to scikit-learn."""
import json
import os
import shutil
import subprocess

import numpy as np
import pennylane as qml
import pytest
from sklearn.linear_model import LogisticRegression
from sklearn.svm import SVC

from qarena.kernel_study import iqp_states, rdm_features
from qarena.models import QuantumKernelSVM

JS = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs", "arena-models.js"))
NODE = shutil.which("node")

SCRIPT = """
const M = require(process.argv[1]); const r = M.lcg(3);
const X = [], Y = [];
for (let i = 0; i < 80; i++) { const a = Math.PI * r.u(), c = i % 2;
  let x = c ? 1 - Math.cos(a) : Math.cos(a), y = c ? 0.25 - Math.sin(a) : Math.sin(a) - 0.25;
  X.push([(x - 0.5) * 0.95 + (r.u() - 0.5) * 0.2, y * 0.95 + (r.u() - 0.5) * 0.2]); Y.push(c ? 1 : -1); }
const w18 = Array.from({length: 18}, () => r.g()), w24 = Array.from({length: 24}, () => r.g()), a = [0.4, 2.1], b = [1.3, 0.7];
const vqc = M.vqcOut(w18, 3, a), reup = M.reupOut(w24, 3, a), k = M.fidelity(M.iqp(a), M.iqp(b));
const lr = new M.LogReg().fit(X, Y); while (!lr.step());
const fitAll = (m) => { m.fit(X, Y); let g = 0; while (!m.step() && g++ < 5000); return X.map((x) => m.decision(x)); };
const svm = fitAll(new M.SVM("rbf")), qk = fitAll(new M.SVM("quantum")), mlp = fitAll(new M.MLP(0)), pk = fitAll(new M.SVM("projected"));
const pf = [M.pauliFeat(M.iqp(a)), M.pauliFeat(M.iqp(b))];
const v = new M.Variational("reup", 3, 40, 0.1, 0); const reTrain = fitAll(v);
console.log(JSON.stringify({X, Y, w18, w24, a, b, vqc, reup, k, lr: lr.w, svm, qk, mlp, reTrain, pk, pf}));
"""


@pytest.fixture(scope="module")
def out():
    if NODE is None:
        pytest.skip("Node.js not installed")
    return json.loads(subprocess.run([NODE, "-e", SCRIPT, JS], capture_output=True, text=True, check=True).stdout)


def test_circuits_match_pennylane(out):
    dev = qml.device("default.qubit", wires=2)
    a, b = np.array(out["a"]), np.array(out["b"])

    @qml.qnode(dev)
    def vqc(w, x):
        qml.AngleEmbedding(x, wires=[0, 1], rotation="Y")
        for layer in range(3):
            qml.StronglyEntanglingLayers(w[layer:layer + 1], wires=[0, 1])
        return qml.expval(qml.PauliZ(0))

    @qml.qnode(dev)
    def reup(w, x):
        for layer in range(3):
            for q in range(2):
                qml.RY(w[layer, q, 0] * x[q], wires=q)
                qml.Rot(w[layer, q, 1], w[layer, q, 2], w[layer, q, 3], wires=q)
            qml.CNOT(wires=[0, 1]); qml.CNOT(wires=[1, 0])
        return qml.expval(qml.PauliZ(0))

    assert abs(out["vqc"] - vqc(np.array(out["w18"]).reshape(3, 2, 3), a)) < 1e-12
    assert abs(out["reup"] - reup(np.array(out["w24"]).reshape(3, 2, 4), a)) < 1e-12
    qk = QuantumKernelSVM(); qk.n_qubits_ = 2
    assert abs(out["k"] - qk.kernel(a[None], b[None])[0, 0]) < 1e-12


def test_classical_models_match_sklearn(out):
    X, Y = np.array(out["X"]), np.array(out["Y"])
    lr = LogisticRegression(C=1.0, tol=1e-12, max_iter=10000).fit(X, Y)
    np.testing.assert_allclose(out["lr"], [*lr.coef_[0], lr.intercept_[0]], atol=1e-5)
    sk = SVC(C=1.0, gamma="scale").fit(X, Y)
    agree = np.mean(np.sign(out["svm"]) == np.sign(sk.decision_function(X)))
    assert agree >= 0.97
    np.testing.assert_allclose(out["svm"], sk.decision_function(X), atol=0.05)


def test_quantum_kernel_svm_matches_sklearn_precomputed(out):
    X, Y = np.array(out["X"]), np.array(out["Y"])
    A = (X + 1) / 2 * np.pi
    qk = QuantumKernelSVM(); qk.n_qubits_ = 2
    K = qk.kernel(A, A)
    sk = SVC(C=1.0, kernel="precomputed").fit(K, Y)
    assert np.mean(np.sign(out["qk"]) == np.sign(sk.decision_function(K))) >= 0.97


def test_models_learn_moons(out):
    Y = np.array(out["Y"])
    for key in ("svm", "mlp", "reTrain", "pk"):
        assert np.mean(np.sign(out[key]) == Y) > 0.8, key


def test_projected_kernel_matches_python(out):
    """Same 15 features as qarena.kernel_study.rdm_features(order=2) on 2 qubits (up to order), same SVM as sklearn."""
    a, b = np.array(out["a"]), np.array(out["b"])
    ref = rdm_features(iqp_states(np.array([a, b])), 2, order=2)
    for js, py in zip(out["pf"], ref):
        np.testing.assert_allclose(sorted(js), sorted(py), atol=1e-12)
    assert abs(np.sum((np.array(out["pf"][0]) - out["pf"][1]) ** 2) - np.sum((ref[0] - ref[1]) ** 2)) < 1e-12
    X, Y = np.array(out["X"]), np.array(out["Y"])
    F = rdm_features(iqp_states((X + 1) / 2 * np.pi), 2, order=2)
    sk = SVC(C=1.0, gamma="scale").fit(F, Y)
    assert np.mean(np.sign(out["pk"]) == np.sign(sk.decision_function(F))) >= 0.97
    np.testing.assert_allclose(out["pk"], sk.decision_function(F), atol=0.05)
