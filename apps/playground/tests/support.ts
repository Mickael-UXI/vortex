import {
  serve,
  type HostMessage,
  type WorkerFactory,
  type WorkerFailure,
  type WorkerHandle,
} from "@vortex-lang/sandbox";

/** A worker the test controls: it records what the host sends and plays the worker's part. */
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

  emit(data: unknown): void {
    this.messageListener?.(data);
  }

  fail(failure: WorkerFailure): void {
    this.failureListener?.(failure);
  }
}

/** A factory that hands out `FakeWorker`s and remembers them. */
export function fakeFactory(): { workers: FakeWorker[]; factory: WorkerFactory } {
  const workers: FakeWorker[] = [];
  return {
    workers,
    factory: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
  };
}

/**
 * A real worker side (`serve`) wired to the host in the same thread: messages are cloned like
 * `postMessage` does and delivered asynchronously. It cannot be interrupted, so it is only for
 * programs that end by themselves; the real isolation is tested in `packages/sandbox` (Node
 * Worker) and by the browser smoke test (Web Worker).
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
