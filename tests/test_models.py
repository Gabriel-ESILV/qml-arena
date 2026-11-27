import numpy as np
import pytest
from sklearn.model_selection import train_test_split

from qarena.datasets import DATASETS
from qarena.models import VQC, ReUploading, QuantumKernelSVM


@pytest.fixture(scope="module")
def circles():
    X, y = DATASETS["circles"](n=120)
    return train_test_split(X, y, test_size=0.3, stratify=y, random_state=0)


@pytest.mark.parametrize("Model", [VQC, ReUploading])
def test_variational_models_learn(Model, circles):
    Xtr, Xte, ytr, yte = circles
    m = Model(n_layers=3, steps=60).fit(Xtr, ytr)
    assert m.loss_curve_[-1] < m.loss_curve_[0]            # la perte baisse
    assert (m.predict(Xte) == yte).mean() > 0.8


def test_kernel_is_valid(circles):
    Xtr, Xte, ytr, yte = circles
    m = QuantumKernelSVM().fit(Xtr, ytr)
    K = m.kernel(Xtr[:10], Xtr[:10])
    assert np.allclose(np.diag(K), 1, atol=1e-6)            # fidélité d'un état avec lui-même
    assert np.allclose(K, K.T, atol=1e-6) and (K >= -1e-9).all()
    assert (m.predict(Xte) == yte).mean() > 0.8


def test_noise_shrinks_signal(circles):
    Xtr, Xte, ytr, yte = circles
    m = ReUploading(n_layers=2, steps=30).fit(Xtr, ytr)
    s0 = np.abs(m.decision_function(Xte, noise=0.0) - m.bias_).mean()
    s1 = np.abs(m.decision_function(Xte, noise=0.1) - m.bias_).mean()
    assert s1 < 0.8 * s0


def test_datasets_shapes_and_scaling():
    for name, loader in DATASETS.items():
        X, y = loader()
        assert X.shape[1] in (2, 4) and set(np.unique(y)) == {0, 1}
        assert X.min() >= -1e-9 and X.max() <= np.pi + 1e-9, name
