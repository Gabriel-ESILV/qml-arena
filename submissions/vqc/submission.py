"""VQC — QML-Bench baseline."""
from qarena.models import VQC

META = {
    "name": "VQC",
    "author": "qml-arena baselines",
    "family": "quantum",
    "description": 'Angle encoding then 3 StronglyEntanglingLayers, trained with Adam (PennyLane, exact simulation).',
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
}


def make_model(n_features):
    return VQC(n_layers=3, steps=100, lr=0.1)


def n_params(model):
    return getattr(model, "n_params", None)
