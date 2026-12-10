"""Quantum classifiers (PennyLane) with a scikit-learn-style API.

The three families most studied in the QML literature:
  - VQC              : angle encoding + trainable entangling layers (Schuld et al. 2020)
  - ReUploading      : the data are re-injected at every layer (Pérez-Salinas et al. 2020),
                       which increases expressivity (richer Fourier series)
  - QuantumKernelSVM : fidelity kernel |<φ(x')|φ(x)>|² (Havlíček et al. 2019) + classical SVM

Labels are expected in {0, 1}. Data must be scaled to [0, π].
"""
import time

import numpy as np
import pennylane as qml
from pennylane import numpy as pnp
from sklearn.base import BaseEstimator, ClassifierMixin
from sklearn.svm import SVC


def depolarize(n_qubits, p):
    """Depolarizing noise on every qubit (a simple model of a NISQ processor)."""
    if p > 0:
        for w in range(n_qubits):
            qml.DepolarizingChannel(p, wires=w)


def make_device(n_qubits, noise=0.0, shots=None):
    name = "default.mixed" if noise > 0 else "default.qubit"
    return qml.device(name, wires=n_qubits, shots=shots)


class _VariationalBase(BaseEstimator, ClassifierMixin):
    """Shared training: output <Z0> + bias, squared loss on ±1 targets, Adam."""

    def __init__(self, n_layers=3, steps=80, lr=0.1, seed=0, noise=0.0, shots=None):
        self.n_layers, self.steps, self.lr, self.seed = n_layers, steps, lr, seed
        self.noise, self.shots = noise, shots

    # to define: _weight_shape(), _circuit(weights, x, noise)
    def _qnode(self, noise=0.0, shots=None):
        dev = make_device(self.n_qubits_, noise, shots)

        @qml.qnode(dev, diff_method="best" if noise == 0 and shots is None else "parameter-shift")
        def circuit(weights, x):
            self._circuit(weights, x, noise)
            return qml.expval(qml.PauliZ(0))
        return circuit

    def fit(self, X, y):
        X = np.asarray(X, dtype=float)
        self.n_qubits_ = X.shape[1]
        rng = np.random.default_rng(self.seed)
        w = pnp.array(rng.normal(0, 0.5, self._weight_shape()), requires_grad=True)
        b = pnp.array(0.0, requires_grad=True)
        t = pnp.array(2.0 * np.asarray(y) - 1.0, requires_grad=False)   # {0,1} -> {-1,+1}
        Xp = pnp.array(X, requires_grad=False)
        circ = self._qnode()
        opt = qml.AdamOptimizer(self.lr)
        cost = lambda w, b: pnp.mean((circ(w, Xp) + b - t) ** 2)
        self.loss_curve_, t0 = [], time.perf_counter()
        for _ in range(self.steps):
            (w, b), loss = opt.step_and_cost(cost, w, b)
            self.loss_curve_.append(float(loss))
        self.fit_time_ = time.perf_counter() - t0
        self.weights_, self.bias_ = w, b
        self.classes_ = np.array([0, 1])
        return self

    def decision_function(self, X, noise=None, shots=None):
        noise = self.noise if noise is None else noise
        shots = self.shots if shots is None else shots
        circ = self._qnode(noise, shots)
        X = np.asarray(X, dtype=float)
        out = np.asarray(circ(self.weights_, pnp.array(X, requires_grad=False)), dtype=float)
        return out.reshape(-1) + float(self.bias_)

    def predict(self, X, **kw):
        return (self.decision_function(X, **kw) > 0).astype(int)

    def predict_shots(self, X, shots, rng):
        """Trained on a simulator, deployed on a processor: ⟨Z0⟩ estimated from `shots` measurements."""
        from .shots import sample_expval
        z = self.decision_function(X, noise=0.0) - float(self.bias_)
        return (sample_expval(z, shots, rng) + float(self.bias_) > 0).astype(int)

    @property
    def n_params(self):
        return int(np.prod(self._weight_shape())) + 1


class VQC(_VariationalBase):
    """Encodage d'angles une seule fois, puis L couches StronglyEntangling."""

    def _weight_shape(self):
        return qml.StronglyEntanglingLayers.shape(n_layers=self.n_layers, n_wires=self.n_qubits_)

    def _circuit(self, weights, x, noise):
        nq = self.n_qubits_
        qml.AngleEmbedding(x, wires=range(nq), rotation="Y")
        depolarize(nq, noise)
        for layer in range(self.n_layers):
            qml.StronglyEntanglingLayers(weights[layer:layer + 1], wires=range(nq))
            depolarize(nq, noise)


class ReUploading(_VariationalBase):
    """Data re-uploading: at every layer, RY(s·x) with a trainable scale s, then Rot + a CNOT ring."""

    def _weight_shape(self):
        return (self.n_layers, self.n_qubits_, 4)      # 1 scale + 3 Rot angles per qubit and per layer

    def _circuit(self, weights, x, noise):
        nq = self.n_qubits_
        for layer in range(self.n_layers):
            for q in range(nq):
                qml.RY(weights[layer, q, 0] * x[..., q], wires=q)
                qml.Rot(weights[layer, q, 1], weights[layer, q, 2], weights[layer, q, 3], wires=q)
            if nq > 1:
                for q in range(nq):
                    qml.CNOT(wires=[q, (q + 1) % nq])
            depolarize(nq, noise)


class QuantumKernelSVM(BaseEstimator, ClassifierMixin):
    """SVM on the fidelity quantum kernel, IQP encoding (hard to simulate classically at scale)."""

    def __init__(self, n_repeats=2, C=1.0, noise=0.0):
        self.n_repeats, self.C, self.noise = n_repeats, C, noise

    def _kernel_qnode(self, noise, shots=None):
        dev = make_device(self.n_qubits_, noise, shots)

        @qml.qnode(dev)
        def overlap(x1, x2):
            qml.IQPEmbedding(x1, wires=range(self.n_qubits_), n_repeats=self.n_repeats)
            depolarize(self.n_qubits_, noise)
            qml.adjoint(qml.IQPEmbedding)(x2, wires=range(self.n_qubits_), n_repeats=self.n_repeats)
            depolarize(self.n_qubits_, noise)
            return qml.probs(wires=range(self.n_qubits_))
        return overlap

    def kernel(self, A, B, noise=None, shots=None):
        noise = self.noise if noise is None else noise
        circ = self._kernel_qnode(noise, shots)
        K = np.zeros((len(A), len(B)))
        for j, b in enumerate(B):            # broadcasting sur toutes les lignes de A
            K[:, j] = np.asarray(circ(np.asarray(A), b))[:, 0]
        return K

    def fit(self, X, y):
        X = np.asarray(X, dtype=float)
        self.n_qubits_ = X.shape[1]
        t0 = time.perf_counter()
        self.X_train_, self.y_train_ = X, np.asarray(y)
        self.K_train_ = self.kernel(X, X, noise=0.0)
        self.svc_ = SVC(kernel="precomputed", C=self.C).fit(self.K_train_, y)
        self.fit_time_ = time.perf_counter() - t0
        self.classes_ = self.svc_.classes_
        return self

    def decision_function(self, X, noise=None, shots=None):
        return self.svc_.decision_function(self.kernel(np.asarray(X, float), self.X_train_, noise, shots))

    def predict(self, X, noise=None, shots=None):
        return self.svc_.predict(self.kernel(np.asarray(X, float), self.X_train_, noise, shots))

    def predict_shots(self, X, shots, rng):
        """Every kernel entry, training and test, estimated from `shots` measurements of the all-zero outcome."""
        from .shots import sample_gram, sample_prob
        svc = SVC(kernel="precomputed", C=self.C).fit(sample_gram(self.K_train_, shots, rng), self.y_train_)
        return svc.predict(sample_prob(self.kernel(np.asarray(X, float), self.X_train_, noise=0.0), shots, rng))

    @property
    def n_params(self):
        return len(self.svc_.support_) + 1     # coefficients duaux non nuls + biais
