"""Benchmark figures (run after `python -m qarena.benchmark`).

Usage: python -m qarena.plots   ->  figures/*.png (French) and figures/en/*.png (English)

The results files keep their original (French) labels, so that old results stay readable;
only what is drawn is translated, through `t()` and `name()`.
"""
import csv
import os

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from .datasets import DATASETS
from .models import VQC, ReUploading, QuantumKernelSVM

BLUE, ORANGE, AQUA = "#257de0", "#f47230", "#00b894"
INK, INK2, GRID, AXIS = "#191919", "#666666", "#e7e7e7", "#c2c2c2"
FAMILY_COLOR = {"classique": BLUE, "quantique": ORANGE}

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10, "text.color": INK, "axes.labelcolor": INK2,
    "axes.edgecolor": AXIS, "xtick.color": INK2, "ytick.color": INK2, "axes.grid": True,
    "grid.color": GRID, "grid.linewidth": 0.8, "axes.spines.top": False, "axes.spines.right": False,
    "axes.titleweight": "bold", "axes.titlesize": 11, "legend.frameon": False, "figure.dpi": 150,
})


_LANG = "fr"

# display names for the labels stored in results/*.csv
NAMES_EN = {
    "Noyau quantique": "Quantum kernel", "Régression logistique": "Logistic regression",
    "MLP (25 param.)": "MLP (25 params)", "MLP (49 param.)": "MLP (49 params)",
    "classique": "classical", "quantique": "quantum",
    "Global · profond · init aléatoire": "Global · deep · random init",
    "Global · profond · init petits angles": "Global · deep · small-angle init",
    "Local · peu profond (L=2) · init aléatoire": "Local · shallow (L=2) · random init",
    "Local · profond · init aléatoire": "Local · deep · random init",
    "ZNE exponentielle": "ZNE exponential", "ZNE linéaire": "ZNE linear",
    "brut (1 000 mesures)": "raw (1,000 shots)", "brut (3 000 mesures)": "raw (3,000 shots)",
}
FILES_EN = {"1_precision.png": "1_accuracy.png", "2_bruit_precision.png": "2_noise_accuracy.png",
            "3_bruit_signal.png": "3_noise_signal.png", "5_frontieres.png": "5_boundaries.png"}


def set_lang(lang):
    global _LANG
    _LANG = "en" if lang == "en" else "fr"


def t(fr, en):
    return en if _LANG == "en" else fr


def name(label):
    return NAMES_EN.get(label, label) if _LANG == "en" else label


def _read(path):
    with open(path, encoding="utf-8") as f:
        return list(csv.DictReader(f))


def accuracy_figure(res="results", out="figures"):
    rows = _read(os.path.join(res, "accuracy.csv"))
    datasets = list(dict.fromkeys(r["dataset"] for r in rows))
    fig, axes = plt.subplots(1, len(datasets), figsize=(3.1 * len(datasets), 3.6), sharex=True)
    for ax, ds in zip(axes, datasets):
        sub = [r for r in rows if r["dataset"] == ds]
        names = [name(r["modele"]).replace(" param.", "p").replace(" params", "p") for r in sub]
        acc = np.array([float(r["precision"]) for r in sub])
        err = np.array([float(r["ecart_type"]) for r in sub])
        y = np.arange(len(sub))[::-1]
        colors = [FAMILY_COLOR[r["famille"]] for r in sub]
        ax.barh(y, acc, height=0.6, color=colors, edgecolor="white", linewidth=2)
        ax.errorbar(acc, y, xerr=err, fmt="none", ecolor=INK2, elinewidth=1, capsize=2)
        best = acc.max()
        for yi, a, e in zip(y, acc, err):
            ax.text(a + e + 0.02, yi, f"{a:.2f}", va="center", fontsize=8,
                    fontweight="bold" if a == best else "normal", color=INK)
        ax.set_yticks(y, names if ds == datasets[0] else [""] * len(y))
        ax.set_xlim(0.3, 1.18)
        ax.set_xticks([0.4, 0.6, 0.8, 1.0])
        ax.set_title(f"{ds}\n({sub[0]['qubits']} qubits)")
        ax.grid(axis="y", visible=False)
    axes[0].tick_params(axis="y", labelsize=9)
    from matplotlib.patches import Patch
    fig.legend(handles=[Patch(color=BLUE, label=t("Classique", "Classical")), Patch(color=ORANGE, label=t("Quantique (simulé)", "Quantum (simulated)"))],
               loc="lower center", ncol=2, bbox_to_anchor=(0.5, -0.1))
    fig.suptitle(t("Précision en validation croisée (5 plis) — moyenne ± écart-type", "5-fold cross-validated accuracy — mean ± std"), fontweight="bold", y=1.02)
    fig.tight_layout()
    _save(fig, out, "1_precision.png")


def noise_figures(res="results", out="figures", dataset="breast_cancer"):
    rows = [r for r in _read(os.path.join(res, "noise.csv")) if r["dataset"] == dataset]
    models = list(dict.fromkeys(r["modele"] for r in rows))
    colors = dict(zip(models, [BLUE, ORANGE, AQUA]))

    fig, ax = plt.subplots(figsize=(6.4, 3.8))
    for m in models:
        sub = [r for r in rows if r["modele"] == m]
        p = [float(r["bruit"]) for r in sub]
        ax.plot(p, [float(r["precision_1000_shots"]) for r in sub], "-o", color=colors[m], lw=2, ms=5, label=name(m))
    ax.axhline(0.5, color=AXIS, lw=1, ls="--")
    ax.text(0.3, 0.515, t("hasard", "chance"), ha="right", fontsize=8, color=INK2)
    ax.set_xlabel(t("Probabilité d'erreur dépolarisante par qubit et par couche", "Depolarizing error probability per qubit and per layer"))
    ax.set_ylabel(t("Précision (1 000 mesures)", "Accuracy (1,000 shots)"))
    ax.set_ylim(0.4, 1.0)
    ax.set_title(t(f"Robustesse au bruit — {dataset}", f"Robustness to noise — {dataset}"))
    ax.legend(loc="lower left")
    fig.tight_layout()
    _save(fig, out, "2_bruit_precision.png")

    fig, ax = plt.subplots(figsize=(6.4, 3.8))
    for m in models:
        sub = [r for r in rows if r["modele"] == m and r["signal_moyen"] not in ("", "None")]
        if not sub:
            continue
        p = [float(r["bruit"]) for r in sub]
        ax.plot(p, [float(r["signal_moyen"]) for r in sub], "-o", color=colors[m], lw=2, ms=5, label=name(m))
    ax.axhline(1 / np.sqrt(1000), color=INK2, lw=1, ls="--")
    ax.text(0.005, 1 / np.sqrt(1000) * 1.15, t("erreur statistique avec 1 000 mesures (1/√N)", "statistical error with 1,000 shots (1/√N)"), fontsize=8, color=INK2)
    ax.set_yscale("log")
    ax.set_xlabel(t("Probabilité d'erreur dépolarisante par qubit et par couche", "Depolarizing error probability per qubit and per layer"))
    ax.set_ylabel(t("Amplitude moyenne du signal |⟨Z⟩|", "Mean signal amplitude |⟨Z⟩|"))
    ax.set_title(t("Le bruit écrase le signal de façon exponentielle", "Noise crushes the signal exponentially"))
    ax.legend(loc="lower left")
    fig.tight_layout()
    _save(fig, out, "3_bruit_signal.png")


def shots_figure(res="results", out="figures"):
    rows = [r for r in _read(os.path.join(res, "shots.csv")) if r["shots"] != "exact"]
    exact = [r for r in _read(os.path.join(res, "shots.csv")) if r["shots"] == "exact"]
    s = [int(r["shots"]) for r in rows]
    a = np.array([float(r["precision"]) for r in rows]); e = np.array([float(r["ecart_type"]) for r in rows])
    fig, ax = plt.subplots(figsize=(6.4, 3.6))
    ax.fill_between(s, a - e, a + e, color=ORANGE, alpha=0.15, lw=0)
    ax.plot(s, a, "-o", color=ORANGE, lw=2, ms=5, label=t("Re-uploading (mesures finies)", "Re-uploading (finite shots)"))
    if exact:
        ax.axhline(float(exact[0]["precision"]), color=INK2, ls="--", lw=1)
        ax.text(s[0], float(exact[0]["precision"]) + 0.003, t("espérance exacte (simulateur idéal)", "exact expectation (ideal simulator)"), fontsize=8, color=INK2)
    ax.set_xscale("log")
    ax.set_xlabel(t("Nombre de mesures par prédiction (shots)", "Shots per prediction"))
    ax.set_ylabel(t("Précision", "Accuracy"))
    ax.set_title(t("Combien de mesures faut-il ? — breast_cancer", "How many shots are needed? — breast_cancer"))
    fig.tight_layout()
    _save(fig, out, "4_shots.png")


def decision_boundaries(out="figures", lang=None):
    en = (lang or _LANG) == "en"
    cl, qu = ("classical", "quantum") if en else ("classique", "quantique")
    from sklearn.model_selection import GridSearchCV
    from sklearn.neural_network import MLPClassifier
    from sklearn.svm import SVC
    X, y = DATASETS["moons"]()
    models = {
        f"SVM RBF ({cl})": SVC(),
        f"MLP 25 param. ({cl})": GridSearchCV(MLPClassifier((4,), max_iter=5000, random_state=0),
                                                  {"solver": ["adam", "lbfgs"], "activation": ["relu", "tanh"]}, cv=3),
        f"VQC ({qu})": VQC(n_layers=3, steps=100),
        f"Re-uploading ({qu})": ReUploading(n_layers=3, steps=100),
        "Quantum kernel" if en else "Noyau quantique": QuantumKernelSVM(),
    }
    g = np.linspace(0, np.pi, 70)
    xx, yy = np.meshgrid(g, g)
    grid = np.c_[xx.ravel(), yy.ravel()]
    fig, axes = plt.subplots(1, len(models), figsize=(3.0 * len(models), 3.2))
    for ax, (name, m) in zip(axes, models.items()):
        m.fit(X, y)
        z = (m.decision_function(grid) if hasattr(m, "decision_function")
             else m.predict_proba(grid)[:, 1] - 0.5).reshape(xx.shape)
        ax.contourf(xx, yy, z, levels=20, cmap="RdBu", alpha=0.55)
        ax.contour(xx, yy, z, levels=[0], colors=INK, linewidths=1.5)
        ax.scatter(X[:, 0], X[:, 1], c=np.where(y == 1, BLUE, ORANGE), s=12, edgecolors="white", linewidths=0.6)
        acc = (m.predict(X) == y).mean()
        ax.set_title(f"{name}\n{'training accuracy' if en else 'précision entraînement'} {acc:.2f}", fontsize=9)
        ax.set_xticks([]); ax.set_yticks([]); ax.grid(False)
    fig.suptitle("Decision boundaries on moons" if en else "Frontières de décision sur moons", fontweight="bold", y=1.03)
    fig.tight_layout()
    _save(fig, out, "5_frontieres.png")


def _save(fig, out, fname):
    if _LANG == "en":
        out, fname = os.path.join(out, "en"), FILES_EN.get(fname, fname)
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, fname)
    fig.savefig(path, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    print(f"-> {path}")




YELLOW = "#f2a600"


def plateau_figure(res="results", out="figures"):
    from .plateaus import fit_decay
    rows = _read(os.path.join(res, "plateaus.csv"))
    configs = list(dict.fromkeys(r["configuration"] for r in rows))
    fig, ax = plt.subplots(figsize=(7.2, 4.2))
    for cfg, color in zip(configs, [BLUE, ORANGE, AQUA, YELLOW]):
        sub = [r for r in rows if r["configuration"] == cfg]
        n = [int(r["qubits"]) for r in sub]
        v = [float(r["variance_gradient"]) for r in sub]
        b = fit_decay(n, v)
        trend = t(f"÷{b:.1f} par qubit", f"÷{b:.1f} per qubit") if b > 1.05 else "stable"
        ax.plot(n, v, "-o", color=color, lw=2, ms=5, label=f"{name(cfg)}  ({trend})")
    ax.set_yscale("log")
    ax.set_xlabel(t("Nombre de qubits", "Number of qubits"))
    ax.set_ylabel(t("Variance du gradient Var[∂C/∂θ₁]", "Gradient variance Var[∂C/∂θ₁]"))
    ax.set_title(t("Barren plateaus : le gradient disparaît-il quand on ajoute des qubits ?", "Barren plateaus: does the gradient vanish as qubits are added?"))
    ax.legend(loc="lower left", fontsize=8)
    fig.tight_layout()
    _save(fig, out, "6_barren_plateaus.png")


def zne_figure(res="results", out="figures"):
    rows = _read(os.path.join(res, "zne.csv"))
    models = list(dict.fromkeys(r["modele"] for r in rows))
    styles = {"brut (3 000 mesures)": (INK2, "--"), "ZNE linéaire": (BLUE, "-"),
              "ZNE Richardson": (ORANGE, "-"), "ZNE exponentielle": (AQUA, "-")}
    fig, axes = plt.subplots(1, len(models), figsize=(5.2 * len(models), 3.8), sharey=True)
    for ax, m in zip(axes, models):
        for strat, (color, ls) in styles.items():
            sub = [r for r in rows if r["modele"] == m and r["strategie"] == strat]
            ax.plot([float(r["bruit"]) for r in sub], [float(r["erreur_vs_ideal"]) for r in sub],
                    ls, marker="o", color=color, lw=2, ms=5, label=name(strat))
        ax.set_title(m)
        ax.set_xlabel(t("Probabilité d'erreur dépolarisante", "Depolarizing error probability"))
    axes[0].set_ylabel(t("Écart moyen au résultat idéal |⟨Z⟩ − ⟨Z⟩idéal|", "Mean distance to the ideal result |⟨Z⟩ − ⟨Z⟩ideal|"))
    axes[0].legend(loc="upper left", fontsize=8)
    fig.suptitle(t("Atténuation d'erreurs ZNE à budget de mesures égal (3 000)", "ZNE error mitigation at an equal shot budget (3,000)"), fontweight="bold", y=1.02)
    fig.tight_layout()
    _save(fig, out, "7_zne.png")




def hardware_figure(res="results", out="figures"):
    """Real IBM processor vs perfect simulator: each point is one prediction of the model."""
    import json
    path = os.path.join(res, "hardware_ibm_kingston_vs_simu.json")
    if not os.path.exists(path):
        return
    d = json.load(open(path, encoding="utf-8"))
    zi, zk = np.array(d["z_ideal"]), np.array(d["z_kingston"])
    zt = np.array(d["z_fake_torino"])
    fig, ax = plt.subplots(figsize=(5.6, 5.0))
    ax.plot([-1, 1], [-1, 1], color=AXIS, lw=1, ls="--")
    ax.text(0.62, 0.72, t("sans bruit", "no noise"), rotation=45, fontsize=8, color=INK2)
    for z, color, label, marker in ((zk, ORANGE, t("ibm_kingston (vrai processeur)", "ibm_kingston (real processor)"), "o"),
                                    (zt, BLUE, t("Réplique bruitée FakeTorino", "FakeTorino noisy replica"), "s")):
        k = (z @ zi) / (zi @ zi)
        ax.scatter(zi, z, s=36, color=color, edgecolors="white", linewidths=0.8, marker=marker, zorder=3,
                   label=f"{label} — {t('pente', 'slope')} {k:.2f}")
        ax.plot([-1, 1], [-k, k], color=color, lw=1.2, alpha=0.6)
    ax.axhline(0, color=AXIS, lw=0.8); ax.axvline(0, color=AXIS, lw=0.8)
    ax.set_xlim(-1.05, 1.05); ax.set_ylim(-1.05, 1.05)
    ax.set_xlabel(t("⟨Z⟩ simulateur parfait", "⟨Z⟩ perfect simulator"))
    ax.set_ylabel(t("⟨Z⟩ mesuré (1 000 mesures)", "⟨Z⟩ measured (1,000 shots)"))
    ax.set_title(t("Vrai processeur IBM vs simulateur — 20 patients", "Real IBM processor vs simulator — 20 patients"))
    ax.legend(loc="upper left", fontsize=8)
    fig.tight_layout()
    _save(fig, out, "8_ibm_kingston.png")


def noisy_plateau_figure(path="results/noisy_plateaus.csv", out="figures", lang=None):
    """Figure 9: noise-induced barren plateaus (qarena.noisy_plateaus)."""
    en = (lang or _LANG) == "en"
    rows = _read(path)
    ps = sorted({float(r["noise_p"]) for r in rows})
    cols = ["#8C84A6", AQUA, "#7b61ff", "#e0a800", ORANGE]
    fig, ax = plt.subplots(figsize=(7.2, 4.0))
    for p, c in zip(ps, cols):
        sub = [r for r in rows if float(r["noise_p"]) == p]
        L = [int(r["depth"]) for r in sub]; v = [float(r["gradient_variance"]) for r in sub]
        pct = f"{p * 100:g} %" if not en else f"{p * 100:g}%"
        lab = ("no noise" if en else "sans bruit") if p == 0 else f"p = {pct}"
        ax.plot(L, v, "-o", color=c, lw=2, ms=4, label=lab)
    ax.set_yscale("log")
    n = rows[0]["qubits"]
    ax.set_xlabel("Circuit depth (layers)" if en else "Profondeur du circuit (couches)")
    ax.set_ylabel("Var[∂C/∂θ₁]")
    ax.set_title(f"Noise-induced barren plateaus — {n} qubits, local cost" if en else f"Barren plateaus induits par le bruit — {n} qubits, coût local")
    ax.legend(fontsize=8, loc="lower left")
    fig.tight_layout()
    _save(fig, out, "9_noisy_plateaus.png")


def main(argv=None):
    import argparse
    p = argparse.ArgumentParser(description="Draw the figures in French (figures/) and English (figures/en/)")
    p.add_argument("--lang", choices=["fr", "en", "both"], default="both")
    p.add_argument("--skip-boundaries", action="store_true", help="skip the decision boundaries (they retrain five models)")
    a = p.parse_args(argv)
    for lang in (["fr", "en"] if a.lang == "both" else [a.lang]):
        set_lang(lang)
        accuracy_figure()
        noise_figures()
        shots_figure()
        if not a.skip_boundaries:
            decision_boundaries()
        if os.path.exists("results/plateaus.csv"):
            plateau_figure()
        if os.path.exists("results/zne.csv"):
            zne_figure()
        hardware_figure()
        if os.path.exists("results/noisy_plateaus.csv"):
            noisy_plateau_figure()
    set_lang("fr")


if __name__ == "__main__":
    main()
