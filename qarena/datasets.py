"""Jeux de données du benchmark, tous ramenés à 2 ou 4 variables dans [0, π] (= nombre de qubits).

Le dernier dataset, « quantum_teacher », est volontairement généré PAR un circuit quantique :
c'est le seul cas où la littérature s'attend à un avantage des modèles quantiques. Il sert de témoin.
"""
import numpy as np
import pennylane as qml
from sklearn.datasets import make_moons, make_circles, load_iris, load_breast_cancer
from sklearn.decomposition import PCA
from sklearn.preprocessing import MinMaxScaler, StandardScaler

SCALE = (0.0, np.pi)


def _scale(X):
    return MinMaxScaler(SCALE).fit_transform(X)


def moons(n=200, seed=0):
    X, y = make_moons(n, noise=0.15, random_state=seed)
    return _scale(X), y


def circles(n=200, seed=0):
    X, y = make_circles(n, noise=0.08, factor=0.5, random_state=seed)
    return _scale(X), y


def iris_hard(seed=0):
    """Versicolor vs virginica : la paire d'Iris qui n'est PAS linéairement séparable."""
    d = load_iris()
    mask = d.target > 0
    return _scale(d.data[mask]), (d.target[mask] == 2).astype(int)


def breast_cancer_pca4(n=250, seed=0):
    """Diagnostic de tumeur (30 variables) compressé en 4 composantes principales."""
    d = load_breast_cancer()
    rng = np.random.default_rng(seed)
    idx = rng.choice(len(d.target), size=n, replace=False)
    X = PCA(4, random_state=seed).fit_transform(StandardScaler().fit_transform(d.data))[idx]
    return _scale(X), d.target[idx]


def quantum_teacher(n=200, n_qubits=4, seed=7):
    """Étiquettes produites par un circuit IQP aléatoire (structure de données « nativement quantique »)."""
    rng = np.random.default_rng(seed)
    X = rng.uniform(*SCALE, size=(4 * n, n_qubits))
    w = rng.normal(0, 1.0, (2, n_qubits, 3))
    dev = qml.device("default.qubit", wires=n_qubits)

    @qml.qnode(dev)
    def teacher(x):
        qml.IQPEmbedding(x, wires=range(n_qubits), n_repeats=2)
        qml.StronglyEntanglingLayers(w, wires=range(n_qubits))
        return qml.expval(qml.PauliZ(0) @ qml.PauliZ(1))

    f = np.asarray(teacher(X))
    keep = np.abs(f - np.median(f)) > 0.1 * np.std(f)     # marge : on retire les points ambigus
    X, f = X[keep][:n], f[keep][:n]
    return X, (f > np.median(f)).astype(int)


DATASETS = {
    "moons": moons,
    "circles": circles,
    "iris_hard": iris_hard,
    "breast_cancer": breast_cancer_pca4,
    "quantum_teacher": quantum_teacher,
}
