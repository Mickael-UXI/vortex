import { describe, expect, it } from "vitest";
import {
  MAX_EXCERPT_WIDTH,
  VortexError,
  check,
  createBufferOutput,
  formatError,
  formatErrors,
  run,
  type CallFrame,
  type ErrorKind,
  type VortexErrorInit,
} from "../src/index.js";

function make(over: Partial<VortexErrorInit> = {}): VortexError {
  return new VortexError({
    kind: "ParseError",
    code: "demo",
    message: "boom",
    line: 1,
    column: 1,
    length: 1,
    file: "f.vx",
    ...over,
  });
}

/** The error at `index`, failing the test with a clear message when there is none. */
function errorAt(errors: readonly VortexError[], index = 0): VortexError {
  const error = errors[index];
  if (error === undefined) {
    throw new Error(`expected an error at index ${index}, got ${errors.length} errors`);
  }
  return error;
}

/** Index of the character under the caret, in the excerpt line (UTF-16 units). */
function alignment(text: string): { shown: number; caret: number } {
  const lines = text.split("\n");
  const excerptLine = lines[1] ?? "";
  const caretLine = lines[2] ?? "";
  return { shown: excerptLine.indexOf("X"), caret: caretLine.indexOf("^") };
}

describe("formatError: layout (docs/spec.md §8.2)", () => {
  it("reproduces the example of the specification exactly", () => {
    const source = "mostrar(1)\nmostrar(2)\nvariável x = ;\n";
    const error = errorAt(check(source, { file: "exemplo.vx" }).errors);
    expect(formatError(error, source)).toBe(
      [
        "Erro de sintaxe em exemplo.vx:3:14",
        "  3 | variável x = ;",
        "                   ^",
        "Esperava uma expressão depois de '='.",
      ].join("\n"),
    );
  });

  it("renders the same error in English", () => {
    const source = "variável x = ;\n";
    const error = errorAt(check(source, { file: "a.vx", lang: "en" }).errors);
    expect(formatError(error, source, { lang: "en" })).toBe(
      [
        "Syntax error in a.vx:1:14",
        "  1 | variável x = ;",
        "                   ^",
        "Expected an expression after '='.",
      ].join("\n"),
    );
  });

  it("defaults to Portuguese labels", () => {
    expect(formatError(make(), "x")).toContain("Erro de sintaxe em f.vx:1:1");
  });

  it.each<[ErrorKind, string, string]>([
    ["LexError", "Erro léxico", "Lexical error"],
    ["ParseError", "Erro de sintaxe", "Syntax error"],
    ["ResolveError", "Erro semântico", "Semantic error"],
    ["RuntimeError", "Erro de execução", "Runtime error"],
  ])("labels %s as '%s' / '%s'", (kind, pt, en) => {
    expect(formatError(make({ kind }), "x", { lang: "pt" }).split("\n")[0]).toBe(
      `${pt} em f.vx:1:1`,
    );
    expect(formatError(make({ kind }), "x", { lang: "en" }).split("\n")[0]).toBe(
      `${en} in f.vx:1:1`,
    );
  });

  it("prints the hint after the message", () => {
    const error = make({ hint: "tenta outra vez" });
    expect(formatError(error, "x").split("\n").slice(3)).toEqual(["boom", "Dica: tenta outra vez"]);
    expect(formatError(error, "x", { lang: "en" }).split("\n").slice(4)).toEqual([
      "Hint: tenta outra vez",
    ]);
  });

  it("underlines the whole length and clips it at the end of the line", () => {
    const wide = formatError(make({ column: 2, length: 3 }), "abcdef");
    expect(wide.split("\n")[2]).toBe("       ^^^");
    const clipped = formatError(make({ column: 2, length: 10 }), "abc");
    expect(clipped.split("\n")[2]).toBe("       ^^");
  });

  it("keeps tabs in the alignment so the caret lines up in a terminal", () => {
    const text = formatError(make({ column: 6 }), "\tx = ;");
    expect(text.split("\n")[1]).toBe("  1 | \tx = ;");
    expect(text.split("\n")[2]).toBe(`${" ".repeat(6)}\t    ^`);
  });

  it("never shows a trailing blank in the excerpt of an empty line", () => {
    const text = formatError(make({ line: 2, column: 1 }), "a\n");
    expect(text.split("\n").slice(1, 3)).toEqual(["  2 |", "      ^"]);
  });
});

describe("formatError: positions that do not match the source", () => {
  it("clamps a line past the end of the source", () => {
    const text = formatError(make({ line: 9, column: 4 }), "a\nb");
    expect(text.split("\n").slice(1, 3)).toEqual(["  9 |", "      ^"]);
  });

  it("clamps a column past the end of the line", () => {
    const text = formatError(make({ column: 50 }), "abc");
    expect(text.split("\n").slice(1, 3)).toEqual(["  1 | abc", "         ^"]);
  });

  it("treats every line break of the lexer (LF, CRLF, CR) as one break", () => {
    const text = formatError(make({ line: 3, column: 3 }), "a\r\nb\rc ;");
    expect(text.split("\n").slice(1, 3)).toEqual(["  3 | c ;", "        ^"]);
  });
});

describe("formatError: safety", () => {
  it("replaces control characters of the program one for one", () => {
    const text = formatError(make({ column: 4 }), "x\u001b[1m;\u0000\u007f");
    expect(text).not.toContain("\u001b");
    expect(text).not.toContain("\u0000");
    expect(text).not.toContain("\u007f");
    expect(text.split("\n")[1]).toBe("  1 | x\uFFFD[1m;\uFFFD\uFFFD");
  });

  it("never includes a TypeScript stack trace", () => {
    const text = formatError(make({ kind: "RuntimeError" }), "x");
    expect(text).not.toMatch(/\.ts:\d+|node_modules|\bat Object\./);
  });
});

describe("formatError: long lines", () => {
  const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

  it("shows short lines untouched", () => {
    const line = "a".repeat(MAX_EXCERPT_WIDTH);
    expect(formatError(make(), line).split("\n")[1]).toBe(`  1 | ${line}`);
  });

  it("windows a long line around the error with an ellipsis on each cut side", () => {
    const line = `${"a".repeat(149)}X${"b".repeat(150)}`;
    const text = formatError(make({ column: 150 }), line);
    const shown = text.split("\n")[1] ?? "";
    expect(shown.startsWith("  1 | …")).toBe(true);
    expect(shown.endsWith("…")).toBe(true);
    expect(shown.length).toBeLessThanOrEqual(6 + 1 + MAX_EXCERPT_WIDTH + 1);
    const { shown: at, caret } = alignment(text);
    expect(at).toBe(caret);
  });

  it("only cuts the right side when the error is near the start", () => {
    const line = `X${"b".repeat(300)}`;
    const text = formatError(make({ column: 1 }), line);
    const shown = text.split("\n")[1] ?? "";
    expect(shown.startsWith("  1 | X")).toBe(true);
    expect(shown.endsWith("…")).toBe(true);
    const { shown: at, caret } = alignment(text);
    expect(at).toBe(caret);
  });

  it("only cuts the left side when the error is near the end", () => {
    const line = `${"a".repeat(300)}X`;
    const text = formatError(make({ column: 301 }), line);
    const shown = text.split("\n")[1] ?? "";
    expect(shown.startsWith("  1 | …")).toBe(true);
    expect(shown.endsWith("X")).toBe(true);
    const { shown: at, caret } = alignment(text);
    expect(at).toBe(caret);
  });

  it("keeps the caret aligned and never splits an emoji, wherever the window falls", () => {
    for (const emoji of ["😀", "𝒳"]) {
      // Each repetition is 3 UTF-16 units; the letter 'a' sits at offsets 2, 5, 8, ...
      for (let repetition = 0; repetition < 130; repetition += 3) {
        const units = `${emoji}a`.repeat(130).split("");
        const index = repetition * 3 + 2;
        units[index] = "X";
        const text = formatError(make({ column: index + 1 }), units.join(""));
        expect(text.split("\n")[1]).not.toMatch(LONE_SURROGATE);
        const marker = alignment(text);
        expect(marker.shown).toBeGreaterThan(0);
        expect(marker.caret).toBe(marker.shown);
      }
    }
  });

  it("windows even when the source is one huge line", () => {
    const text = formatError(make({ column: 500000 }), "z".repeat(1_000_000));
    expect(text.length).toBeLessThan(300);
  });
});

describe("formatError: call stack", () => {
  function frames(count: number): CallFrame[] {
    return Array.from({ length: count }, (_, index) => ({
      fn: `f${index}`,
      line: index + 1,
      column: 1,
    }));
  }

  it("lists the frames innermost first, in both languages", () => {
    const error = make({ kind: "RuntimeError", callStack: frames(2) });
    expect(formatError(error, "x").split("\n").slice(4)).toEqual([
      "Pilha de chamadas:",
      "  em f0 (f.vx:1:1)",
      "  em f1 (f.vx:2:1)",
    ]);
    expect(formatError(error, "x", { lang: "en" }).split("\n").slice(4)).toEqual([
      "Call stack:",
      "  at f0 (f.vx:1:1)",
      "  at f1 (f.vx:2:1)",
    ]);
  });

  it("prints no title when there are no frames", () => {
    expect(formatError(make({ callStack: [] }), "x")).not.toContain("Pilha");
  });

  it("prints a stack of exactly 12 frames in full", () => {
    const lines = formatError(make({ callStack: frames(12) }), "x").split("\n");
    expect(lines.slice(5)).toHaveLength(12);
    expect(lines.join("\n")).not.toContain("omitidas");
  });

  it("abbreviates the middle of a 13-frame stack (8 first, 3 last)", () => {
    const lines = formatError(make({ callStack: frames(13) }), "x")
      .split("\n")
      .slice(5);
    expect(lines).toHaveLength(8 + 1 + 3);
    expect(lines[0]).toBe("  em f0 (f.vx:1:1)");
    expect(lines[7]).toBe("  em f7 (f.vx:8:1)");
    expect(lines[8]).toBe("  ... (2 chamadas omitidas)");
    expect(lines[9]).toBe("  em f10 (f.vx:11:1)");
    expect(lines[11]).toBe("  em f12 (f.vx:13:1)");
  });

  it("abbreviates in English too", () => {
    const text = formatError(make({ callStack: frames(40) }), "x", { lang: "en" });
    expect(text).toContain("  ... (29 calls omitted)");
  });

  it("renders a real runaway recursion in a handful of lines", async () => {
    const source = "função f() { retornar f() }\nf()\n";
    const result = await run(source, { file: "r.vx", output: createBufferOutput() });
    const error = errorAt(result.errors);
    expect(error.code).toBe("limit_call_depth");
    expect((error.callStack ?? []).length).toBeGreaterThan(100);
    const text = formatError(error, source);
    expect(text.split("\n").length).toBeLessThan(25);
    expect(text).toMatch(/\.\.\. \(\d+ chamadas omitidas\)/);
  });
});

describe("formatErrors", () => {
  it("separates reports by a blank line and keeps the order", () => {
    const source = "variável a = ;\nvariável b = ;\n";
    const { errors } = check(source, { file: "m.vx" });
    expect(errors).toHaveLength(2);
    const text = formatErrors(errors, source);
    const reports = text.split("\n\n");
    expect(reports).toHaveLength(2);
    expect(reports[0]).toContain("m.vx:1:14");
    expect(reports[1]).toContain("m.vx:2:14");
    expect(reports[0]).toBe(formatError(errorAt(errors), source));
  });

  it("returns an empty string for no errors", () => {
    expect(formatErrors([], "x")).toBe("");
  });

  it("honours the language for every report", () => {
    const source = "variável a = ;\n";
    const { errors } = check(source, { lang: "en" });
    expect(formatErrors(errors, source, { lang: "en" })).toMatch(/^Syntax error in /);
  });
});
