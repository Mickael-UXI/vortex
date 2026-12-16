import type { WorkerFactory } from "./sandbox.js";
import { serve } from "./worker.js";

/**
 * Browser adapters (docs/spec.md §9.2): the same protocol over a Web Worker. Browsers cannot cap
 * the memory of a Worker, so only the core's per-collection limit and the timeout apply there
 * (D-55).
 */

/** The part of a browser `Worker` the sandbox uses. */
export interface WebWorkerLike {
  postMessage(message: unknown): void;
  terminate(): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  onerror: ((event: { readonly message?: string }) => void) | null;
}

/** The part of a Worker's global scope (`self`) that {@link serveWebWorker} uses. */
export interface WebWorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
}

/** A factory over browser Workers, e.g. `createWebWorkerFactory(() => new Worker(url, { type: "module" }))`. */
export function createWebWorkerFactory(create: () => WebWorkerLike): WorkerFactory {
  return () => {
    const worker = create();
    return {
      postMessage(message): void {
        worker.postMessage(message);
      },
      onMessage(listener): void {
        worker.onmessage = (event): void => {
          listener(event.data);
        };
      },
      onFailure(listener): void {
        worker.onerror = (event): void => {
          listener({ reason: "crashed", message: event.message ?? "The worker failed." });
        };
      },
      terminate(): void {
        worker.terminate();
      },
    };
  };
}

/** Serves the sandbox protocol on a Web Worker's global scope. */
export function serveWebWorker(scope: WebWorkerScope): void {
  serve({
    post(message): void {
      scope.postMessage(message);
    },
    onMessage(listener): void {
      scope.onmessage = (event): void => {
        listener(event.data);
      };
    },
  });
}
