"""Data re-uploading — QML-Bench baseline."""
from qarena.models import ReUploading

META = {
    "name": "Data re-uploading",
    "author": "qml-arena baselines",
    "family": "quantum",
    "description": 'Data re-encoded at every layer with a learned scale (Pérez-Salinas et al. 2020), 3 layers.',
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
}


def make_model(n_features):
    return ReUploading(n_layers=3, steps=100, lr=0.1)


def n_params(model):
    return getattr(model, "n_params", None)
