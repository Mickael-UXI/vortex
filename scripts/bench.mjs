// Baseline performance of the tree-walking interpreter: recursive fibonacci(25).
// Runs against the compiled output (`npm run bench` builds `packages/core` first).
import { performance } from "node:perf_hooks";
import { createBufferOutput, run } from "../packages/core/dist/index.js";

const RUNS = 12;
const WARM_UP = 2;

const source = `função fib(n) {
  se n < 2 { retornar n }
  retornar fib(n - 1) + fib(n - 2)
}
mostrar(fib(25))`;

/** Runs the benchmark program once and returns its duration in milliseconds. */
async function timeOnce() {
  const output = createBufferOutput();
  const start = performance.now();
  const result = await run(source, { output });
  const elapsed = performance.now() - start;
  if (!result.ok) {
    throw new Error("benchmark program failed");
  }
  return { elapsed, steps: result.steps };
}

const durations = [];
let steps = 0;
for (let i = 0; i < RUNS; i += 1) {
  const sample = await timeOnce();
  durations.push(sample.elapsed);
  steps = sample.steps;
}

const measured = durations.slice(WARM_UP).sort((a, b) => a - b);
const median = measured[Math.floor(measured.length / 2)];
const lines = [
  `fibonacci(25), ${steps} steps, ${RUNS} runs (first ${WARM_UP} discarded)`,
  `  first run: ${durations[0].toFixed(1)} ms`,
  `  median:    ${median.toFixed(1)} ms`,
  `  min:       ${measured[0].toFixed(1)} ms`,
  `  max:       ${measured[measured.length - 1].toFixed(1)} ms`,
];
process.stdout.write(`${lines.join("\n")}\n`);
