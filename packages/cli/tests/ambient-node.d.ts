// Minimal typings for the Node APIs the tests use (no `@types/node`); they extend the ones in
// `src/ambient.d.ts`.
declare module "node:fs/promises" {
  export function mkdtemp(prefix: string): Promise<string>;
  export function writeFile(path: string, data: string): Promise<void>;
  export function mkdir(path: string, options: { recursive: boolean }): Promise<string | undefined>;
  export function rm(path: string, options: { recursive: boolean; force: boolean }): Promise<void>;
}

declare module "node:os" {
  export function tmpdir(): string;
}

declare module "node:path" {
  export function join(...parts: string[]): string;
}
