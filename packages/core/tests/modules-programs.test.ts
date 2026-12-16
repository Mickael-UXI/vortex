import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  createBufferOutput,
  createMemoryResolver,
  formatErrors,
  run,
  type Lang,
} from "../src/index.js";

/**
 * Multi-file programs. Each directory is a virtual project: `main.vx` is the entry and every
 * other `.vx` file is a module the resolver can find (relative to the project root).
 *
 * - `conformance-modules/<name>/` must run without errors and print exactly `expected.out`
 *   (written by hand from the spec, independent of the unit tests).
 * - `errors-modules/<name>/` must fail; its rendering in each language must equal
 *   `<name>/main.<lang>.txt` (a snapshot; review the diff before `npm test -- -u`).
 */
const conformance = `${import.meta.dirname}/conformance-modules`;
const failing = `${import.meta.dirname}/errors-modules`;

/** Every `.vx` file under `directory`, keyed by its path relative to it, with `/` separators. */
function projectFiles(directory: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of readdirSync(directory, { recursive: true })) {
    const path = entry.replaceAll("\\", "/");
    if (path.endsWith(".vx")) {
      files[path] = readFileSync(`${directory}/${entry}`, "utf8");
    }
  }
  return files;
}

const names = (directory: string): string[] =>
  readdirSync(directory)
    .filter((entry) => !entry.includes("."))
    .sort();

describe("multi-file conformance programs", () => {
  it("has a project with an expected output for each", () => {
    expect(names(conformance).length).toBeGreaterThanOrEqual(6);
    for (const name of names(conformance)) {
      expect(readdirSync(`${conformance}/${name}`)).toContain("expected.out");
      expect(Object.keys(projectFiles(`${conformance}/${name}`))).toContain("main.vx");
    }
  });

  it.each(names(conformance).map((name) => [name]))("%s", async (name) => {
    const directory = `${conformance}/${name}`;
    const files = projectFiles(directory);
    const output = createBufferOutput();
    const ran = await run(files["main.vx"] ?? "", {
      file: "main.vx",
      resolver: createMemoryResolver(files),
      output,
    });
    expect(ran.errors.map((e) => `${e.file}:${e.line}:${e.column} ${e.message}`)).toEqual([]);
    expect(output.text()).toBe(readFileSync(`${directory}/expected.out`, "utf8"));
  });
});

/** The code of the FIRST error of each program, so a typo cannot freeze a snapshot of the wrong one. */
const FIRST_CODE: Readonly<Record<string, string>> = {
  "modulo-inexistente": "module_not_found",
  "dependencia-circular": "circular_import",
  "nao-exportado": "unknown_export",
  "execucao-noutro-ficheiro": "division_by_zero",
  "sintaxe-na-dependencia": "expected_expression",
};
const languages: readonly Lang[] = ["pt", "en"];

describe("multi-file diagnostics", () => {
  it("has a first-error expectation for every program", () => {
    expect(names(failing)).toEqual(Object.keys(FIRST_CODE).sort());
  });

  describe.each(names(failing).map((name) => [name]))("%s", (name) => {
    it.each(languages.map((lang) => [lang]))("renders in %s", async (lang) => {
      const directory = `${failing}/${name}`;
      const files = projectFiles(directory);
      const ran = await run(files["main.vx"] ?? "", {
        file: "main.vx",
        lang,
        resolver: createMemoryResolver(files),
        output: createBufferOutput(),
      });
      expect(ran.ok).toBe(false);
      expect(ran.errors[0]?.code).toBe(FIRST_CODE[name]);
      await expect(`${formatErrors(ran.errors, ran.sources, { lang })}\n`).toMatchFileSnapshot(
        `${directory}/main.${lang}.txt`,
      );
    });
  });
});
