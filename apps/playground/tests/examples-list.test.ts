import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createBufferOutput, createMemoryResolver, run } from "@vortex-lang/core";
import { EXAMPLES } from "../src/lib/examples-data.js";
import { toFileRecord } from "../src/lib/project.js";

/** The playground lists exactly what is in `examples/` and each example works (D-69). */
const root = `${import.meta.dirname}/../../../examples`;

function onDisk(): Record<string, Record<string, string>> {
  const found: Record<string, Record<string, string>> = {};
  for (const entry of readdirSync(root)) {
    if (entry.endsWith(".vx")) {
      found[entry.slice(0, -3)] = { "main.vx": readFileSync(`${root}/${entry}`, "utf8") };
    } else if (!entry.includes(".")) {
      const files: Record<string, string> = {};
      for (const file of readdirSync(`${root}/${entry}`)) {
        if (file.endsWith(".vx")) {
          files[file] = readFileSync(`${root}/${entry}/${file}`, "utf8");
        }
      }
      found[entry] = files;
    }
  }
  return found;
}

describe("playground examples", () => {
  const disk = onDisk();

  it("lists every example of examples/, with the same files and text", () => {
    expect(EXAMPLES.map((example) => example.id).sort()).toEqual(Object.keys(disk).sort());
    for (const example of EXAMPLES) {
      expect(toFileRecord(example.files)).toEqual(disk[example.id]);
      expect(example.title.length).toBeGreaterThan(0);
    }
  });

  it("starts each example in main.vx", () => {
    for (const example of EXAMPLES) {
      expect(example.files[0]?.name).toBe("main.vx");
    }
  });

  it.each(EXAMPLES.map((example) => [example.id, example] as const))(
    "%s runs without errors",
    async (_id, example) => {
      const files = toFileRecord(example.files);
      const ran = await run(files["main.vx"] ?? "", {
        file: "main.vx",
        resolver: createMemoryResolver(files),
        output: createBufferOutput(),
      });
      expect(ran.errors).toEqual([]);
    },
  );
});
