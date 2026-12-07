"""Projected quantum kernel on 1-qubit reduced states — QML-Bench baseline (added in v1.1)."""
from qarena.kernel_study import ProjectedKernel

META = {
    "name": "Projected kernel, 1-qubit",
    "author": "qml-arena baselines",
    "family": "quantum",
    "description": "IQP feature map, then an RBF SVM on the 1-qubit reduced states (Bloch vectors) (Huang et al. 2021). C and gamma chosen by inner 3-fold CV.",
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
    "since": "1.1",
}


def make_model(n_features):
    return ProjectedKernel(order=1)


def n_params(model):
    clf = getattr(model, "clf_", None)
    return len(clf.best_estimator_.support_) + 1 if clf is not None else None
