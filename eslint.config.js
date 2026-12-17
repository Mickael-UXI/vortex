import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import reactHooks from "eslint-plugin-react-hooks";

/** Globals that must never be referenced from `packages/core/src` (host-agnostic code). */
const hostGlobals = [
  "window",
  "document",
  "navigator",
  "localStorage",
  "sessionStorage",
  "process",
  "require",
  "module",
  "Buffer",
  "__dirname",
  "__filename",
  "globalThis",
  "global",
  "self",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "setTimeout",
  "setInterval",
].map((name) => ({
  name,
  message: "packages/core must stay host-agnostic: inject host capabilities through interfaces.",
}));

export default tseslint.config(
  { ignores: ["**/dist/**", "**/coverage/**", "**/node_modules/**", "**/.worker-build/**"] },
  js.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    extends: [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ["vitest.config.ts"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/explicit-module-boundary-types": "error",
      // An explicit `default` counts as handling "every other member" (token-type dispatch);
      // a switch over a union WITHOUT a `default` must still list every member.
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: true },
      ],
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true, allowBoolean: false, allowNullish: false },
      ],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      eqeqeq: ["error", "always"],
      curly: ["error", "all"],
    },
  },
  {
    files: ["packages/core/src/**/*.ts"],
    rules: {
      "no-console": "error",
      "no-restricted-globals": ["error", ...hostGlobals],
    },
  },
  {
    // The sandbox host and worker code must run in Node and in browsers: only the files that are
    // Node-specific may touch Node APIs.
    files: ["packages/sandbox/src/**/*.ts"],
    ignores: ["packages/sandbox/src/node.ts", "packages/sandbox/src/node-worker.ts"],
    rules: {
      "no-console": "error",
      "no-restricted-globals": [
        "error",
        ...["process", "require", "module", "Buffer", "__dirname", "__filename", "global"].map(
          (name) => ({
            name,
            message: "Keep this file host-agnostic: only node.ts and node-worker.ts use Node.",
          }),
        ),
      ],
    },
  },
  {
    // The CLI talks to its environment through `CliHost`: only node.ts and bin.ts may touch Node.
    files: ["packages/cli/src/**/*.ts"],
    rules: { "no-console": "error" },
  },
  {
    files: ["packages/cli/src/**/*.ts"],
    ignores: ["packages/cli/src/node.ts", "packages/cli/src/bin.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        ...["process", "require", "module", "Buffer", "__dirname", "__filename", "global"].map(
          (name) => ({
            name,
            message: "Keep this file host-agnostic: only node.ts and bin.ts use Node.",
          }),
        ),
      ],
    },
  },
  {
    // The playground is browser code: the rules of hooks apply, `console` is not forbidden by a
    // host-agnostic rule, but nothing may use `eval`/`new Function` (already global above).
    files: ["apps/playground/**/*.ts", "apps/playground/**/*.tsx"],
    extends: [reactHooks.configs.flat.recommended],
  },
  {
    files: ["**/*.js", "**/*.mjs", "**/*.cjs"],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { URL: "readonly" } },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { process: "readonly" } },
  },
  {
    // The browser smoke test runs in Node, and its `page.evaluate` callbacks run in the page.
    files: ["apps/playground/e2e/**/*.mjs"],
    languageOptions: {
      globals: {
        process: "readonly",
        document: "readonly",
        window: "readonly",
        fetch: "readonly",
        Buffer: "readonly",
      },
    },
  },
  prettier,
);
