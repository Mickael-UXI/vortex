import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests of other packages exercise the TypeScript sources of the core, not its `dist/`.
    // (a path starting with "/" is resolved from the project root by Vite)
    // (keep in sync with `sourceAliases` in apps/playground/vite.config.ts)
    alias: [
      { find: /^@vortex-lang\/core$/, replacement: "/packages/core/src/index.ts" },
      { find: /^@vortex-lang\/sandbox$/, replacement: "/packages/sandbox/src/index.ts" },
      { find: /^@vortex-lang\/sandbox\/web$/, replacement: "/packages/sandbox/src/web.ts" },
      {
        find: /^@vortex-lang\/sandbox\/web-worker$/,
        replacement: "/packages/sandbox/src/web-worker.ts",
      },
    ],
    // Builds the Node sandbox Worker bundle that the integration tests start (see the file).
    globalSetup: ["packages/sandbox/tests/global-setup.ts"],
    include: ["packages/*/tests/**/*.test.ts", "apps/*/tests/**/*.test.{ts,tsx}"],
    environment: "node",
    // The playground lists `examples/` with `import.meta.glob`. The on-disk module cache is keyed by
    // the importing file, not by the files the glob matches, so a new example was ignored until the
    // cache was deleted (docs/engineering.md §11).
    fsModuleCache: false,
    // Several tests run the interpreter until a limit trips (millions of steps); under v8 coverage
    // on a busy machine they take several seconds. The default 5 s was too close (Phase 8).
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: [
        "packages/core/src/**/*.ts",
        "packages/sandbox/src/**/*.ts",
        "packages/cli/src/**/*.ts",
        // The playground's logic (positions, highlighting, share links, run state, ...).
        // Components are exercised by the jsdom tests and the browser smoke test (D-63).
        "apps/playground/src/lib/**/*.ts",
      ],
      // Entry points that only run inside a Worker thread/scope (covered by the integration tests,
      // which v8 cannot see from the main thread) and pure type declarations.
      exclude: [
        "packages/sandbox/src/node-worker.ts",
        "packages/sandbox/src/web-worker.ts",
        "packages/sandbox/src/ambient.d.ts",
        // The `vortex` entry point is a few lines of wiring; `runCli` and the Node host are tested.
        "packages/cli/src/bin.ts",
        "packages/cli/src/ambient.d.ts",
      ],
      reporter: ["text", "json-summary", "lcov"],
      reportsDirectory: "coverage",
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 90,
        statements: 90,
      },
    },
  },
});
