# Submit a model to QML-Bench

QML-Bench is an open leaderboard: quantum, classical or hybrid models, evaluated with the **same protocol and the same folds**. Can your quantum model beat the classical baselines? Prove it.

## In four steps

1. Fork the repository and copy `submissions/_template/` to `submissions/<your-model>/` (lowercase, dashes).
2. Edit `submission.py`: fill in `META` and make `make_model(n_features)` return a fresh, unfitted model with `fit(X, y)` and `predict(X)`. Anything goes: PennyLane, Qiskit, scikit-learn, PyTorch… If you need an extra package, add it to `requirements.txt` in your folder and say so in the pull request.
3. Check it locally:
   ```bash
   pip install -e ".[dev]"
   python -m qarena.bench check
   python -m qarena.bench evaluate submissions/<your-model> --quick   # fast smoke test
   python -m qarena.bench evaluate submissions/<your-model>           # the real protocol
   ```
4. Open a pull request with only your folder (do not commit `results.json`). The CI evaluates it and prints your scores in the job summary. Once merged, the bot publishes it on the leaderboard.

## Leaderboard versions

- **v1.3** (2026-12-11): shots track. Quantum models are also scored with every quantity a processor would measure (kernel entries, Pauli expectations, the output ⟨Z⟩) estimated from 1,024 shots. Same folds and fitted models; exact scores unchanged. On the site, a switch shows either reading.
- **v1.2** (2026-12-10): protocol v1.1. The 5-fold cross-validation is repeated 5 times with different shuffles: 25 folds per dataset instead of 5, so a gap of one or two points can be told apart from the luck of one split. Repeat 0 is exactly the v1.0 split. Every baseline was re-evaluated; `results.json` now keeps the 25 fold scores.
- **v1.1** (2026-12-07): three new baselines, the projected quantum kernels on 1-qubit and on 1- and 2-qubit reduced states (Huang et al. 2021), and an RBF SVM tuned with the same budget (inner 3-fold CV on C and gamma), so tuned quantum and tuned classical kernels are compared fairly. Protocol unchanged: every score stays comparable.
- **v1.0** (2026-12-02): six baselines.

A minor version adds baselines; a new protocol version re-evaluates everything.

## Protocol v1.1

| | |
|---|---|
| Datasets | `moons`, `circles` (2 features), `iris_hard`, `breast_cancer`, `quantum_teacher` (4 features); features scaled to [0, π], one feature per qubit |
| Evaluation | stratified 5-fold cross-validation repeated 5 times: repeat *r* uses `shuffle=True`, `random_state=r` (repeat 0 = the v1.0 folds). 25 folds, identical for everybody |
| Model | a fresh model from `make_model()` for every fold; the test fold is never seen during `fit` |
| Score | mean test accuracy over the 25 folds per dataset; overall = mean over the five datasets. `results.json` also keeps every fold score and the spread between the 5 repeats |
| Limits | at most 10 minutes of training per fold (and 2 hours for the whole run) on a GitHub runner (2 CPUs); simulators only (real hardware runs are welcome as a separate note in the PR) |
| Integrity | `results.json` stores the SHA-256 of `submission.py`; changing the code invalidates the score until the CI re-evaluates it |

## Fair play

- Report the number of trainable parameters with `n_params(model)` when it makes sense.
- No tuning on the test folds. Inner cross-validation on the training fold is fine (see `matched-mlp`).
- If your model wins, great: explain why in `description` and link your write-up in `url`.

## Optional: the shots track

To be scored "like on a processor", a quantum model can define `predict_shots(X, shots, rng)`: the same predictions as `predict(X)`, but with every probability or expectation value the circuit outputs replaced by its estimate from `shots` measurements, drawn from the NumPy generator `rng` (the protocol passes `shots=1024` and a seeded generator per fold, so the run is reproducible). `qarena.shots` has the helpers (`sample_prob`, `sample_expval`, `sample_gram`); the baselines in `qarena/models.py` and `qarena/kernel_study.py` show how. A quantum model without it is ranked normally and listed as "not measured" in that track. Classical models measure nothing, so they keep their score.
