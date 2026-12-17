import { describe, expect, it } from "vitest";
import { MAX_FILES, MAX_TOTAL_CHARS } from "../src/lib/config.js";
import { importFiles } from "../src/lib/import.js";
import { isValidProject, type Project } from "../src/lib/project.js";

const base: Project = {
  lang: "pt",
  active: 0,
  files: [{ name: "main.vx", text: "mostrar(1)" }],
};

describe("importFiles", () => {
  it("adds a new file and makes it active", () => {
    const result = importFiles(base, [{ name: "util.vx", text: "x" }]);
    expect(result.added).toEqual(["util.vx"]);
    expect(result.replaced).toEqual([]);
    expect(result.rejected).toEqual([]);
    expect(result.project.files.map((file) => file.name)).toEqual(["main.vx", "util.vx"]);
    expect(result.project.active).toBe(1);
    expect(isValidProject(result.project)).toBe(true);
  });

  it("replaces the text of a file with the same name", () => {
    const result = importFiles(base, [{ name: "main.vx", text: "mostrar(2)" }]);
    expect(result.replaced).toEqual(["main.vx"]);
    expect(result.project.files).toEqual([{ name: "main.vx", text: "mostrar(2)" }]);
    expect(result.project.active).toBe(0);
  });

  it("strips a byte order mark", () => {
    const result = importFiles(base, [{ name: "a.vx", text: "\uFEFFmostrar(1)" }]);
    expect(result.project.files[1]?.text).toBe("mostrar(1)");
  });

  it.each(["a.txt", "com espaço.vx", "../x.vx", ".vx", "", "-.vx/"])(
    "rejects the name %j",
    (name) => {
      const result = importFiles(base, [{ name, text: "x" }]);
      expect(result.rejected).toEqual([{ name, reason: "invalid_name" }]);
      expect(result.project).toEqual(base);
    },
  );

  it("takes the files that fit and reports the ones that do not", () => {
    const names = Array.from(
      { length: MAX_FILES + 2 },
      (_value, index) => `f${index.toString()}.vx`,
    );
    const result = importFiles(
      base,
      names.map((name) => ({ name, text: "" })),
    );
    expect(result.project.files).toHaveLength(MAX_FILES);
    expect(result.added).toHaveLength(MAX_FILES - 1);
    expect(result.rejected.map((item) => item.reason)).toEqual(["full", "full", "full"]);
    expect(isValidProject(result.project)).toBe(true);
  });

  it("rejects a file that would exceed the total size, new or replacing", () => {
    const big = "x".repeat(MAX_TOTAL_CHARS);
    const added = importFiles(base, [{ name: "big.vx", text: big }]);
    expect(added.rejected).toEqual([{ name: "big.vx", reason: "too_large" }]);
    const replaced = importFiles(base, [{ name: "main.vx", text: big + "y" }]);
    expect(replaced.rejected).toEqual([{ name: "main.vx", reason: "too_large" }]);
    expect(replaced.project).toEqual(base);
  });

  it("lets the last of two files with the same name win", () => {
    const result = importFiles(base, [
      { name: "a.vx", text: "1" },
      { name: "a.vx", text: "2" },
    ]);
    expect(result.added).toEqual(["a.vx"]);
    expect(result.replaced).toEqual(["a.vx"]);
    expect(result.project.files[1]?.text).toBe("2");
  });
});
