# QML-Bench leaderboard (protocol v1.0)

Stratified 5-fold cross-validation, same folds for every model. Mean test accuracy. Submit your own model: see [submissions/README.md](submissions/README.md).

| # | Model | Family | Author | moons | circles | iris_hard | breast_cancer | quantum_teacher | Overall |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Quantum kernel (IQP) | quantum | qml-arena baselines | 0.895 | 0.960 | 0.930 | 0.912 | 0.765 | **0.892** |
| 2 | RBF SVM | classical | qml-arena baselines | 0.955 | 1.000 | 0.940 | 0.948 | 0.600 | **0.889** |
| 3 | MLP (matched budget) | classical | qml-arena baselines | 0.960 | 0.970 | 0.950 | 0.936 | 0.545 | **0.872** |
| 4 | Data re-uploading | quantum | qml-arena baselines | 0.865 | 1.000 | 0.950 | 0.928 | 0.560 | **0.861** |
| 5 | VQC | quantum | qml-arena baselines | 0.860 | 0.995 | 0.950 | 0.920 | 0.560 | **0.857** |
| 6 | Logistic regression | classical | qml-arena baselines | 0.860 | 0.380 | 0.950 | 0.948 | 0.565 | **0.741** |
