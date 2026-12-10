# QML-Bench v1.3 leaderboard (protocol v1.1)

Stratified 5-fold cross-validation repeated 5 times (25 folds), same folds for every model. Mean test accuracy. Submit your own model: see [submissions/README.md](submissions/README.md).

| # | Model | Family | Author | moons | circles | iris_hard | breast_cancer | quantum_teacher | Overall |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Quantum kernel (IQP) | quantum | qml-arena baselines | 0.896 | 0.952 | 0.928 | 0.903 | 0.767 | **0.889** |
| 2 | Projected kernel, 2-qubit | quantum | qml-arena baselines | 0.984 | 0.990 | 0.904 | 0.903 | 0.661 | **0.888** |
| 3 | RBF SVM, tuned | classical | qml-arena baselines | 0.988 | 1.000 | 0.940 | 0.940 | 0.564 | **0.886** |
| 4 | RBF SVM | classical | qml-arena baselines | 0.955 | 1.000 | 0.934 | 0.942 | 0.568 | **0.880** |
| 5 | MLP (matched budget) | classical | qml-arena baselines | 0.936 | 0.970 | 0.952 | 0.938 | 0.540 | **0.867** |
| 6 | Data re-uploading | quantum | qml-arena baselines | 0.869 | 1.000 | 0.946 | 0.925 | 0.544 | **0.857** |
| 7 | Projected kernel, 1-qubit | quantum | qml-arena baselines | 0.984 | 0.986 | 0.864 | 0.861 | 0.586 | **0.856** |
| 8 | VQC | quantum | qml-arena baselines | 0.854 | 0.995 | 0.942 | 0.920 | 0.558 | **0.854** |
| 9 | Logistic regression | classical | qml-arena baselines | 0.866 | 0.433 | 0.940 | 0.951 | 0.561 | **0.750** |

## Versions

- **v1.3** (2026-12-11): Shots track: quantum models are also scored with every quantity a processor would measure (kernel entries, Pauli expectations, the output ⟨Z⟩) estimated from 1,024 shots instead of computed exactly. Same folds, same fitted models; classical models measure nothing, so their score is unchanged.
- **v1.2** (2026-12-10): Protocol v1.1: the 5-fold cross-validation is repeated 5 times with different shuffles (25 folds per dataset, repeat 0 = the v1.0 folds), so differences of one or two points can be told apart from the luck of one split.
- **v1.1** (2026-12-07): Three new baselines: projected quantum kernels on 1-qubit and on 1- and 2-qubit reduced states (Huang et al. 2021), and a tuned RBF SVM with the same tuning budget, so tuned quantum and tuned classical kernels are compared fairly.
- **v1.0** (2026-12-02): Six baselines: quantum kernel (IQP), VQC, data re-uploading, RBF SVM, matched MLP, logistic regression.
