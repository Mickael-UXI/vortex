import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBufferOutput, createMemoryResolver, run } from "../src/index.js";

/**
 * The programs in the top-level `examples/` directory (shared by the playground and the README).
 *
 * - `examples/<name>.vx` is a single-file program and must print exactly `examples/<name>.out`.
 * - `examples/<dir>/` is a project: `main.vx` is the entry, every other `.vx` is a module, and
 *   `expected.out` is the expected output.
 *
 * The expected outputs are written by hand from the spec, never copied from the implementation.
 */
const root = `${import.meta.dirname}/../../../examples`;

interface Example {
  readonly id: string;
  readonly files: Record<string, string>;
  readonly expected: string;
}

function loadExamples(): Example[] {
  const examples: Example[] = [];
  for (const entry of readdirSync(root).sort()) {
    if (entry.endsWith(".vx")) {
      const id = entry.slice(0, -".vx".length);
      examples.push({
        id,
        files: { "main.vx": readFileSync(`${root}/${entry}`, "utf8") },
        expected: readFileSync(`${root}/${id}.out`, "utf8"),
      });
    } else if (!entry.includes(".")) {
      const files: Record<string, string> = {};
      for (const file of readdirSync(`${root}/${entry}`).sort()) {
        if (file.endsWith(".vx")) {
          files[file] = readFileSync(`${root}/${entry}/${file}`, "utf8");
        }
      }
      examples.push({
        id: entry,
        files,
        expected: readFileSync(`${root}/${entry}/expected.out`, "utf8"),
      });
    }
  }
  return examples;
}

const examples = loadExamples();

describe("examples/", () => {
  it("has the expected set of programs", () => {
    expect(examples.length).toBeGreaterThanOrEqual(9);
    for (const example of examples) {
      expect(Object.keys(example.files)).toContain("main.vx");
      // The first line is the title shown by the playground: a one-line comment.
      expect(example.files["main.vx"]).toMatch(/^\/\/ \S[^\n]*\n/);
    }
  });

  it.each(examples.map((example) => [example.id, example] as const))("%s", async (_id, example) => {
    const main = example.files["main.vx"] ?? "";
    const output = createBufferOutput();
    const ran = await run(main, {
      file: "main.vx",
      resolver: createMemoryResolver(example.files),
      output,
    });
    expect(ran.errors.map((e) => `${e.file}:${e.line}:${e.column} ${e.message}`)).toEqual([]);
    expect(output.text()).toBe(example.expected);
  });
});
