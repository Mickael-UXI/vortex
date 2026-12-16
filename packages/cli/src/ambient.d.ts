// Minimal typings for the few Node APIs this package touches, so it does not need `@types/node`
// (the same approach as `packages/sandbox`). Only `node.ts` and `bin.ts` use them.

declare module "node:fs/promises" {
  export function readFile(path: string, encoding: "utf8"): Promise<string>;
}

// Structural shape of a readable text stream. It lives in the global scope so that `process`
// (a global, declared below) and `node:stream` share one definition without an `import()` type.
interface VortexReadable {
  [Symbol.asyncIterator](): AsyncIterator<string>;
}

declare module "node:stream" {
  export type Readable = VortexReadable;
  export const Readable: {
    from(iterable: Iterable<string>): Readable;
  };
}

declare module "node:readline" {
  import type { Readable } from "node:stream";
  export interface Interface {
    [Symbol.asyncIterator](): AsyncIterator<string>;
    close(): void;
  }
  export function createInterface(options: {
    readonly input: Readable;
    readonly terminal?: boolean;
  }): Interface;
}

declare const process: {
  readonly argv: readonly string[];
  exitCode: number | undefined;
  cwd(): string;
  readonly stdin: VortexReadable & { readonly isTTY?: boolean };
  readonly stdout: { write(text: string): boolean };
  readonly stderr: { write(text: string): boolean };
};
