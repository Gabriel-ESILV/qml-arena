# Run it yourself, step by step

🇫🇷 [Version française](MANIP.fr.md)

Everything in qml-arena runs on an ordinary laptop, except step 5, which uses a real IBM quantum processor through a free account. Commands are for **Windows (PowerShell)**. On macOS or Linux, replace `.venv\Scripts\activate` with `source .venv/bin/activate`.

---

## 1. Prerequisites (5 min, once)

- **Python 3.10 to 3.13**: https://www.python.org/downloads/. On Windows, tick "Add Python to PATH" during installation.
- **Git**: https://git-scm.com/downloads
- **Node.js** (optional): only needed by the tests that check the website's JavaScript simulations against Python.

```powershell
python --version
git --version
```

---

## 2. Install and check that everything works (5 min)

```powershell
git clone https://github.com/Gabriel-ESILV/qml-arena.git
cd qml-arena
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev,ibm]"
pytest -q
```

✅ Expected: every test passes. Without Node.js, the JavaScript checks are skipped, not failed.

---

## 3. Reproduce the results (the computer works on its own)

Each command writes its numbers to `results/`. They should be very close to the ones on the website: random seeds are fixed.

```powershell
python -m qarena.benchmark                # Figures 1–4: accuracy, noise, number of shots (--quick to test the setup)
python -m qarena.plateaus                 # barren plateaus from 2 to 14 qubits
python -m qarena.mitigation               # ZNE error mitigation at an equal shot budget
python -m qarena.noisy_plateaus           # noise-induced plateaus (density-matrix simulation)
python -m qarena.kernel_study             # kernel concentration, 4 to 12 qubits
python -m qarena.kernel_study --curve     # Figures 10–11: learning curves (the longest run)
python -m qarena.kernel_study --curve --local   # Figure 12: the locality control experiment
python -m qarena.plots                    # regenerate the figures
```

---

## 4. QML-Bench: evaluate a model, or submit your own

```powershell
python -m qarena.bench check                               # import every submission, no training
python -m qarena.bench evaluate submissions/rbf-svm-tuned  # protocol v1.0: 5 folds, same folds for everyone
python -m qarena.bench leaderboard                         # rebuild LEADERBOARD.md and the site's table
```

To submit a model: copy `submissions/_template` to `submissions/<your-model>`, fill in `META` and `make_model()`, then open a pull request. The rules are in [submissions/README.md](submissions/README.md).

---

## 5. A real IBM quantum processor (10 min plus the queue)

1. Create a free account on **https://quantum.cloud.ibm.com**. The free "Open" plan gives about 10 minutes of quantum time per month, which is plenty.
2. On the dashboard, under **API key → Create**, copy the key right away (it is shown only once). Also copy your instance's **CRN** (`crn:v1:bluemix:...`) from "Instances".
3. 🔒 **The API key is a password.** Paste it only into the command below, on your own machine. Never put it in a file of the repository, a commit, an issue or a chat. If it ever leaks, revoke it on the IBM dashboard and create a new one.
4. In PowerShell, with the virtual environment active:

```powershell
python -m qarena.hardware save-token PASTE_YOUR_API_KEY --instance "PASTE_YOUR_CRN"
python -m qarena.hardware train --out model.npz

# Dress rehearsal on the noisy replica of an IBM processor (offline, a few minutes):
python -m qarena.hardware run --model model.npz --fake torino --n 20 --zne

# The real hardware (all circuits go out in ONE job):
python -m qarena.hardware run --model model.npz --ibm --n 10 --zne
```

- The command picks the least busy IBM processor automatically.
- There may be a **queue** of a few minutes to a few hours: let it run.
- The result is saved as `hardware_ibm_<processor>.json` (for example `hardware_ibm_kingston.json`). It contains measurements only, never the key: it can go in `results/`.
- Jobs that already ran with an older version of the script (one job per point) can be recovered at no cost:

```powershell
python -m qarena.hardware recover --model model.npz
```

---

### 5b. The noise-induced plateau on real hardware (Figure 9's twin)

About 2 to 2.5 minutes of QPU time (400 circuits × 1,000 shots), checked beforehand: the command refuses to send anything above `--max-minutes`.

```powershell
python -m qarena.hardware_plateaus estimate --ibm                 # price it first: compiles, sends nothing
python -m qarena.hardware_plateaus run --ibm --max-minutes 4      # the real thing
```

The job id is saved in `results/hardware_plateaus_<processor>_pending.json` as soon as it is sent, with the exact command to fetch the results later if the queue is long. The results go to `results/hardware_plateaus_<processor>.json`. A dress rehearsal on the replica of a Heron processor runs offline in under a minute: `python -m qarena.hardware_plateaus run --fake fez`.

**Or from GitHub, without your machine:** add two repository secrets once, in *Settings → Secrets and variables → Actions*: `IBM_QUANTUM_TOKEN` (the API key) and `IBM_QUANTUM_INSTANCE` (the CRN). Then *Actions → IBM hardware run → Run workflow*, first with `estimate`, then with `run`. Secrets are never shown in the logs and forks never receive them.

---

## 6. Open the website locally

```powershell
python -m http.server 8000 -d docs
```

Then open http://localhost:8000 (English) or http://localhost:8000/fr/ (French). Every demo runs in the browser; nothing is sent anywhere.

---

If something fails, copy the complete output of the command: the last lines usually say exactly what is missing.
