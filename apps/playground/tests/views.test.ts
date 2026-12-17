import { describe, expect, it } from "vitest";
import { createBufferOutput, run } from "@vortex-lang/core";
import { MAX_VIEW_ROWS } from "../src/lib/config.js";
import { toDiagnostics } from "../src/lib/diagnostics.js";
import { describeAst, describeTokens } from "../src/lib/views.js";

describe("describeTokens", () => {
  it("lists tokens with their positions and ends with EOF", () => {
    const view = describeTokens("variável x = 1", "pt", "main.vx");
    expect(view.errors).toEqual([]);
    expect(view.rows.map((row) => [row.type, row.lexeme, row.line, row.column])).toEqual([
      ["VAR", "variável", 1, 1],
      ["IDENTIFIER", "x", 1, 10],
      ["EQUAL", "=", 1, 12],
      ["NUMBER", "1", 1, 14],
      ["EOF", "", 1, 15],
    ]);
    expect(view.truncated).toBe(false);
  });

  it("returns lexical errors next to the tokens instead of failing", () => {
    const view = describeTokens('x = "aberto', "pt", "main.vx");
    expect(view.errors.length).toBeGreaterThan(0);
    expect(view.rows.length).toBeGreaterThan(0);
  });

  it("describes an empty file with the EOF token only", () => {
    expect(describeTokens("", "pt", "main.vx").rows.map((row) => row.type)).toEqual(["EOF"]);
  });

  it("cuts very long token lists and says so", () => {
    const view = describeTokens("1 ".repeat(MAX_VIEW_ROWS + 50), "pt", "main.vx");
    expect(view.rows).toHaveLength(MAX_VIEW_ROWS);
    expect(view.truncated).toBe(true);
    expect(view.total).toBeGreaterThan(MAX_VIEW_ROWS);
  });
});

describe("describeAst", () => {
  it("prints the tree of a valid program", () => {
    const view = describeAst("variável x = 1 + 2", "pt", "main.vx");
    expect(view.errors).toEqual([]);
    expect(view.text).toContain("var");
    expect(view.text).toContain("+");
  });

  it("returns a tree and the syntax errors for a broken program", () => {
    const view = describeAst("variável = ", "pt", "main.vx");
    expect(view.errors.length).toBeGreaterThan(0);
    expect(typeof view.text).toBe("string");
  });

  it("cuts very long trees and says so", () => {
    const view = describeAst("mostrar(1)\n".repeat(MAX_VIEW_ROWS + 10), "pt", "main.vx");
    expect(view.truncated).toBe(true);
    expect(view.text.split("\n")).toHaveLength(MAX_VIEW_ROWS);
  });
});

describe("toDiagnostics", () => {
  it("shows the location, the code and the formatted excerpt in the chosen language", async () => {
    const source = "mostrar(1)\nmostrar(contadro)";
    const ran = await run(source, { file: "main.vx", output: createBufferOutput() });
    const pt = toDiagnostics(ran.errors, ran.sources, "pt");
    expect(pt).toHaveLength(1);
    expect(pt[0]?.location).toBe("main.vx:2:9");
    expect(pt[0]?.code).toBe(ran.errors[0]?.code);
    expect(pt[0]?.text).toContain("contadro");
    expect(pt[0]?.text).toContain("^^^^^^^^");
    const en = toDiagnostics(ran.errors, ran.sources, "en");
    expect(en[0]?.text).not.toBe(pt[0]?.text);
  });

  it("gives every diagnostic a distinct key", async () => {
    const ran = await run("mostrar(a", { file: "main.vx", output: createBufferOutput() });
    const diagnostics = toDiagnostics([...ran.errors, ...ran.errors], ran.sources, "pt");
    expect(new Set(diagnostics.map((d) => d.key)).size).toBe(diagnostics.length);
  });
});
