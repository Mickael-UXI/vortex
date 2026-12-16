// Minimal typings for the few host APIs this package touches, so it does not need `@types/node`
// or the DOM lib (the code must type-check for Node and for browsers alike).
declare function setTimeout(handler: () => void, timeout?: number): unknown;
declare function clearTimeout(handle: unknown): void;

declare class URL {
  constructor(input: string, base?: string | URL);
  readonly href: string;
}

interface ImportMeta {
  readonly url: string;
}

declare module "node:worker_threads" {
  export interface ResourceLimits {
    maxOldGenerationSizeMb?: number;
    maxYoungGenerationSizeMb?: number;
    codeRangeSizeMb?: number;
    stackSizeMb?: number;
  }
  export interface WorkerOptions {
    resourceLimits?: ResourceLimits;
  }
  export class Worker {
    constructor(filename: string | URL, options?: WorkerOptions);
    postMessage(value: unknown): void;
    terminate(): Promise<number>;
    on(event: "message", listener: (value: unknown) => void): this;
    on(event: "error", listener: (error: unknown) => void): this;
    on(event: "exit", listener: (exitCode: number) => void): this;
  }
  export const parentPort: {
    postMessage(value: unknown): void;
    on(event: "message", listener: (value: unknown) => void): void;
  } | null;
}
