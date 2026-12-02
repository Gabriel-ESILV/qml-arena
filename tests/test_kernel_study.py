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


def test_rdm_features_match_pennylane():
    import pennylane as qml
    from qarena.kernel_study import iqp_states, rdm_features
    x = np.array([0.3, 1.7, 2.4])
    dev = qml.device("default.qubit", wires=3)

    @qml.qnode(dev)
    def obs(P, Q):
        qml.IQPEmbedding(x, wires=range(3), n_repeats=2)
        return qml.expval(P(0) @ Q(2)) if Q else qml.expval(P(1))
    f = rdm_features(iqp_states(x[None]), 3, order=2)[0]
    # input x_j drives qubit j in both conventions, so qubit j <-> PennyLane wire j (only basis labels differ)
    names = {qml.PauliX: "X", qml.PauliY: "Y", qml.PauliZ: "Z"}
    for P in names:
        assert abs(f[1 * 3 + "XYZ".index(names[P])] - obs(P, None)) < 1e-10      # single qubit 1 = wire 1
    # pair (qubit 0, qubit 2) = (wire 2, wire 0): feature index after 9 singles: pairs (0,1),(0,2),(1,2)
    for P in names:
        for Q in names:
            k = 9 + 9 * 1 + 3 * "XYZ".index(names[P]) + "XYZ".index(names[Q])     # pair (0,2): P on qubit 0, Q on qubit 2
            assert abs(f[k] - obs(P, Q)) < 1e-10                                      # P on wire 0, Q on wire 2
