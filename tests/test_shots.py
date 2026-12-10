"""Shots track: finite-measurement estimates must have the right statistics."""
import numpy as np

from qarena.shots import sample_expval, sample_gram, sample_prob


def test_estimates_are_unbiased_with_binomial_spread():
    rng = np.random.default_rng(0)
    p = np.full(20000, 0.3)
    est = sample_prob(p, 1024, rng)
    assert abs(est.mean() - 0.3) < 2e-3
    assert abs(est.std() - np.sqrt(0.3 * 0.7 / 1024)) < 1e-3
    e = sample_expval(np.full(20000, -0.4), 1024, rng)
    assert abs(e.mean() + 0.4) < 3e-3
    assert abs(e.std() - np.sqrt((1 - 0.16) / 1024)) < 1e-3
    assert set(np.unique(sample_prob([0.0, 1.0], 1024, rng))) == {0.0, 1.0}


def test_gram_is_symmetric_with_unit_diagonal_and_converges():
    rng = np.random.default_rng(1)
    A = rng.uniform(0, 1, (30, 30)); K = (A + A.T) / 2; np.fill_diagonal(K, 1.0)
    S = sample_gram(K, 1024, rng)
    assert np.allclose(S, S.T) and np.allclose(np.diag(S), 1.0)
    assert np.abs(sample_gram(K, 10**9, rng) - K).max() < 1e-3


def test_published_shots_track_is_consistent():
    import json, os
    data = json.load(open(os.path.join(os.path.dirname(__file__), "..", "docs", "data", "leaderboard.json"), encoding="utf-8"))
    measured = [e for e in data["entries"] if "shots" in e]
    assert measured and all(e["meta"]["family"] != "classical" for e in measured)
    for e in measured:
        assert set(e["shots"]["datasets"]) == set(e["datasets"])
        for d, r in e["shots"]["datasets"].items():
            assert len(r["folds"]) == len(e["datasets"][d]["folds"])
            assert abs(np.mean(r["folds"]) - r["accuracy"]) < 1e-3
