"""QML-Bench: submission loading, evaluation, staleness and leaderboard."""
import json
import os

import pytest

from qarena import bench

GOOD = '''
from sklearn.linear_model import LogisticRegression
META = {"name": "Toy", "author": "test", "family": "classical"}
def make_model(n_features):
    return LogisticRegression(max_iter=500)
'''


def _make(tmp_path, slug, body):
    d = tmp_path / slug
    d.mkdir()
    (d / "submission.py").write_text(body)
    return str(d)


def test_evaluate_writes_results_and_hash(tmp_path):
    d = _make(tmp_path, "toy", GOOD)
    r = bench.evaluate(d, quick=True, datasets=["moons", "circles"])
    saved = json.load(open(os.path.join(d, "results.json")))
    assert saved["sha256"] == r["sha256"] and saved["protocol"] == bench.PROTOCOL
    assert 0 <= saved["datasets"]["moons"]["accuracy"] <= 1 and "overall" in saved


def test_bad_meta_is_rejected(tmp_path):
    d = _make(tmp_path, "bad", GOOD.replace('"classical"', '"magic"'))
    with pytest.raises(ValueError):
        bench.load(d)


def test_changed_code_makes_results_stale(tmp_path, monkeypatch):
    monkeypatch.setattr(bench, "SUBMISSIONS", str(tmp_path))
    d = _make(tmp_path, "toy", GOOD)
    bench.evaluate(d, quick=True, datasets=["moons"])
    assert bench.is_stale(d)                          # quick runs never count
    r = json.load(open(os.path.join(d, "results.json"))); r["quick"] = False
    json.dump(r, open(os.path.join(d, "results.json"), "w"))
    assert not bench.is_stale(d)
    open(os.path.join(d, "submission.py"), "a").write("\n# edit\n")
    assert bench.is_stale(d)


def test_leaderboard_ranks_valid_entries_only(tmp_path, monkeypatch):
    monkeypatch.setattr(bench, "SUBMISSIONS", str(tmp_path))
    for slug, acc in (("a", 0.7), ("b", 0.9)):
        d = _make(tmp_path, slug, GOOD)
        json.dump({"slug": slug, "meta": {"name": slug, "author": "t", "family": "classical"}, "protocol": bench.PROTOCOL,
                   "sha256": bench._sha(os.path.join(d, "submission.py")), "quick": False, "overall": acc,
                   "datasets": {"moons": {"accuracy": acc}}, "evaluated_at": "x"}, open(os.path.join(d, "results.json"), "w"))
    _make(tmp_path, "c", GOOD)                        # no results yet
    data = bench.leaderboard(str(tmp_path / "lb.json"), str(tmp_path / "LB.md"))
    assert [e["slug"] for e in data["entries"]] == ["b", "a"] and data["stale"] == ["c"]


def test_repository_submissions_are_valid():
    assert len(bench.submissions()) >= 6
    for f in bench.submissions():
        bench.load(f)


def test_published_folds_match_the_means():
    """Per-dataset pages plot the 5 folds: they must be the ones the mean and std were computed from."""
    import json, os
    import numpy as np
    data = json.load(open(os.path.join(os.path.dirname(__file__), "..", "docs", "data", "leaderboard.json"), encoding="utf-8"))
    for e in data["entries"]:
        for name, r in e["datasets"].items():
            assert len(r["folds"]) == data["folds"] * data["repeats"], (e["slug"], name)
            reps = np.reshape(r["folds"], (data["repeats"], data["folds"]))
            assert abs(np.std(reps.mean(axis=1)) - r["repeat_std"]) < 1e-3, (e["slug"], name)
            assert abs(np.mean(r["folds"]) - r["accuracy"]) < 1e-3, (e["slug"], name)
            assert abs(np.std(r["folds"]) - r["std"]) < 1e-3, (e["slug"], name)
            assert r["n"] > 0


def test_first_repeat_is_the_v1_0_split():
    """Protocol v1.1 repeats the split 5 times; repeat 0 must stay the v1.0 folds so old scores remain comparable."""
    import numpy as np
    from sklearn.model_selection import StratifiedKFold
    from qarena.bench import splits, FOLDS, REPEATS
    from qarena.datasets import moons
    X, y = moons()
    new = [te for _, te in splits(y)]
    old = [te for _, te in StratifiedKFold(FOLDS, shuffle=True, random_state=0).split(X, y)]
    assert len(new) == FOLDS * REPEATS
    assert all(np.array_equal(a, b) for a, b in zip(new[:FOLDS], old))
    for r in range(REPEATS):   # each repeat is a full partition of the data
        assert sorted(np.concatenate(new[r * FOLDS:(r + 1) * FOLDS]).tolist()) == list(range(len(y)))
