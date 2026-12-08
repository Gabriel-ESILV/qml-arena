"""Run a trained model on a REAL IBM quantum processor (or its noisy replica).

1) Train in simulation and save the weights:
       python -m qarena.hardware train --out modele.npz
2a) Test offline on a replica of an IBM processor (real noise model, published calibrations):
       python -m qarena.hardware run --model modele.npz --fake torino --n 30
    Add --zne for error mitigation (circuits folded ×1, ×3, ×5, then extrapolation).
2b) Run on the real hardware (free IBM Quantum Platform account, ~10 min of QPU per month):
       python -m qarena.hardware save-token YOUR_API_KEY --instance "crn:v1:..."   # once, on your own machine
       python -m qarena.hardware run --model modele.npz --ibm --n 20

Dependencies: pip install pennylane-qiskit qiskit-ibm-runtime qiskit-aer
"""
import argparse
import json
import time

import numpy as np
import pennylane as qml
from pennylane import numpy as pnp
from sklearn.model_selection import train_test_split

from .datasets import DATASETS
from .models import ReUploading

FAKES = {"torino": "FakeTorino", "brisbane": "FakeBrisbane", "sherbrooke": "FakeSherbrooke",
         "kyiv": "FakeKyiv", "fez": "FakeFez"}


def _split(dataset):
    X, y = DATASETS[dataset]()
    return train_test_split(X, y, test_size=0.3, stratify=y, random_state=0)


def train(dataset="breast_cancer", layers=3, out="modele.npz"):
    Xtr, Xte, ytr, yte = _split(dataset)
    m = ReUploading(n_layers=layers, steps=100).fit(Xtr, ytr)
    acc = float((m.predict(Xte) == yte).mean())
    np.savez(out, weights=np.asarray(m.weights_), bias=float(m.bias_), layers=layers,
             n_qubits=m.n_qubits_, dataset=dataset, sim_accuracy=acc)
    print(f"Model trained ({dataset}): perfect-simulator accuracy = {acc:.3f} -> {out}")


def _backend(fake=None, ibm=False):
    if fake:
        import qiskit_ibm_runtime.fake_provider as fp
        return getattr(fp, FAKES[fake])()
    from qiskit_ibm_runtime import QiskitRuntimeService
    service = QiskitRuntimeService()           # uses the token saved by `save-token`
    return service.least_busy(operational=True, simulator=False, min_num_qubits=5)


def run(model="modele.npz", n=20, shots=1000, fake=None, ibm=False, seed=0, zne=False):
    if not (fake or ibm):
        raise SystemExit("specify --fake <name> or --ibm")
    d = np.load(model, allow_pickle=False)
    m = ReUploading(n_layers=int(d["layers"]))
    m.n_qubits_, m.weights_, m.bias_ = int(d["n_qubits"]), pnp.array(d["weights"]), float(d["bias"])
    _, Xte, _, yte = _split(str(d["dataset"]))
    idx = np.random.default_rng(seed).choice(len(yte), size=min(n, len(yte)), replace=False)
    Xte, yte = Xte[idx], yte[idx]

    backend = _backend(fake, ibm)
    name = getattr(backend, "name", str(backend))
    scales = [1, 3, 5] if zne else [1]
    print(f"Backend : {name} ({backend.num_qubits} qubits) — {len(yte)} points × {len(scales)} niveau(x) "
          f"de bruit × {shots} mesures, en UN SEUL job")

    t0 = time.perf_counter()
    evs = run_batched(m, Xte, backend, shots, scales)          # (n_scales, n_points)
    elapsed = time.perf_counter() - t0
    ideal = m.decision_function(Xte, noise=0.0) - m.bias_
    res = _summary(name, yte, shots, evs[0], ideal, m.bias_, elapsed, label="brut")
    res["precision_simulateur_parfait"] = round(float((m.predict(Xte) == yte).mean()), 4)
    if zne:
        from .mitigation import extrapolate
        z = np.clip(extrapolate(scales, evs, "richardson"), -1.0, 1.0)
        res.update(_summary(name, yte, shots, z, ideal, m.bias_, elapsed, label="zne"))
    print(json.dumps(res, ensure_ascii=False, indent=2))
    with open(f"hardware_{name}.json", "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)
    return res


def build_isa_circuits(m, X, backend, scales):
    """Convert every point (and every ZNE noise level) into a Qiskit circuit compiled for the processor."""
    from pennylane_qiskit.converter import circuit_to_qiskit
    from qiskit.quantum_info import SparsePauliOp
    from qiskit.transpiler.preset_passmanagers import generate_preset_pass_manager

    dev = qml.device("default.qubit", wires=m.n_qubits_)

    @qml.qnode(dev)
    def circ(x):
        m._circuit(m.weights_, x, 0.0)
        return qml.expval(qml.PauliZ(0))

    pm = generate_preset_pass_manager(optimization_level=1, backend=backend)
    obs = SparsePauliOp("I" * (m.n_qubits_ - 1) + "Z")      # Z on qubit 0 (Qiskit reads right to left)
    pubs = []
    for scale in scales:
        for x in X:
            tape = qml.workflow.construct_tape(circ)(pnp.array(x, requires_grad=False))
            if scale > 1:                                   # folding U (U† U)^k: noise ×scale, same computation
                (tape,), _ = qml.noise.fold_global(tape, scale)
            (tape,), _ = qml.transforms.decompose(tape, gate_set={"RX", "RY", "RZ", "CNOT"})
            qc = circuit_to_qiskit(tape, m.n_qubits_, diagonalize=False, measure=False)
            isa = pm.run(qc)
            pubs.append((isa, obs.apply_layout(isa.layout)))
    return pubs


def run_batched(m, X, backend, shots, scales=(1,)):
    """Send ALL circuits in a single EstimatorV2 job (one pass through the queue, fixed cost paid once)."""
    from qiskit_ibm_runtime import EstimatorV2
    pubs = build_isa_circuits(m, X, backend, scales)
    job = EstimatorV2(mode=backend).run(pubs, precision=1 / np.sqrt(shots))
    print(f"Job sent: {job.job_id()} — {len(pubs)} circuits. Waiting for the result…", flush=True)
    result = job.result()
    evs = np.array([float(np.ravel(r.data.evs)[0]) for r in result])
    return evs.reshape(len(scales), len(X))


def recover(model="modele.npz", n=20, seed=0, backend_name="ibm_kingston"):
    """Recover the results of finished "one point = one job" IBM jobs (older version of the script)."""
    from qiskit_ibm_runtime import QiskitRuntimeService
    d = np.load(model, allow_pickle=False)
    m = ReUploading(n_layers=int(d["layers"]))
    m.n_qubits_, m.weights_, m.bias_ = int(d["n_qubits"]), pnp.array(d["weights"]), float(d["bias"])
    _, Xte, _, yte = _split(str(d["dataset"]))
    idx = np.random.default_rng(seed).choice(len(yte), size=min(n, len(yte)), replace=False)
    Xte, yte = Xte[idx], yte[idx]

    service = QiskitRuntimeService()
    jobs = [j for j in service.jobs(limit=100, backend_name=backend_name)
            if str(j.status()) in ("DONE", "JobStatus.DONE")]
    jobs.sort(key=lambda j: j.creation_date)
    if not jobs:
        raise SystemExit(f"No finished job found on {backend_name}.")
    jobs = jobs[: len(yte)]
    out = []
    for j in jobs:
        r = j.result()
        out.append(float(np.ravel(r[0].data.evs)[0]))
        print(f"  {j.job_id()}  {j.creation_date:%H:%M:%S}  <Z> = {out[-1]:+.4f}")
    k = len(out)
    out = np.array(out)
    ideal = m.decision_function(Xte[:k], noise=0.0) - m.bias_
    res = _summary(backend_name, yte[:k], 1000, out, ideal, m.bias_, 0.0, label="brut")
    res["precision_simulateur_parfait"] = round(float((m.predict(Xte[:k]) == yte[:k]).mean()), 4)
    res["detail"] = [{"job": j.job_id(), "z_materiel": round(float(a), 4), "z_ideal": round(float(b), 4),
                      "classe": int(c)} for j, a, b, c in zip(jobs, out, ideal, yte[:k])]
    print(json.dumps(res, ensure_ascii=False, indent=2))
    with open(f"hardware_{backend_name}_recupere.json", "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, indent=2)
    return res


def _summary(name, yte, shots, out, ideal, bias, elapsed, label):
    pred = (out + bias > 0).astype(int)
    return {
        "backend": name, "points": int(len(yte)), "shots": shots,
        f"precision_{label}": round(float((pred == yte).mean()), 4),
        f"signal_moyen_{label}": round(float(np.mean(np.abs(out))), 4),
        "signal_moyen_ideal": round(float(np.mean(np.abs(ideal))), 4),
        f"attenuation_signal_{label}": round(float(np.mean(np.abs(out)) / np.mean(np.abs(ideal))), 3),
        f"erreur_vs_ideal_{label}": round(float(np.mean(np.abs(out - ideal))), 4),
        f"duree_s_{label}": round(elapsed, 1),
    }


def main(argv=None):
    p = argparse.ArgumentParser(description="Quantum model on IBM hardware")
    sub = p.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("train"); t.add_argument("--dataset", default="breast_cancer"); t.add_argument("--out", default="modele.npz")
    r = sub.add_parser("run")
    r.add_argument("--model", default="modele.npz"); r.add_argument("--n", type=int, default=20)
    r.add_argument("--shots", type=int, default=1000)
    r.add_argument("--fake", choices=list(FAKES)); r.add_argument("--ibm", action="store_true")
    r.add_argument("--zne", action="store_true", help="add ZNE error mitigation (×4 circuits)")
    rc = sub.add_parser("recover", help="recover jobs already finished at IBM")
    rc.add_argument("--model", default="modele.npz"); rc.add_argument("--n", type=int, default=20)
    rc.add_argument("--backend", default="ibm_kingston")
    s = sub.add_parser("save-token"); s.add_argument("token")
    s.add_argument("--instance", help="CRN of the IBM instance (starts with crn:v1:...)")
    a = p.parse_args(argv)
    if a.cmd == "train":
        train(a.dataset, out=a.out)
    elif a.cmd == "run":
        run(a.model, a.n, a.shots, a.fake, a.ibm, zne=a.zne)
    elif a.cmd == "recover":
        recover(a.model, a.n, backend_name=a.backend)
    else:
        from qiskit_ibm_runtime import QiskitRuntimeService
        kw = {"instance": a.instance} if a.instance else {}
        QiskitRuntimeService.save_account(channel="ibm_quantum_platform", token=a.token,
                                          overwrite=True, set_as_default=True, **kw)
        print("Token saved.")


if __name__ == "__main__":
    main()
