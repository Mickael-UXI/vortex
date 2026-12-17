import { createSandbox, type SandboxResult, type WorkerFactory } from "@vortex-lang/sandbox";
import type { Lang } from "@vortex-lang/core";
import { RUN_TIMEOUT_MS } from "./config.js";
import { toFileRecord, type ProjectFile } from "./project.js";

/**
 * Thin adapter between the playground and the sandbox (docs/spec.md D-64).
 *
 * Responsibility: start one run of the active file with the project's files as virtual modules,
 *   forward the streamed output and report the outcome exactly once.
 * Errors: the sandbox validates its options synchronously and its `result` only rejects for
 *   host problems; both reach `onFailure`, never an exception to the caller.
 * Dependencies: the injected {@link WorkerFactory} (a Web Worker in the browser; tests inject
 *   an in-memory one).
 */

export interface RunRequest {
  readonly files: readonly ProjectFile[];
  /** Name of the file to run; must be one of `files`. */
  readonly entry: string;
  readonly lang: Lang;
}

export interface RunEvents {
  readonly onOutput: (text: string) => void;
  readonly onSettled: (result: SandboxResult) => void;
  readonly onFailure: (message: string) => void;
}

export interface RunHandle {
  /** Stops the run (terminates the Worker). Does nothing once the run has settled. */
  cancel(): void;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createRunner(factory: WorkerFactory): {
  start(request: RunRequest, events: RunEvents): RunHandle;
} {
  const sandbox = createSandbox(factory);
  return {
    start(request, events): RunHandle {
      const entry = request.files.find((file) => file.name === request.entry);
      if (entry === undefined) {
        events.onFailure(`File not found: ${request.entry}`);
        return { cancel: (): void => undefined };
      }
      try {
        const run = sandbox.run({
          source: entry.text,
          file: entry.name,
          lang: request.lang,
          files: toFileRecord(request.files),
          timeoutMs: RUN_TIMEOUT_MS,
          onOutput: events.onOutput,
        });
        run.result.then(events.onSettled, (error: unknown) => {
          events.onFailure(messageOf(error));
        });
        return {
          cancel: (): void => {
            run.cancel();
          },
        };
      } catch (error) {
        events.onFailure(messageOf(error));
        return { cancel: (): void => undefined };
      }
    },
  };
}
