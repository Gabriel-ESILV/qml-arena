"""QML-Bench: an open, reproducible leaderboard for quantum vs classical machine learning.

Anyone can submit a model with a pull request. A submission is a folder
``submissions/<slug>/submission.py`` that defines:

    META = {"name": "...", "author": "...", "family": "quantum" | "classical" | "hybrid",
            "description": "...", "url": "optional link"}
    def make_model(n_features: int):   # a fresh, unfitted estimator with fit(X, y) and predict(X)
        ...
    def n_params(model) -> int | None:  # optional: trainable parameters after fit

Protocol v1.1 (frozen; changing it bumps the version and re-evaluates everything):
  - the five datasets of qarena.datasets, features scaled to [0, π], one feature per qubit;
  - stratified 5-fold cross-validation repeated 5 times: repeat r uses shuffle=True, random_state=r,
    so repeat 0 is exactly the v1.0 split and every model sees the same 25 folds;
  - a fresh model from make_model() for every fold; the test fold is never seen during fit;
  - score = mean test accuracy over the 25 folds; overall = mean over the five datasets;
  - at most FOLD_TIMEOUT seconds of training per fold (enforced in CI by the job timeout);
  - results.json stores the SHA-256 of submission.py: results are only valid for that exact code.

Usage:
  python -m qarena.bench evaluate submissions/<slug> [--quick]
  python -m qarena.bench leaderboard          # -> docs/data/leaderboard.json + LEADERBOARD.md
  python -m qarena.bench stale                # submissions whose results are missing or out of date
"""
import argparse
import hashlib
import importlib.util
import json
import os
import platform
import sys
import time

import numpy as np
from sklearn.model_selection import StratifiedKFold

from .shots import SHOTS

from .datasets import DATASETS

PROTOCOL = "1.1"
# Leaderboard release. Minor versions add baselines or datasets-free features without changing the protocol,
# so every score stays comparable; a protocol change bumps PROTOCOL and re-evaluates everything.
VERSION = "1.3"
CHANGELOG = [
    ("1.3", "2026-12-11", "Shots track: quantum models are also scored with every quantity a processor would measure (kernel entries, Pauli expectations, the output ⟨Z⟩) estimated from 1,024 shots instead of computed exactly. Same folds, same fitted models; classical models measure nothing, so their score is unchanged."),
    ("1.2", "2026-12-10", "Protocol v1.1: the 5-fold cross-validation is repeated 5 times with different shuffles (25 folds per dataset, repeat 0 = the v1.0 folds), so differences of one or two points can be told apart from the luck of one split."),
    ("1.1", "2026-12-07", "Three new baselines: projected quantum kernels on 1-qubit and on 1- and 2-qubit reduced states (Huang et al. 2021), and a tuned RBF SVM with the same tuning budget, so tuned quantum and tuned classical kernels are compared fairly."),
    ("1.0", "2026-12-02", "Six baselines: quantum kernel (IQP), VQC, data re-uploading, RBF SVM, matched MLP, logistic regression."),
]
FOLDS = 5
REPEATS = 5
SEED = 0
FOLD_TIMEOUT = 600
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SUBMISSIONS = os.path.join(ROOT, "submissions")
FAMILIES = ("quantum", "classical", "hybrid")


def _sha(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def load(folder):
    path = os.path.join(folder, "submission.py")
    spec = importlib.util.spec_from_file_location(f"submission_{os.path.basename(folder)}", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    meta = getattr(mod, "META", None)
    if not isinstance(meta, dict) or not {"name", "author", "family"} <= set(meta):
        raise ValueError(f"{path}: META must be a dict with at least name, author, family")
    if meta["family"] not in FAMILIES:
        raise ValueError(f"{path}: family must be one of {FAMILIES}")
    if not callable(getattr(mod, "make_model", None)):
        raise ValueError(f"{path}: make_model(n_features) is missing")
    return mod, meta, path


def splits(y, quick=False):
    """The protocol's folds: REPEATS shuffles of a stratified 5-fold split (repeat 0 = protocol v1.0)."""
    for r in range(1 if quick else REPEATS):
        yield from StratifiedKFold(3 if quick else FOLDS, shuffle=True, random_state=SEED + r).split(np.zeros(len(y)), y)


def evaluate(folder, quick=False, datasets=None):
    """Run the protocol on one submission and write results.json next to it."""
    mod, meta, path = load(folder)
    out = {"slug": os.path.basename(os.path.normpath(folder)), "meta": meta, "protocol": PROTOCOL,
           "sha256": _sha(path), "quick": bool(quick), "python": platform.python_version(),
           "evaluated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "datasets": {}}
    for name in datasets or DATASETS:
        X, y = DATASETS[name]()
        if quick:
            X, y = X[:60], y[:60]
        accs, saccs, times, params = [], [], [], None
        for j, (tr, te) in enumerate(splits(y, quick)):
            model = mod.make_model(X.shape[1])
            t0 = time.perf_counter()
            model.fit(X[tr], y[tr])
            dt = time.perf_counter() - t0
            if dt > FOLD_TIMEOUT:
                raise TimeoutError(f"{name}: one fold took {dt:.0f}s (limit {FOLD_TIMEOUT}s)")
            times.append(dt)
            accs.append(float((np.asarray(model.predict(X[te])) == y[te]).mean()))
            if hasattr(model, "predict_shots"):     # shots track: same fitted model, measured like on a processor
                rng = np.random.default_rng([SEED, list(DATASETS).index(name), j])
                saccs.append(float((np.asarray(model.predict_shots(X[te], SHOTS, rng)) == y[te]).mean()))
            if hasattr(mod, "n_params"):
                params = mod.n_params(model)
        out["datasets"][name] = {"accuracy": round(float(np.mean(accs)), 4), "std": round(float(np.std(accs)), 4),
                                 "fit_seconds": round(float(np.mean(times)), 3), "params": params,
                                 "qubits": int(X.shape[1]), "n": int(len(y)), "repeats": 1 if quick else REPEATS,
                                 "folds": [round(a, 4) for a in accs],
                                 "repeat_std": round(float(np.std(np.mean(np.reshape(accs, (-1, 3 if quick else FOLDS)), axis=1))), 4)}
        if saccs:
            out.setdefault("shots", {"shots": SHOTS, "datasets": {}})["datasets"][name] = {
                "accuracy": round(float(np.mean(saccs)), 4), "std": round(float(np.std(saccs)), 4), "folds": [round(a, 4) for a in saccs]}
        print(f"{out['slug']:<22} {name:<16} {np.mean(accs):.3f} ± {np.std(accs):.3f}  ({np.mean(times):.2f}s/fold)"
              + (f"   {SHOTS} shots: {np.mean(saccs):.3f}" if saccs else ""), flush=True)
    scores = [d["accuracy"] for d in out["datasets"].values()]
    out["overall"] = round(float(np.mean(scores)), 4)
    if "shots" in out:
        out["shots"]["overall"] = round(float(np.mean([d["accuracy"] for d in out["shots"]["datasets"].values()])), 4)
    with open(os.path.join(folder, "results.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
    return out


def submissions():
    if not os.path.isdir(SUBMISSIONS):
        return []
    return sorted(os.path.join(SUBMISSIONS, d) for d in os.listdir(SUBMISSIONS)
                  if not d.startswith(("_", ".")) and os.path.isfile(os.path.join(SUBMISSIONS, d, "submission.py")))


def is_stale(folder):
    res = os.path.join(folder, "results.json")
    if not os.path.isfile(res):
        return True
    r = json.load(open(res, encoding="utf-8"))
    return r.get("protocol") != PROTOCOL or r.get("quick") or r.get("sha256") != _sha(os.path.join(folder, "submission.py"))


def leaderboard(out_json=os.path.join(ROOT, "docs", "data", "leaderboard.json"), out_md=os.path.join(ROOT, "LEADERBOARD.md")):
    """Aggregate every valid results.json. Stale results are listed separately, never ranked."""
    entries, stale = [], []
    for folder in submissions():
        if is_stale(folder):
            stale.append(os.path.basename(folder)); continue
        r = json.load(open(os.path.join(folder, "results.json"), encoding="utf-8"))
        entries.append({k: r[k] for k in ("slug", "meta", "overall", "datasets", "evaluated_at", "sha256", "shots") if k in r})
    entries.sort(key=lambda e: -e["overall"])
    names = list(DATASETS)
    best = {}
    for ds in names:
        for fam in FAMILIES:
            sc = [e["datasets"][ds]["accuracy"] for e in entries if e["meta"]["family"] == fam and ds in e["datasets"]]
            if sc:
                best.setdefault(ds, {})[fam] = max(sc)
    data = {"version": VERSION, "changelog": [{"version": v, "date": d, "note": n} for v, d, n in CHANGELOG], "protocol": PROTOCOL, "folds": FOLDS, "repeats": REPEATS, "shots": SHOTS, "datasets": names, "generated_at": time.strftime("%Y-%m-%d"),
            "entries": entries, "best": best, "stale": stale}
    os.makedirs(os.path.dirname(out_json), exist_ok=True)
    json.dump(data, open(out_json, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    lines = [f"# QML-Bench v{VERSION} leaderboard (protocol v{PROTOCOL})", "",
             "Stratified 5-fold cross-validation repeated 5 times (25 folds), same folds for every model. Mean test accuracy. "
             "Submit your own model: see [submissions/README.md](submissions/README.md).", "",
             "| # | Model | Family | Author | " + " | ".join(names) + " | Overall |",
             "|---|---|---|---|" + "---|" * len(names) + "---|"]
    for i, e in enumerate(entries, 1):
        cells = [f"{e['datasets'][d]['accuracy']:.3f}" if d in e["datasets"] else "—" for d in names]
        lines.append(f"| {i} | {e['meta']['name']} | {e['meta']['family']} | {e['meta']['author']} | " + " | ".join(cells) + f" | **{e['overall']:.3f}** |")
    if stale:
        lines += ["", f"Waiting for evaluation: {', '.join(stale)}"]
    lines += ["", "## Versions", ""] + [f"- **v{v}** ({d}): {n}" for v, d, n in CHANGELOG]
    open(out_md, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"-> {out_json}\n-> {out_md}  ({len(entries)} ranked, {len(stale)} waiting)")
    return data


def main(argv=None):
    ap = argparse.ArgumentParser(prog="qarena.bench", description="QML-Bench: open quantum vs classical leaderboard")
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("evaluate"); e.add_argument("folders", nargs="+"); e.add_argument("--quick", action="store_true")
    sub.add_parser("leaderboard")
    sub.add_parser("stale")
    sub.add_parser("check", help="import every submission and validate META (fast, no training)")
    a = ap.parse_args(argv)
    if a.cmd == "evaluate":
        for f in a.folders:
            evaluate(f, quick=a.quick)
    elif a.cmd == "leaderboard":
        leaderboard()
    elif a.cmd == "stale":
        print("\n".join(os.path.relpath(f, ROOT) for f in submissions() if is_stale(f)))
    else:
        for f in submissions():
            _, meta, _ = load(f); print(f"ok  {os.path.basename(f):<22} {meta['family']:<9} {meta['name']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
