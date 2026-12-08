"""Noise-induced barren plateau on a real IBM processor (the hardware twin of Figure 9).

Same circuits as qarena.noisy_plateaus (n qubits, L layers of RY·RZ + CZ ladder, cost ⟨Z₀⟩, gradient
∂C/∂θ₁ by the parameter shift), and the SAME random angles (same seeds), so every measured gradient
can be compared with its exact noiseless value, not only on average.

What is compared with Figure 9 is the decay of the gradient variance per added layer. Readout errors
multiply ⟨Z₀⟩ by the same factor at every depth, so they shift the curve without changing its slope;
no error mitigation is applied (resilience level 0), on purpose. Shot noise is known and removed:
Var[g_measured] = Var[g] + E[(1 − C₊²) + (1 − C₋²)] / (4N).

All circuits go in ONE job (one pass through the queue). Before anything is sent to IBM the QPU time
is estimated from the compiled circuits, and the run is refused above --max-minutes.

    python -m qarena.hardware_plateaus estimate --fake fez            # QPU time of the planned run
    python -m qarena.hardware_plateaus run --fake fez                 # dress rehearsal, offline (Aer + real noise model)
    python -m qarena.hardware_plateaus run --ibm --max-minutes 4      # the real thing (IBM account: see service())
    python -m qarena.hardware_plateaus recover --ibm --job <id> ...   # the exact command is in results/*_pending.json
"""
import argparse
import datetime as dt
import json
import os

import numpy as np

from .noisy_plateaus import expval_z0

DEPTHS = (1, 4, 10, 20, 40)
SAMPLES = 40
SHOTS = 1000
QUBITS = 4


def angles(n, L, samples, seed=0):
    """Exactly the angles of noisy_plateaus.gradient_samples (same generator, same draw order)."""
    rng = np.random.default_rng(seed + 7919 * n + 104729 * L)
    return rng.uniform(0, 2 * np.pi, (samples, L, n, 2))


def shifted(theta):
    plus, minus = theta.copy(), theta.copy()
    plus[:, 0, 0, 0] += np.pi / 2
    minus[:, 0, 0, 0] -= np.pi / 2
    return plus, minus


def circuit(n, L):
    """Parameterised circuit; parameter k = (layer, qubit, gate) in the order of theta.reshape(-1).
    Qiskit qubit q = bit q of the basis index = qubit q of noisy_plateaus."""
    from qiskit.circuit import ParameterVector, QuantumCircuit
    p = ParameterVector("t", L * n * 2)
    qc = QuantumCircuit(n)
    k = 0
    for _ in range(L):
        for q in range(n):
            qc.ry(p[k], q); qc.rz(p[k + 1], q); k += 2
        for q in range(n - 1):
            qc.cz(q, q + 1)
    return qc


def observable(n):
    from qiskit.quantum_info import SparsePauliOp
    return SparsePauliOp("I" * (n - 1) + "Z")          # rightmost character = qubit 0


def plan(n=QUBITS, depths=DEPTHS, samples=SAMPLES):
    """[(L, circuit, values)] with values of shape (2·samples, L·n·2): first the +π/2 shifts, then the −π/2."""
    out = []
    for L in depths:
        plus, minus = shifted(angles(n, L, samples))
        out.append((L, circuit(n, L), np.concatenate([plus.reshape(samples, -1), minus.reshape(samples, -1)])))
    return out


def service():
    """IBM account: from the environment (IBM_QUANTUM_TOKEN, IBM_QUANTUM_INSTANCE, e.g. GitHub secrets),
    otherwise the account saved on this machine by `python -m qarena.hardware save-token`."""
    from qiskit_ibm_runtime import QiskitRuntimeService
    token = os.environ.get("IBM_QUANTUM_TOKEN")
    if token:
        inst = os.environ.get("IBM_QUANTUM_INSTANCE") or None
        return QiskitRuntimeService(channel="ibm_quantum_platform", token=token, instance=inst)
    return QiskitRuntimeService()


def backend_for(fake=None, ibm=False, name=None):
    if ibm:
        svc = service()
        return svc.backend(name) if name else svc.least_busy(operational=True, simulator=False, min_num_qubits=QUBITS)
    from qiskit_ibm_runtime import fake_provider
    return getattr(fake_provider, "Fake" + fake.capitalize())()


def compile_plan(backend, items, seed=11):
    from qiskit.transpiler.preset_passmanagers import generate_preset_pass_manager
    pm = generate_preset_pass_manager(optimization_level=1, backend=backend, seed_transpiler=seed)
    return [(L, pm.run(qc), vals) for L, qc, vals in items]


def estimate_qpu_seconds(backend, compiled, shots=SHOTS):
    """Shots × (circuit duration + repetition delay), summed over every circuit. A lower bound on the
    QPU time IBM bills; the real figure adds a few seconds of overhead per job, hence the ×1.5 margin."""
    rep = getattr(getattr(backend, "configuration", lambda: None)(), "default_rep_delay", None) or 250e-6
    total = 0.0
    for _, qc, vals in compiled:
        dur = qc.estimate_duration(backend.target, unit="s")
        total += len(vals) * shots * (dur + rep)
    return total, rep


def analyse(items, evs, shots, n=QUBITS):
    """Per depth: measured gradient variance (shot noise removed), exact noiseless variance on the same
    angles, correlation between measured and exact gradients."""
    rows = []
    for (L, _, vals), ev in zip(items, evs):
        ev = np.asarray(ev, float)
        S = len(vals) // 2
        cp, cm = ev[:S], ev[S:]
        g = 0.5 * (cp - cm)
        shot = float(np.mean((1 - np.clip(cp, -1, 1) ** 2) + (1 - np.clip(cm, -1, 1) ** 2)) / (4 * shots))
        th = vals[:S].reshape(S, L, n, 2)
        plus, minus = th, th.copy()
        minus[:, 0, 0, 0] -= np.pi                     # vals[:S] are the +π/2 shifts
        g0 = 0.5 * (expval_z0(plus, n, 0.0) - expval_z0(minus, n, 0.0))
        rows.append({"depth": L, "samples": S, "shots": shots, "var_measured": float(np.var(g)), "shot_noise": shot,
                     "var_corrected": max(float(np.var(g)) - shot, 0.0), "var_noiseless_same_angles": float(np.var(g0)),
                     "corr_with_exact": float(np.corrcoef(g, g0)[0, 1]) if np.std(g) > 0 else 0.0,
                     "signal_ratio": float(np.std(g) / np.std(g0)) if np.std(g0) > 0 else 0.0})
    return rows


def decay_per_layer(rows, key="var_corrected", start=4):
    L = np.array([r["depth"] for r in rows], float); v = np.array([r[key] for r in rows], float)
    m = (L >= start) & (v > 0)
    if m.sum() < 2:
        return float("nan")
    slope, _ = np.polyfit(L[m], np.log(v[m]), 1)
    return float(np.exp(-slope))


def effective_noise(items, rows, n=QUBITS, grid=None):
    """Depolarizing strength p of the Figure 9 model that best reproduces the measured variances
    (same angles, depths >= 4, least squares on log-variance)."""
    grid = np.round(np.arange(0.0, 0.0401, 0.0005), 4) if grid is None else grid
    meas = {r["depth"]: r["var_corrected"] for r in rows}
    best = (np.inf, None)
    for p in grid:
        err = 0.0
        for L, _, vals in items:
            if L < 4 or meas[L] <= 0:
                continue
            S = len(vals) // 2
            th = vals[:S].reshape(S, L, n, 2)
            minus = th.copy(); minus[:, 0, 0, 0] -= np.pi
            v = np.var(0.5 * (expval_z0(th, n, p) - expval_z0(minus, n, p)))
            err += (np.log(v) - np.log(meas[L])) ** 2
        if err < best[0]:
            best = (err, float(p))
    return best[1]


def submit(backend, compiled, shots, n=QUBITS):
    from qiskit_ibm_runtime import EstimatorV2
    est = EstimatorV2(mode=backend)
    est.options.default_shots = shots
    if hasattr(est.options, "resilience_level"):
        est.options.resilience_level = 0
    pubs = [(qc, observable(n).apply_layout(qc.layout), vals) for _, qc, vals in compiled]
    return est.run(pubs)


def save(rows, backend_name, job_id, shots, items, out_dir="results"):
    os.makedirs(out_dir, exist_ok=True)
    base = os.path.join(out_dir, f"hardware_plateaus_{backend_name}")
    b = decay_per_layer(rows)
    p_eff = effective_noise(items, rows)
    meta = {"backend": backend_name, "job_id": job_id, "shots": shots, "date": dt.date.today().isoformat(),
            "qubits": QUBITS, "decay_per_layer": b, "noiseless_decay_per_layer": decay_per_layer(rows, "var_noiseless_same_angles"),
            "effective_depolarizing_p": p_eff, "simulated": backend_name.startswith("fake"), "rows": rows}
    json.dump(meta, open(base + ".json", "w"), indent=1)
    print(f"-> {base}.json")
    for r in rows:
        print(f"  L={r['depth']:<3} Var measured {r['var_corrected']:.2e} (shot noise {r['shot_noise']:.1e} removed)"
              f" | noiseless, same angles {r['var_noiseless_same_angles']:.2e} | corr {r['corr_with_exact']:+.2f}")
    print(f"  variance divided by {b:.3f} per layer (noiseless: {meta['noiseless_decay_per_layer']:.3f})")
    print(f"  equivalent to depolarizing noise p = {p_eff} per qubit and per layer in the Figure 9 model")
    return meta


def main(argv=None):
    ap = argparse.ArgumentParser(description="Noise-induced barren plateau on IBM hardware (twin of Figure 9)")
    ap.add_argument("action", choices=["estimate", "run", "recover"])
    ap.add_argument("--fake", help="offline replica: fez, marrakesh or torino")
    ap.add_argument("--ibm", action="store_true", help="the real IBM processor (least busy)")
    ap.add_argument("--shots", type=int, default=SHOTS)
    ap.add_argument("--samples", type=int, default=SAMPLES)
    ap.add_argument("--depths", default=",".join(map(str, DEPTHS)))
    ap.add_argument("--max-minutes", type=float, default=4.0, help="refuse to send to IBM above this estimated QPU time")
    ap.add_argument("--job", help="job id for `recover`")
    ap.add_argument("--backend", help="a given IBM processor (default: the least busy one)")
    ap.add_argument("--no-wait", action="store_true", help="send the job, record its id in results/ and exit")
    a = ap.parse_args(argv)
    if not (a.fake or a.ibm):
        raise SystemExit("choose --fake <name> or --ibm")
    depths = tuple(int(x) for x in a.depths.split(","))
    backend = backend_for(a.fake, a.ibm, a.backend)
    items = plan(depths=depths, samples=a.samples)
    compiled = compile_plan(backend, items)
    secs, rep = estimate_qpu_seconds(backend, compiled, a.shots)
    n_circ = sum(len(v) for _, _, v in compiled)
    print(f"{backend.name}: {n_circ} circuits × {a.shots} shots, repetition delay {rep * 1e6:.0f} µs"
          f" -> about {secs / 60:.1f} min of QPU time (up to {1.5 * secs / 60:.1f} min with overhead)")
    for L, qc, _ in compiled:
        ops = qc.count_ops()
        print(f"  L={L:<3} 2-qubit gates {ops.get('cz', 0) + ops.get('ecr', 0) + ops.get('cx', 0):<4} depth {qc.depth()}")
    if a.action == "estimate":
        return
    if a.action == "recover":
        if not a.job:
            raise SystemExit("recover needs --job <id> (see results/hardware_plateaus_*_pending.json)")
        res = service().job(a.job).result()
        return save(analyse(items, [p.data.evs for p in res], a.shots), backend.name, a.job, a.shots, items)
    if a.ibm and 1.5 * secs / 60 > a.max_minutes:
        raise SystemExit(f"Estimated {1.5 * secs / 60:.1f} min > --max-minutes {a.max_minutes}: lower --samples/--shots/--depths, or raise the limit.")
    job = submit(backend, compiled, a.shots)
    os.makedirs("results", exist_ok=True)
    pending = os.path.join("results", f"hardware_plateaus_{backend.name}_pending.json")
    json.dump({"job_id": job.job_id(), "backend": backend.name, "sent": dt.datetime.now().isoformat(timespec="seconds"),
               "shots": a.shots, "samples": a.samples, "depths": list(depths),
               "recover": f"python -m qarena.hardware_plateaus recover --ibm --backend {backend.name} --job {job.job_id()}"
                          f" --shots {a.shots} --samples {a.samples} --depths {a.depths}"},
              open(pending, "w"), indent=1)
    print(f"Job {job.job_id()} sent ({n_circ} circuits), recorded in {pending}.", flush=True)
    if a.no_wait:
        return
    print("Waiting for the result (the IBM queue can take hours)…", flush=True)
    res = job.result()
    return save(analyse(items, [p.data.evs for p in res], a.shots), backend.name, job.job_id(), a.shots, items)


if __name__ == "__main__":
    main()
