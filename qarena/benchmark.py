"""Benchmark quantique vs classique.

Usage :
    python -m qarena.benchmark                 # tout (≈ quelques minutes sur un portable)
    python -m qarena.benchmark --quick         # version rapide pour vérifier l'installation

Sorties dans results/ :
    accuracy.csv  : précision moyenne ± écart-type (validation croisée stratifiée 5 plis) par dataset et modèle
    noise.csv     : précision des modèles quantiques en fonction du bruit dépolarisant
    shots.csv     : précision en fonction du nombre de mesures (shots)
"""
import argparse
import csv
import os
import time

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.svm import SVC

from .datasets import DATASETS
from .models import VQC, ReUploading, QuantumKernelSVM

LAYERS = 3


def matched_mlp(n_features, target_params, seed=0):
    """MLP à 1 couche cachée dont le nombre de paramètres ≈ celui du modèle quantique.

    L'optimiseur et l'activation sont choisis par validation croisée interne : un petit MLP
    entraîné avec Adam reste souvent bloqué (ex. 41 % sur circles), ce qui fausserait la comparaison.
    La CAPACITÉ (nombre de paramètres) reste, elle, fixée au budget du modèle quantique.
    """
    h = max(2, round((target_params - 1) / (n_features + 2)))
    grid = GridSearchCV(MLPClassifier((h,), max_iter=5000, random_state=seed),
                        {"solver": ["adam", "lbfgs"], "activation": ["relu", "tanh"]}, cv=3)
    return grid, n_features * h + 2 * h + 1


def models_for(n_features, quick=False):
    steps = 40 if quick else 100
    q_params = LAYERS * n_features * 4 + 1          # budget de ReUploading
    mlp, mlp_params = matched_mlp(n_features, q_params)
    return {
        "Régression logistique": (LogisticRegression(max_iter=2000), n_features + 1, "classique"),
        "SVM RBF": (SVC(kernel="rbf", C=1.0), None, "classique"),
        f"MLP ({mlp_params} param.)": (mlp, mlp_params, "classique"),
        "VQC": (VQC(n_layers=LAYERS, steps=steps, lr=0.1), None, "quantique"),
        "Re-uploading": (ReUploading(n_layers=LAYERS, steps=steps, lr=0.1), None, "quantique"),
        "Noyau quantique": (QuantumKernelSVM(n_repeats=2), None, "quantique"),
    }


def cross_validate(quick=False, out_dir="results"):
    rows = []
    folds = 3 if quick else 5
    for ds_name, loader in DATASETS.items():
        X, y = loader()
        skf = StratifiedKFold(folds, shuffle=True, random_state=0)
        for m_name, (model, n_params, family) in models_for(X.shape[1], quick).items():
            accs, times = [], []
            for tr, te in skf.split(X, y):
                t0 = time.perf_counter()
                model.fit(X[tr], y[tr])
                times.append(time.perf_counter() - t0)
                accs.append(float((model.predict(X[te]) == y[te]).mean()))
            p = n_params if n_params is not None else getattr(model, "n_params", None)
            if m_name == "SVM RBF":
                p = len(model.support_) + 1
            rows.append({"dataset": ds_name, "qubits": X.shape[1], "modele": m_name, "famille": family,
                         "precision": round(np.mean(accs), 4), "ecart_type": round(np.std(accs), 4),
                         "parametres": p, "temps_fit_s": round(np.mean(times), 3)})
            print(f"{ds_name:<16} {m_name:<24} {np.mean(accs):.3f} ± {np.std(accs):.3f}  ({np.mean(times):.2f}s)")
    _write(os.path.join(out_dir, "accuracy.csv"), rows)
    return rows


NOISE_LEVELS = [0.0, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.3]
NOISE_SHOTS = 1000      # nombre de mesures par point, ordre de grandeur d'un job IBM Quantum standard


def noise_study(datasets=("moons", "breast_cancer"), quick=False, out_dir="results"):
    """Entraîné en simulation parfaite, évalué sur un processeur bruité AVEC un nombre fini de mesures.

    Le bruit dépolarisant écrase le signal <Z> vers 0 sans changer son signe : avec une espérance
    exacte, la précision ne bouge presque pas. Sur une vraie machine, <Z> est estimé avec N mesures
    (erreur ~ 1/sqrt(N)) : quand le signal devient plus petit que cette erreur, les prédictions
    deviennent du hasard. On mesure donc aussi l'amplitude moyenne du signal |<Z>|.
    """
    rows = []
    levels = NOISE_LEVELS[::2] if quick else NOISE_LEVELS
    reps = 2 if quick else 5
    for ds_name in datasets:
        X, y = DATASETS[ds_name]()
        Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.3, stratify=y, random_state=0)
        for m_name, (model, _, family) in models_for(X.shape[1], quick).items():
            if family != "quantique":
                continue
            model.fit(Xtr, ytr)
            for p in levels:
                accs = [float((model.predict(Xte, noise=p, shots=NOISE_SHOTS) == yte).mean()) for _ in range(reps)]
                exact = float((model.predict(Xte, noise=p) == yte).mean())
                signal = None
                if hasattr(model, "weights_"):
                    signal = round(float(np.mean(np.abs(model.decision_function(Xte, noise=p) - float(model.bias_)))), 4)
                rows.append({"dataset": ds_name, "modele": m_name, "bruit": p,
                             "precision_1000_shots": round(np.mean(accs), 4), "ecart_type": round(np.std(accs), 4),
                             "precision_exacte": round(exact, 4), "signal_moyen": signal})
                print(f"bruit {ds_name:<14} {m_name:<16} p={p:<5} shots={np.mean(accs):.3f} exact={exact:.3f} signal={signal}")
    _write(os.path.join(out_dir, "noise.csv"), rows)
    return rows


SHOTS = [10, 30, 100, 300, 1000, 3000]


def shots_study(dataset="breast_cancer", quick=False, out_dir="results"):
    """Un vrai processeur ne donne pas <Z> exactement : on l'estime avec un nombre fini de mesures."""
    X, y = DATASETS[dataset]()
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.3, stratify=y, random_state=0)
    model = ReUploading(n_layers=LAYERS, steps=40 if quick else 100).fit(Xtr, ytr)
    rows = []
    for s in (SHOTS[::2] if quick else SHOTS):
        accs = [float((model.predict(Xte, shots=s) == yte).mean()) for _ in range(3 if quick else 10)]
        rows.append({"dataset": dataset, "modele": "Re-uploading", "shots": s,
                     "precision": round(np.mean(accs), 4), "ecart_type": round(np.std(accs), 4)})
        print(f"shots {s:<6} {np.mean(accs):.3f} ± {np.std(accs):.3f}")
    rows.append({"dataset": dataset, "modele": "Re-uploading", "shots": "exact",
                 "precision": round(float((model.predict(Xte) == yte).mean()), 4), "ecart_type": 0})
    _write(os.path.join(out_dir, "shots.csv"), rows)
    return rows


def _write(path, rows):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)
    print(f"-> {path}")


def main(argv=None):
    p = argparse.ArgumentParser(description="Benchmark quantique vs classique")
    p.add_argument("--quick", action="store_true")
    p.add_argument("--out", default="results")
    p.add_argument("--only", choices=["cv", "noise", "shots"])
    a = p.parse_args(argv)
    if a.only in (None, "cv"):
        cross_validate(a.quick, a.out)
    if a.only in (None, "noise"):
        noise_study(quick=a.quick, out_dir=a.out)
    if a.only in (None, "shots"):
        shots_study(quick=a.quick, out_dir=a.out)


if __name__ == "__main__":
    main()
