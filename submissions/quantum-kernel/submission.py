"""Quantum kernel (IQP) — QML-Bench baseline."""
from qarena.models import QuantumKernelSVM

META = {
    "name": "Quantum kernel (IQP)",
    "author": "qml-arena baselines",
    "family": "quantum",
    "description": 'Fidelity kernel of an IQP feature map (Havlíček et al. 2019), then an SVM.',
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
}


def make_model(n_features):
    return QuantumKernelSVM(n_repeats=2)


def n_params(model):
    svc = getattr(model, "svc_", None)
    return len(svc.support_) + 1 if svc is not None else None
