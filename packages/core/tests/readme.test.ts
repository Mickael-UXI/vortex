import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBufferOutput, createMemoryResolver, formatErrors, run } from "../src/index.js";

/**
 * Every Vortex code block in the top-level `README.md` is executed here, so the documentation
 * cannot drift from the language.
 *
 * - ```` ```vortex ```` is a program that must run without errors and print the expected text.
 * - ```` ```vortex erro ```` is a program that must fail; the following ```` ```text ```` block is
 *   the exact diagnostic that `formatErrors` renders for it.
 * - A block whose first line is `// <name>.vx` is a file of a small project: files accumulate until
 *   the block named `main.vx`, which is the entry point of that project.
 *
 * The expected outputs below are written by hand from the specification.
 */
const readme = readFileSync(`${import.meta.dirname}/../../../README.md`, "utf8");

interface Block {
  readonly lang: string;
  readonly info: string;
  readonly code: string;
}

function readBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  for (const match of markdown.matchAll(/^```(\S*)[ \t]*(.*)\n([\s\S]*?)^```$/gm)) {
    blocks.push({ lang: match[1] ?? "", info: (match[2] ?? "").trim(), code: match[3] ?? "" });
  }
  return blocks;
}

const FILE_HEADER = /^\/\/ (\S+\.vx)\n/;

/** The hand-written output of every runnable block, in document order. */
const EXPECTED_OUTPUTS: readonly string[] = [
  // "Programa-alvo", Portuguese keywords.
  "Olá, Mundo!\nOlá, Mundo!\n120\n4\n1\n3\n",
  // The same program with English keywords.
  "Hello, World!\nHello, World!\nround 1\nround 3\n",
  // Standard library and anonymous functions.
  "[11, 14, 17]\n42\n",
  // User modules (`geometria.vx` + `main.vx`).
  "3.14\n12\n",
];

const blocks = readBlocks(readme);
const vortexBlocks = blocks.filter((block) => block.lang === "vortex");
const failing = vortexBlocks.filter((block) => block.info === "erro");
const runnable = vortexBlocks.filter((block) => block.info === "");

describe("README.md code blocks", () => {
  it("only uses known Vortex block flavours", () => {
    expect(vortexBlocks.filter((block) => block.info !== "" && block.info !== "erro")).toEqual([]);
    expect(failing).toHaveLength(1);
  });

  it("runs every Vortex block and prints what the text promises", async () => {
    const outputs: string[] = [];
    const modules: Record<string, string> = {};

    for (const block of runnable) {
      const header = FILE_HEADER.exec(block.code);
      if (header !== null && header[1] !== "main.vx") {
        modules[header[1] ?? ""] = block.code;
        continue;
      }
      const output = createBufferOutput();
      const files = { ...modules, "main.vx": block.code };
      const result = await run(block.code, {
        file: "main.vx",
        resolver: createMemoryResolver(files),
        output,
      });
      expect(result.errors.map((e) => `${e.file}:${e.line}:${e.column} ${e.message}`)).toEqual([]);
      outputs.push(output.text());
    }

    expect(outputs).toEqual(EXPECTED_OUTPUTS);
  });

  it("renders the documented diagnostic for the failing block", async () => {
    const index = blocks.findIndex((block) => block.info === "erro");
    const source = blocks[index]?.code ?? "";
    const documented = blocks[index + 1];
    expect(documented?.lang).toBe("text");

    const result = await run(source, { file: "exemplo.vx", output: createBufferOutput() });
    expect(result.ok).toBe(false);
    expect(formatErrors(result.errors, source).trimEnd()).toBe((documented?.code ?? "").trimEnd());
  });
});
