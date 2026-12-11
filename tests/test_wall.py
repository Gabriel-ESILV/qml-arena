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


def test_weighted_phase_matches_the_direct_sum():
    from qarena.wall import iqp_weighted_state, pair_weights, weighted_phase
    n = 6
    x = np.random.default_rng(0).uniform(0, np.pi, n)
    w = pair_weights(n)
    direct = []
    for z in range(2 ** n):
        s = [1 - 2 * ((z >> q) & 1) for q in range(n)]
        direct.append(sum(x[j] * s[j] for j in range(n)) + sum(w[j, k] * x[j] * x[k] * s[j] * s[k] for j in range(n) for k in range(j + 1, n)))
    assert np.abs(weighted_phase(x, w) - np.array(direct)).max() < 1e-12
    assert np.abs(iqp_weighted_state(x, np.ones((n, n))) - iqp_state(x)).max() < 1e-12     # all weights 1 = the site's embedding


def test_independent_weights_reach_random_level():
    r = measure(10, 60)
    assert abs(r["weighted_mean"] * 2 ** 10 - 1) < 0.3 and r["fidelity_mean"] > 3 * r["weighted_mean"]


def test_shots_needed_gives_signal_equal_to_noise():
    """At S* shots per entry the measured kernel correlates 1/√2 with the exact one, at 10 S* √(10/11)."""
    from qarena.wall import shots_check, shots_needed
    assert abs(shots_needed(0.5, 0.01) - (0.5 - 0.01 - 0.25) / 0.01) < 1e-12
    r = shots_check(8, 120)
    assert abs(r["corr_x1"] - 0.707) < 0.05 and abs(r["corr_x10"] - 0.953) < 0.03
