import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests of other packages exercise the TypeScript sources of the core, not its `dist/`.
    // (a path starting with "/" is resolved from the project root by Vite)
    alias: { "@vortex-lang/core": "/packages/core/src/index.ts" },
    // Builds the Node sandbox Worker bundle that the integration tests start (see the file).
    globalSetup: ["packages/sandbox/tests/global-setup.ts"],
    include: ["packages/*/tests/**/*.test.ts", "apps/*/tests/**/*.test.ts"],
    environment: "node",
    // Several tests run the interpreter until a limit trips (millions of steps); under v8 coverage
    // on a busy machine they take several seconds. The default 5 s was too close (Phase 8).
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: [
        "packages/core/src/**/*.ts",
        "packages/sandbox/src/**/*.ts",
        "packages/cli/src/**/*.ts",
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
