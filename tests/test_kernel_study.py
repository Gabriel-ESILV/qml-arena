"""The NumPy IQP kernel of qarena.kernel_study must match PennyLane's IQPEmbedding."""
import numpy as np

from qarena.kernel_study import fidelity_kernel, teacher
from qarena.models import QuantumKernelSVM
from qarena.datasets import quantum_teacher


def test_numpy_iqp_kernel_matches_pennylane():
    rng = np.random.default_rng(0)
    for n in (2, 3, 4):
        A, B = rng.uniform(0, np.pi, (5, n)), rng.uniform(0, np.pi, (4, n))
        qk = QuantumKernelSVM(); qk.n_qubits_ = n
        np.testing.assert_allclose(fidelity_kernel(A, B), qk.kernel(A, B), atol=1e-10)


def test_teacher_matches_the_arena_dataset():
    X1, y1 = teacher(4)
    X2, y2 = quantum_teacher()
    np.testing.assert_allclose(X1, X2) and np.testing.assert_array_equal(y1, y2)
