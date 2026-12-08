"""The hardware twin of Figure 9 must run exactly the circuits and angles of qarena.noisy_plateaus."""
import numpy as np
import pytest

qiskit = pytest.importorskip("qiskit")
from qiskit.quantum_info import Statevector

from qarena import hardware_plateaus as hp
from qarena.noisy_plateaus import expval_z0, gradient_samples


def test_same_angles_as_the_simulation():
    for L in (1, 4):
        plus, minus = hp.shifted(hp.angles(4, L, 30))
        g = 0.5 * (expval_z0(plus, 4, 0.0) - expval_z0(minus, 4, 0.0))
        np.testing.assert_allclose(g, gradient_samples(4, L, 0.0, 30), atol=1e-12)


def test_qiskit_circuit_matches_the_simulation():
    for L in (1, 3):
        th = hp.angles(4, L, 5)
        qc = hp.circuit(4, L)
        for t in th:
            sv = Statevector(qc.assign_parameters(t.reshape(-1)))
            z = float(np.real(sv.expectation_value(hp.observable(4))))
            assert abs(z - expval_z0(t[None], 4, 0.0)[0]) < 1e-10


def test_pipeline_noiseless_recovers_exact_gradients():
    """Exact estimator: measured gradients equal the exact ones, so the correlation is 1."""
    from qiskit.primitives import StatevectorEstimator
    items = hp.plan(depths=(1, 4), samples=12)
    res = StatevectorEstimator().run([(qc, hp.observable(4), v) for _, qc, v in items]).result()
    rows = hp.analyse(items, [r.data.evs for r in res], shots=10**9)
    for r in rows:
        assert r["corr_with_exact"] > 0.999999 and abs(r["var_corrected"] - r["var_noiseless_same_angles"]) < 1e-9


def test_effective_noise_recovers_a_known_p():
    """Feed the exact noisy-model variances back in: the fit must find the p that produced them."""
    items = hp.plan(depths=(1, 4, 10, 20), samples=20)
    rows = []
    for L, _, vals in items:
        S = len(vals) // 2
        th = vals[:S].reshape(S, L, 4, 2); minus = th.copy(); minus[:, 0, 0, 0] -= np.pi
        rows.append({"depth": L, "var_corrected": float(np.var(0.5 * (expval_z0(th, 4, 0.012) - expval_z0(minus, 4, 0.012))))})
    assert hp.effective_noise(items, rows) == 0.012
