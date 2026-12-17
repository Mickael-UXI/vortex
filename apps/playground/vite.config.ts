import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

/**
 * The playground uses the packages through their public entry points, resolved to the sources
 * (like `packages/cli`), so `typecheck`, tests and builds never depend on a previous `build`.
 * Keep in sync with `paths` in tsconfig.json and `alias` in the root vitest.config.ts.
 */
export const sourceAliases = [
  { find: /^@vortex-lang\/core$/, replacement: here("../../packages/core/src/index.ts") },
  { find: /^@vortex-lang\/sandbox$/, replacement: here("../../packages/sandbox/src/index.ts") },
  { find: /^@vortex-lang\/sandbox\/web$/, replacement: here("../../packages/sandbox/src/web.ts") },
  {
    find: /^@vortex-lang\/sandbox\/web-worker$/,
    replacement: here("../../packages/sandbox/src/web-worker.ts"),
  },
];

export default defineConfig({
  // Relative asset URLs: the build works under any prefix (GitHub Pages project sites).
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve: { alias: sourceAliases },
  // The examples live at the repository root and are imported as text (`?raw`).
  server: { fs: { allow: [here("../..")] } },
  worker: { format: "es" },
  build: { target: "es2022", sourcemap: false },
});
