"""Figures of the preprint, generated from results/*.csv (python paper/make_figures.py)."""
import csv
import os

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

ROOT = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(ROOT, "..", "results")
OUT = os.path.join(ROOT, "figures")
plt.rcParams.update({"font.size": 9, "axes.spines.top": False, "axes.spines.right": False, "figure.dpi": 150})
QCOL = {4: "#d08c00", 6: "#2a9d8f", 8: "#7b61ff", 10: "#e76f51"}
MCOL = {"Quantum kernel": "#d08c00", "Projected kernel, 1-qubit": "#e76f51", "Projected kernel, 2-qubit": "#2a9d8f", "RBF SVM (tuned)": "#4a6fa5"}
LABEL = {"Quantum kernel": "fidelity kernel", "Projected kernel, 1-qubit": "projected, 1-RDM", "Projected kernel, 2-qubit": "projected, 2-RDM", "RBF SVM (tuned)": "RBF SVM (tuned)"}


def read(name):
    return list(csv.DictReader(open(os.path.join(RES, name), encoding="utf-8")))


def curves():
    rows = read("kernel_curve.csv")
    fig, ax = plt.subplots(figsize=(3.4, 2.5))
    for q in (4, 6, 8, 10):
        for model, ls in (("Quantum kernel", "-"), ("RBF SVM (tuned)", "--")):
            r = sorted((int(x["n_train"]), float(x["accuracy"])) for x in rows if int(x["qubits"]) == q and x["model"] == model)
            ax.plot(*zip(*r), ls, color=QCOL[q], marker="o" if ls == "-" else None, ms=3, lw=1.6 if ls == "-" else 1, label=f"{q} qubits" if ls == "-" else None)
    ax.axhline(0.5, color="grey", lw=0.6, ls=":")
    ax.set_xscale("log", base=2); ax.set_xticks([100, 200, 400, 800, 1600]); ax.set_xticklabels(["100", "200", "400", "800", "1600"])
    ax.set_xlabel("training examples"); ax.set_ylabel("test accuracy"); ax.set_ylim(0.42, 1.0)
    ax.legend(fontsize=7, frameon=False, loc="upper left"); ax.set_title("fidelity kernel (solid) vs RBF (dashed)", fontsize=8)
    fig.tight_layout(); fig.savefig(os.path.join(OUT, "curves_global.pdf")); plt.close(fig)


def concentration():
    rows = read("kernel_study.csv")
    pts = sorted({(int(r["qubits"]), float(r["kernel_mean"]), float(r["kernel_var"])) for r in rows})
    fig, ax = plt.subplots(figsize=(3.4, 2.3))
    q, m, v = zip(*pts)
    ax.semilogy(q, m, "o-", color="#d08c00", label="mean off-diagonal $k(x,x')$")
    ax.semilogy(q, v, "s--", color="#7b61ff", label="variance")
    ax.set_xlabel("qubits"); ax.set_xticks(q); ax.legend(fontsize=7, frameon=False)
    fig.tight_layout(); fig.savefig(os.path.join(OUT, "concentration.pdf")); plt.close(fig)


def by_size(name, out, title):
    rows = read(name)
    fig, ax = plt.subplots(figsize=(3.4, 2.5))
    for model, c in MCOL.items():
        r = sorted((int(x["qubits"]), float(x["accuracy"])) for x in rows if x["model"] == model and x["n_train"] == "1600")
        ax.plot(*zip(*r), "--" if "RBF" in model else "-", color=c, marker="o", ms=3.5, lw=1.6, label=LABEL[model])
    ax.axhline(0.5, color="grey", lw=0.6, ls=":")
    ax.set_xticks([4, 6, 8, 10]); ax.set_xlabel("qubits"); ax.set_ylabel("test accuracy (1,600 examples)"); ax.set_ylim(0.42, 1.0)
    ax.set_title(title, fontsize=8); ax.legend(fontsize=7, frameon=False, loc="lower left")
    fig.tight_layout(); fig.savefig(os.path.join(OUT, out)); plt.close(fig)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    curves(); concentration()
    by_size("kernel_curve.csv", "by_size_global.pdf", "global label (entangling layers before $Z_0Z_1$)")
    by_size("kernel_curve_local.csv", "by_size_local.pdf", "local label (2-qubit reduced state)")
    print("figures ->", OUT)
