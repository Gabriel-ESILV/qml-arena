"""The verdict of "Draw your data" (docs/arena-verdict.js): ten random splits, a winner only if the gap is larger than what
changing the split can explain, and the backward gradients used for the splits that run in the background."""
import json
import os
import shutil
import subprocess

import numpy as np
import pytest
from scipy import stats

DOCS = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs"))
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="Node.js not installed")
LOAD = (f"const M = require({json.dumps(os.path.join(DOCS, 'arena-models.js'))}), V = require({json.dumps(os.path.join(DOCS, 'arena-verdict.js'))}), "
        "d = JSON.parse(require('fs').readFileSync(0, 'utf8')); const say = (x) => console.log(JSON.stringify(x));")


def node(body, data=None):
    return json.loads(subprocess.run([NODE, "-e", LOAD + body], input=json.dumps(data), capture_output=True, text=True, check=True).stdout)


def test_backward_gradients_equal_the_parameter_shift():
    worst, drift = node("""
      const r = M.lcg(9); let worst = 0;
      for (const kind of ["vqc", "reup"]) for (let t = 0; t < 24; t++) {
        const L = 1 + (t % 3), n = kind === "vqc" ? L * 6 : L * 8, w = Array.from({ length: n }, () => 2 * r.g()), a = [Math.PI * r.u(), Math.PI * r.u()], out = kind === "vqc" ? M.vqcOut : M.reupOut, g = new Float64Array(n);
        worst = Math.max(worst, Math.abs(M.backward(kind, w, L, a, g) - out(w, L, a)));
        for (let i = 0; i < n; i++) { const chain = kind === "reup" && i % 4 === 0 ? a[((i / 4) | 0) % 2] : 1;
          worst = Math.max(worst, Math.abs(0.5 * chain * (out(w, L, a, i, Math.PI / 2) - out(w, L, a, i, -Math.PI / 2)) - g[i])); } }
      const X = [], Y = []; for (let i = 0; i < 50; i++) { X.push([2 * r.u() - 1, 2 * r.u() - 1]); Y.push(X[i][0] * X[i][1] > 0 ? 1 : -1); }
      const both = (kind) => [false, true].map((fast) => { const m = new M.Variational(kind, 3, 80, 0.1, 0); m.fast = fast; m.fit(X, Y); while (!m.step()); return [...m.w, m.b]; });
      const drift = Math.max(...["vqc", "reup"].map((k) => { const [p, q] = both(k); return Math.max(...p.map((v, i) => Math.abs(v - q[i]))); }));
      say([worst, drift]);""")
    assert worst < 1e-13 and drift < 1e-6          # a whole training ends on the same weights


def test_splits_are_stratified_different_and_repeatable():
    pts = [[i / 50 - 1, 0, 1 if i % 3 else -1] for i in range(100)]
    S = node("say(Array.from({ length: V.SPLITS }, (_, s) => V.split(d, s)))", pts)
    assert len(S) == 10 and S == node("say(Array.from({ length: V.SPLITS }, (_, s) => V.split(d, s)))", pts)
    assert len({tuple(s) for s in S}) == 10
    for s in S:
        held = [p[2] for p, h in zip(pts, s) if h]
        assert held.count(1) == round(66 * 0.3) and held.count(-1) == round(34 * 0.3)
    few = node("say(V.split(d, 0))", [[0, 0, 1]] * 4 + [[1, 1, -1]] * 4)
    assert sum(few) == 2                           # at least one point of each class is held out


def _verdict(accs, n=100):
    pts = [[0, 0, 1 if i % 2 else -1] for i in range(n)]
    return node("say(V.verdict(d.p, d.a))", {"p": pts, "a": accs})


def test_verdict_is_the_corrected_resampled_t_test():
    rng = np.random.default_rng(3)
    for shift in (0.0, 0.03, 0.08, -0.12):
        a = np.clip(rng.normal(0.8, 0.03, (10, 7)), 0, 1)
        a[:, 3] += shift + 0.06                    # the VQC is the best quantum model
        a[:, 1] += 0.06                            # the RBF SVM the best classical one
        v = _verdict(a.tolist())
        c, q = (max(ks, key=lambda k: a[:, k].mean()) for ks in ((0, 1, 2), (3, 4, 5, 6)))
        d = a[:, q] - a[:, c]
        half = stats.t.ppf(0.975, 9) * np.sqrt((1 / 10 + 30 / 70) * d.var(ddof=1))
        assert (v["best"]["classical"], v["best"]["quantum"]) == (c, q)
        assert v["gap"] == pytest.approx(d.mean()) and v["margin"] == pytest.approx(half, rel=1e-3)
        want = "tie" if abs(d.mean()) < 0.005 else ("quantum" if d.mean() > 0 else "classical") if abs(d.mean()) > half else "close"
        assert v["winner"] == want


def test_verdict_edge_cases():
    same = [[0.5, 1, 1, 1, 0.9, 1, 1]] * 10
    assert _verdict(same)["winner"] == "tie"
    always = [[0.5, 0.9, 0.8, 0.95, 0.7, 0.7, 0.7]] * 10          # the same gap on every split
    assert _verdict(always)["winner"] == "quantum"
    v = _verdict([[0.5, 0.9, 0.8, 0.95, 0.7, 0.7, 0.7]])          # a single split proves nothing
    assert v["winner"] == "close"


def test_no_winner_on_random_labels_and_a_clear_one_on_the_spiral():
    """40 sets of points without any structure: a 5 % test may be wrong now and then, not often. And it must be able to conclude."""
    wins = node("""const w = {}; for (let t = 0; t < 40; t++) { const r = M.lcg(500 + t), p = Array.from({ length: 40 }, (_, i) => [2 * r.u() - 1, 2 * r.u() - 1, i % 2 ? 1 : -1]);
      const v = V.verdict(p, Array.from({ length: V.SPLITS }, (_, s) => V.evaluate(p, s))).winner; w[v] = (w[v] || 0) + 1; } say(w);""")
    assert wins.get("classical", 0) + wins.get("quantum", 0) <= 3, wins
    v = node(f"""const Q = require({json.dumps(os.path.join(DOCS, 'qsim.js'))}), D = (Q.QSim || Q).dataset("spiral", 120, 5), p = D.raw.map((x, i) => [x[0], x[1], D.Y[i]]);        // the page's own preset
      say(V.verdict(p, Array.from({{ length: V.SPLITS }}, (_, s) => V.evaluate(p, s))));""")
    assert v["winner"] == "classical" and v["models"][v["best"]["classical"]]["mean"] > 0.95


def test_worker_and_pages_load_the_same_files():
    assert 'importScripts("arena-models.js", "arena-verdict.js")' in open(os.path.join(DOCS, "arena-worker.js"), encoding="utf-8").read()
    for page, pre in (("index.html", ""), ("fr/index.html", "../")):
        html = open(os.path.join(DOCS, page), encoding="utf-8").read()
        order = [html.index(f'<script src="{pre}{f}"') for f in ("arena-models.js", "arena-verdict.js", "arena-live.js")]
        assert order == sorted(order)
