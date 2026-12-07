"""Tuned RBF SVM — QML-Bench baseline (added in v1.1).

Same tuning budget as the projected-kernel baselines: C and gamma chosen by inner 3-fold
cross-validation on the training fold, so the quantum and classical kernels are compared fairly."""
import numpy as np
from sklearn.model_selection import GridSearchCV
from sklearn.svm import SVC

META = {
    "name": "RBF SVM, tuned",
    "author": "qml-arena baselines",
    "family": "classical",
    "description": "RBF SVM with C and gamma chosen by inner 3-fold CV (same budget as the projected kernels).",
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
    "since": "1.1",
}


class TunedRBF:
    def fit(self, X, y):
        g0 = 1.0 / (X.shape[1] * X.var())          # sklearn's gamma="scale"
        self.clf_ = GridSearchCV(SVC(kernel="rbf"), {"C": [1, 10], "gamma": [g0 * k for k in (0.25, 1, 4, 16)]}, cv=3).fit(X, y)
        return self

    def predict(self, X):
        return self.clf_.predict(X)


def make_model(n_features):
    return TunedRBF()


def n_params(model):
    clf = getattr(model, "clf_", None)
    return len(clf.best_estimator_.support_) + 1 if clf is not None else None
