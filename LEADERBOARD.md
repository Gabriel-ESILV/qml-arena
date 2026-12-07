# QML-Bench v1.1 leaderboard (protocol v1.0)

Stratified 5-fold cross-validation, same folds for every model. Mean test accuracy. Submit your own model: see [submissions/README.md](submissions/README.md).

| # | Model | Family | Author | moons | circles | iris_hard | breast_cancer | quantum_teacher | Overall |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Quantum kernel (IQP) | quantum | qml-arena baselines | 0.895 | 0.960 | 0.930 | 0.912 | 0.765 | **0.892** |
| 2 | RBF SVM, tuned | classical | qml-arena baselines | 0.990 | 1.000 | 0.930 | 0.952 | 0.585 | **0.891** |
| 3 | RBF SVM | classical | qml-arena baselines | 0.955 | 1.000 | 0.940 | 0.948 | 0.600 | **0.889** |
| 4 | Projected kernel, 2-qubit | quantum | qml-arena baselines | 0.985 | 0.990 | 0.910 | 0.892 | 0.655 | **0.886** |
| 5 | MLP (matched budget) | classical | qml-arena baselines | 0.960 | 0.970 | 0.950 | 0.936 | 0.545 | **0.872** |
| 6 | Data re-uploading | quantum | qml-arena baselines | 0.865 | 1.000 | 0.950 | 0.928 | 0.560 | **0.861** |
| 7 | Projected kernel, 1-qubit | quantum | qml-arena baselines | 0.980 | 0.975 | 0.870 | 0.876 | 0.590 | **0.858** |
| 8 | VQC | quantum | qml-arena baselines | 0.860 | 0.995 | 0.950 | 0.920 | 0.560 | **0.857** |
| 9 | Logistic regression | classical | qml-arena baselines | 0.860 | 0.380 | 0.950 | 0.948 | 0.565 | **0.741** |

## Versions

- **v1.1** (2026-12-07): Three new baselines: projected quantum kernels on 1-qubit and on 1- and 2-qubit reduced states (Huang et al. 2021), and a tuned RBF SVM with the same tuning budget, so tuned quantum and tuned classical kernels are compared fairly.
- **v1.0** (2026-12-02): Six baselines: quantum kernel (IQP), VQC, data re-uploading, RBF SVM, matched MLP, logistic regression.
