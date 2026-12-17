import { describe, expect, it } from "vitest";
import { check, createBufferOutput, run, VERSION } from "../src/index.js";
import { runVx } from "./helpers.js";

describe("check()", () => {
  it("accepts valid programs without running them", () => {
    const result = check('mostrar("nunca corre")\nenquanto verdadeiro { }');
    expect(result).toEqual({ ok: true, errors: [] });
  });

  it("returns lexical errors", () => {
    const result = check('variável x = "aberto');
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.kind).toBe("LexError");
  });

  it("returns every syntax error and skips semantic analysis", () => {
    const result = check("variável = 1\nvariável y = ;\nzzz");
    expect(result.errors.length).toBeGreaterThanOrEqual(2);
    expect(result.errors.map((e) => e.kind)).toEqual(result.errors.map(() => "ParseError"));
  });

  it("returns semantic errors for syntactically valid programs", () => {
    const result = check("zzz");
    expect(result.errors.map((e) => e.kind)).toEqual(["ResolveError"]);
  });

  it("never throws, whatever the input", () => {
    for (const source of [
      "",
      "\u0000",
      "}}}{{{",
      '"',
      "/*",
      "1 +",
      "se",
      "para",
      "é".repeat(1000),
    ]) {
      expect(() => check(source)).not.toThrow();
    }
  });
});

describe("run()", () => {
  it("resolves with ok, no errors and the steps of a successful run", async () => {
    const result = await runVx('mostrar("olá")');
    expect(result).toMatchObject({ ok: true, errors: [], output: "olá\n" });
    expect(result.steps).toBeGreaterThan(0);
  });

  it("runs an empty program", async () => {
    expect(await runVx("")).toMatchObject({ ok: true, output: "", steps: 0 });
    expect(await runVx("// só um comentário")).toMatchObject({ ok: true, output: "" });
  });

  it("does not execute anything when there are syntax or semantic errors", async () => {
    const syntax = await runVx('mostrar("a")\nvariável = 1');
    expect(syntax).toMatchObject({ ok: false, output: "", steps: 0 });
    expect(syntax.errors[0]?.kind).toBe("ParseError");
    const semantic = await runVx('mostrar("a")\nmostrar(zzz)');
    expect(semantic).toMatchObject({ ok: false, output: "", steps: 0 });
    expect(semantic.errors[0]?.kind).toBe("ResolveError");
  });

  it("reports a runtime error as a rejected-free result", async () => {
    const result = await runVx("mostrar(1 / 0)");
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.kind).toBe("RuntimeError");
  });

  it("uses the injected Output and never the console", async () => {
    const output = createBufferOutput();
    const writes: string[] = [];
    await run("mostrar(1)\nmostrar(2)", { output: { write: (text) => void writes.push(text) } });
    expect(writes).toEqual(["1\n", "2\n"]);
    expect(output.text()).toBe("");
  });

  it("defaults the file name to <input> and honours `file`", async () => {
    expect(
      (await runVx("mostrar(1/0)", { file: undefined as never })).errors[0]?.file,
    ).toBeDefined();
    const output = createBufferOutput();
    const result = await run("1/0", { output });
    expect(result.errors[0]?.file).toBe("<input>");
    expect((await runVx("1/0", { file: "a.vx" })).errors[0]?.file).toBe("a.vx");
  });

  it("is deterministic and independent between runs (no shared state)", async () => {
    const source = "variável n = 0\npara i em intervalo(0, 5) { n = n + i }\nmostrar(n)";
    const first = await runVx(source);
    const second = await runVx(source);
    expect(first).toEqual(second);
    expect(first.output).toBe("10\n");
  });

  it("exports the package version", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
