"""Research question: does the quantum kernel's advantage on quantum data survive more qubits,
and can a classical model with the right inductive bias match it?

On `quantum_teacher`, labels come from f(x) = ⟨φ(x)| U† Z₀Z₁ U |φ(x)⟩ where |φ(x)⟩ is the IQP
embedding. f is linear in ρ(x) = |φ(x)⟩⟨φ(x)|, so it lies exactly in the feature space of the
fidelity kernel k(x, x') = |⟨φ(x)|φ(x')⟩|²: the quantum kernel wins by construction at 4 qubits.
Two things can break that advantage as n grows:
  - exponential concentration (Thanasilp et al. 2022): off-diagonal kernel values shrink towards 0,
    the Gram matrix tends to the identity and the SVM stops generalising at fixed sample size;
  - classical surrogates: the IQP features are trigonometric functions of x_j and x_j·x_k, so a
    classical random-Fourier model on those frequencies may learn the same functions
    (Landman et al. 2022, Schreiber et al. 2023), without ever simulating the circuit.

Study, for n = 4…12 qubits (teacher regenerated at each n with the same recipe):
  - quantum fidelity kernel (exact, NumPy statevector, validated against PennyLane);
  - quantum kernel with bandwidth (inputs scaled by c ∈ {1, 1/2, 1/4, 1/8}, chosen by inner CV),
    the known remedy for concentration (Shaydulin & Wild 2022, Canatar et al. 2022);
  - RBF SVM with C and gamma tuned by inner CV;
  - classical "IQP-Fourier surrogate": random cos/sin features of small integer/half-integer
    combinations of x_j and x_j·x_k, then a tuned linear classifier;
  - kernel concentration: variance of off-diagonal kernel values.
Stratified 5-fold CV, 200 points per n.

Usage: python -m qarena.kernel_study [--qubits 4 6 8 10 12] [--out results]
       python -m qarena.kernel_study --curve          # accuracy vs number of samples
"""
import argparse
import csv
import os
import time

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GridSearchCV, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from .datasets import SCALE


# ---------------------------------------------------------------- IQP embedding in NumPy
def _wht(psi):
    """Normalised Walsh–Hadamard transform (H on every qubit) along the last axis; qubit q = bit q."""
    psi = psi.copy()
    N = psi.shape[-1]
    h = 1
    while h < N:
        psi = psi.reshape(*psi.shape[:-1], N // (2 * h), 2, h)
        a, b = psi[..., 0, :].copy(), psi[..., 1, :].copy()
        psi[..., 0, :], psi[..., 1, :] = a + b, a - b
        psi = psi.reshape(*psi.shape[:-3], N)
        h *= 2
    return psi / np.sqrt(N)


def iqp_states(X, n_repeats=2):
    """|φ(x)⟩ = (D(x) H^{⊗n})^{n_repeats} |0⟩ with D(x) = exp(−i/2 [Σ x_j Z_j + Σ_{j<k} x_j x_k Z_j Z_k]),
    the PennyLane IQPEmbedding (pattern: all pairs). Wire j of PennyLane = most significant bit, which only
    relabels basis states consistently, so fidelities are unchanged."""
    X = np.asarray(X, float)
    m, n = X.shape
    N = 2 ** n
    bits = (np.arange(N)[:, None] >> np.arange(n)[None, :]) & 1
    s = 1 - 2 * bits                                            # Z eigenvalues, (N, n)
    pairs = [(j, k) for j in range(n) for k in range(j + 1, n)]
    lin = X @ s.T                                               # Σ x_j s_j, (m, N)
    quad = sum(np.outer(X[:, j] * X[:, k], s[:, j] * s[:, k]) for j, k in pairs) if pairs else 0
    phase = np.exp(-0.5j * (lin + quad))
    psi = np.zeros((m, N), complex); psi[:, 0] = 1
    for _ in range(n_repeats):
        psi = _wht(psi) * phase
    return psi


def fidelity_kernel(A, B, scale=1.0):
    SA, SB = iqp_states(A * scale), iqp_states(B * scale)
    return np.abs(SA.conj() @ SB.T) ** 2


# ---------------------------------------------------------------- projected quantum kernels (Huang et al. 2021)
def _pauli(psi, q, P):
    """Apply Pauli P ∈ {X, Y, Z} on qubit q (bit q) to a batch of states (m, 2^n)."""
    N = psi.shape[1]
    idx = np.arange(N)
    bit = (idx >> q) & 1
    if P == "Z":
        return psi * (1 - 2 * bit)
    flipped = psi[:, idx ^ (1 << q)]
    if P == "X":
        return flipped
    return flipped * np.where(bit == 1, 1j, -1j)   # Y|0> = i|1>, Y|1> = -i|0>  ->  (Y psi)[b] = ±i psi[b^1]


def rdm_features(states, n, order=1):
    """Expectation values of 1-qubit Paulis (order 1: the Bloch vectors of every qubit, i.e. all 1-qubit
    reduced density matrices) and, for order 2, of all 2-qubit Pauli products (the 2-qubit reduced matrices)."""
    feats, single = [], {}
    for q in range(n):
        for P in "XYZ":
            v = _pauli(states, q, P)
            single[(q, P)] = v
            feats.append(np.real(np.sum(states.conj() * v, axis=1)))
    if order >= 2:
        for i in range(n):
            for j in range(i + 1, n):
                for P in "XYZ":
                    for Q in "XYZ":
                        v = _pauli(single[(i, P)], j, Q)
                        feats.append(np.real(np.sum(states.conj() * v, axis=1)))
    return np.stack(feats, axis=1)


class ProjectedKernel:
    """k(x, x') = exp(−γ ‖f(x) − f(x')‖²) on reduced-density-matrix features f (1- or 2-qubit),
    with C and γ chosen by inner 3-fold CV. Bloch-vector distance = 2 × Frobenius distance of the 1-RDMs."""

    def __init__(self, order=1):
        self.order = order

    def _f(self, X):
        return rdm_features(iqp_states(X), X.shape[1], self.order)

    def _search(self, F, y):
        g0 = 1.0 / F.shape[1]
        return GridSearchCV(SVC(kernel="rbf"), {"C": [1, 10], "gamma": [g0 * k for k in (0.5, 2, 8, 32)]}, cv=3).fit(F, y)

    def fit(self, X, y):
        self.F_train_, self.y_train_ = self._f(X), np.asarray(y)
        self.clf_ = self._search(self.F_train_, y)
        return self

    def predict(self, X):
        return self.clf_.predict(self._f(X))

    def predict_shots(self, X, shots, rng):
        """Every Pauli expectation value, training and test, estimated from `shots` measurements;
        the settings search is redone on the measured features, as it would be on a processor."""
        from .shots import sample_expval
        clf = self._search(sample_expval(self.F_train_, shots, rng), self.y_train_)
        return clf.predict(sample_expval(self._f(X), shots, rng))


# ---------------------------------------------------------------- teacher at any size
def teacher(n_qubits, n=200, seed=7, local=False):
    """Same recipe as qarena.datasets.quantum_teacher (IQP embedding, 2 random StronglyEntanglingLayers,
    observable Z0 Z1, margin filter), for any number of qubits."""
    import pennylane as qml
    rng = np.random.default_rng(seed)
    X = rng.uniform(*SCALE, size=(4 * n, n_qubits))
    w = rng.normal(0, 1.0, (2, n_qubits, 3))
    dev = qml.device("default.qubit", wires=n_qubits)

    @qml.qnode(dev)
    def f(x):
        qml.IQPEmbedding(x, wires=range(n_qubits), n_repeats=2)
        if local:                     # control: same embedding, local rotations only -> the label
            for layer in range(2):    # depends on the 2-qubit reduced state of qubits 0 and 1 only
                for q in range(n_qubits):
                    qml.Rot(*w[layer, q], wires=q)
        else:
            qml.StronglyEntanglingLayers(w, wires=range(n_qubits))
        return qml.expval(qml.PauliZ(0) @ qml.PauliZ(1))

    y = np.asarray(f(X))
    keep = np.abs(y - np.median(y)) > 0.1 * np.std(y)
    X, y = X[keep][:n], y[keep][:n]
    return X, (y > np.median(y)).astype(int)


# ---------------------------------------------------------------- models
class QKernel:
    def __init__(self, scales=(1.0,), C=1.0):
        self.scales, self.C = scales, C

    def fit(self, X, y):
        best = (-1, None)
        if len(self.scales) > 1:                                # inner CV on the bandwidth
            for c in self.scales:
                K = fidelity_kernel(X, X, c)
                accs = []
                for tr, te in StratifiedKFold(3, shuffle=True, random_state=1).split(X, y):
                    svc = SVC(kernel="precomputed", C=self.C).fit(K[np.ix_(tr, tr)], y[tr])
                    accs.append((svc.predict(K[np.ix_(te, tr)]) == y[te]).mean())
                if np.mean(accs) > best[0]:
                    best = (np.mean(accs), c)
        self.scale_ = best[1] if best[1] is not None else self.scales[0]
        self.X_ = X
        self.svc_ = SVC(kernel="precomputed", C=self.C).fit(fidelity_kernel(X, X, self.scale_), y)
        return self

    def predict(self, X):
        return self.svc_.predict(fidelity_kernel(X, self.X_, self.scale_))


class FourierSurrogate:
    """Classical random features on the IQP frequency structure: cos/sin(ω·u(x) + b) with
    u(x) = (x_j, x_j·x_k), ω sparse with entries in {±1/2, ±1}. Never simulates the circuit."""

    def __init__(self, D=3000, seed=0):
        self.D, self.seed = D, seed

    def _u(self, X):
        n = X.shape[1]
        return np.hstack([X] + [(X[:, j] * X[:, k])[:, None] for j in range(n) for k in range(j + 1, n)])

    def _phi(self, X):
        Z = self._u(X) @ self.W_.T
        return np.hstack([np.cos(Z), np.sin(Z)])

    def fit(self, X, y):
        rng = np.random.default_rng(self.seed)
        dim = self._u(X[:1]).shape[1]
        W = rng.choice([-1, -0.5, 0.5, 1], size=(self.D, dim))
        mask = rng.random((self.D, dim)) < min(1.0, 4 / dim)    # ~4 active coordinates per feature
        self.W_ = W * mask
        self.clf_ = GridSearchCV(make_pipeline(StandardScaler(), LogisticRegression(max_iter=3000)),
                                 {"logisticregression__C": [0.01, 0.1, 1, 10]}, cv=3).fit(self._phi(X), y)
        return self

    def predict(self, X):
        return self.clf_.predict(self._phi(X))


def models():
    return {
        "Quantum kernel": lambda: QKernel(),
        "Quantum kernel + bandwidth": lambda: QKernel(scales=(1.0, 0.5, 0.25, 0.125)),
        "RBF SVM (tuned)": lambda: GridSearchCV(SVC(), {"C": [0.1, 1, 10, 100], "gamma": ["scale", 0.01, 0.1, 1]}, cv=3),
        "IQP-Fourier surrogate (classical)": lambda: FourierSurrogate(),
    }


def concentration(X, scale=1.0):
    K = fidelity_kernel(X, X, scale)
    off = K[~np.eye(len(K), dtype=bool)]
    return float(np.mean(off)), float(np.var(off))


def run(qubits=(4, 6, 8, 10, 12), out_dir="results", n=200):
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "kernel_study.csv")
    rows = []
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["qubits", "model", "accuracy", "std", "kernel_mean", "kernel_var", "detail", "time_s"])
        w.writeheader()
        for nq in qubits:
            X, y = teacher(nq, n)
            km, kv = concentration(X)
            for name, make in models().items():
                t0 = time.perf_counter()
                accs, details = [], []
                for tr, te in StratifiedKFold(5, shuffle=True, random_state=0).split(X, y):
                    m = make().fit(X[tr], y[tr])
                    accs.append(float((m.predict(X[te]) == y[te]).mean()))
                    if hasattr(m, "scale_"):
                        details.append(m.scale_)
                row = {"qubits": nq, "model": name, "accuracy": round(np.mean(accs), 4), "std": round(np.std(accs), 4),
                       "kernel_mean": round(km, 6), "kernel_var": f"{kv:.3e}",
                       "detail": f"bandwidth {np.median(details):g}" if len(set(details)) > 0 and name.endswith("bandwidth") else "",
                       "time_s": round(time.perf_counter() - t0, 1)}
                rows.append(row); w.writerow(row); f.flush()
                print(f"n={nq:<3} {name:<36} {row['accuracy']:.3f} ± {row['std']:.3f}  ⟨k⟩={km:.4f} Var={kv:.2e} {row['detail']}  ({row['time_s']}s)", flush=True)
    print(f"-> {path}")
    return rows


def learning_curve(qubits=(4, 6, 8, 10), sizes=(100, 200, 400, 800, 1600), out_dir="results", local=False):
    """(Quantum kernel, tuned RBF, and the projected quantum kernels of Huang et al. 2021.)"""
    """Accuracy vs number of samples: how many examples does the perfectly aligned quantum kernel need?
    Train on N points, test on 400 fresh points from the same teacher, 3 repetitions."""
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "kernel_curve_local.csv" if local else "kernel_curve.csv")
    test_n = 400
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["qubits", "n_train", "model", "accuracy", "std"])
        w.writeheader()
        for nq in qubits:
            X, y = teacher(nq, max(sizes) + test_n, local=local)
            for N in sizes:
                for name, make in (("Quantum kernel", lambda: QKernel()), ("RBF SVM (tuned)", models()["RBF SVM (tuned)"]),
                                   ("Projected kernel, 1-qubit", lambda: ProjectedKernel(1)), ("Projected kernel, 2-qubit", lambda: ProjectedKernel(2))):
                    accs = []
                    for rep in range(3):
                        idx = np.random.default_rng(100 * rep + N).permutation(len(X))
                        te, tr = idx[:test_n], idx[test_n:test_n + N]
                        if len(set(y[tr])) < 2:
                            continue
                        m = make().fit(X[tr], y[tr])
                        accs.append(float((m.predict(X[te]) == y[te]).mean()))
                    row = {"qubits": nq, "n_train": N, "model": name, "accuracy": round(np.mean(accs), 4), "std": round(np.std(accs), 4)}
                    w.writerow(row); f.flush()
                    print(f"n={nq:<3} N={N:<5} {name:<26} {row['accuracy']:.3f} ± {row['std']:.3f}", flush=True)
    print(f"-> {path}")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--qubits", type=int, nargs="+", default=[4, 6, 8, 10, 12])
    ap.add_argument("--out", default="results")
    ap.add_argument("--curve", action="store_true", help="learning curves (accuracy vs number of samples)")
    ap.add_argument("--local", action="store_true", help="control teacher whose label depends on a 2-qubit reduced state only")
    a = ap.parse_args(argv)
    if a.curve:
        learning_curve(out_dir=a.out, sizes=(100, 400, 1600) if a.local else (100, 200, 400, 800, 1600), local=a.local)
    else:
        run(a.qubits, a.out)


if __name__ == "__main__":
    main()
