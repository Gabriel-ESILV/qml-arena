"""Finite measurement budget ("shots"), as on a real quantum processor.

A simulator gives exact probabilities and expectation values; a processor only estimates them from
`shots` repetitions of the circuit. These helpers turn exact values into estimates with the right
statistics: a probability p measured with S shots is Binomial(S, p) / S, and an expectation value
⟨P⟩ ∈ [−1, 1] of a Pauli observable is 2 · Binomial(S, (1 + ⟨P⟩) / 2) / S − 1. Each value is sampled
independently (one circuit per kernel entry or per measured observable).
"""
import numpy as np

SHOTS = 1024


def sample_prob(p, shots, rng):
    p = np.clip(np.asarray(p, dtype=float), 0.0, 1.0)
    return rng.binomial(shots, p) / shots


def sample_expval(e, shots, rng):
    e = np.clip(np.asarray(e, dtype=float), -1.0, 1.0)
    return 2.0 * rng.binomial(shots, (1.0 + e) / 2.0) / shots - 1.0


def sample_gram(K, shots, rng):
    """Training Gram matrix of a fidelity kernel measured on a processor: one circuit per pair (i < j),
    so the estimate stays symmetric; the diagonal is k(x, x) = 1 and needs no circuit."""
    K = np.asarray(K, dtype=float)
    iu = np.triu_indices(len(K), 1)
    S = np.eye(len(K))
    S[iu] = sample_prob(K[iu], shots, rng)
    return S + np.triu(S, 1).T
