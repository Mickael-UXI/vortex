import type { SandboxResult } from "@vortex-lang/sandbox";
import type { VortexError } from "@vortex-lang/core";
import { MAX_DISPLAY_CHARS } from "./config.js";

/**
 * State of the last run, as a reducer (docs/spec.md D-64).
 *
 * Responsibility: turn the events of one run (`start`, streamed `output`, `finish`) into the
 *   state the console, the errors panel and the status line show.
 * Invariants: events of a run that is no longer current (older `runId`) are ignored, so a late
 *   message of a cancelled run can never overwrite a newer one; the kept output never exceeds
 *   {@link MAX_DISPLAY_CHARS} (`truncated` says that text was dropped).
 */

export type RunPhase =
  "idle" | "running" | "done" | "timeout" | "cancelled" | "out_of_memory" | "crashed";

export interface RunState {
  readonly runId: number;
  readonly phase: RunPhase;
  /** The file that was run. */
  readonly entry: string;
  readonly output: string;
  readonly truncated: boolean;
  readonly errors: readonly VortexError[];
  /** Text of every file read by the run, for rendering diagnostics. */
  readonly sources: ReadonlyMap<string, string>;
  readonly steps: number;
  /** Details of a `crashed` run or the limit of a `timeout`. */
  readonly detail: string;
}

export type RunEvent =
  | { readonly type: "start"; readonly runId: number; readonly entry: string }
  | { readonly type: "output"; readonly runId: number; readonly text: string }
  | { readonly type: "finish"; readonly runId: number; readonly result: SandboxResult }
  | { readonly type: "fail"; readonly runId: number; readonly message: string }
  | { readonly type: "reset" };

export const INITIAL_RUN: RunState = {
  runId: 0,
  phase: "idle",
  entry: "",
  output: "",
  truncated: false,
  errors: [],
  sources: new Map(),
  steps: 0,
  detail: "",
};

function append(state: RunState, text: string): RunState {
  if (state.truncated || text === "") {
    return state;
  }
  const room = MAX_DISPLAY_CHARS - state.output.length;
  if (text.length <= room) {
    return { ...state, output: state.output + text };
  }
  return { ...state, output: state.output + text.slice(0, room), truncated: true };
}

export function runReducer(state: RunState, event: RunEvent): RunState {
  if (event.type === "reset") {
    return { ...INITIAL_RUN, runId: state.runId };
  }
  if (event.type === "start") {
    return { ...INITIAL_RUN, runId: event.runId, phase: "running", entry: event.entry };
  }
  if (event.runId !== state.runId || state.phase !== "running") {
    return state;
  }
  switch (event.type) {
    case "output":
      return append(state, event.text);
    case "fail":
      return { ...state, phase: "crashed", detail: event.message };
    case "finish": {
      const { result } = event;
      switch (result.status) {
        case "done":
          return {
            ...state,
            phase: "done",
            errors: result.errors,
            sources: result.sources,
            steps: result.steps,
          };
        case "timeout":
          return { ...state, phase: "timeout", detail: String(result.timeoutMs) };
        case "cancelled":
          return { ...state, phase: "cancelled" };
        case "out_of_memory":
          return { ...state, phase: "out_of_memory" };
        case "crashed":
          return { ...state, phase: "crashed", detail: result.message };
      }
    }
  }
}
