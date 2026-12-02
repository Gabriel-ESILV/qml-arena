"""Logistic regression — QML-Bench baseline."""
from sklearn.linear_model import LogisticRegression

META = {
    "name": "Logistic regression",
    "author": "qml-arena baselines",
    "family": "classical",
    "description": 'Linear baseline (scikit-learn, L2, C = 1).',
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
}


def make_model(n_features):
    return LogisticRegression(max_iter=2000)


def n_params(model):
    return model.coef_.size + model.intercept_.size
