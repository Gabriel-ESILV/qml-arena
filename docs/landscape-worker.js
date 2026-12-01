/* landscape-worker.js — computes the loss landscape and streams gradient samples off the main thread. */
"use strict";
if (typeof QSimN === "undefined" && typeof importScripts === "function") importScripts("qsimn.js");

const CONFIGS = {
  "global-deep": { cost: "global", depth: "n", init: "uniform" },
  "local-deep": { cost: "local", depth: "n", init: "uniform" },
  "local-shallow": { cost: "local", depth: 2, init: "uniform" },
  "global-small": { cost: "global", depth: "n", init: "small" },
};
const G = 57;
let job = 0;

function landscape(n, key, seed) {
  const c = CONFIGS[key], L = c.depth === "n" ? n : c.depth;
  const th = QSimN.params(n, L, c.init, QSimN.rng(seed * 7919 + n * 31 + 1));
  const f = QSimN.reduce(n, L, th, c.cost);
  const z = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) z[j * G + i] = f((2 * Math.PI * i) / (G - 1), (2 * Math.PI * j) / (G - 1));
  return z;
}

/* Gradient samples ∂C/∂θ₁ at fresh random initialisations, streamed in small batches. */
function sampleLoop(id, n, key, seed, done) {
  const c = CONFIGS[key], L = c.depth === "n" ? n : c.depth, r = QSimN.rng(seed * 104729 + n);
  let k = 0;
  const tick = () => {
    if (id !== job || k >= 400) return done && done();
    const t0 = Date.now(), batch = [];
    while (Date.now() - t0 < 60 && k < 400) {
      const th = QSimN.params(n, L, c.init, r), f = QSimN.reduce(n, L, th, c.cost);
      batch.push(QSimN.gradient(f, th[0], th[QSimN.idx(n, 0, 1, 0)]));
      k++;
    }
    post({ type: "grads", id, values: batch });
    setTimeout(tick, 0);
  };
  tick();
}

let post = (m) => self.postMessage(m);
function handle(msg) {
  const { n, key, seed } = msg;
  const id = ++job;
  const t0 = Date.now();
  const z = landscape(n, key, seed);
  post({ type: "grid", id, n, key, G, z, ms: Date.now() - t0 });
  sampleLoop(id, n, key, seed);
}

if (typeof self !== "undefined" && typeof window === "undefined") self.onmessage = (e) => handle(e.data);
/* Main-thread fallback (e.g. pages opened from file://, where workers are blocked). */
if (typeof window !== "undefined") window.LandscapeEngine = { handle, setPost: (p) => { post = p; }, G };
