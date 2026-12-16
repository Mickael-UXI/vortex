import { describe, expect, it } from "vitest";
import {
  createWebWorkerFactory,
  serveWebWorker,
  type WebWorkerLike,
  type WebWorkerScope,
} from "../src/web.js";
import { createSandbox } from "../src/sandbox.js";
import type { WorkerMessage } from "../src/protocol.js";

describe("createWebWorkerFactory", () => {
  function fakeWebWorker(): WebWorkerLike & { sent: unknown[]; terminated: number } {
    return {
      sent: [],
      terminated: 0,
      onmessage: null,
      onerror: null,
      postMessage(message) {
        this.sent.push(message);
      },
      terminate() {
        this.terminated++;
      },
    };
  }

  it("maps the browser Worker events to the sandbox handle", () => {
    const web = fakeWebWorker();
    const handle = createWebWorkerFactory(() => web)();
    const seen: unknown[] = [];
    const failures: unknown[] = [];
    handle.onMessage((data) => seen.push(data));
    handle.onFailure((failure) => failures.push(failure));
    handle.postMessage({ type: "run", source: "x" });
    web.onmessage?.({ data: { type: "stdout", text: "a" } });
    web.onerror?.({ message: "boom" });
    web.onerror?.({});
    handle.terminate();
    expect(web.sent).toEqual([{ type: "run", source: "x" }]);
    expect(seen).toEqual([{ type: "stdout", text: "a" }]);
    expect(failures).toEqual([
      { reason: "crashed", message: "boom" },
      { reason: "crashed", message: "The worker failed." },
    ]);
    expect(web.terminated).toBe(1);
  });
});

describe("serveWebWorker", () => {
  it("serves the protocol on a worker scope and works end to end with the host", async () => {
    // A "browser": the page-side Worker and the worker-side scope joined back to back.
    const scope: WebWorkerScope & { posted: WorkerMessage[] } = {
      posted: [],
      onmessage: null,
      postMessage(message) {
        this.posted.push(structuredClone(message as WorkerMessage));
        pageWorker.onmessage?.({ data: structuredClone(message) });
      },
    };
    const pageWorker: WebWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(message) {
        scope.onmessage?.({ data: structuredClone(message) });
      },
      terminate() {
        // nothing to kill in this fake
      },
    };
    serveWebWorker(scope);
    const sandbox = createSandbox(createWebWorkerFactory(() => pageWorker));
    const result = await sandbox.run({ source: 'mostrar("web")' }).result;
    expect(result).toMatchObject({ status: "done", ok: true, output: "web\n" });
    expect(scope.posted.at(-1)?.type).toBe("done");
  });
});
