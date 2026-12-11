"""The wall, measured further: concentration of the fidelity kernel vs the projected kernel, 4 to 24 qubits.

Exact state vectors of the site's IQP embedding (2 repetitions, all pairs), one at a time: at 24 qubits a state is
2^24 complex numbers (268 MB). The pair terms are not applied one by one (276 of them at 24 qubits): with
s_j = ±1, Σ_{j<k} x_j x_k s_j s_k = ((Σ_j x_j s_j)² − Σ_j x_j²) / 2, so one vector Σ_j x_j s_j gives the whole phase.

For each number of qubits n, m inputs are drawn like the quantum_teacher inputs (uniform in SCALE) and we report,
over all pairs of distinct inputs:
  - fidelity kernel  k = |⟨φ(x)|φ(x')⟩|²: mean and variance (Thanasilp et al. 2022: both vanish exponentially);
  - projected kernel k = exp(−γ ‖b(x) − b(x')‖²) on the Bloch vectors b of every qubit (1-qubit reduced states),
    with γ = 2 / (3n), the middle of the grid the site's ProjectedKernel searches: mean and variance.
Variant: the same circuit with an independent weight w_jk ~ U(0, 2) on each pair (fixed for all inputs), so the phase
is no longer a function of one number; built qubit by qubit in O(2^n) as well.
Reference: for Haar-random states the mean fidelity is 1 / 2^n. Control (up to 20 qubits): the same circuit with
random phases in place of the data's phases, which does reach 1 / 2^n. The data's phase depends on the basis state
only through one number, Σ_j x_j s_j (see above): too little freedom for two states to look random to each other.

python -m qarena.wall  [--max-qubits 24]  |  python -m qarena.wall --shots-check   (about 12 minutes on 2 cores; writes results/wall.json)
"""
import argparse
import json
import os
import time

import numpy as np

from .datasets import SCALE
from .kernel_study import _wht

M = {4: 200, 6: 200, 8: 200, 10: 200, 12: 200, 14: 150, 16: 100, 18: 60, 20: 40, 22: 24, 24: 14}


def lin_vector(x):
    """Σ_j x_j s_j(z) for every basis state z (bit q of z = qubit q, s = 1 − 2·bit)."""
    v = np.zeros(1)
    for xj in x:
        v = np.concatenate([v + xj, v - xj])
    return v


def pair_weights(n, seed=7):
    """Independent pair weights w_jk ~ U(0, 2) (mean 1, like the site's embedding), fixed for all inputs."""
    return np.random.default_rng([seed, n]).uniform(0, 2, (n, n))


def weighted_phase(x, w):
    """Σ_j x_j s_j + Σ_{j<k} w_jk x_j x_k s_j s_k for every basis state, built qubit by qubit:
    adding qubit q multiplies its sign by x_q (1 + Σ_{j<q} w_jq x_j s_j), a linear vector over the qubits before it."""
    P = np.zeros(1)
    for q, xq in enumerate(x):
        L = lin_vector([w[j, q] * x[j] for j in range(q)]) if q else np.zeros(1)
        P = np.concatenate([P + xq * (1 + L), P - xq * (1 + L)])
    return P


def iqp_weighted_state(x, w, n_repeats=2):
    """The same circuit as iqp_state, but each pair of qubits has its own weight: the phase is no longer a function of
    the single number Σ_j x_j s_j."""
    x = np.asarray(x, float)
    phase = np.exp(-0.5j * weighted_phase(x, w))
    psi = np.zeros(2 ** len(x), complex)
    psi[0] = 1
    for _ in range(n_repeats):
        psi = _wht(psi[None])[0] * phase
    return psi


def iqp_state(x, n_repeats=2):
    x = np.asarray(x, float)
    lin = lin_vector(x)
    phase = np.exp(-0.5j * (lin + (lin * lin - np.dot(x, x)) / 2))
    psi = np.zeros(2 ** len(x), complex)
    psi[0] = 1
    for _ in range(n_repeats):
        psi = _wht(psi[None])[0] * phase
    return psi


def bloch(psi, n):
    """(⟨X_q⟩, ⟨Y_q⟩, ⟨Z_q⟩) for every qubit q, in the order of kernel_study.rdm_features."""
    out = []
    for q in range(n):
        v = psi.reshape(2 ** (n - q - 1), 2, 2 ** q)
        a, b = v[:, 0, :], v[:, 1, :]
        ab = np.vdot(a, b)
        out += [2 * ab.real, 2 * ab.imag, float(np.vdot(a, a).real - np.vdot(b, b).real)]
    return np.array(out)


def measure(n, m, seed=0):
    rng = np.random.default_rng([seed, n])
    X = rng.uniform(*SCALE, size=(m, n))
    states, B = [], []
    for x in X:
        s = iqp_state(x)
        states.append(s)
        B.append(bloch(s, n))
    S = np.array(states) if n <= 20 else None
    if S is not None:
        K = np.abs(S.conj() @ S.T) ** 2
    else:                                      # large states: pair by pair, no m x 2^n matrix copy
        K = np.ones((m, m))
        for i in range(m):
            for j in range(i + 1, m):
                K[i, j] = K[j, i] = abs(np.vdot(states[i], states[j])) ** 2
    del states, S
    # a more expressive variant: independent pair weights (same inputs, same circuit otherwise)
    w = pair_weights(n)
    WS = [iqp_weighted_state(x, w) for x in X]
    KW = np.ones((m, m))
    for i in range(m):
        for j in range(i + 1, m):
            KW[i, j] = KW[j, i] = abs(np.vdot(WS[i], WS[j])) ** 2
    del WS
    B = np.array(B)
    D = ((B[:, None, :] - B[None, :, :]) ** 2).sum(-1)
    P = np.exp(-(2.0 / (3 * n)) * D)
    off = ~np.eye(m, dtype=bool)
    ctrl = None
    if n <= 20:                                # control: same circuit, random phases
        mc = min(m, 60)
        C = []
        for _ in range(mc):
            ph = np.exp(1j * rng.uniform(0, 2 * np.pi, 2 ** n))
            psi = np.zeros(2 ** n, complex); psi[0] = 1
            for _ in range(2):
                psi = _wht(psi[None])[0] * ph
            C.append(psi)
        C = np.array(C)
        KC = np.abs(C.conj() @ C.T) ** 2
        ctrl = float(KC[~np.eye(mc, dtype=bool)].mean())
    return {"qubits": n, "inputs": m, "pairs": m * (m - 1) // 2,
            "fidelity_mean": float(K[off].mean()), "fidelity_median": float(np.median(K[off])), "fidelity_var": float(K[off].var()),
            "random_phase_mean": ctrl,
            "weighted_mean": float(KW[off].mean()), "weighted_median": float(np.median(KW[off])), "weighted_var": float(KW[off].var()),
            "projected_mean": float(P[off].mean()), "projected_var": float(P[off].var()),
            "haar_mean": 2.0 ** -n}


def shots_needed(mean, var):
    """Shots per kernel entry for a signal-to-noise ratio of 1: a value k measured with S shots has variance
    k(1 − k)/S; equal to the spread Var(k) of the values when S = E[k(1 − k)] / Var(k) = (mean − var − mean²) / var."""
    return (mean - var - mean * mean) / var


def shots_check(n, m, weighted=False, seed=0, factors=(1, 10)):
    """Validation by sampling: draw every kernel entry with S = factor x shots_needed shots and correlate the
    measured entries with the exact ones. Expected: 1/√2 ≈ 0.71 at factor 1, √(10/11) ≈ 0.95 at factor 10."""
    rng = np.random.default_rng([seed, n, 5])
    X = rng.uniform(*SCALE, size=(m, n))
    w = pair_weights(n) if weighted else None
    S = np.array([iqp_weighted_state(x, w) if weighted else iqp_state(x) for x in X])
    K = np.abs(S.conj() @ S.T) ** 2
    k = K[np.triu_indices(m, 1)]
    s_star = shots_needed(k.mean(), k.var())
    out = {"qubits": n, "weighted": weighted, "inputs": m, "shots_needed": float(s_star)}
    for f in factors:
        shots = max(1, int(round(f * s_star)))
        est = rng.binomial(shots, np.clip(k, 0, 1)) / shots
        out[f"corr_x{f}"] = float(np.corrcoef(est, k)[0, 1])
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--max-qubits", type=int, default=24)
    ap.add_argument("--out", default="results/wall.json")
    ap.add_argument("--shots-check", action="store_true", help="only validate shots_needed by sampling (results/wall_shots.json)")
    a = ap.parse_args(argv)
    if a.shots_check:
        rows = [shots_check(n, m, wt) for n, m in ((8, 120), (12, 120), (16, 80), (20, 40)) for wt in (False, True)]
        for r in rows:
            print(f"{r['qubits']:>2} qubits {'weighted' if r['weighted'] else 'site    '}: {r['shots_needed']:>10.0f} shots, correlation {r['corr_x1']:.2f} (x1), {r['corr_x10']:.2f} (x10)", flush=True)
        json.dump({"rows": rows, "expected": {"x1": 0.7071, "x10": 0.9535}}, open(os.path.join(os.path.dirname(a.out) or ".", "wall_shots.json"), "w"), indent=1)
        return rows
    rows = []
    for n, m in M.items():
        if n > a.max_qubits:
            break
        t = time.perf_counter()
        r = measure(n, m)
        r["seconds"] = round(time.perf_counter() - t, 1)
        rows.append(r)
        print(f"{n:>2} qubits, {m:>3} inputs: fidelity mean {r['fidelity_mean']:.3e} var {r['fidelity_var']:.3e}"
              f" | weighted mean {r['weighted_mean']:.3e}"
              f" | projected mean {r['projected_mean']:.3f} var {r['projected_var']:.3e} | 1/2^n {r['haar_mean']:.2e} ({r['seconds']}s)", flush=True)
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    json.dump({"rows": rows, "gamma": "2/(3n)", "inputs": f"uniform in {list(SCALE)}"}, open(a.out, "w"), indent=1)
    return rows


if __name__ == "__main__":
    main()
