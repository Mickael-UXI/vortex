import { serveWebWorker, type WebWorkerScope } from "@vortex-lang/sandbox/web";

/**
 * Entry point of the playground's Web Worker: serves the sandbox protocol (docs/spec.md D-64).
 * The call is explicit (not a side-effect `import` of `@vortex-lang/sandbox/web-worker`) so no
 * bundler can drop it as dead code.
 */
declare const self: WebWorkerScope;

serveWebWorker(self);
