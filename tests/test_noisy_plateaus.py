"""The batched density-matrix simulator of qarena.noisy_plateaus must match PennyLane default.mixed."""
import numpy as np
import pennylane as qml

from qarena.noisy_plateaus import expval_z0, gradient_samples


def _reference(theta, n, p):
    dev = qml.device("default.mixed", wires=n)

    @qml.qnode(dev)
    def circ(t):
        for l in range(t.shape[0]):
            for q in range(n):
                qml.RY(t[l, q, 0], wires=q)
                qml.RZ(t[l, q, 1], wires=q)
            for q in range(n - 1):
                qml.CZ(wires=[q, q + 1])
            for q in range(n):
                qml.DepolarizingChannel(p, wires=q)
        return qml.expval(qml.PauliZ(0))
    return np.array([circ(t) for t in theta])


def test_matches_pennylane_default_mixed():
    rng = np.random.default_rng(0)
    for n, L, p in [(3, 3, 0.0), (3, 4, 0.05), (4, 2, 0.02)]:
        theta = rng.uniform(0, 2 * np.pi, (5, L, n, 2))
        np.testing.assert_allclose(expval_z0(theta, n, p), _reference(theta, n, p), atol=1e-10)


def test_noise_shrinks_gradients():
    clean = np.var(gradient_samples(3, 12, 0.0, samples=200))
    noisy = np.var(gradient_samples(3, 12, 0.05, samples=200))
    assert noisy < clean / 5
