import { createWebWorkerFactory, type WebWorkerLike } from "@vortex-lang/sandbox/web";
import type { WorkerFactory } from "@vortex-lang/sandbox";

/**
 * The real browser Worker behind the playground (docs/spec.md D-64). Only the browser runs this
 * file (tests inject an in-memory factory), so it is excluded from coverage and exercised by
 * the browser smoke test (`e2e/smoke.mjs`).
 */

function adapt(worker: Worker): WebWorkerLike {
  return {
    postMessage: (message: unknown): void => {
      worker.postMessage(message);
    },
    terminate: (): void => {
      worker.terminate();
    },
    get onmessage(): WebWorkerLike["onmessage"] {
      return null;
    },
    set onmessage(listener: WebWorkerLike["onmessage"]) {
      worker.onmessage =
        listener === null
          ? null
          : (event: MessageEvent): void => {
              listener({ data: event.data as unknown });
            };
    },
    get onerror(): WebWorkerLike["onerror"] {
      return null;
    },
    set onerror(listener: WebWorkerLike["onerror"]) {
      worker.onerror =
        listener === null
          ? null
          : (event: ErrorEvent): void => {
              listener({ message: event.message });
            };
    },
  };
}

/** A fresh Web Worker for every run (the sandbox terminates it when the run ends). */
export const browserWorkerFactory: WorkerFactory = createWebWorkerFactory(() =>
  adapt(new Worker(new URL("./sandbox.worker.ts", import.meta.url), { type: "module" })),
);
