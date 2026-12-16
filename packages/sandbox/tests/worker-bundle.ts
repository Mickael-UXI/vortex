/** Where `global-setup.ts` writes the Node Worker bundle that the integration tests start. */
export const WORKER_BUNDLE = `${import.meta.dirname}/../.worker-build/node-worker.mjs`;
