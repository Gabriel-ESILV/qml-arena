"""RBF SVM — QML-Bench baseline."""
from sklearn.svm import SVC

META = {
    "name": "RBF SVM",
    "author": "qml-arena baselines",
    "family": "classical",
    "description": 'Kernel SVM with an RBF kernel, C = 1, gamma = "scale".',
    "url": "https://github.com/Gabriel-ESILV/qml-arena",
}


def make_model(n_features):
    return SVC(kernel="rbf", C=1.0)


def n_params(model):
    return len(model.support_) + 1
