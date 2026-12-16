import { describe, expect, it } from "vitest";
import { GLOBAL_FUNCTIONS, globalNames, parseNumberText } from "../src/index.js";
import { outputOf, runError } from "./helpers.js";

describe("the global function table", () => {
  it("gives every function a Portuguese name and an English alias, without accents", () => {
    expect(globalNames()).toEqual([
      "mostrar",
      "print",
      "tipo",
      "type",
      "tamanho",
      "length",
      "texto",
      "string",
      "numero",
      "number",
      "intervalo",
      "range",
    ]);
    for (const fn of GLOBAL_FUNCTIONS) {
      expect(fn.name).toMatch(/^[a-z]+$/);
      expect(fn.alias).toMatch(/^[a-z]+$/);
      expect(fn.minArity).toBeLessThanOrEqual(fn.maxArity);
    }
  });
});

describe("tipo / type", () => {
  it("names every type in Portuguese", async () => {
    const source =
      'mostrar(tipo(1), tipo("a"), tipo(verdadeiro), tipo(nulo), tipo([]), tipo(({})), tipo(mostrar))';
    expect(await outputOf(source)).toBe("numero texto booleano nulo lista mapa funcao\n");
  });

  it("names every type in English when lang is en", async () => {
    const source =
      'print(type(1), type("a"), type(true), type(null), type([]), type(({})), type(print))';
    expect(await outputOf(source, { lang: "en" })).toBe(
      "number text boolean null list map function\n",
    );
  });
});

describe("tamanho / length", () => {
  it("measures texts (UTF-16 units), lists and maps", async () => {
    expect(
      await outputOf(
        'mostrar(tamanho("abc"), tamanho(""), tamanho([1, 2]), tamanho({"a": 1}), tamanho("😀"))',
      ),
    ).toBe("3 0 2 1 2\n");
    expect(await outputOf("print(length([]))")).toBe("0\n");
  });

  it("rejects other types", async () => {
    expect(await runError("tamanho(5)")).toMatchObject({
      code: "length_unsupported",
      message: "tamanho() não aceita o tipo número.",
    });
    expect((await runError("length(null)", { lang: "en" })).message).toBe(
      "length() does not accept the type null.",
    );
  });
});

describe("texto / string", () => {
  it("converts any value with the §4.5 rules", async () => {
    expect(
      await outputOf(
        'mostrar(texto(120), texto(nulo), texto(verdadeiro), texto([1, "a"]), texto("x"))',
      ),
    ).toBe('120 nulo verdadeiro [1, "a"] x\n');
    expect(await outputOf("print(string(true), string(null))", { lang: "en" })).toBe("true null\n");
  });

  it("makes number + text concatenation possible", async () => {
    expect(await outputOf('mostrar("n = " + texto(5))')).toBe("n = 5\n");
  });

  it("returns a text value", async () => {
    expect(await outputOf("mostrar(tipo(texto(1)))")).toBe("texto\n");
  });
});

describe("parseNumberText (numero de texto, docs/spec.md §2.4 and D-12)", () => {
  it.each([
    ["42", 42],
    ["3.14", 3.14],
    ["007", 7],
    ["-5", -5],
    ["+5", 5],
    ["  12.5  ", 12.5],
    ["\t7\n", 7],
    ["-0", 0],
    ["-0.0", 0],
  ] as const)("%j -> %s", (text, value) => {
    expect(parseNumberText(text)).toBe(value);
  });

  it.each([
    "",
    " ",
    "abc",
    "1e5",
    "0x10",
    "1_000",
    ".5",
    "5.",
    "--5",
    "1 2",
    "1,5",
    "Infinity",
    "NaN",
    "1.2.3",
    "٣",
    `1${"0".repeat(400)}`,
  ])("%j is not a number", (text) => {
    expect(parseNumberText(text)).toBeNull();
  });
});

describe("numero / number", () => {
  it("converts valid texts and keeps numbers", async () => {
    expect(await outputOf('mostrar(numero("12") + 1, numero(7), numero(" -2.5 "))')).toBe(
      "13 7 -2.5\n",
    );
    expect(await outputOf('print(number("3") * 2)')).toBe("6\n");
  });

  it("returns nulo for invalid texts (no exceptions in v1)", async () => {
    expect(await outputOf('mostrar(numero("abc"), numero(""), numero("1e5"))')).toBe(
      "nulo nulo nulo\n",
    );
  });

  it("rejects other types", async () => {
    expect(await runError("numero(nulo)")).toMatchObject({
      code: "number_unsupported",
      message: "numero() não aceita o tipo nulo.",
    });
    expect((await runError("numero([1])")).code).toBe("number_unsupported");
    expect((await runError("number(true)", { lang: "en" })).message).toBe(
      "number() does not accept the type boolean.",
    );
  });
});

describe("intervalo / range", () => {
  it("builds a list from a (inclusive) to b (exclusive)", async () => {
    expect(await outputOf("mostrar(intervalo(0, 4), intervalo(3, 5), intervalo(5, 5))")).toBe(
      "[0, 1, 2, 3] [3, 4] []\n",
    );
  });

  it("supports positive and negative steps", async () => {
    expect(
      await outputOf(
        "mostrar(intervalo(0, 10, 3), intervalo(10, 0, -4), intervalo(0, 10, -1), intervalo(10, 0, 1))",
      ),
    ).toBe("[0, 3, 6, 9] [10, 6, 2] [] []\n");
    expect(await outputOf("print(range(-2, 2))")).toBe("[-2, -1, 0, 1]\n");
  });

  it("rejects a zero step, non-integers and non-numbers", async () => {
    expect(await runError("intervalo(0, 5, 0)")).toMatchObject({
      code: "range_step_zero",
      message: "intervalo(): o passo não pode ser zero.",
    });
    expect(await runError("intervalo(0.5, 5)")).toMatchObject({
      code: "argument_not_integer",
      message: "intervalo(): o argumento 1 tem de ser um número inteiro.",
    });
    expect((await runError("intervalo(0, 5, 1.5)")).code).toBe("argument_not_integer");
    expect(await runError('intervalo(0, "5")')).toMatchObject({
      code: "argument_type",
      message: "intervalo(): o argumento 2 tem de ser número, mas é texto.",
    });
    expect((await runError("range(null, 5)", { lang: "en" })).message).toBe(
      "range(): argument 1 must be number, but it is null.",
    );
  });

  it("refuses to build a list larger than the memory limit before allocating it", async () => {
    expect(await runError("intervalo(0, 1000000000)")).toMatchObject({ code: "limit_collection" });
    expect(await runError("intervalo(0, 11)", { limits: { maxCollectionSize: 10 } })).toMatchObject(
      { code: "limit_collection" },
    );
    expect(
      await outputOf("mostrar(tamanho(intervalo(0, 10)))", { limits: { maxCollectionSize: 10 } }),
    ).toBe("10\n");
  });
});
