"""Noise-induced barren plateaus: does hardware noise flatten the landscape on its own?

Wang et al. (Nature Comm. 2021) proved that with local Pauli noise, the gradient of a
variational circuit decays exponentially with DEPTH, whatever the cost function and the
initialisation. Unlike McClean's barren plateaus (Figure 8), a local cost or a shallow
light cone does not save you: only fewer noisy layers do.

Protocol (same ansatz as qarena.plateaus, local cost so that the noiseless case has NO plateau):
  - n qubits, L layers of RY·RZ on each qubit + a CZ ladder;
  - after every layer, a depolarizing channel of strength p on every qubit (as in PennyLane's
    DepolarizingChannel: ρ → (1−p)ρ + p/3 (XρX + YρY + ZρZ));
  - cost C = ⟨Z₀⟩, exact gradient ∂C/∂θ₁ by the parameter-shift rule, S random initialisations;
  - Var[∂C/∂θ₁] as a function of L, for several p.
Simulation: batched density matrices in NumPy (all S samples at once), validated against
PennyLane default.mixed in tests/test_noisy_plateaus.py.

Usage: python -m qarena.noisy_plateaus [--qubits 4] [--max-depth 40] [--samples 400]
"""
import argparse
import csv
import os
import time

import numpy as np

NOISES = (0.0, 0.005, 0.01, 0.02, 0.05)


def _ry(t):
    c, s = np.cos(t / 2), np.sin(t / 2)
    return np.stack([np.stack([c, -s], -1), np.stack([s, c], -1)], -2).astype(complex)


def _rz(t):
    e = np.exp(-0.5j * t)
    z = np.zeros_like(e)
    return np.stack([np.stack([e, z], -1), np.stack([z, np.conj(e)], -1)], -2)


def _apply_1q(rho, U, q, n):
    """ρ ← U ρ U† on qubit q, for a batch: rho (S, 2^n, 2^n), U (S, 2, 2). Qubit q = bit q of the index."""
    S = rho.shape[0]
    t = rho.reshape((S,) + (2,) * (2 * n))
    ax_row, ax_col = 1 + (n - 1 - q), 1 + n + (n - 1 - q)   # reshape is big-endian: bit q ↔ axis n-1-q
    t = np.moveaxis(t, ax_row, -1)
    t = np.einsum("s...j,sij->s...i", t, U)
    t = np.moveaxis(t, -1, ax_row)
    t = np.moveaxis(t, ax_col, -1)
    t = np.einsum("s...j,sij->s...i", t, U.conj())
    t = np.moveaxis(t, -1, ax_col)
    return t.reshape(S, 2 ** n, 2 ** n)


def _cz_ladder_diag(n):
    idx = np.arange(2 ** n)
    par = np.zeros(2 ** n, dtype=int)
    for q in range(n - 1):
        par ^= ((idx >> q) & 1) & ((idx >> (q + 1)) & 1)
    return 1 - 2 * par


def _depolarize(rho, p, q, n):
    """Single-qubit depolarizing channel: ρ → (1 − 4p/3) ρ + (4p/3) Tr_q(ρ) ⊗ I/2."""
    if p == 0:
        return rho
    S = rho.shape[0]
    t = rho.reshape((S,) + (2,) * (2 * n))
    ar, ac = 1 + (n - 1 - q), 1 + n + (n - 1 - q)
    tr = np.trace(t, axis1=ar, axis2=ac)                       # (S, …) without qubit q
    eye = np.eye(2) / 2
    full = np.multiply.outer(tr, eye)                           # qubit q axes appended at the end
    full = np.moveaxis(full, [-2, -1], [ar, ac])
    lam = 1 - 4 * p / 3
    return (lam * t + (1 - lam) * full).reshape(S, 2 ** n, 2 ** n)


def expval_z0(theta, n, p):
    """⟨Z₀⟩ for a batch of parameters theta (S, L, n, 2), with depolarizing noise p after each layer."""
    S, L = theta.shape[0], theta.shape[1]
    rho = np.zeros((S, 2 ** n, 2 ** n), dtype=complex)
    rho[:, 0, 0] = 1
    d = _cz_ladder_diag(n)
    D = np.outer(d, d)
    for l in range(L):
        for q in range(n):
            rho = _apply_1q(rho, _ry(theta[:, l, q, 0]), q, n)
            rho = _apply_1q(rho, _rz(theta[:, l, q, 1]), q, n)
        rho = rho * D
        for q in range(n):
            rho = _depolarize(rho, p, q, n)
    z = 1 - 2 * (np.arange(2 ** n) & 1)
    return np.real(np.einsum("sii,i->s", rho, z))


def gradient_samples(n, L, p, samples=400, seed=0):
    rng = np.random.default_rng(seed + 7919 * n + 104729 * L)
    theta = rng.uniform(0, 2 * np.pi, (samples, L, n, 2))
    plus, minus = theta.copy(), theta.copy()
    plus[:, 0, 0, 0] += np.pi / 2
    minus[:, 0, 0, 0] -= np.pi / 2
    return 0.5 * (expval_z0(plus, n, p) - expval_z0(minus, n, p))


def fit_per_layer(depths, variances, start=4):
    """Fit log Var = a − L·log(b) on depths ≥ start; returns b (variance divided by b per added layer)."""
    L, v = np.asarray(depths, float), np.asarray(variances, float)
    m = (L >= start) & (v > 0)
    slope, _ = np.polyfit(L[m], np.log(v[m]), 1)
    return float(np.exp(-slope))


def run(n=4, max_depth=40, samples=400, noises=NOISES, out_dir="results"):
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "noisy_plateaus.csv")
    depths = [1, 2, 3, 4, 6, 8, 10, 13, 16, 20, 25, 30, 35, 40]
    depths = [d for d in depths if d <= max_depth]
    rows = []
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["qubits", "noise_p", "depth", "gradient_variance", "samples", "time_s"])
        w.writeheader()
        for p in noises:
            for L in depths:
                t0 = time.perf_counter()
                g = gradient_samples(n, L, p, samples)
                row = {"qubits": n, "noise_p": p, "depth": L, "gradient_variance": float(np.var(g)),
                       "samples": samples, "time_s": round(time.perf_counter() - t0, 2)}
                rows.append(row); w.writerow(row); f.flush()
                print(f"p={p:<6} L={L:<3} Var={row['gradient_variance']:.3e}", flush=True)
    print(f"-> {path}")
    for p in noises:
        sub = [r for r in rows if r["noise_p"] == p]
        b = fit_per_layer([r["depth"] for r in sub], [r["gradient_variance"] for r in sub])
        print(f"  p={p:<6} variance divided by {b:.3f} per layer  (single-qubit contraction (1-4p/3)^2 = {(1 - 4 * p / 3) ** 2:.3f})")
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--qubits", type=int, default=4)
    ap.add_argument("--max-depth", type=int, default=40)
    ap.add_argument("--samples", type=int, default=400)
    ap.add_argument("--out", default="results")
    a = ap.parse_args(argv)
    run(a.qubits, a.max_depth, a.samples, out_dir=a.out)


if __name__ == "__main__":
    main()
