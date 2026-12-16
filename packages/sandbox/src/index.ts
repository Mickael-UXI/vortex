/**
 * `@vortex-lang/sandbox`: runs Vortex programs in an isolated Worker (Phase 8).
 *
 * This entry point is platform-neutral. Pick the adapter for your host:
 * `@vortex-lang/sandbox/node` (worker_threads) or `@vortex-lang/sandbox/web` (browser Workers).
 */
export { createSandbox, DEFAULT_TIMEOUT_MS } from "./sandbox.js";
export type {
  Sandbox,
  SandboxRequest,
  SandboxResult,
  SandboxRun,
  WorkerFactory,
  WorkerFailure,
  WorkerHandle,
} from "./sandbox.js";
export { isHostMessage, isWorkerMessage } from "./protocol.js";
export type {
  DoneMessage,
  FailureMessage,
  HostMessage,
  RunRequest,
  StdoutMessage,
  WireError,
  WorkerMessage,
} from "./protocol.js";
export { fromWireError, toWireError } from "./serialize.js";
export { execute, serve } from "./worker.js";
export type { WorkerEndpoint } from "./worker.js";
