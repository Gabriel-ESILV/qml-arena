"""L'envoi groupé vers IBM doit reproduire exactement le simulateur (testé sur un simulateur Qiskit local)."""
import numpy as np
import pytest
from sklearn.model_selection import train_test_split

pytest.importorskip("qiskit_aer")
pytest.importorskip("pennylane_qiskit")

from qiskit_aer import AerSimulator

from qarena.datasets import DATASETS
from qarena.hardware import run_batched
from qarena.models import ReUploading


def test_batched_job_matches_simulator_and_folding_preserves_result():
    X, y = DATASETS["breast_cancer"]()
    Xtr, Xte, ytr, _ = train_test_split(X, y, test_size=0.3, stratify=y, random_state=0)
    m = ReUploading(n_layers=2, steps=20).fit(Xtr, ytr)
    ideal = m.decision_function(Xte[:4]) - m.bias_
    evs = run_batched(m, Xte[:4], AerSimulator(), shots=10 ** 6, scales=[1, 3])
    assert evs.shape == (2, 4)
    assert np.allclose(evs[0], ideal, atol=0.01)      # conversion PennyLane -> Qiskit exacte
    assert np.allclose(evs[1], ideal, atol=0.01)      # circuit plié ×3 = même calcul sans bruit
