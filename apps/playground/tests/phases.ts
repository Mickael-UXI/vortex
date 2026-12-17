import type { RunPhase } from "../src/lib/run-state.js";

/** Every phase of a run (a runtime list so tests can iterate over the union). */
export const PHASES: readonly RunPhase[] = [
  "idle",
  "running",
  "done",
  "timeout",
  "cancelled",
  "out_of_memory",
  "crashed",
];
