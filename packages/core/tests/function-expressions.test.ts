import { describe, expect, it } from "vitest";
import { checkCodes, errorsOf, expr, outputOf, runError, runVx, sexp } from "./helpers.js";

/** Anonymous functions as expressions (docs/spec.md §5.4, D-40). */

describe("parsing", () => {
  it("parses a function expression with parameters and defaults", () => {
    expect(expr("função(x) { retornar x }")).toBe("(fn-expr (params x) (block (return x)))");
    expect(sexp("variável f = função(a, b = 2) { }")).toContain(
      "(var f (fn-expr (params a (b = 2)) (block)))",
    );
  });

  it("accepts every spelling of the keyword", () => {
    for (const keyword of ["função", "funcao", "fn", "function"]) {
      expect(expr(`${keyword}(x) { retornar x }`)).toBe("(fn-expr (params x) (block (return x)))");
    }
  });

  it("can be called at once and used as an argument", () => {
    expect(expr("função() { retornar 1 }()")).toBe("(call (fn-expr (params) (block (return 1))))");
    expect(expr("f(função(x) { retornar x }, 2)")).toBe(
      "(call f (fn-expr (params x) (block (return x))) 2)",
    );
  });

  it("is a declaration only when a name follows the keyword", () => {
    expect(sexp("função f() { }")).toContain("(fn f (params) (block))");
    expect(sexp("função() { }\nmostrar(1)")).toBe(
      "(program\n  (fn-expr (params) (block))\n  (call mostrar 1))",
    );
  });

  it("is allowed inside a condition without being mistaken for a map", () => {
    expect(errorsOf("se tem(função(x) { retornar x }) { }")).toEqual([]);
  });

  it("reports the same errors as a declaration for its parameters and body", () => {
    expect(errorsOf("variável f = função(a = 1, b) { }")[0]?.code).toBe("required_after_optional");
    expect(errorsOf("variável f = função(x) retornar x")[0]?.code).toBe("expected_block");
    expect(errorsOf("variável f = função x { }")[0]?.code).toBe("expected_token");
  });
});

describe("resolving", () => {
  it("allows `retornar` inside and rejects it outside", () => {
    expect(checkCodes("variável f = função() { retornar 1 }")).toEqual([]);
    expect(checkCodes("retornar 1")).toEqual(["return_outside_function@1:1"]);
  });

  it("does not let `parar` cross a function boundary", () => {
    expect(checkCodes("enquanto verdadeiro { variável f = função() { parar } }")).toEqual([
      "break_outside_loop@1:47",
    ]);
  });

  it("gives parameters their own scope and checks defaults", () => {
    expect(checkCodes("variável f = função(a, a) { }")).toEqual(["duplicate_declaration@1:24"]);
    expect(checkCodes("variável f = função(a = b) { }")).toEqual(["undeclared_variable@1:25"]);
    expect(checkCodes("variável f = função(a, b = a) { }")).toEqual([]);
  });

  it("lets a variable refer to itself from inside its own function (recursion)", () => {
    expect(
      checkCodes("variável fat = função(n) { retornar se_um(n) }\nfunção se_um(n) { retornar n }"),
    ).toEqual([]);
  });

  it("reports names used before they exist inside the body", () => {
    expect(checkCodes("variável f = função() { retornar nada }")).toEqual([
      "undeclared_variable@1:34",
    ]);
  });
});

describe("running", () => {
  it("creates a new function value every time it is evaluated", async () => {
    expect(
      await outputOf(
        "função faz() { retornar função() { retornar 1 } }\nmostrar(faz() == faz())\nvariável g = faz()\nmostrar(g == g)",
      ),
    ).toBe("falso\nverdadeiro\n");
  });

  it("closes over the surrounding variables", async () => {
    expect(
      await outputOf(
        [
          "função contador() {",
          "  variável n = 0",
          "  retornar função() { n = n + 1\n retornar n }",
          "}",
          "variável a = contador()",
          "variável b = contador()",
          "mostrar(a(), a(), b())",
        ].join("\n"),
      ),
    ).toBe("1 2 1\n");
  });

  it("evaluates default parameters at call time, in the function scope", async () => {
    expect(
      await outputOf("variável f = função(a, b = a * 2) { retornar b }\nmostrar(f(3), f(3, 1))"),
    ).toBe("6 1\n");
  });

  it("can be called at once", async () => {
    expect(await outputOf("mostrar(função(x) { retornar x + 1 }(41))")).toBe("42\n");
  });

  it("supports recursion through a variable", async () => {
    expect(
      await outputOf(
        "variável fat = função(n) { se n <= 1 { retornar 1 }\n retornar n * fat(n - 1) }\nmostrar(fat(5))",
      ),
    ).toBe("120\n");
  });

  it("is a value like any other: stored in lists and maps, returned, compared", async () => {
    expect(
      await outputOf(
        'variável ops = { "dobro": função(x) { retornar x * 2 } }\nmostrar(ops.dobro(4))\nvariável fs = [função() { retornar "a" }]\nmostrar(fs[0]())',
      ),
    ).toBe("8\na\n");
  });

  it("works with the English keywords", async () => {
    expect(await outputOf("let f = fn(x) { return x * 3 }\nprint(f(2))")).toBe("6\n");
  });
});

describe("how it is shown", () => {
  it("renders as an anonymous function in both languages", async () => {
    expect(await outputOf("mostrar(função() { })")).toBe("<função anónima>\n");
    expect(await outputOf("print(fn() { })", { lang: "en" })).toBe("<anonymous function>\n");
  });

  it("has type function", async () => {
    expect(await outputOf("mostrar(tipo(função() { }))")).toBe("funcao\n");
  });

  it("is named <anónima> in the call stack and in arity errors", async () => {
    const error = await runError("variável f = função(a) { retornar a / 0 }\nf(1)");
    expect(error.code).toBe("division_by_zero");
    expect(error.callStack?.map((frame) => frame.fn)).toEqual(["<anónima>"]);

    const arity = await runError("variável f = função(a) { }\nf()");
    expect(arity.message).toContain("'<anónima>'");
    const english = await runError("let f = fn(a) { }\nf()", { lang: "en" });
    expect(english.message).toContain("'<anonymous>'");
  });

  it("keeps the declared name for declared functions", async () => {
    const error = await runError("função f() { retornar 1 / 0 }\nf()");
    expect(error.callStack?.map((frame) => frame.fn)).toEqual(["f"]);
  });
});

describe("limits", () => {
  it("counts calls to anonymous functions as steps and enforces the call depth", async () => {
    const ran = await runVx("variável f = função() { retornar f() }\nf()", {
      limits: { maxCallDepth: 5 },
    });
    expect(ran.errors[0]?.code).toBe("limit_call_depth");
  });
});
