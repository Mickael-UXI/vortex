import { describe, expect, it } from "vitest";
import { outputOf, runError, runVx } from "./helpers.js";

describe("literals and output", () => {
  it("prints every kind of value with `mostrar`", async () => {
    expect(
      await outputOf(
        'mostrar(42)\nmostrar(3.5)\nmostrar("texto")\nmostrar(verdadeiro)\nmostrar(falso)\nmostrar(nulo)',
      ),
    ).toBe("42\n3.5\ntexto\nverdadeiro\nfalso\nnulo\n");
  });

  it("separates several arguments with a space and prints an empty line for none", async () => {
    expect(await outputOf('mostrar(1, "a", nulo)\nmostrar()')).toBe("1 a nulo\n\n");
  });

  it("behaves identically with `print` (same function, English name)", async () => {
    expect(await outputOf("print(1, 2)")).toBe("1 2\n");
    expect(await outputOf("mostrar == print")).toBe("");
    expect(await outputOf("mostrar(mostrar == print)")).toBe("verdadeiro\n");
  });

  it("prints in English when lang is en", async () => {
    expect(await outputOf("print(true, false, null)", { lang: "en" })).toBe("true false null\n");
  });

  it("interpolates expressions inside texts", async () => {
    expect(await outputOf('constante nome = "Mundo"\nmostrar("Olá, {nome}!")')).toBe(
      "Olá, Mundo!\n",
    );
    expect(await outputOf('mostrar("1 + 2 = {1 + 2}")')).toBe("1 + 2 = 3\n");
    expect(await outputOf('mostrar("{[1, "a"]} {nulo} {verdadeiro}")')).toBe(
      '[1, "a"] nulo verdadeiro\n',
    );
    expect(await outputOf('mostrar("a {"b {1}"} c")')).toBe("a b 1 c\n");
  });

  it("supports escapes, including escaped braces", async () => {
    expect(await outputOf('mostrar("a\\tb\\\\c \\"q\\" \\{x\\}")')).toBe('a\tb\\c "q" {x}\n');
    expect(await outputOf('mostrar("")')).toBe("\n");
  });

  it("renders list and map literals", async () => {
    expect(await outputOf('mostrar([1, "a", [verdadeiro]], {"k": 1, "z": [2]})')).toBe(
      '[1, "a", [verdadeiro]] {"k": 1, "z": [2]}\n',
    );
    expect(await outputOf("mostrar([], ({}))")).toBe("[] {}\n");
  });

  it("evaluates map keys with interpolation and lets later duplicate keys win", async () => {
    expect(await outputOf('constante k = "x"\nmostrar({"{k}1": 1, "a": 1, "a": 2})')).toBe(
      '{"x1": 1, "a": 2}\n',
    );
  });
});

describe("variables and constants", () => {
  it("declares, reads and reassigns variables", async () => {
    expect(await outputOf("variável x = 1\nx = x + 1\nmostrar(x)")).toBe("2\n");
  });

  it("gives an uninitialised variable the value nulo", async () => {
    expect(await outputOf("variável x\nmostrar(x)")).toBe("nulo\n");
  });

  it("returns the assigned value from an assignment expression (right-associative)", async () => {
    expect(await outputOf("variável a\nvariável b\na = b = 3\nmostrar(a, b)")).toBe("3 3\n");
    expect(await outputOf("variável x = 0\nmostrar(x = 5)")).toBe("5\n");
  });

  it("allows mutating a constant's contents but not rebinding it", async () => {
    expect(await outputOf("constante l = [1, 2]\nl[0] = 9\nmostrar(l)")).toBe("[9, 2]\n");
  });

  it("scopes blocks lexically and allows shadowing", async () => {
    const source = `variável x = "fora"
se verdadeiro {
  variável x = "dentro"
  mostrar(x)
}
mostrar(x)`;
    expect(await outputOf(source)).toBe("dentro\nfora\n");
  });

  it("updates an outer variable from an inner block", async () => {
    expect(await outputOf("variável x = 1\nse verdadeiro { x = 2 }\nmostrar(x)")).toBe("2\n");
  });

  it("lets a user declaration shadow a global function", async () => {
    expect(await outputOf("variável tipo = 7\nmostrar(tipo)")).toBe("7\n");
  });

  it("runs a bare block in its own scope", async () => {
    expect(await outputOf("{ variável a = 1\nmostrar(a) }\nvariável a = 2\nmostrar(a)")).toBe(
      "1\n2\n",
    );
  });
});

describe("arithmetic (docs/spec.md §4.2, §4.3)", () => {
  it.each([
    ["1 + 2", "3"],
    ["5 - 8", "-3"],
    ["3 * 4", "12"],
    ["7 / 2", "3.5"],
    ["7 % 3", "1"],
    ["-7 % 3", "-1"],
    ["7 % -3", "1"],
    ["2 + 3 * 4", "14"],
    ["(2 + 3) * 4", "20"],
    ["10 - 2 - 3", "5"],
    ["100 / 10 / 5", "2"],
    ["-(-3)", "3"],
    ["--3", "3"],
    ["0.1 + 0.2", "0.30000000000000004"],
  ] as const)("%s = %s", async (expression, expected) => {
    expect(await outputOf(`mostrar(${expression})`)).toBe(`${expected}\n`);
  });

  it("normalises negative zero", async () => {
    expect(await outputOf("mostrar(-0)\nmostrar(0 * -1)\nmostrar(-0 == 0)")).toBe(
      "0\n0\nverdadeiro\n",
    );
  });

  it("concatenates text with text", async () => {
    expect(await outputOf('mostrar("a" + "b" + "c")')).toBe("abc\n");
  });

  it("reports division and remainder by zero", async () => {
    expect(await runError("mostrar(1 / 0)")).toMatchObject({
      kind: "RuntimeError",
      code: "division_by_zero",
      message: "Divisão por zero.",
    });
    expect(await runError("mostrar(1 % 0)")).toMatchObject({
      code: "division_by_zero",
      message: "Resto da divisão por zero.",
    });
    expect(await runError("mostrar(0 / 0)")).toMatchObject({ code: "division_by_zero" });
  });

  it("rejects results that are not finite (overflow)", async () => {
    const error = await runError(`variável x = 1${"0".repeat(300)}\nmostrar(x * x)`);
    expect(error).toMatchObject({ kind: "RuntimeError", code: "number_out_of_range" });
  });
});

describe("operators on incompatible types", () => {
  it("rejects number + text with a conversion hint", async () => {
    const error = await runError('mostrar(1 + "a")');
    expect(error).toMatchObject({
      kind: "RuntimeError",
      code: "invalid_operands",
      line: 1,
      column: 9,
      length: 7,
      message: "Não é possível usar '+' entre número e texto.",
    });
    expect(error.hint).toContain("texto(x)");
  });

  it("rejects text + number with the same hint", async () => {
    const error = await runError('mostrar("a" + 1)');
    expect(error.code).toBe("invalid_operands");
    expect(error.hint).toContain("texto(x)");
  });

  it("gives no conversion hint for other bad combinations", async () => {
    for (const source of [
      "mostrar(1 + nulo)",
      "mostrar(verdadeiro + verdadeiro)",
      'mostrar("a" * 2)',
      "mostrar([1] + [2])",
    ]) {
      const error = await runError(source);
      expect(error.code).toBe("invalid_operands");
      expect(error.hint).toBeUndefined();
    }
  });

  it("rejects ordering across types and on non-orderable types", async () => {
    for (const source of [
      'mostrar("a" < 1)',
      "mostrar(nulo > 1)",
      "mostrar(verdadeiro <= falso)",
      "mostrar([1] >= [1])",
    ]) {
      expect((await runError(source)).code).toBe("invalid_operands");
    }
  });

  it("rejects unary minus on a non-number", async () => {
    expect(await runError('mostrar(-"a")')).toMatchObject({
      code: "invalid_operand",
      message: "Não é possível usar '-' com texto.",
    });
  });

  it("explains the problem in English", async () => {
    expect((await runError('print(1 + "a")', { lang: "en" })).message).toBe(
      "Cannot use '+' between number and text.",
    );
    expect((await runError("print(-null)", { lang: "en" })).message).toBe(
      "Cannot use '-' with null.",
    );
  });
});

describe("comparison and equality", () => {
  it.each([
    ["1 < 2", "verdadeiro"],
    ["2 <= 2", "verdadeiro"],
    ["3 > 4", "falso"],
    ["4 >= 5", "falso"],
    ['"a" < "b"', "verdadeiro"],
    ['"b" <= "a"', "falso"],
    ['"abc" > "abd"', "falso"],
    ['"Z" < "a"', "verdadeiro"],
    ['"a" >= "a"', "verdadeiro"],
    ["1 == 1", "verdadeiro"],
    ["1 != 1", "falso"],
    ['1 == "1"', "falso"],
    ['1 != "1"', "verdadeiro"],
    ["0 == falso", "falso"],
    ["nulo == nulo", "verdadeiro"],
    ["nulo == falso", "falso"],
    ['"a" == "a"', "verdadeiro"],
    ["[1] == [1]", "falso"],
    ["({}) == ({})", "falso"],
  ] as const)("%s is %s", async (expression, expected) => {
    expect(await outputOf(`mostrar(${expression})`)).toBe(`${expected}\n`);
  });

  it("compares lists, maps and functions by identity", async () => {
    expect(await outputOf("constante a = [1]\nconstante b = a\nmostrar(a == b, a == [1])")).toBe(
      "verdadeiro falso\n",
    );
    expect(await outputOf("mostrar(tipo == tipo, tipo == type, tipo == tamanho)")).toBe(
      "verdadeiro verdadeiro falso\n",
    );
  });
});

describe("logic and truthiness (docs/spec.md §4.1)", () => {
  it("treats only falso and nulo as false", async () => {
    const source = `se 0 { mostrar("0") }
se "" { mostrar("vazio") }
se [] { mostrar("lista") }
se ({"a": 1}) == nulo { mostrar("nunca") } senão { mostrar("mapa ok") }
se falso { mostrar("falso") } senão { mostrar("senão") }
se nulo { mostrar("nulo") } senão { mostrar("senão 2") }`;
    expect(await outputOf(source)).toBe("0\nvazio\nlista\nmapa ok\nsenão\nsenão 2\n");
  });

  it("`não` always yields a boolean", async () => {
    expect(await outputOf("mostrar(não 0, não nulo, não falso, não [])")).toBe(
      "falso verdadeiro verdadeiro falso\n",
    );
    expect(await outputOf("mostrar(nao verdadeiro)")).toBe("falso\n");
  });

  it("`e` and `ou` return the deciding operand, not a boolean", async () => {
    expect(
      await outputOf("mostrar(nulo ou 5, 0 ou 5, falso e 1, 1 e 2, 3 ou 4, nulo e nulo)"),
    ).toBe("5 0 falso 2 3 nulo\n");
  });

  it("short-circuits: the right side is not evaluated when the left decides", async () => {
    expect(
      await outputOf("variável n = 0\nverdadeiro ou (n = 1)\nfalso e (n = 2)\nmostrar(n)"),
    ).toBe("0\n");
    expect(
      await outputOf("variável n = 0\nfalso ou (n = 1)\nverdadeiro e (n = n + 5)\nmostrar(n)"),
    ).toBe("6\n");
  });

  it("gives `e` higher precedence than `ou` and `não` higher than `==`", async () => {
    expect(await outputOf("mostrar(verdadeiro ou falso e falso)")).toBe("verdadeiro\n");
    expect(await outputOf("mostrar(não verdadeiro == falso)")).toBe("verdadeiro\n");
  });
});

describe("conditionals", () => {
  it("chooses a branch, including `senão se` chains", async () => {
    const source = (n: number): string => `variável n = ${n}
se n < 0 { mostrar("neg") } senão se n == 0 { mostrar("zero") } senão se n < 10 { mostrar("pequeno") } senão { mostrar("grande") }`;
    expect(await outputOf(source(-1))).toBe("neg\n");
    expect(await outputOf(source(0))).toBe("zero\n");
    expect(await outputOf(source(5))).toBe("pequeno\n");
    expect(await outputOf(source(50))).toBe("grande\n");
  });

  it("does nothing when there is no else and the condition is false", async () => {
    expect(await outputOf('se falso { mostrar("x") }\nmostrar("fim")')).toBe("fim\n");
  });

  it("accepts `senão` on the line after the closing brace and English keywords", async () => {
    expect(
      await outputOf('if false { print("a") }\nelse if true { print("b") }\nelse { print("c") }'),
    ).toBe("b\n");
  });

  it("runs each branch in its own scope", async () => {
    expect(
      await outputOf(
        "se verdadeiro { variável a = 1 } senão { variável a = 2 }\nvariável a = 3\nmostrar(a)",
      ),
    ).toBe("3\n");
  });
});

describe("loops", () => {
  it("runs a while loop", async () => {
    expect(await outputOf("variável i = 0\nenquanto i < 3 { mostrar(i)\ni = i + 1 }")).toBe(
      "0\n1\n2\n",
    );
  });

  it("does not run a while body when the condition starts false", async () => {
    expect(await outputOf('enquanto falso { mostrar("x") }\nmostrar("fim")')).toBe("fim\n");
  });

  it("supports break and continue in while loops (spec target example)", async () => {
    const source = `variável contador = 0
enquanto contador < 3 {
  contador = contador + 1
  se contador == 2 { continuar }
  mostrar(contador)
}`;
    expect(await outputOf(source)).toBe("1\n3\n");
    expect(
      await outputOf(
        "variável i = 0\nenquanto verdadeiro { i = i + 1\nse i == 3 { parar } }\nmostrar(i)",
      ),
    ).toBe("3\n");
  });

  it("iterates a range with `para`", async () => {
    expect(await outputOf("para i em intervalo(0, 3) { mostrar(i) }")).toBe("0\n1\n2\n");
    expect(await outputOf("para i em range(5, 0, -2) { print(i) }")).toBe("5\n3\n1\n");
  });

  it("iterates lists, texts (UTF-16 units) and maps (keys in insertion order)", async () => {
    expect(await outputOf('para x em ["a", 2, nulo] { mostrar(x) }')).toBe("a\n2\nnulo\n");
    expect(await outputOf('para c em "aé" { mostrar(c) }')).toBe("a\né\n");
    expect(await outputOf('para k em ({"z": 1, "a": 2}) { mostrar(k) }')).toBe("z\na\n");
  });

  it("iterates over a snapshot: mutating the list in the body does not change the iteration", async () => {
    const source = `constante l = [1, 2]
para x em l { se tamanho(l) < 5 { l[0] = l[0] }
mostrar(x) }
para x em l { mostrar(x) }`;
    expect(await outputOf(source)).toBe("1\n2\n1\n2\n");
  });

  it("supports break and continue in for loops and only affects the innermost loop", async () => {
    const source = `para i em intervalo(0, 3) {
  para j em intervalo(0, 3) {
    se j == 1 { continuar }
    se j == 2 { parar }
    mostrar(i, j)
  }
}`;
    expect(await outputOf(source)).toBe("0 0\n1 0\n2 0\n");
  });

  it("creates a fresh loop variable per iteration, mutable inside the body only", async () => {
    expect(await outputOf("para i em [1, 2] { i = i * 10\nmostrar(i) }")).toBe("10\n20\n");
  });

  it("does not leak the loop variable and allows shadowing it in the body", async () => {
    expect(await outputOf("para i em [1] { variável i = 5\nmostrar(i) }")).toBe("5\n");
  });

  it("reports iterating a value that is not iterable", async () => {
    const error = await runError("para x em 5 { }");
    expect(error).toMatchObject({ code: "not_iterable", line: 1, column: 11, length: 1 });
    expect((await runError("para x em nulo { }")).message).toContain("nulo");
  });
});

describe("indexing and member access (docs/spec.md §4.4)", () => {
  it("reads list, text and map elements", async () => {
    expect(await outputOf('mostrar([10, 20][1], "abc"[2], {"k": 7}["k"])')).toBe("20 c 7\n");
  });

  it("returns nulo for a missing map key", async () => {
    expect(await outputOf('mostrar({"a": 1}["b"], {"a": 1}.b)')).toBe("nulo nulo\n");
  });

  it("writes list elements and creates or replaces map entries", async () => {
    const source = `variável l = [1, 2]
l[1] = 5
variável m = {"a": 1}
m["a"] = 2
m["b"] = 3
m.c = 4
m.a = m.a + 10
mostrar(l, m)`;
    expect(await outputOf(source)).toBe('[1, 5] {"a": 12, "b": 3, "c": 4}\n');
  });

  it("reads and writes through nested structures", async () => {
    expect(await outputOf('constante d = {"l": [1, {"x": 2}]}\nd.l[1].x = 9\nmostrar(d)')).toBe(
      '{"l": [1, {"x": 9}]}\n',
    );
  });

  it("rejects invalid list and text indexes with specific errors", async () => {
    expect(await runError("mostrar([1][1])")).toMatchObject({
      code: "index_out_of_range",
      message: "Índice 1 fora do intervalo (tamanho 1).",
    });
    expect(await runError("mostrar([][0])")).toMatchObject({ code: "index_out_of_range" });
    expect(await runError('mostrar("ab"[2])')).toMatchObject({ code: "index_out_of_range" });
    expect(await runError("mostrar([1][-1])")).toMatchObject({ code: "index_negative" });
    expect(await runError("mostrar([1][0.5])")).toMatchObject({ code: "index_not_integer" });
    expect(await runError('mostrar([1]["a"])')).toMatchObject({ code: "index_type" });
    expect(await runError('mostrar("ab"[nulo])')).toMatchObject({ code: "index_type" });
  });

  it("explains negative indexes with a hint", async () => {
    expect((await runError("mostrar([1][-1])")).hint).toContain("tamanho(x) - 1");
  });

  it("does not let a list grow or a text change by assignment", async () => {
    expect((await runError("variável l = [1]\nl[1] = 2")).code).toBe("index_out_of_range");
    expect((await runError("variável l = [1]\nl[-1] = 2")).code).toBe("index_negative");
    expect((await runError('variável t = "ab"\nt[0] = "x"')).code).toBe("text_assignment");
  });

  it("requires text keys for maps", async () => {
    expect(await runError('mostrar({"a": 1}[1])')).toMatchObject({ code: "map_key_not_text" });
    expect(await runError("variável m = {}\nm[1] = 2")).toMatchObject({ code: "map_key_not_text" });
  });

  it("rejects indexing or member access on other types", async () => {
    expect((await runError("mostrar(5[0])")).code).toBe("not_indexable");
    expect((await runError("mostrar(nulo[0])")).code).toBe("not_indexable");
    expect((await runError("variável x = 5\nx[0] = 1")).code).toBe("not_indexable");
    expect((await runError("mostrar(5.a)")).code).toBe("member_unsupported");
    expect((await runError("mostrar([1].a)")).code).toBe("member_unsupported");
    expect((await runError("variável x = 5\nx.a = 1")).code).toBe("member_unsupported");
  });

  it("evaluates the object, the index and the value in that order", async () => {
    expect(
      await outputOf("variável l = [0, 0]\nvariável i = 0\nl[i] = (i = 1)\nmostrar(l, i)"),
    ).toBe("[1, 0] 1\n");
  });
});

describe("calls", () => {
  it("rejects calling a value that is not a function", async () => {
    expect(await runError("variável x = 1\nx()")).toMatchObject({
      code: "not_callable",
      line: 2,
      column: 1,
      length: 3,
    });
    expect((await runError("nulo()")).code).toBe("not_callable");
    expect((await runError("[1]()")).code).toBe("not_callable");
  });

  it("evaluates arguments before checking the callee", async () => {
    expect((await runError("variável x = 1\nx(1 / 0)")).code).toBe("division_by_zero");
  });

  it("checks the arity of native functions", async () => {
    expect(await runError("tamanho()")).toMatchObject({
      code: "wrong_arity",
      message: "A função 'tamanho' espera 1 argumento mas recebeu 0.",
      line: 1,
      column: 8,
    });
    expect((await runError("tamanho(1, 2)")).message).toBe(
      "A função 'tamanho' espera 1 argumento mas recebeu 2.",
    );
    expect((await runError("intervalo(1)")).message).toBe(
      "A função 'intervalo' espera 2 a 3 argumentos mas recebeu 1.",
    );
    expect((await runError("length()", { lang: "en" })).message).toBe(
      "Function 'length' expects 1 argument but received 0.",
    );
    expect((await runError("range(1, 2, 3, 4)", { lang: "en" })).message).toBe(
      "Function 'range' expects 2 to 3 arguments but received 4.",
    );
  });

  it("runs a user-defined function declared in the same program", async () => {
    expect(await outputOf("função dobro(n) { retornar n * 2 }\nmostrar(dobro(21))")).toBe("42\n");
    expect(await outputOf("exportar função f() { retornar 1 }\nmostrar(f())")).toBe("1\n");
  });

  it("reports a file import without a resolver instead of ignoring it", async () => {
    expect(await runError('importar "./utilidades"')).toMatchObject({
      code: "modules_unavailable",
      kind: "ResolveError",
      line: 1,
      column: 10,
    });
    expect((await runError('import { a } from "./m"', { lang: "en" })).message).toContain(
      "cannot import files",
    );
  });
});

describe("runtime error shape", () => {
  it("never produces output after the failing statement and reports file, line and column", async () => {
    const ran = await runVx('mostrar("antes")\nmostrar(1 / 0)\nmostrar("depois")', {
      file: "exemplo.vx",
    });
    expect(ran.ok).toBe(false);
    expect(ran.output).toBe("antes\n");
    expect(ran.errors).toHaveLength(1);
    expect(ran.errors[0]).toMatchObject({
      kind: "RuntimeError",
      file: "exemplo.vx",
      line: 2,
      column: 9,
      length: 5,
    });
  });

  it("keeps underlines inside the first line of a multi-line expression", async () => {
    const error = await runError("mostrar([1,\n  2][5])");
    expect(error.line).toBe(2);
    expect(error.column).toBe(6);
    expect(error.length).toBe(1);
    const multi = await runError("variável x = nulo\nx(\n  1,\n  2)");
    expect(multi.line).toBe(2);
    expect(multi.length).toBe(2);
  });

  it("reports the steps executed before the failure", async () => {
    const ran = await runVx("mostrar(1)\nmostrar(1 / 0)");
    expect(ran.steps).toBeGreaterThanOrEqual(3);
  });
});

describe("mixing Portuguese and English (docs/spec.md §2.3)", () => {
  it("runs the spec target example with mixed keywords", async () => {
    const source = `const nome = "Mundo"
variável contador = 0
while contador < 3 {
  contador = contador + 1
  se contador == 2 { continue }
  print(contador)
}
for i em intervalo(0, 2) { mostrar("Olá, {nome}! {i}") }`;
    expect(await outputOf(source)).toBe("1\n3\nOlá, Mundo! 0\nOlá, Mundo! 1\n");
  });

  it("accepts keywords with and without accents", async () => {
    expect(
      await outputOf("variavel a = 1\nse a == 1 { mostrar(nao falso) } senao { mostrar(0) }"),
    ).toBe("verdadeiro\n");
  });
});
