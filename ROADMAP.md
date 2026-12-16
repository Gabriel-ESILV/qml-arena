# qml-arena — roadmap (2026-2027)

**Vision.** A personal project, not a research deliverable: make qml-arena the most impressive and honest playground for “does quantum machine learning beat classical?”. Live demos anyone can play with, measurements on a real IBM quantum computer repeated over time, an open leaderboard, and clear answers explained visually.

Each working session follows the same recipe: **one visible “wow” piece + one measured, validated result + one clean-up** so the whole stays readable. This file is read at the start of every session and updated at the end.

## Done

| Date | What |
|---|---|
| 2026-11-27 | Arena (6 models × 5 datasets), noise and shot studies, ZNE, barren plateaus to 16 qubits, **20 patients classified on ibm_kingston** (156 qubits) |
| 2026-11-29 | Site in English by default, French under `/fr/` |
| 2026-12-16 | **Speed on phones.** Profiled the load on a CPU slowed down 4×: number formatters were rebuilt on every call (`toLocaleString` with options, every frame of the opening demo: 115 ms), and the glossary searched the whole page once per term (≈200 ms in one block). Formatters are now built once (demo, figures, arena, kernel matrices); the glossary reads each section's text once and marks one section per idle moment (same 38 / 37 terms, checked link by link). Lighthouse mobile, 3 runs: **performance 75 → 91–93, blocking time ≈890 → 200–280 ms**. The opening demo now pauses itself once training has converged (no 0.5 % better loss in 120 epochs, ≈15 s, epoch 742 on the moons) with a message; Resume, Restart or a new setting starts it again |
| 2026-12-15 | **Second speed and accessibility audit** (Lighthouse 13.7 mobile, axe-core, keyboard; old and new versions measured side by side, 3 runs each, since one run varies a lot). Accessibility 94 → 100: Figures 10b and 10c sat on the white frame meant for images (pale captions at 2.5:1 contrast), now on the dark panel like Figure 10; model names on the opening cards no longer carry glossary links (targets too small and too close). The leaderboard (39 KB of folds) is fetched and drawn only when it comes near the screen: blocking time back to the 9 December level (690–970 ms vs 750–1,140 for that version, same machine), page weight 316 → 277 KB. Inline icon: no more 404 for `favicon.ico` (best practices 96 → 100). Keyboard: the new embedding switch is reachable, toggles with Enter, has a visible focus ring. Still above 9 December: +150 ms before the main text appears, from a longer page (figures 10b, 10c, glossary) |
| 2026-12-15 | **The wall, live.** The kernel-matrix demo gets an embedding switch (the site's / its own weight on each pair) and a live curve of the average similarity from 2 to 14 qubits for both, against 1/2ⁿ, computed in a Web Worker (`docs/wall-core.js`, `wall-worker.js`; same 48 points as the matrices). Checked identical to `qarena.wall` and to `locality-core.js` (`tests/test_wall_js.py`); in the browser at 14 qubits: 1.9 × 10⁻³ for the site, 6.4 × 10⁻⁵ with pair weights (1/2¹⁴ = 6.1 × 10⁻⁵). Link from Figure 10b. Axis labels redrawn at the real width on phones |
| 2026-12-11 | **What the wall costs in shots** (Figure 10c). Shots per kernel entry for signal = noise, S* = E[k(1−k)]/Var(k), from Figure 10b's measurements: site embedding 10 (4 qubits) → ~1,000 (12) → 30,000 (24); independent pair weights → 25 million at 24 (≈ 5 × 10¹¹ for a 200-point kernel). Validated by sampling from 8 to 20 qubits: correlation with the exact kernel 0.70–0.72 at S*, 0.95–0.96 at 10 S* (theory 0.71, 0.95). Explains why the 1,024-shot track changes nothing at 4 qubits. Glossary no longer underlines inside figure legends |
| 2026-12-11 | **The wall: a more expressive embedding.** Same circuit with an independent weight w_jk ~ U(0, 2) on each pair (phase built qubit by qubit in O(2ⁿ), checked against the direct sum): the mean fidelity follows 1/2ⁿ from 4 to 24 qubits (6.07 × 10⁻⁸ at 24, for 5.96 × 10⁻⁸), while the site's embedding stays at 5.9 × 10⁻⁴. The explanation of Figure 10b is confirmed by experiment; coral series added to the figure, text EN/FR |
| 2026-12-11 | **The wall measured to 24 qubits** (`qarena/wall.py`, Figure 10b). Exact IQP state vectors up to 2²⁴ amplitudes, one vector Σx_j s_j giving the whole phase (276 pair terms at 24 qubits avoided); checked identical to the site's implementation. Mean fidelity-kernel value: 0.083 (4) → 0.0027 (12) → 0.00059 (24), 43× above the 4–12 exponential trend, ~10⁴× above 1/2ⁿ; variance ÷136 from 12 to 24. Robust to the median, other draws and more inputs. Control: same circuit with random phases follows 1/2ⁿ. Cause: the phase depends on one collective number. Text corrected (variance ÷4–12 per 2 qubits up to 12, not ÷10). Fits in 8 minutes on 2 cores: no overnight run needed |
| 2026-12-11 | **Share previews.** 1200×630 images in the site's own style (EN and FR) and Open Graph / Twitter tags on every published page, so a link pasted on LinkedIn, WhatsApp, Discord or X shows a title, a description and the image. `tools/share_meta.py` re-applies the tags after a page is regenerated; a test fails if a page loses them or the image is not 1200×630 |
| 2026-12-11 | **Glossary.** 18 terms (qubit, shots, fidelity / projected kernel, barren plateau, ZNE, fold…) defined in plain words in a Glossary section (EN/FR, readable without JavaScript, one anchor per term). `glossary.js` underlines the first use of each term in every part (3 at most in the opening) and shows the definition on hover, tap or keyboard focus (Escape closes; a second tap closes on touch). Test: same terms in both languages, every pattern valid in JavaScript and found in its page |
| 2026-12-01 | Live demos: “Draw your data” fight (6 models in JS, checked against PennyLane/scikit-learn), 3D loss landscape to 18 qubits. New result: **noise-induced barren plateaus** (variance ÷ (1 − 4p/3)⁻⁶ per layer, same on 4 and 6 qubits) |
| 2026-12-11 | **QML-Bench v1.3, shots track**: quantum models also scored with kernel entries, Pauli expectations and outputs estimated from 1,024 shots (`qarena/shots.py`, `predict_shots`), same folds and fitted models, exact scores re-checked identical. Result: at 2–4 qubits almost nothing moves (largest change −0.024, 1-qubit projected kernel on iris); quantum_teacher lead survives (0.771 vs 0.568). Site: switch "perfect simulator / 1,024 shots" driving the table, tiles and per-dataset views |
| 2026-12-10 | **QML-Bench v1.2, protocol v1.1: 5 repeats × 5 folds** (25 folds per dataset, repeat 0 = the v1.0 split, checked identical). All 9 baselines re-evaluated. Overall, the first three are within 0.003 (quantum kernel 0.889, projected kernel 2-qubit 0.888, tuned RBF SVM 0.886): a three-way tie. Fold by fold: *quantum_teacher* quantum ahead on 25/25 (+0.199); *breast_cancer* classical ahead on 18 of the 20 folds where they differ; *moons* (3/5/17) and *iris* (6/8/11) mixed; *circles* identical on all 25. Per-dataset view shows the 25 folds and a table shuffle by shuffle with the spread between shuffles |
| 2026-12-09 | **QML-Bench per-dataset views**: the five "best classical · best quantum" tiles open each dataset (what it tests, size, every model's 5 test folds as dots with the mean, table view), with a shareable link `#bench-<dataset>`. Results now keep the per-fold scores (re-evaluation: all 45 means and spreads identical); since all models share the same folds, the two leaders are compared fold by fold. Reading: *quantum_teacher* quantum ahead on 5/5 folds (+0.165), *breast_cancer* classical on 4/5, *moons* mixed, *circles* and *iris* identical on every fold |
| 2026-12-09 | **Speed and accessibility audit** (Lighthouse, axe-core, keyboard, tap latency on a 4× slower CPU): fonts no longer block the first paint; decision-boundary image 338 KB → 65 KB (WebP, sized for the screen); the opening lab spreads each training step over frames (`QSim.Model.stepChunk`, same gradient, tested) and computes nothing off-screen; figures drawn in idle time (identical output). Tap-to-frame on a slow phone: median 104 → 65 ms, worst 223 → 130 ms. Lighthouse's blocking-time score gets worse with a continuous animation (it waits for a quiet window that never comes), so the tap latency is the number used. axe-core: one empty table header fixed |
| 2026-12-08 | **Hardware run ready** (`qarena/hardware_plateaus.py`): Figure 9's circuits and angles on an IBM processor, one job, QPU time priced before sending (≈ 2–2.5 min) and capped; dress rehearsal on the FakeFez replica: variance ÷1.10 per layer vs ÷1.05 noiseless, equivalent to p ≈ 0.007; manual GitHub workflow using repository secrets |
| 2026-12-08 | **Shareable demo links** (`docs/share.js`): a "Copy link" button on the six demos; the link holds that demo's settings, its random seed and, for the arena, the drawn points (3 characters each), and opening it restores the exact state. Values from the URL only press existing buttons or move sliders within range |
| 2026-12-07 | **English figures**: `python -m qarena.plots` draws every figure in French (`figures/`) and English (`figures/en/`); results files keep their labels, only the drawing is translated; French figures pixel-identical. The English README now shows only English figures. Draw arena: the projected kernel joins as a 7th model |
| 2026-12-07 | **QML-Bench v1.1**: projected-kernel baselines (1-qubit 0.858, 2-qubit 0.886 overall) and a tuned RBF SVM with the same tuning budget (0.891), which also takes back *moons* (0.990 vs 0.985). `MANIP.md` rewritten in English for the current repository (French in `MANIP.fr.md`); `qarena` docstrings and CLI messages in English |
| 2026-12-07 | **Kernel-matrix demo** (`#kmatrix`): 48 points, 2 → 14 qubits, the fidelity kernel matrix fades to the identity (average similarity 0.43 → 0.0018) while the projected kernel keeps its spread; play button adds qubits one by one |
| 2026-12-06 | **Live locality demo** (`#loclab`): choose what the label depends on (1 qubit, 2 qubits, whole register) and 4–10 qubits; four kernels race from 25 to 400 examples in a Web Worker (`docs/locality-core.js`, checked against PennyLane in `tests/test_locality_js.py`) |
| 2026-12-02 | Personal-project refocus (no preprint); “The story in 3 minutes” at the top of the site; landscape loaded on approach |
| 2026-12-02 | Research question, part 3: **control experiment confirms the locality rule** (local label: 2-RDM projected kernel 0.98→0.92 from 4 to 10 qubits, fidelity kernel → 0.57; Figure 12). notes written up in `paper/` (LaTeX, not published) |
| 2026-12-02 | Research question, part 2: **projected quantum kernels** (1- and 2-qubit RDMs, Huang et al. 2021): more frugal at 4 qubits, behind from 6 qubits; local = trainable but blind to the global observable, global = matched but concentrated (Figure 11) |
| 2026-12-02 | Research question, part 1: **the quantum kernel's advantage on quantum data costs exponentially many examples** (4→12 qubits, learning curves, kernel concentration); `qarena/kernel_study.py`, Figure 10 |
| 2026-12-02 | **QML-Bench v1.0**: frozen protocol, submissions by pull request, CI evaluation, bot-published leaderboard, 6 baselines |

## The year

### Dec–Feb — Real hardware and polish
- [ ] **Noise-induced plateau on real hardware**: gradient variance vs depth on ibm_kingston, compared with Figure 9. *Needs IBM credit (back on 25 Dec).*
- [ ] Monthly hardware run, same circuits every month → a living chart of IBM processors' effective noise over time.
- [x] Site readability: “the story in 3 minutes” at the top (2026-12-02), landscape demo loaded on approach.
- [ ] `MANIP.md` in English.

### Mar–May — Bigger and more visual
- [ ] 20–30 qubits with faster simulators (PennyLane lightning / qiskit-aer MPS) for the arena and the landscape. *Kernel concentration done to 24 qubits (2026-12-11).*
- [x] Live demo of the locality rule: pick the label's locality, watch which kernel wins (2026-12-06).
- [ ] Live demo of the kernel matrix building up (quantum vs RBF), concentration visible as qubits grow.
- [ ] QML-Bench v1.1: larger datasets, a “hardware track”.

### Jun–Nov — Keep it alive
- [ ] Share it where people play with QML (forums, LinkedIn) if Gabriel wants; outside submissions to QML-Bench.
- [ ] Yearly refresh of every number with the latest simulators and hardware.

## Next session — queue (take the first item that is not blocked)

1. **After 25 Dec (IBM credit):** `python -m qarena.hardware_plateaus run --ibm` (or the *IBM hardware run* workflow), then add the measured curve to Figure 9 and the site; then the first observatory point.
2. Until then: pick the next item of "The year" above that needs no hardware.

## Waiting for resources

| Resource | When | What it unlocks |
|---|---|---|
| IBM Quantum credit (Gabriel's account) | back on **25 Dec 2026**, then monthly — check the plan status that day, the trial period ends around then | hardware runs: plateau on real hardware, monthly observatory, ZNE on hardware |
| Gabriel's PC overnight (optional) | any night | long simulations (≥ 20 qubits, many seeds) faster than the 2-CPU sandbox |
| Outside submissions | after the announcement | QML-Bench credibility |
