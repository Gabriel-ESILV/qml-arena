# qml-arena — roadmap (2026-2027)

**Vision.** Become *the* honest reference for “does quantum machine learning beat classical?”: an open benchmark anyone can enter, measurements on real quantum hardware repeated over time, and at least one result nobody had before, written up as a preprint.

Each working session follows the same recipe: **one visible “wow” piece + one measured, validated result + one clean-up** so the whole stays readable. This file is read at the start of every session and updated at the end.

## Done

| Date | What |
|---|---|
| 2026-11-27 | Arena (6 models × 5 datasets), noise and shot studies, ZNE, barren plateaus to 16 qubits, **20 patients classified on ibm_kingston** (156 qubits) |
| 2026-11-29 | Site in English by default, French under `/fr/` |
| 2026-12-01 | Live demos: “Draw your data” fight (6 models in JS, checked against PennyLane/scikit-learn), 3D loss landscape to 18 qubits. New result: **noise-induced barren plateaus** (variance ÷ (1 − 4p/3)⁻⁶ per layer, same on 4 and 6 qubits) |
| 2026-12-02 | Research question, part 3: **control experiment confirms the locality rule** (local label: 2-RDM projected kernel 0.98→0.92 from 4 to 10 qubits, fidelity kernel → 0.57; Figure 12). **Preprint draft** “Locality decides” in `paper/` (5 pages, LaTeX, figures from results) |
| 2026-12-02 | Research question, part 2: **projected quantum kernels** (1- and 2-qubit RDMs, Huang et al. 2021): more frugal at 4 qubits, behind from 6 qubits; local = trainable but blind to the global observable, global = matched but concentrated (Figure 11) |
| 2026-12-02 | Research question, part 1: **the quantum kernel's advantage on quantum data costs exponentially many examples** (4→12 qubits, learning curves, kernel concentration); `qarena/kernel_study.py`, Figure 10 |
| 2026-12-02 | **QML-Bench v1.0**: frozen protocol, submissions by pull request, CI evaluation, bot-published leaderboard, 6 baselines |

## The year

### Q1 · Dec–Feb — Hardware observatory
- [ ] **Noise-induced plateau on real hardware**: gradient variance vs depth (L = 1…12, 4 qubits) on ibm_kingston, compared with Figure 9. *Needs IBM credit (back on 25 Dec).*
- [ ] Monthly hardware run, same circuits every month → a living chart of IBM processors' effective noise over time (`results/observatory/YYYY-MM.json`, chart on the site).
- [ ] ZNE on hardware with the batched job (already implemented, never run for real).
- [ ] QML-Bench: announce it (Reddit r/QuantumComputing, PennyLane forum, LinkedIn) and get the **first outside submission**.

### Q2 · Mar–May — Scale and the research question
- [ ] 20–30 qubits: tensor-network or GPU simulation (PennyLane lightning / qiskit-aer MPS) for the arena and the landscape.
- [ ] **Research question**: on `quantum_teacher`, the IQP quantum kernel wins (0.77 vs 0.60). Can a *classical* model with the right inductive bias (random Fourier features of the IQP map, classical shadows, Pauli-path simulation) match it? Measure how the gap evolves from 4 to 20 qubits. Clear answer either way → preprint.
- [ ] QML-Bench v1.1: larger datasets (MNIST-PCA, a physics dataset), a “hardware track” for results obtained on real processors.

### Q3 · Jun–Aug — Write and show
- [ ] arXiv preprint: draft “Locality decides” written (2026-12-02); to strengthen, get read, then submit (arXiv needs an endorser for a first quant-ph submission).
- [ ] Submission to a student/poster track (e.g. IEEE Quantum Week) or a workshop.
- [ ] A talk at a Paris meetup (PyData Paris, Paris Quantum Computing meetup) and a long-form blog post.

### Q4 · Sep–Nov — Become a reference
- [ ] QML-Bench v2 with community-proposed datasets; yearly “state of QML vs classical” summary.
- [ ] Video walkthrough of the site; English and French.

## Next session — queue (take the first item that is not blocked)

1. **Strengthen the preprint:** (a) finite shots: projected features estimated with classical shadows vs fidelity kernel with shot noise; (b) a third locality (3-qubit label) and a light-cone kernel; (c) more seeds / teachers and error bars; (d) 12–14 qubits for the curves. Then: a second reader (a professor at ESILV), and arXiv submission (needs an endorser for quant-ph).
2. **Hardware-free:** site readability (guided 3-minute entry, lazy-loaded demos), live demo of the kernel matrix building up (quantum vs RBF), `MANIP.md` in English.
3. **After 25 Dec (IBM credit):** noise-induced plateau on ibm_kingston, then first observatory point.

## Waiting for resources

| Resource | When | What it unlocks |
|---|---|---|
| IBM Quantum credit (Gabriel's account) | back on **25 Dec 2026**, then monthly — check the plan status that day, the trial period ends around then | hardware runs: plateau on real hardware, monthly observatory, ZNE on hardware |
| Gabriel's PC overnight (optional) | any night | long simulations (≥ 20 qubits, many seeds) faster than the 2-CPU sandbox |
| Outside submissions | after the announcement | QML-Bench credibility |
