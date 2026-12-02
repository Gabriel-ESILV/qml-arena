"""MLP (matched budget) — QML-Bench baseline."""
from qarena.benchmark import LAYERS, matched_mlp

META = {
    "name": "MLP (matched budget)",
    "author": "qml-arena baselines",
    "family": "classical",
    "description": 'One hidden layer, sized to the parameter budget of the re-uploading circuit; solver and activation chosen by inner 3-fold CV.',
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
}


def make_model(n_features):
    model, _ = matched_mlp(n_features, LAYERS * n_features * 4 + 1)
    return model


def n_params(model):
    m = model.best_estimator_
    return sum(w.size for w in m.coefs_) + sum(b.size for b in m.intercepts_)
