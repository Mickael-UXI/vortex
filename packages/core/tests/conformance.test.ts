import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runVx } from "./helpers.js";

/**
 * Conformance programs: `conformance/<name>.vx` run with the default language and must print
 * exactly `conformance/<name>.out`. They are independent of the unit tests, so they also guard
 * against tests that merely mirror the implementation.
 */
const directory = `${import.meta.dirname}/conformance`;
const names = readdirSync(directory)
  .filter((file) => file.endsWith(".vx"))
  .map((file) => file.slice(0, -".vx".length))
  .sort();

describe("conformance programs", () => {
  it("has at least one program and an expected output for each", () => {
    expect(names.length).toBeGreaterThanOrEqual(16);
    const files = new Set(readdirSync(directory));
    for (const name of names) {
      expect(files.has(`${name}.out`)).toBe(true);
    }
  });

  it.each(names.map((name) => [name]))("%s", async (name) => {
    const source = readFileSync(`${directory}/${name}.vx`, "utf8");
    const expected = readFileSync(`${directory}/${name}.out`, "utf8");
    const ran = await runVx(source, { file: `${name}.vx` });
    expect(ran.errors.map((e) => `${e.line}:${e.column} ${e.message}`)).toEqual([]);
    expect(ran.output).toBe(expected);
  });
});
