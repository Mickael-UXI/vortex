import { describe, expect, it } from "vitest";
import { check } from "../src/index.js";
import { outputOf, runError, runVx } from "./helpers.js";

describe("declaring and calling functions", () => {
  it("calls a function with arguments and uses its return value", async () => {
    expect(await outputOf("função soma(a, b) { retornar a + b }\nmostrar(soma(2, 3))")).toBe("5\n");
  });

  it("returns nulo when there is no `retornar`, or a bare `retornar`", async () => {
    expect(await outputOf("função f() { }\nmostrar(f())")).toBe("nulo\n");
    expect(await outputOf("função g() { retornar }\nmostrar(g())")).toBe("nulo\n");
    expect(await outputOf("função h() { variável x = 1 }\nmostrar(h())")).toBe("nulo\n");
  });

  it("stops at the first `retornar`, also from inside ifs and loops", async () => {
    const source = `função primeiro_par(lista) {
  para x em lista {
    se x % 2 == 0 { retornar x }
  }
  retornar nulo
}
função cedo() {
  enquanto verdadeiro {
    para i em [1, 2, 3] { se i == 2 { retornar i } }
  }
}
função antes() { mostrar("a")\n retornar 1\n mostrar("nunca") }
mostrar(primeiro_par([1, 3, 4, 6]), primeiro_par([1, 3]), cedo(), antes())`;
    expect(await outputOf(source)).toBe("a\n4 nulo 2 1\n");
  });

  it("runs the body in a new scope each call (locals do not leak or persist)", async () => {
    const source = `função f() { variável n = 0\n n = n + 1\n retornar n }
mostrar(f(), f())`;
    expect(await outputOf(source)).toBe("1 1\n");
    expect(
      (await runVx("função f() { variável local = 1 }\nf()\nmostrar(local)")).errors[0]?.code,
    ).toBe("undeclared_variable");
  });

  it("makes parameters mutable and local to the call", async () => {
    expect(
      await outputOf("função f(a) { a = a + 1\n retornar a }\nvariável a = 10\nmostrar(f(1), a)"),
    ).toBe("2 10\n");
  });

  it("evaluates arguments left to right before the call", async () => {
    const source = `variável n = 0
função proximo() { n = n + 1\n retornar n }
função par(a, b) { retornar [a, b] }
mostrar(par(proximo(), proximo()))`;
    expect(await outputOf(source)).toBe("[1, 2]\n");
  });

  it("works with English keywords and mixed spellings", async () => {
    expect(
      await outputOf(
        "fn add(a, b = 1) { return a + b }\nfunction twice(x) { retornar add(x, x) }\nprint(add(1), twice(4))",
      ),
    ).toBe("2 8\n");
    expect(await outputOf("funcao f() { retornar 1 }\nmostrar(f())")).toBe("1\n");
  });

  it("lets a function call another, including ones declared later (mutual recursion, D-03)", async () => {
    const source = `função par(n) { se n == 0 { retornar verdadeiro }\n retornar impar(n - 1) }
função impar(n) { se n == 0 { retornar falso }\n retornar par(n - 1) }
mostrar(par(10), impar(7), par(7))`;
    expect(await outputOf(source)).toBe("verdadeiro verdadeiro falso\n");
  });
});

describe("recursion", () => {
  it("computes factorial and fibonacci", async () => {
    const source = `função fatorial(n) { se n <= 1 { retornar 1 }\n retornar n * fatorial(n - 1) }
função fib(n) { se n < 2 { retornar n }\n retornar fib(n - 1) + fib(n - 2) }
mostrar(fatorial(5), fatorial(10), fib(15))`;
    expect(await outputOf(source)).toBe("120 3628800 610\n");
  });

  it("supports recursion as deep as the default call depth allows", async () => {
    const source =
      "função f(n) { se n > 0 { retornar 1 + f(n - 1) }\n retornar 0 }\nmostrar(f(499))";
    expect(await outputOf(source)).toBe("499\n");
  });

  it("runs the benchmark program fib(25) within the default step limit", async () => {
    const source =
      "função fib(n) { se n < 2 { retornar n }\n retornar fib(n - 1) + fib(n - 2) }\nmostrar(fib(25))";
    const ran = await runVx(source);
    expect(ran.output).toBe("75025\n");
    expect(ran.errors).toEqual([]);
    expect(ran.steps).toBeLessThan(5_000_000);
  });
});

describe("default parameters (docs/spec.md §5.4)", () => {
  it("uses the default when the argument is missing and the argument otherwise", async () => {
    const source = `função saudar(quem, vezes = 2) { para i em intervalo(0, vezes) { mostrar("Olá, {quem}!") } }
saudar("Ana")
saudar("Rui", 1)`;
    expect(await outputOf(source)).toBe("Olá, Ana!\nOlá, Ana!\nOlá, Rui!\n");
  });

  it("treats an explicit nulo as a given argument, not as missing", async () => {
    expect(await outputOf("função f(a = 5) { retornar a }\nmostrar(f(nulo), f())")).toBe(
      "nulo 5\n",
    );
  });

  it("evaluates defaults at call time, every call", async () => {
    const source = `variável n = 0
função f(a = n) { retornar a }
mostrar(f())
n = 7
mostrar(f())`;
    expect(await outputOf(source)).toBe("0\n7\n");
  });

  it("creates a fresh list or map for every call", async () => {
    const source = `função f(l = [0]) { l[0] = l[0] + 1\n retornar l }
mostrar(f(), f())`;
    expect(await outputOf(source)).toBe("[1] [1]\n");
  });

  it("lets a default use earlier parameters", async () => {
    expect(
      await outputOf(
        "função f(a, b = a * 2, c = a + b) { retornar [a, b, c] }\nmostrar(f(1), f(1, 5), f(1, 5, 0))",
      ),
    ).toBe("[1, 2, 3] [1, 5, 6] [1, 5, 0]\n");
  });

  it("evaluates defaults left to right, only for missing arguments", async () => {
    const source = `variável n = 0
função conta() { n = n + 1\n retornar n }
função f(a = conta(), b = conta(), c = conta()) { retornar [a, b, c] }
mostrar(f(), f(9), f(9, 9))
mostrar(n)`;
    expect(await outputOf(source)).toBe("[1, 2, 3] [9, 4, 5] [9, 9, 6]\n6\n");
  });
});

describe("arity (docs/spec.md §5.4)", () => {
  it("rejects too few arguments, underlining the argument list", async () => {
    const error = await runError("função f(a, b) { }\nf(1)");
    expect(error).toMatchObject({
      kind: "RuntimeError",
      code: "wrong_arity",
      line: 2,
      column: 2,
      message: "A função 'f' espera 2 argumentos mas recebeu 1.",
    });
    expect(error.length).toBe(3);
  });

  it("rejects too many arguments", async () => {
    expect((await runError("função f() { }\nf(1, 2)")).message).toBe(
      "A função 'f' espera 0 argumentos mas recebeu 2.",
    );
    expect((await runError("função f(a) { }\nf(1, 2)")).message).toBe(
      "A função 'f' espera 1 argumento mas recebeu 2.",
    );
  });

  it("reports the accepted range when there are defaults", async () => {
    expect((await runError("função f(a, b = 1) { }\nf()")).message).toBe(
      "A função 'f' espera 1 a 2 argumentos mas recebeu 0.",
    );
    expect((await runError("função f(a, b = 1) { }\nf(1, 2, 3)")).message).toBe(
      "A função 'f' espera 1 a 2 argumentos mas recebeu 3.",
    );
    expect((await runError("função f(a = 1) { }\nf(1, 2)")).message).toBe(
      "A função 'f' espera 0 a 1 argumentos mas recebeu 2.",
    );
  });

  it("accepts every valid number of arguments", async () => {
    expect(
      await outputOf(
        "função f(a, b = 2, c = 3) { retornar [a, b, c] }\nmostrar(f(1), f(1, 9), f(1, 9, 8))",
      ),
    ).toBe("[1, 2, 3] [1, 9, 3] [1, 9, 8]\n");
  });

  it("checks arity before running anything in the callee and before arguments' side effects are lost", async () => {
    const ran = await runVx('função f(a) { mostrar("corri") }\nf()');
    expect(ran.output).toBe("");
    expect(ran.errors[0]?.code).toBe("wrong_arity");
  });

  it("explains arity errors in English", async () => {
    expect((await runError("fn f(a) { }\nf()", { lang: "en" })).message).toBe(
      "Function 'f' expects 1 argument but received 0.",
    );
    expect((await runError("fn f(a, b = 1) { }\nf()", { lang: "en" })).message).toBe(
      "Function 'f' expects 1 to 2 arguments but received 0.",
    );
  });

  it("does not add a call frame for an arity error (the call never started)", async () => {
    expect((await runError("função f(a) { }\nf()")).callStack).toBeUndefined();
    const nested = await runError("função f(a) { }\nfunção g() { f() }\ng()");
    expect(nested.callStack).toEqual([{ fn: "g", line: 3, column: 1 }]);
  });
});

describe("closures and first-class functions", () => {
  it("captures variables of the enclosing function", async () => {
    const source = `função criar_contador() {
  variável n = 0
  função incrementar() { n = n + 1\n retornar n }
  retornar incrementar
}
constante a = criar_contador()
constante b = criar_contador()
mostrar(a(), a(), a(), b())`;
    expect(await outputOf(source)).toBe("1 2 3 1\n");
  });

  it("captures parameters", async () => {
    const source = `função somador(n) {
  função somar(x) { retornar x + n }
  retornar somar
}
constante mais5 = somador(5)
mostrar(mais5(1), somador(10)(1))`;
    expect(await outputOf(source)).toBe("6 11\n");
  });

  it("sees later changes to captured variables (capture by environment, not by value)", async () => {
    const source = `variável x = 1
função ler() { retornar x }
x = 2
mostrar(ler())
função outra() { variável y = 1\n função g() { retornar y }\n y = 9\n retornar g() }
mostrar(outra())`;
    expect(await outputOf(source)).toBe("2\n9\n");
  });

  it("captures a fresh loop variable in every iteration (docs/spec.md §5.1)", async () => {
    const source = `constante fs = [nulo, nulo, nulo]
para i em intervalo(0, 3) {
  função f() { retornar i * 10 }
  fs[i] = f
}
mostrar(fs[0](), fs[1](), fs[2]())`;
    expect(await outputOf(source)).toBe("0 10 20\n");
  });

  it("captures the block of a while-loop body per iteration", async () => {
    const source = `constante fs = [nulo, nulo]
variável i = 0
enquanto i < 2 {
  constante copia = i
  função f() { retornar copia }
  fs[i] = f
  i = i + 1
}
mostrar(fs[0](), fs[1]())`;
    expect(await outputOf(source)).toBe("0 1\n");
  });

  it("passes functions as arguments and returns them", async () => {
    const source = `função aplicar(f, x) { retornar f(f(x)) }
função dobro(n) { retornar n * 2 }
função compor() { retornar dobro }
mostrar(aplicar(dobro, 3), compor()(5), aplicar(compor(), 1))`;
    expect(await outputOf(source)).toBe("12 10 4\n");
  });

  it("stores functions in lists and maps and calls them from there", async () => {
    const source = `função um() { retornar 1 }
função dois() { retornar 2 }
constante lista = [um, dois]
constante mapa = {"um": um}
mapa.dois = dois
mostrar(lista[1](), mapa.um(), mapa["dois"](), tamanho(lista))`;
    expect(await outputOf(source)).toBe("2 1 2 2\n");
  });

  it("compares functions by identity, including a function and its alias", async () => {
    const source = `função f() { }
constante g = f
função h() { }
mostrar(f == g, f == h, tipo(f), tipo(mostrar))`;
    expect(await outputOf(source)).toBe("verdadeiro falso funcao funcao\n");
  });

  it("creates a different function value each time a declaration runs", async () => {
    const source = `função fabrica() { função interna() { }\n retornar interna }
mostrar(fabrica() == fabrica())`;
    expect(await outputOf(source)).toBe("falso\n");
  });

  it("represents user functions as text", async () => {
    expect(await outputOf('função f() { }\nmostrar(f, [f], "é {f}")')).toBe(
      "<função f> [<função f>] é <função f>\n",
    );
    expect(await outputOf("fn f() { }\nprint(f)", { lang: "en" })).toBe("<function f>\n");
  });

  it("treats a function as truthy and not callable as another type", async () => {
    expect(await outputOf("função f() { }\nse f { mostrar(1) }")).toBe("1\n");
    expect((await runError("função f() { retornar 1 }\nf()()")).code).toBe("not_callable");
  });

  it("lets a user function shadow a global one for the whole program", async () => {
    expect(await outputOf("função tamanho(x) { retornar 99 }\nmostrar(tamanho([1]))")).toBe("99\n");
  });
});

describe("runtime temporal dead zone through functions (docs/spec.md §5.3)", () => {
  it("fails when a function reads a later variable before it is initialised", async () => {
    const error = await runError("função ler() { retornar x }\nmostrar(ler())\nvariável x = 1");
    expect(error).toMatchObject({
      code: "uninitialized_variable",
      message: "'x' usado antes de ser inicializado.",
      line: 1,
    });
    expect(error.callStack).toEqual([{ fn: "ler", line: 2, column: 9 }]);
  });

  it("works once the variable has been initialised", async () => {
    expect(await outputOf("função ler() { retornar x }\nvariável x = 1\nmostrar(ler())")).toBe(
      "1\n",
    );
  });

  it("fails when a function is called before its own declaration ran", async () => {
    expect((await runVx("mostrar(f())\nfunção f() { retornar 1 }")).errors[0]?.code).toBe(
      "use_before_declaration",
    );
  });
});

describe("static checks inside functions", () => {
  it("rejects `parar`, duplicate names and constants as before", () => {
    expect(check("função f(a) { variável a = 1 }").errors[0]?.code).toBe("duplicate_declaration");
    expect(check("função f() { parar }").errors[0]?.code).toBe("break_outside_loop");
    expect(check("constante c = 1\nfunção f() { c = 2 }").errors[0]?.code).toBe(
      "assign_to_constant",
    );
    expect(check("função f() { retornar fantasma }").errors[0]?.code).toBe("undeclared_variable");
  });
});
