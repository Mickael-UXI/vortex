import { serveWebWorker, type WebWorkerScope } from "./web.js";

declare const self: WebWorkerScope;

// Entry point of a browser sandbox Worker: `new Worker(new URL(".../web-worker.js", ...), { type: "module" })`.
serveWebWorker(self);
