import { Worker, type ResourceLimits } from "node:worker_threads";
import type { WorkerFactory, WorkerFailure } from "./sandbox.js";

/**
 * Node adapter (docs/spec.md §9.2, D-55): a `WorkerFactory` over `node:worker_threads`.
 * The Worker gets V8 `resourceLimits`, which is what bounds the TOTAL memory of a run in Node
 * (the core only bounds each list or text); exceeding them kills the Worker and the run ends
 * with `out_of_memory`.
 */

/** Heap limits of each Worker unless overridden (Node's own default is several GB). */
export const DEFAULT_RESOURCE_LIMITS: ResourceLimits = {
  maxOldGenerationSizeMb: 256,
  maxYoungGenerationSizeMb: 32,
};

/** Options of {@link createNodeWorkerFactory}. */
export interface NodeWorkerOptions {
  /** The Worker script. Default: `node-worker.js` next to this file. */
  readonly workerFile?: string | URL;
  /** Merged over {@link DEFAULT_RESOURCE_LIMITS}. */
  readonly resourceLimits?: ResourceLimits;
}

function codeOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const { code } = error;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

function failureOf(error: unknown): WorkerFailure {
  if (codeOf(error) === "ERR_WORKER_OUT_OF_MEMORY") {
    return { reason: "out_of_memory", message: "The worker ran out of memory." };
  }
  return { reason: "crashed", message: error instanceof Error ? error.message : String(error) };
}

/** Creates a factory that starts a fresh Node Worker for every run. */
export function createNodeWorkerFactory(options: NodeWorkerOptions = {}): WorkerFactory {
  const file = options.workerFile ?? new URL("./node-worker.js", import.meta.url);
  const resourceLimits = { ...DEFAULT_RESOURCE_LIMITS, ...options.resourceLimits };
  return () => {
    const worker = new Worker(file, { resourceLimits });
    return {
      postMessage(message): void {
        worker.postMessage(message);
      },
      onMessage(listener): void {
        worker.on("message", listener);
      },
      onFailure(listener): void {
        worker.on("error", (error) => {
          listener(failureOf(error));
        });
        worker.on("exit", (code) => {
          if (code !== 0) {
            listener({
              reason: "crashed",
              message: `The worker exited with code ${String(code)}.`,
            });
          }
        });
      },
      terminate(): void {
        void worker.terminate();
      },
    };
  };
}
