import { build } from "vite";

/**
 * Vitest global setup: bundles `src/node-worker.ts` (with the core's TypeScript sources inlined)
 * into `.worker-build/node-worker.mjs`, a plain ES module a `worker_threads` Worker can load.
 * Tests therefore do not depend on `npm run build` having run first.
 */
export default async function setup(): Promise<void> {
  const packageDir = `${import.meta.dirname}/..`;
  await build({
    configFile: false,
    logLevel: "silent",
    root: packageDir,
    resolve: {
      alias: [
        {
          find: /^@vortex-lang\/core$/,
          replacement: `${packageDir}/../core/src/index.ts`,
        },
      ],
    },
    ssr: { noExternal: true },
    build: {
      ssr: `${packageDir}/src/node-worker.ts`,
      outDir: `${packageDir}/.worker-build`,
      emptyOutDir: true,
      minify: false,
      sourcemap: false,
      target: "node22",
      rolldownOptions: { output: { format: "es", entryFileNames: "node-worker.mjs" } },
    },
  });
}
