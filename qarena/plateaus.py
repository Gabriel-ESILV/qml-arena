"""Barren plateaus : la variance du gradient s'effondre-t-elle quand on ajoute des qubits ?

Protocole (McClean et al., Nature Comm. 2018 ; Cerezo et al., Nature Comm. 2021) :
  - circuit « hardware-efficient » : couches de RY·RZ sur chaque qubit + échelle de CZ ;
  - S initialisations aléatoires des paramètres ;
  - dérivée exacte ∂C/∂θ₁ par la règle du décalage de paramètre (parameter-shift) ;
  - on trace Var[∂C/∂θ₁] en fonction du nombre de qubits n.
Si Var ∝ b^(-n), l'entraînement demande un nombre de mesures exponentiel : c'est un barren plateau.

Quatre configurations comparées :
  1. coût GLOBAL (projecteur |0…0⟩), circuit PROFOND (L = n), init uniforme   -> plateau attendu
  2. coût LOCAL (Z sur le qubit 0),   circuit PROFOND (L = n), init uniforme  -> plateau aussi (profondeur)
  3. coût LOCAL,                       circuit PEU PROFOND (L = 2)             -> pas de plateau (Cerezo 2021)
  4. coût GLOBAL, PROFOND, init « petits angles » (σ = 0.1)                   -> atténué (stratégie d'init)

Usage : python -m qarena.plateaus [--max-qubits 14] [--samples 200]
"""
import argparse
import csv
import os
import time

import numpy as np
import pennylane as qml

CONFIGS = {
    "Global · profond · init aléatoire": dict(cost="global", depth="n", init="uniform"),
    "Local · profond · init aléatoire": dict(cost="local", depth="n", init="uniform"),
    "Local · peu profond (L=2) · init aléatoire": dict(cost="local", depth=2, init="uniform"),
    "Global · profond · init petits angles": dict(cost="global", depth="n", init="small"),
}


def make_circuit(n, L, cost):
    dev = qml.device("default.qubit", wires=n)

    @qml.qnode(dev)
    def circuit(theta):                      # theta : (batch, L, n, 2)
        for l in range(L):
            for q in range(n):
                qml.RY(theta[:, l, q, 0], wires=q)
                qml.RZ(theta[:, l, q, 1], wires=q)
            for q in range(n - 1):
                qml.CZ(wires=[q, q + 1])
        if cost == "global":
            return qml.probs(wires=range(n))
        return qml.expval(qml.PauliZ(0))
    return circuit


def _cost(circuit, theta, cost):
    out = circuit(theta)
    if cost == "global":
        return 1.0 - np.asarray(out)[:, 0]   # C = 1 - |⟨0…0|ψ⟩|²
    return np.asarray(out)


def gradient_samples(n, cfg, samples=200, seed=0, chunk=25):
    L = n if cfg["depth"] == "n" else int(cfg["depth"])
    rng = np.random.default_rng(seed + 1000 * n)
    if cfg["init"] == "uniform":
        theta = rng.uniform(0, 2 * np.pi, (samples, L, n, 2))
    else:
        theta = rng.normal(0, 0.1, (samples, L, n, 2))
    circ = make_circuit(n, L, cfg["cost"])
    grads = []
    for start in range(0, samples, chunk):          # par paquets : mémoire maîtrisée à 14+ qubits
        t = theta[start:start + chunk]
        plus, minus = t.copy(), t.copy()
        plus[:, 0, 0, 0] += np.pi / 2
        minus[:, 0, 0, 0] -= np.pi / 2
        grads.append(0.5 * (_cost(circ, plus, cfg["cost"]) - _cost(circ, minus, cfg["cost"])))
    return np.concatenate(grads)


def fit_decay(ns, variances):
    """Ajuste log(Var) = a - n·log(b) et renvoie b (facteur de décroissance par qubit ajouté)."""
    ns, v = np.asarray(ns, float), np.asarray(variances, float)
    mask = v > 0
    slope, _ = np.polyfit(ns[mask], np.log(v[mask]), 1)
    return float(np.exp(-slope))


def run(max_qubits=14, samples=200, out_dir="results"):
    """Écrit chaque mesure dès qu'elle est prête : un calcul interrompu garde ses résultats."""
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "plateaus.csv")
    fields = ["configuration", "qubits", "variance_gradient", "gradient_moyen_abs", "echantillons", "temps_s"]
    rows = []
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for n in range(2, max_qubits + 1, 2):            # qubits en boucle externe : courbes complètes tôt
            for name, cfg in CONFIGS.items():
                t0 = time.perf_counter()
                g = gradient_samples(n, cfg, samples)
                row = {"configuration": name, "qubits": n, "variance_gradient": float(np.var(g)),
                       "gradient_moyen_abs": float(np.mean(np.abs(g))), "echantillons": samples,
                       "temps_s": round(time.perf_counter() - t0, 2)}
                rows.append(row); w.writerow(row); f.flush()
                print(f"{name:<45} n={n:<3} Var={np.var(g):.3e}  ({row['temps_s']}s)", flush=True)
    print(f"-> {path}")
    for name in CONFIGS:
        sub = [r for r in rows if r["configuration"] == name]
        b = fit_decay([r["qubits"] for r in sub], [r["variance_gradient"] for r in sub])
        print(f"  {name:<45} variance divisée par {b:.2f} à chaque qubit ajouté")
    return rows


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("--max-qubits", type=int, default=14)
    p.add_argument("--samples", type=int, default=200)
    p.add_argument("--out", default="results")
    a = p.parse_args(argv)
    run(a.max_qubits, a.samples, a.out)


if __name__ == "__main__":
    main()
