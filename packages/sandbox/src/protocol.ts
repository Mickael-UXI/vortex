import type { CallFrame, ErrorKind, Lang, Limits } from "@vortex-lang/core";

/**
 * Sandbox wire protocol (docs/spec.md §9.2, D-53)
 * -----------------------------------------------
 * Responsibility: the typed messages exchanged between the host and a sandbox Worker, and the
 *   guards that check them at the boundary (`postMessage` data is `unknown`).
 * Input/output: host → worker: `run`. worker → host: `stdout`, `done`, `error`.
 * Errors: none; the guards answer `false` for anything that is not a well-formed message.
 * Dependencies: types of `@vortex-lang/core` only. Every message is plain structured-cloneable
 *   data (no class instances, no functions, no `Map`), so it also survives JSON.
 * Invariants: a Worker serves exactly ONE `run` (a fresh Worker per run); there is no `cancel`
 *   message because a synchronous interpreter cannot read its inbox while it runs: cancelling
 *   terminates the Worker (D-53).
 */

/** A `VortexError` as plain data (class instances lose their fields when cloned). */
export interface WireError {
  readonly kind: ErrorKind;
  readonly code: string;
  readonly message: string;
  readonly line: number;
  readonly column: number;
  readonly length: number;
  readonly file: string;
  readonly hint?: string;
  readonly callStack?: readonly CallFrame[];
}

/** Host → worker: run this program. */
export interface RunRequest {
  readonly type: "run";
  readonly source: string;
  readonly file?: string;
  readonly lang?: Lang;
  readonly limits?: Partial<Limits>;
  /** Virtual file system for user modules (path → source), served by the in-memory resolver. */
  readonly files?: Readonly<Record<string, string>>;
}

/** Host → worker messages. */
export type HostMessage = RunRequest;

/** Worker → host: one `Output.write` of the program, sent as soon as it happens. */
export interface StdoutMessage {
  readonly type: "stdout";
  readonly text: string;
}

/** Worker → host: the run ended. Errors of the Vortex program are in `errors`, not `error`. */
export interface DoneMessage {
  readonly type: "done";
  readonly ok: boolean;
  readonly errors: readonly WireError[];
  readonly steps: number;
  /** Every file that was read, as `[path, text]` pairs. */
  readonly sources: readonly (readonly [string, string])[];
}

/** Worker → host: an unexpected exception inside the worker (a bug or a host-level mistake). */
export interface FailureMessage {
  readonly type: "error";
  readonly name: string;
  readonly message: string;
}

/** Worker → host messages. */
export type WorkerMessage = StdoutMessage | DoneMessage | FailureMessage;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null;
}

export function isHostMessage(value: unknown): value is HostMessage {
  return isRecord(value) && value["type"] === "run" && typeof value["source"] === "string";
}

export function isWorkerMessage(value: unknown): value is WorkerMessage {
  if (!isRecord(value)) {
    return false;
  }
  switch (value["type"]) {
    case "stdout":
      return typeof value["text"] === "string";
    case "done":
      return (
        typeof value["ok"] === "boolean" &&
        typeof value["steps"] === "number" &&
        Array.isArray(value["errors"]) &&
        Array.isArray(value["sources"])
      );
    case "error":
      return typeof value["name"] === "string" && typeof value["message"] === "string";
    default:
      return false;
  }
}
