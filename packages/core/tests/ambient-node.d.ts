// Minimal typings for the Node APIs used by the conformance runner, so `packages/core` does not
// need `@types/node` (the core itself must stay host-agnostic; only tests touch the file system).
declare module "node:fs" {
  export function readdirSync(path: string, options?: { recursive?: boolean }): string[];
  export function readFileSync(path: string, encoding: "utf8"): string;
}

interface ImportMeta {
  readonly dirname: string;
}
