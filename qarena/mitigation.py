"""Error mitigation by Zero-Noise Extrapolation (ZNE).

Idea (Temme, Bravyi & Gambetta, PRL 2017): the processor's noise cannot be reduced, but it can be
INCREASED on purpose (×1, ×2, ×3…); measure how the result degrades, then extrapolate the curve to
"noise = 0".
  - in simulation: multiply the error probability p by λ;
  - on hardware: "fold" the circuit (U → U U† U), which triples the noise without changing the computation.

The price: measuring at several noise levels (×3 shots here), and the extrapolation AMPLIFIES the
statistical error. So the comparison is made honestly, at an equal shot budget.

Usage : python -m qarena.mitigation   -> results/zne.csv
"""
import argparse
import csv
import os

import numpy as np
from sklearn.model_selection import train_test_split

from .datasets import DATASETS
from .models import ReUploading, VQC

SCALES = (1.0, 2.0, 3.0)


def extrapolate(scales, values, method="richardson"):
    """values: (n_scales, n_points). Returns the estimate at λ = 0."""
    s, v = np.asarray(scales, float), np.asarray(values, float)
    if method == "linear":
        coef = np.polyfit(s, v, 1)
        return coef[-1]
    if method == "richardson":                 # polynomial through the points exactly
        coef = np.polyfit(s, v, len(s) - 1)
        return coef[-1]
    if method == "exponential":                # E(λ) = A·exp(-kλ): the natural model of depolarizing noise
        a = np.abs(v) + 1e-9
        slope, intercept = np.polyfit(s, np.log(a), 1)
        sign = np.sign(v[0])
        return sign * np.exp(intercept) * (slope < 0) + v[0] * (slope >= 0)
    raise ValueError(method)


def zne_signal(model, X, p, shots, method="richardson", scales=SCALES):
    """<Z> signal mitigated by ZNE (without the model's bias).

    The result is clipped to [-1, 1], the physical range of a Pauli expectation value:
    without it, the extrapolation (exponential above all) blows up when the signal is drowned
    in shot noise (values > 100 were observed without the clip).
    """
    vals = np.stack([model.decision_function(X, noise=min(1.0, p * s), shots=shots) - model.bias_ for s in scales])
    return np.clip(extrapolate(scales, vals, method), -1.0, 1.0)


def study(dataset="breast_cancer", levels=(0.02, 0.05, 0.1, 0.2, 0.3), shots=1000, reps=5, out_dir="results"):
    X, y = DATASETS[dataset]()
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.3, stratify=y, random_state=0)
    rows = []
    for Model in (VQC, ReUploading):
        m = Model(n_layers=3, steps=100).fit(Xtr, ytr)
        name = type(m).__name__
        ideal = m.decision_function(Xte, noise=0.0) - m.bias_
        for p in levels:
            for strategy in ("brut (1 000 mesures)", "brut (3 000 mesures)", "ZNE linéaire", "ZNE Richardson", "ZNE exponentielle"):
                accs, errs, sig = [], [], []
                for _ in range(reps):
                    if strategy.startswith("brut"):
                        n = shots * (3 if "3 000" in strategy else 1)
                        z = m.decision_function(Xte, noise=p, shots=n) - m.bias_
                    else:
                        method = {"ZNE linéaire": "linear", "ZNE Richardson": "richardson",
                                  "ZNE exponentielle": "exponential"}[strategy]
                        z = zne_signal(m, Xte, p, shots, method)   # 3 levels × 1,000 = same budget as 3,000
                    accs.append(float(((z + m.bias_ > 0).astype(int) == yte).mean()))
                    errs.append(float(np.mean(np.abs(z - ideal))))
                    sig.append(float(np.mean(np.abs(z)) / np.mean(np.abs(ideal))))
                rows.append({"modele": name, "bruit": p, "strategie": strategy,
                             "precision": round(np.mean(accs), 4), "ecart_type": round(np.std(accs), 4),
                             "erreur_vs_ideal": round(np.mean(errs), 4), "signal_recupere": round(np.mean(sig), 3)})
                print(f"{name:<12} p={p:<5} {strategy:<22} acc={np.mean(accs):.3f} "
                      f"err={np.mean(errs):.3f} signal={np.mean(sig):.2f}")
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "zne.csv")
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader(); w.writerows(rows)
    print(f"-> {path}")
    return rows


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("--reps", type=int, default=5)
    p.add_argument("--out", default="results")
    a = p.parse_args(argv)
    study(reps=a.reps, out_dir=a.out)


if __name__ == "__main__":
    main()
