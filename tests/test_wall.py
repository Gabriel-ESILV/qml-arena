"""The wall to 24 qubits: the fast state builder must match the site's implementation exactly."""
import numpy as np

from qarena.kernel_study import iqp_states, rdm_features
from qarena.wall import bloch, iqp_state, measure


def test_same_states_and_bloch_vectors_as_the_site():
    X = np.random.default_rng(3).uniform(0, np.pi, (5, 7))
    ref = iqp_states(X)
    S = np.array([iqp_state(x) for x in X])
    assert np.abs(S - ref).max() < 1e-12
    assert np.abs(np.array([bloch(s, 7) for s in S]) - rdm_features(ref, 7, 1)).max() < 1e-12


def test_measure_small_and_random_phase_control():
    r = measure(8, 40)
    assert 0 < r["fidelity_var"] < r["fidelity_mean"] < 1 and r["pairs"] == 780
    assert abs(r["random_phase_mean"] * 2 ** 8 - 1) < 0.25       # random phases: mean fidelity ≈ 1/2^n
    assert r["fidelity_mean"] > r["random_phase_mean"]             # the IQP data phases concentrate less
