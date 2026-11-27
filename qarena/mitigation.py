"""Atténuation d'erreurs par extrapolation au bruit nul (Zero-Noise Extrapolation, ZNE).

Idée (Temme, Bravyi & Gambetta, PRL 2017) : on ne peut pas réduire le bruit du processeur,
mais on peut l'AUGMENTER volontairement (×1, ×2, ×3…), mesurer comment le résultat se dégrade,
puis extrapoler la courbe jusqu'à « bruit = 0 ».
  - en simulation : on multiplie la probabilité d'erreur p par λ ;
  - sur le matériel : on « plie » le circuit (U → U U† U), ce qui triple le bruit sans changer le calcul.

Le prix à payer : il faut mesurer à plusieurs niveaux de bruit (×3 mesures ici) et l'extrapolation
AMPLIFIE l'erreur statistique. On compare donc honnêtement, à budget de mesures égal.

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
    """values : (n_scales, n_points). Renvoie l'estimation à λ = 0."""
    s, v = np.asarray(scales, float), np.asarray(values, float)
    if method == "linear":
        coef = np.polyfit(s, v, 1)
        return coef[-1]
    if method == "richardson":                 # polynôme passant exactement par les points
        coef = np.polyfit(s, v, len(s) - 1)
        return coef[-1]
    if method == "exponential":                # E(λ) = A·exp(-kλ) : modèle naturel du bruit dépolarisant
        a = np.abs(v) + 1e-9
        slope, intercept = np.polyfit(s, np.log(a), 1)
        sign = np.sign(v[0])
        return sign * np.exp(intercept) * (slope < 0) + v[0] * (slope >= 0)
    raise ValueError(method)


def zne_signal(model, X, p, shots, method="richardson", scales=SCALES):
    """Signal <Z> atténué par ZNE (sans le biais du modèle).

    Le résultat est borné à [-1, 1], la plage physique d'une valeur moyenne de Pauli :
    sans cette borne, l'extrapolation (surtout exponentielle) explose quand le signal est
    noyé dans le bruit de mesure (on a observé des valeurs > 100 sans borne).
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
                        z = zne_signal(m, Xte, p, shots, method)   # 3 niveaux × 1 000 = même budget que 3 000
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
