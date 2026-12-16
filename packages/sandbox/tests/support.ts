import { serve } from "../src/worker.js";
import type { HostMessage } from "../src/protocol.js";
import type { WorkerFactory, WorkerFailure, WorkerHandle } from "../src/sandbox.js";

/** A scripted Worker: records what the host does and lets the test play the worker's part. */
export class FakeWorker implements WorkerHandle {
  readonly posted: HostMessage[] = [];
  terminations = 0;
  private messageListener: ((data: unknown) => void) | undefined;
  private failureListener: ((failure: WorkerFailure) => void) | undefined;

  postMessage(message: HostMessage): void {
    this.posted.push(message);
  }

  onMessage(listener: (data: unknown) => void): void {
    this.messageListener = listener;
  }

  onFailure(listener: (failure: WorkerFailure) => void): void {
    this.failureListener = listener;
  }

  terminate(): void {
    this.terminations++;
  }

  /** The worker sends `data` to the host. */
  emit(data: unknown): void {
    this.messageListener?.(data);
  }

  /** The worker dies. */
  fail(failure: WorkerFailure): void {
    this.failureListener?.(failure);
  }
}

/** A factory that hands out one pre-made {@link FakeWorker}. */
export function fakeFactory(): { worker: FakeWorker; factory: WorkerFactory } {
  const worker = new FakeWorker();
  return { worker, factory: () => worker };
}

/**
 * A real worker side (`serve`) wired to the host in the same thread: messages are cloned like
 * `postMessage` would and delivered asynchronously. It cannot be interrupted, so it is only for
 * programs that end by themselves; real isolation is covered by `node-sandbox.test.ts`.
 */
export function loopbackFactory(): WorkerFactory {
  return () => {
    let toHost: ((data: unknown) => void) | undefined;
    let toWorker: ((data: unknown) => void) | undefined;
    let terminated = false;
    serve({
      post(message): void {
        const copy = structuredClone(message);
        queueMicrotask(() => {
          if (!terminated) {
            toHost?.(copy);
          }
        });
      },
      onMessage(listener): void {
        toWorker = listener;
      },
    });
    return {
      postMessage(message): void {
        const copy = structuredClone(message);
        queueMicrotask(() => {
          toWorker?.(copy);
        });
      },
      onMessage(listener): void {
        toHost = listener;
      },
      onFailure(): void {
        // A loopback worker never fails by itself.
      },
      terminate(): void {
        terminated = true;
      },
    };
  };
}
