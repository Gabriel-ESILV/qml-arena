"""Tests des modules de recherche : barren plateaus et atténuation d'erreurs."""
import numpy as np
import pennylane as qml
from pennylane import numpy as pnp
from sklearn.model_selection import train_test_split

from qarena.datasets import DATASETS
from qarena.mitigation import extrapolate, zne_signal
from qarena.models import VQC
from qarena.plateaus import CONFIGS, fit_decay, gradient_samples, make_circuit


def test_parameter_shift_matches_autodiff():
    """Le gradient par décalage de paramètre doit être EXACT (pas une approximation)."""
    n, L = 3, 3
    rng = np.random.default_rng(1)
    theta = rng.uniform(0, 2 * np.pi, (1, L, n, 2))
    dev = qml.device("default.qubit", wires=n)

    @qml.qnode(dev)
    def f(t):
        for l in range(L):
            for q in range(n):
                qml.RY(t[l, q, 0], wires=q); qml.RZ(t[l, q, 1], wires=q)
            for q in range(n - 1):
                qml.CZ(wires=[q, q + 1])
        return qml.expval(qml.PauliZ(0))

    auto = qml.grad(f)(pnp.array(theta[0], requires_grad=True))[0, 0, 0]
    circ = make_circuit(n, L, "local")
    plus, minus = theta.copy(), theta.copy()
    plus[:, 0, 0, 0] += np.pi / 2; minus[:, 0, 0, 0] -= np.pi / 2
    shift = 0.5 * (np.asarray(circ(plus)) - np.asarray(circ(minus)))[0]
    assert np.isclose(auto, shift, atol=1e-8)


def test_fit_decay_recovers_known_rate():
    ns = np.arange(2, 12, 2)
    assert np.isclose(fit_decay(ns, 0.5 * 2.0 ** (-ns)), 2.0, rtol=1e-6)


def test_global_cost_decays_faster_than_shallow_local():
    g = CONFIGS["Global · profond · init aléatoire"]
    l = CONFIGS["Local · peu profond (L=2) · init aléatoire"]
    vg = [np.var(gradient_samples(n, g, 60)) for n in (2, 6)]
    vl = [np.var(gradient_samples(n, l, 60)) for n in (2, 6)]
    assert vg[1] < vg[0] / 5          # chute forte avec un coût global
    assert vl[1] > vl[0] / 5          # pas d'effondrement avec un coût local peu profond


def test_richardson_is_exact_on_quadratic():
    s = np.array([1.0, 2.0, 3.0])
    vals = (0.8 - 0.3 * s + 0.05 * s ** 2)[:, None]
    assert np.isclose(extrapolate(s, vals, "richardson")[0], 0.8)


def test_exponential_extrapolation_on_exponential_decay():
    s = np.array([1.0, 2.0, 3.0])
    vals = (0.6 * np.exp(-0.4 * s))[:, None]
    assert np.isclose(extrapolate(s, vals, "exponential")[0], 0.6, rtol=1e-6)


def test_zne_reduces_error_without_shot_noise():
    X, y = DATASETS["circles"](n=100)
    Xtr, Xte, ytr, _ = train_test_split(X, y, test_size=0.3, stratify=y, random_state=0)
    m = VQC(n_layers=2, steps=30).fit(Xtr, ytr)
    ideal = m.decision_function(Xte, noise=0.0) - m.bias_
    raw = m.decision_function(Xte, noise=0.05) - m.bias_
    zne = zne_signal(m, Xte, 0.05, shots=None, method="richardson")
    assert np.abs(zne - ideal).mean() < 0.5 * np.abs(raw - ideal).mean()
