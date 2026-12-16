import { createMemoryResolver, run, type RunOptions } from "@vortex-lang/core";
import { isHostMessage, type RunRequest, type WorkerMessage } from "./protocol.js";
import { toWireError } from "./serialize.js";

/**
 * Worker side of the sandbox (docs/spec.md §9.2, D-52)
 * ----------------------------------------------------
 * Responsibility: receive ONE `run` message, execute it with the core and report `stdout`
 *   (write-through, so the host sees partial output even if the Worker is later terminated),
 *   then `done`, or `error` for an unexpected exception. Platform-neutral: the Node and web
 *   entry points only adapt their message channel to a {@link WorkerEndpoint}.
 * Invariants: it never throws and posts exactly one `done` or `error`; later `run` messages and
 *   anything that is not a `run` are ignored (one fresh Worker per run, no state to leak).
 */

/** How the worker talks to its host, independent of Node's `parentPort` or a browser's `self`. */
export interface WorkerEndpoint {
  post(message: WorkerMessage): void;
  /** Registers the listener for host messages (`data` is unvalidated). */
  onMessage(listener: (data: unknown) => void): void;
}

/** Runs one request, posting its messages. Resolves when `done` or `error` has been posted. */
export async function execute(
  request: RunRequest,
  post: (message: WorkerMessage) => void,
): Promise<void> {
  try {
    const options: RunOptions = {
      output: {
        write(text: string): void {
          post({ type: "stdout", text });
        },
      },
      ...(request.file === undefined ? {} : { file: request.file }),
      ...(request.lang === undefined ? {} : { lang: request.lang }),
      ...(request.limits === undefined ? {} : { limits: request.limits }),
      ...(request.files === undefined ? {} : { resolver: createMemoryResolver(request.files) }),
    };
    const result = await run(request.source, options);
    post({
      type: "done",
      ok: result.ok,
      errors: result.errors.map(toWireError),
      steps: result.steps,
      sources: [...result.sources],
    });
  } catch (error) {
    post({
      type: "error",
      name: error instanceof Error ? error.name : "Error",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Starts serving `endpoint`: the first `run` message is executed, everything else ignored. */
export function serve(endpoint: WorkerEndpoint): void {
  let started = false;
  endpoint.onMessage((data) => {
    if (started || !isHostMessage(data)) {
      return;
    }
    started = true;
    void execute(data, (message) => {
      endpoint.post(message);
    });
  });
}
