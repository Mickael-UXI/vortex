import { parentPort } from "node:worker_threads";
import { serve } from "./worker.js";

// Entry point of a Node sandbox Worker (loaded by `createNodeWorkerFactory`).
if (parentPort === null) {
  throw new Error("node-worker.js must be started as a worker thread");
}
const port = parentPort;
serve({
  post(message): void {
    port.postMessage(message);
  },
  onMessage(listener): void {
    port.on("message", listener);
  },
});
