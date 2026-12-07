"""Barren plateaus: does the gradient variance collapse as qubits are added?

Protocol (McClean et al., Nature Comm. 2018; Cerezo et al., Nature Comm. 2021):
  - "hardware-efficient" circuit: layers of RY·RZ on every qubit + a CZ ladder;
  - S random parameter initialisations;
  - exact derivative ∂C/∂θ₁ by the parameter-shift rule;
  - plot Var[∂C/∂θ₁] against the number of qubits n.
If Var ∝ b^(-n), training needs an exponential number of shots: that is a barren plateau.

Four configurations compared:
  1. GLOBAL cost (projector |0…0⟩), DEEP circuit (L = n), uniform init  -> plateau expected
  2. LOCAL cost (Z on qubit 0),      DEEP circuit (L = n), uniform init  -> plateau too (depth)
  3. LOCAL cost,                      SHALLOW circuit (L = 2)              -> no plateau (Cerezo 2021)
  4. GLOBAL cost, DEEP, "small angles" init (σ = 0.1)                    -> mitigated (init strategy)

Usage: python -m qarena.plateaus [--max-qubits 14] [--samples 200]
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
    for start in range(0, samples, chunk):          # in chunks: bounded memory at 14+ qubits
        t = theta[start:start + chunk]
        plus, minus = t.copy(), t.copy()
        plus[:, 0, 0, 0] += np.pi / 2
        minus[:, 0, 0, 0] -= np.pi / 2
        grads.append(0.5 * (_cost(circ, plus, cfg["cost"]) - _cost(circ, minus, cfg["cost"])))
    return np.concatenate(grads)


def fit_decay(ns, variances):
    """Fit log(Var) = a - n·log(b) and return b (decay factor per added qubit)."""
    ns, v = np.asarray(ns, float), np.asarray(variances, float)
    mask = v > 0
    slope, _ = np.polyfit(ns[mask], np.log(v[mask]), 1)
    return float(np.exp(-slope))


def run(max_qubits=14, samples=200, out_dir="results"):
    """Write each measurement as soon as it is ready: an interrupted run keeps its results."""
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "plateaus.csv")
    fields = ["configuration", "qubits", "variance_gradient", "gradient_moyen_abs", "echantillons", "temps_s"]
    rows = []
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        for n in range(2, max_qubits + 1, 2):            # qubits in the outer loop: complete curves early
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
        print(f"  {name:<45} variance divided by {b:.2f} per added qubit")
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
