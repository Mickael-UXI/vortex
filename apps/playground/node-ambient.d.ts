// The application code does not use Node. These few declarations are only for `vite.config.ts`
// and the tests that read files from disk (the project has no `@types/node`).
declare module "node:url" {
  export function fileURLToPath(url: string | URL): string;
}

declare module "node:fs" {
  export function readFileSync(path: string, encoding: "utf8"): string;
  export function readdirSync(path: string, options?: { recursive?: boolean }): string[];
}

interface ImportMeta {
  readonly dirname: string;
}
