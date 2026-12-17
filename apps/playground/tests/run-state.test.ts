import { describe, expect, it } from "vitest";
import { VortexError } from "@vortex-lang/core";
import type { SandboxResult } from "@vortex-lang/sandbox";
import { MAX_DISPLAY_CHARS } from "../src/lib/config.js";
import { INITIAL_RUN, runReducer, type RunEvent, type RunState } from "../src/lib/run-state.js";

const error = new VortexError({
  kind: "RuntimeError",
  code: "x",
  message: "m",
  line: 1,
  column: 1,
  length: 1,
  file: "main.vx",
});

function play(...events: RunEvent[]): RunState {
  return events.reduce(runReducer, INITIAL_RUN);
}

const start: RunEvent = { type: "start", runId: 1, entry: "main.vx" };

const done = (errors: readonly VortexError[]): SandboxResult => ({
  status: "done",
  ok: errors.length === 0,
  errors,
  steps: 7,
  sources: new Map([["main.vx", "x"]]),
  output: "",
});

describe("runReducer", () => {
  it("starts running with a clean slate", () => {
    const state = play(start);
    expect(state).toMatchObject({ phase: "running", entry: "main.vx", output: "", runId: 1 });
  });

  it("accumulates streamed output and finishes with the errors and sources", () => {
    const state = play(
      start,
      { type: "output", runId: 1, text: "a\n" },
      { type: "output", runId: 1, text: "b\n" },
      { type: "finish", runId: 1, result: done([error]) },
    );
    expect(state.output).toBe("a\nb\n");
    expect(state.phase).toBe("done");
    expect(state.errors).toEqual([error]);
    expect(state.steps).toBe(7);
    expect(state.sources.get("main.vx")).toBe("x");
  });

  it("maps every way a run can end", () => {
    const ending = (result: SandboxResult): RunState =>
      play(start, { type: "finish", runId: 1, result });
    expect(ending({ status: "timeout", timeoutMs: 5000, output: "" })).toMatchObject({
      phase: "timeout",
      detail: "5000",
    });
    expect(ending({ status: "cancelled", output: "" }).phase).toBe("cancelled");
    expect(ending({ status: "out_of_memory", output: "" }).phase).toBe("out_of_memory");
    expect(ending({ status: "crashed", message: "boom", output: "" })).toMatchObject({
      phase: "crashed",
      detail: "boom",
    });
    expect(play(start, { type: "fail", runId: 1, message: "host" })).toMatchObject({
      phase: "crashed",
      detail: "host",
    });
  });

  it("ignores events of an older run", () => {
    const state = play(
      start,
      { type: "start", runId: 2, entry: "b.vx" },
      { type: "output", runId: 1, text: "stale" },
      { type: "finish", runId: 1, result: done([]) },
    );
    expect(state).toMatchObject({ runId: 2, phase: "running", output: "", entry: "b.vx" });
  });

  it("ignores events after the run has ended", () => {
    const ended = play(start, { type: "finish", runId: 1, result: done([]) });
    expect(runReducer(ended, { type: "output", runId: 1, text: "late" })).toBe(ended);
    expect(runReducer(INITIAL_RUN, { type: "output", runId: 0, text: "x" })).toBe(INITIAL_RUN);
  });

  it("keeps at most MAX_DISPLAY_CHARS of output and says it truncated", () => {
    const state = play(
      start,
      { type: "output", runId: 1, text: "a".repeat(MAX_DISPLAY_CHARS - 2) },
      { type: "output", runId: 1, text: "bbbbb" },
      { type: "output", runId: 1, text: "more" },
    );
    expect(state.output.length).toBe(MAX_DISPLAY_CHARS);
    expect(state.output.endsWith("bb")).toBe(true);
    expect(state.truncated).toBe(true);
  });

  it("ignores empty output and resets while keeping the run id", () => {
    const running = play(start);
    expect(runReducer(running, { type: "output", runId: 1, text: "" })).toBe(running);
    expect(runReducer(running, { type: "reset" })).toEqual({ ...INITIAL_RUN, runId: 1 });
  });
});
