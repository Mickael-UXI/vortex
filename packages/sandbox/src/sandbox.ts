import {
  createMemoryResolver,
  resolveLimits,
  type Lang,
  type Limits,
  type VortexError,
} from "@vortex-lang/core";
import { isWorkerMessage, type HostMessage } from "./protocol.js";
import { fromWireError } from "./serialize.js";

/**
 * Sandbox host (docs/spec.md §9.2, D-52 to D-56)
 * ----------------------------------------------
 * Responsibility: run one Vortex program in a fresh Worker and give back its outcome, with
 *   streaming output, a timeout and cancellation. Platform-neutral: the Worker comes from an
 *   injected {@link WorkerFactory} (`./node` for Node, `./web` for browsers).
 * Input/output: `createSandbox(spawn).run(request)` returns `{ result, cancel }`; `result` always
 *   resolves with a {@link SandboxResult} (`done`, `timeout`, `cancelled`, `out_of_memory`,
 *   `crashed`), every one carrying the output produced so far.
 * Errors: invalid options (`timeoutMs`, `limits`, `files`) throw synchronously from `run`, like
 *   the core. A Worker that reports an unexpected exception, or an `onOutput` callback that
 *   throws, REJECTS `result` (host-level problems are not program outcomes).
 * Dependencies: `@vortex-lang/core` (types, limit validation), the injected factory, and the
 *   global `setTimeout`.
 * Invariants: the Worker is terminated exactly once, whatever the outcome; `result` settles
 *   once; nothing is delivered after it settles; the timer is always cleared; the timeout counts
 *   from the moment the Worker is created, so it includes Worker start-up.
 */

/** Why a Worker died without finishing. */
export interface WorkerFailure {
  readonly reason: "out_of_memory" | "crashed";
  readonly message: string;
}

/** A Worker as the sandbox sees it: Node `worker_threads` and browser `Worker` both fit. */
export interface WorkerHandle {
  postMessage(message: HostMessage): void;
  /** Registers the listener for worker messages (`data` is unvalidated). */
  onMessage(listener: (data: unknown) => void): void;
  /** Registers the listener for a Worker that failed (out of memory, uncaught error, bad exit). */
  onFailure(listener: (failure: WorkerFailure) => void): void;
  /** Kills the Worker immediately, even in the middle of a synchronous loop. Idempotent. */
  terminate(): void;
}

/** Creates a fresh Worker for one run. */
export type WorkerFactory = () => WorkerHandle;

/** What to run and how. */
export interface SandboxRequest {
  readonly source: string;
  readonly file?: string;
  readonly lang?: Lang;
  /** Overrides of the core's execution limits (validated before the Worker is created). */
  readonly limits?: Partial<Limits>;
  /** Virtual file system for `importar "./x"` (path → source). */
  readonly files?: Readonly<Record<string, string>>;
  /** Wall-clock limit in milliseconds, Worker start-up included. Default {@link DEFAULT_TIMEOUT_MS}. */
  readonly timeoutMs?: number;
  /** Called with every `Output.write` of the program as it happens. */
  readonly onOutput?: (text: string) => void;
}

/** How a run ended. `output` is everything the program wrote before that. */
export type SandboxResult =
  | {
      readonly status: "done";
      /** `true` when the program was valid and ran to completion. */
      readonly ok: boolean;
      readonly errors: readonly VortexError[];
      readonly steps: number;
      /** Source text of every file that was read, for `formatErrors(errors, sources)`. */
      readonly sources: ReadonlyMap<string, string>;
      readonly output: string;
    }
  | { readonly status: "timeout"; readonly timeoutMs: number; readonly output: string }
  | { readonly status: "cancelled"; readonly output: string }
  | { readonly status: "out_of_memory"; readonly output: string }
  | { readonly status: "crashed"; readonly message: string; readonly output: string };

/** A run in progress. */
export interface SandboxRun {
  readonly result: Promise<SandboxResult>;
  /** Terminates the Worker; `result` resolves with `cancelled`. No effect once settled. */
  cancel(): void;
}

/** Runs programs in isolated Workers. */
export interface Sandbox {
  run(request: SandboxRequest): SandboxRun;
}

/** Default wall-clock limit of a run (Worker start-up included). */
export const DEFAULT_TIMEOUT_MS = 5000;

function validate(request: SandboxRequest): number {
  const timeoutMs = request.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError(`Invalid timeoutMs: expected a number > 0, got ${String(timeoutMs)}`);
  }
  resolveLimits(request.limits);
  if (request.files !== undefined) {
    createMemoryResolver(request.files);
  }
  return timeoutMs;
}

function workerError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

/** Creates a sandbox whose runs each use a Worker made by `spawn`. */
export function createSandbox(spawn: WorkerFactory): Sandbox {
  return {
    run(request: SandboxRequest): SandboxRun {
      const timeoutMs = validate(request);
      const worker = spawn();
      const control = { cancel: (): void => undefined };
      const result = new Promise<SandboxResult>((resolve, reject) => {
        const chunks: string[] = [];
        let settled = false;
        const output = (): string => chunks.join("");
        const finish = (settle: () => void): void => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          worker.terminate();
          settle();
        };
        control.cancel = (): void => {
          finish(() => {
            resolve({ status: "cancelled", output: output() });
          });
        };

        worker.onMessage((data) => {
          if (settled || !isWorkerMessage(data)) {
            return;
          }
          switch (data.type) {
            case "stdout":
              chunks.push(data.text);
              try {
                request.onOutput?.(data.text);
              } catch (error) {
                finish(() => {
                  reject(error instanceof Error ? error : new Error(String(error)));
                });
              }
              break;
            case "done":
              finish(() => {
                resolve({
                  status: "done",
                  ok: data.ok,
                  errors: data.errors.map(fromWireError),
                  steps: data.steps,
                  sources: new Map(data.sources),
                  output: output(),
                });
              });
              break;
            case "error":
              finish(() => {
                reject(workerError(data.name, data.message));
              });
              break;
          }
        });
        worker.onFailure((failure) => {
          finish(() => {
            resolve(
              failure.reason === "out_of_memory"
                ? { status: "out_of_memory", output: output() }
                : { status: "crashed", message: failure.message, output: output() },
            );
          });
        });
        const timer: unknown = setTimeout(() => {
          finish(() => {
            resolve({ status: "timeout", timeoutMs, output: output() });
          });
        }, timeoutMs);

        try {
          worker.postMessage({
            type: "run",
            source: request.source,
            ...(request.file === undefined ? {} : { file: request.file }),
            ...(request.lang === undefined ? {} : { lang: request.lang }),
            ...(request.limits === undefined ? {} : { limits: request.limits }),
            ...(request.files === undefined ? {} : { files: request.files }),
          });
        } catch (error) {
          finish(() => {
            reject(error instanceof Error ? error : new Error(String(error)));
          });
        }
      });
      return {
        result,
        cancel(): void {
          control.cancel();
        },
      };
    },
  };
}
