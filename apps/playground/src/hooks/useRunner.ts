import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import type { WorkerFactory } from "@vortex-lang/sandbox";
import { INITIAL_RUN, runReducer, type RunState } from "../lib/run-state.js";
import { createRunner, type RunHandle, type RunRequest } from "../lib/runner.js";

function scheduleFrame(callback: () => void): number {
  return typeof requestAnimationFrame === "function"
    ? requestAnimationFrame(callback)
    : window.setTimeout(callback, 16);
}

function cancelFrame(handle: number): void {
  if (typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(handle);
  }
  window.clearTimeout(handle);
}

/**
 * Runs programs through the sandbox and exposes the state of the latest run (docs/spec.md D-64).
 *
 * Output is buffered and handed to React at most once per frame, so a program that prints
 * thousands of lines cannot freeze the page. Starting a run cancels the previous one; events of
 * an older run are ignored. The run in progress is cancelled when the component unmounts.
 */
export function useRunner(factory: WorkerFactory): {
  state: RunState;
  start: (request: RunRequest) => void;
  cancel: () => void;
} {
  const [state, dispatch] = useReducer(runReducer, INITIAL_RUN);
  const runner = useMemo(() => createRunner(factory), [factory]);
  const handle = useRef<RunHandle | null>(null);
  const current = useRef(0);
  const buffer = useRef("");
  const frame = useRef<number | null>(null);

  const flush = useCallback((id: number): void => {
    if (frame.current !== null) {
      cancelFrame(frame.current);
      frame.current = null;
    }
    if (buffer.current !== "") {
      const text = buffer.current;
      buffer.current = "";
      dispatch({ type: "output", runId: id, text });
    }
  }, []);

  const start = useCallback(
    (request: RunRequest): void => {
      handle.current?.cancel();
      current.current += 1;
      const id = current.current;
      buffer.current = "";
      dispatch({ type: "start", runId: id, entry: request.entry });
      handle.current = runner.start(request, {
        onOutput: (text) => {
          if (id !== current.current) {
            return;
          }
          buffer.current += text;
          frame.current ??= scheduleFrame(() => {
            frame.current = null;
            flush(id);
          });
        },
        onSettled: (result) => {
          if (id === current.current) {
            flush(id);
            dispatch({ type: "finish", runId: id, result });
          }
        },
        onFailure: (message) => {
          if (id === current.current) {
            flush(id);
            dispatch({ type: "fail", runId: id, message });
          }
        },
      });
    },
    [runner, flush],
  );

  const cancel = useCallback((): void => {
    handle.current?.cancel();
  }, []);

  useEffect(
    () => (): void => {
      current.current += 1;
      handle.current?.cancel();
    },
    [],
  );

  return { state, start, cancel };
}
