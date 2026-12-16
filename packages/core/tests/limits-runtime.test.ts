import { describe, expect, it } from "vitest";
import { runError, runVx, outputOf } from "./helpers.js";

describe("step limit (docs/spec.md §9)", () => {
  it("stops an infinite loop with a RuntimeError instead of hanging", async () => {
    const error = await runError("enquanto verdadeiro { }", { limits: { maxSteps: 1000 } });
    expect(error).toMatchObject({ kind: "RuntimeError", code: "limit_steps" });
    expect(error.message).toBe("O programa excedeu o limite de 1000 passos.");
    expect(error.hint).toContain("ciclo");
  });

  it("stops an infinite for loop over a large range and an unbounded do-nothing body", async () => {
    expect(
      (await runError("para i em intervalo(0, 100000) { }", { limits: { maxSteps: 500 } })).code,
    ).toBe("limit_steps");
    expect(
      (
        await runError("variável i = 0\nenquanto verdadeiro { i = i + 1 }", {
          limits: { maxSteps: 500 },
        })
      ).code,
    ).toBe("limit_steps");
  });

  it("applies the default limit to infinite loops", async () => {
    const ran = await runVx("enquanto verdadeiro { }");
    expect(ran.errors[0]?.code).toBe("limit_steps");
    expect(ran.steps).toBe(5_000_001);
  });

  it("counts statements, loop iterations and native calls", async () => {
    expect((await runVx("mostrar(1)")).steps).toBe(2);
    expect((await runVx("variável a = 1\nvariável b = 2")).steps).toBe(2);
    expect((await runVx("para i em [1, 2, 3] { }")).steps).toBe(1 + 3);
    expect((await runVx("variável i = 0\nenquanto i < 2 { i = i + 1 }")).steps).toBe(1 + 1 + 2 + 2);
  });

  it("lets a program finish exactly at the limit but not beyond it", async () => {
    expect((await runVx("mostrar(1)", { limits: { maxSteps: 2 } })).ok).toBe(true);
    expect((await runVx("mostrar(1)", { limits: { maxSteps: 1 } })).errors[0]?.code).toBe(
      "limit_steps",
    );
  });

  it("explains the limit in English", async () => {
    expect(
      (await runError("while true { }", { lang: "en", limits: { maxSteps: 10 } })).message,
    ).toBe("The program exceeded the limit of 10 steps.");
  });
});

describe("output limit", () => {
  it("stops a program that prints too much and keeps what was written before", async () => {
    const ran = await runVx('para i em intervalo(0, 100) { mostrar("0123456789") }', {
      limits: { maxOutputBytes: 50 },
    });
    expect(ran.errors[0]).toMatchObject({ code: "limit_output", line: 1, column: 31 });
    expect(ran.output).toBe("0123456789\n".repeat(4));
  });

  it("counts UTF-8 bytes, not characters", async () => {
    expect(
      (await runVx('mostrar("ééééé")', { limits: { maxOutputBytes: 10 } })).errors[0]?.code,
    ).toBe("limit_output");
    expect((await runVx('mostrar("ééééé")', { limits: { maxOutputBytes: 11 } })).ok).toBe(true);
  });

  it("explains the limit in both languages", async () => {
    expect((await runError('mostrar("abc")', { limits: { maxOutputBytes: 2 } })).message).toBe(
      "O programa excedeu o limite de 2 bytes de saída.",
    );
    expect(
      (await runError('print("abc")', { lang: "en", limits: { maxOutputBytes: 2 } })).message,
    ).toBe("The program exceeded the output limit of 2 bytes.");
  });
});

describe("collection size limit", () => {
  it("rejects a text that grows beyond the limit, however it is built", async () => {
    const limits = { maxCollectionSize: 20 };
    expect((await runError('variável s = "0123456789"\ns = s + s + s', { limits })).code).toBe(
      "limit_collection",
    );
    expect(
      (await runError('variável s = "0123456789"\nmostrar("{s}{s}{s}")', { limits })).code,
    ).toBe("limit_collection");
    expect(
      (
        await runError("mostrar(texto([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]))", {
          limits: { maxCollectionSize: 10 },
        })
      ).code,
    ).toBe("limit_collection");
  });

  it("rejects a list literal that is too large and a doubling loop", async () => {
    expect((await runError("mostrar([1, 2, 3])", { limits: { maxCollectionSize: 2 } })).code).toBe(
      "limit_collection",
    );
    const hostile = 'variável s = "x"\nenquanto verdadeiro { s = s + s }';
    const ran = await runVx(hostile);
    expect(ran.errors[0]?.code).toBe("limit_collection");
    expect(ran.steps).toBeLessThan(60);
  });

  it("allows values exactly at the limit", async () => {
    expect(
      await outputOf('mostrar("0123456789" + "0123456789")', { limits: { maxCollectionSize: 20 } }),
    ).toBe("01234567890123456789\n");
  });

  it("explains the limit in both languages", async () => {
    expect((await runError("mostrar([1, 2])", { limits: { maxCollectionSize: 1 } })).message).toBe(
      "Uma lista ou um texto excedeu o tamanho máximo de 1.",
    );
    expect(
      (await runError("print([1, 2])", { lang: "en", limits: { maxCollectionSize: 1 } })).message,
    ).toBe("A list or a text exceeded the maximum size of 1.");
  });
});

describe("host mistakes", () => {
  it("rejects invalid limits by rejecting the promise, not by reporting a program error", async () => {
    await expect(runVx("mostrar(1)", { limits: { maxSteps: 0 } })).rejects.toBeInstanceOf(
      RangeError,
    );
  });
});
