import { describe, expect, it } from "vitest";
import {
  STDLIB_MODULES,
  createBufferOutput,
  createModuleValue,
  findStdlibModule,
  isFileSpecifier,
  moduleMemberNames,
  parse,
  runProgram,
  stdlibModuleNames,
  type RunOptions,
} from "../src/index.js";
import { checkCodes, outputOf, runError, runVx } from "./helpers.js";

/** Standard library modules (docs/spec.md §6 and §7, D-41 to D-44). */

describe("registry", () => {
  it("lists the four modules with their English aliases", () => {
    expect(stdlibModuleNames("pt")).toEqual(["matematica", "texto", "lista", "tempo"]);
    expect(stdlibModuleNames("en")).toEqual(["math", "text", "list", "time"]);
  });

  it("finds a module by either name and nothing else", () => {
    expect(findStdlibModule("matematica")).toBe(findStdlibModule("math"));
    expect(findStdlibModule("lista")?.alias).toBe("list");
    expect(findStdlibModule("Matematica")).toBeUndefined();
    expect(findStdlibModule("./matematica")).toBeUndefined();
  });

  it("tells files from standard library names", () => {
    expect(isFileSpecifier("./a")).toBe(true);
    expect(isFileSpecifier("../a")).toBe(true);
    expect(isFileSpecifier("/a")).toBe(true);
    expect(isFileSpecifier("matematica")).toBe(false);
    expect(isFileSpecifier("a/b")).toBe(false);
  });

  it("gives every function two names that resolve to the same value", () => {
    for (const module of STDLIB_MODULES) {
      const namespace = createModuleValue(module);
      for (const fn of module.functions) {
        expect(fn.name).not.toBe(fn.alias);
        expect(namespace.members.get(fn.name)).toBeDefined();
        expect(namespace.members.get(fn.name)).toBe(namespace.members.get(fn.alias));
      }
      const names = moduleMemberNames(module);
      expect(new Set(names).size).toBe(names.length);
      expect(names).toHaveLength(
        module.functions.length * 2 + Object.keys(module.constants).length,
      );
    }
  });
});

describe("importar", () => {
  it("binds a namespace named after the module", async () => {
    expect(await outputOf('importar "matematica"\nmostrar(matematica.raiz(9))')).toBe("3\n");
  });

  it("binds a namespace under an alias", async () => {
    expect(await outputOf('importar "matematica" como m\nmostrar(m.raiz(9))')).toBe("3\n");
  });

  it("binds listed members", async () => {
    expect(await outputOf('importar { raiz, PI } de "matematica"\nmostrar(raiz(16), PI)')).toBe(
      "4 3.141592653589793\n",
    );
  });

  it("accepts the English names for the module and its members", async () => {
    expect(await outputOf('import { sqrt } from "math"\nprint(sqrt(25))')).toBe("5\n");
    expect(await outputOf('import "math"\nprint(math.sqrt(25), math.raiz(25))')).toBe("5 5\n");
    expect(await outputOf('import "list" as l\nprint(l.reverse([1, 2]))')).toBe("[2, 1]\n");
  });

  it("gives the namespace the type modulo and a readable form in each language", async () => {
    expect(await outputOf('importar "lista"\nmostrar(tipo(lista), lista)')).toBe(
      "modulo <módulo lista>\n",
    );
    expect(await outputOf('import "list"\nprint(type(list), list)', { lang: "en" })).toBe(
      "module <module list>\n",
    );
  });

  it("shares one namespace between imports of the same module", async () => {
    expect(await outputOf('importar "lista"\nimportar "list" como l2\nmostrar(lista == l2)')).toBe(
      "verdadeiro\n",
    );
  });

  it("lets a member be stored and called like any function", async () => {
    expect(
      await outputOf('importar "matematica"\nvariável f = matematica.raiz\nmostrar(f(25))'),
    ).toBe("5\n");
  });

  it("shadows the global function with the module of the same name", async () => {
    expect(await outputOf('importar "texto"\nmostrar(texto.maiusculas("a"))')).toBe("A\n");
    const error = await runError('importar "texto"\ntexto(1)');
    expect(error.code).toBe("not_callable");
    expect(error.message).toContain("módulo");
  });

  it("treats the bound name like any declaration: using it earlier is an error", () => {
    expect(checkCodes('mostrar(texto(5))\nimportar "texto"')).toEqual([
      "use_before_declaration@1:9",
    ]);
  });

  it("makes names available from the first line (use before the import gives an error)", async () => {
    const error = await runError(
      'função f() { retornar raiz(4) }\nmostrar(f())\nimportar { raiz } de "matematica"',
    );
    expect(error.code).toBe("uninitialized_variable");
  });

  it("is reported at the member name when the member is unknown", async () => {
    const error = await runError('importar "matematica"\nmostrar(matematica.raiiz(4))');
    expect(error).toMatchObject({ code: "unknown_member", line: 2, column: 20 });
    expect(error.message).toContain("matematica");
    expect(error.hint).toBe("Querias dizer 'raiz'?");
  });

  it("gives no suggestion when nothing is close", async () => {
    const error = await runError('importar "matematica"\nmostrar(matematica.zzzzzzzz)');
    expect(error.code).toBe("unknown_member");
    expect(error.hint).toBeUndefined();
  });

  it("makes module members read-only", async () => {
    const error = await runError('importar "matematica"\nmatematica.PI = 3');
    expect(error).toMatchObject({ code: "namespace_readonly", line: 2 });
    expect(error.message).toContain("só de leitura");
  });

  it("reports user files as unavailable when no resolver is given", async () => {
    expect(await runError('importar "./utilidades"')).toMatchObject({
      code: "modules_unavailable",
    });
    expect(await runError('importar { a } de "../x"')).toMatchObject({
      code: "modules_unavailable",
    });
  });
});

describe("importar: static checks", () => {
  it("rejects an unknown standard library module with a suggestion", () => {
    expect(checkCodes('importar "matematic"')).toEqual(["unknown_module@1:10"]);
  });

  it("explains which modules exist when nothing is close", async () => {
    const ran = await runVx('importar "xyzxyzxyz"');
    expect(ran.errors[0]?.code).toBe("unknown_module");
    expect(ran.errors[0]?.hint).toBe(
      "Módulos disponíveis: matematica, texto, lista, tempo. Para um ficheiro, começa o caminho por './'.",
    );
    const english = await runVx('import "xyzxyzxyz"', { lang: "en" });
    expect(english.errors[0]?.hint).toContain("Available modules: math, text, list, time.");
  });

  it("rejects unknown members of a known module, at the member", async () => {
    expect(checkCodes('importar { raiiz } de "matematica"')).toEqual(["unknown_export@1:12"]);
    const ran = await runVx('importar { raiiz } de "matematica"');
    expect(ran.errors[0]?.hint).toBe("Querias dizer 'raiz'?");
    expect(checkCodes('importar { raiz, PI, nada } de "math"')).toEqual(["unknown_export@1:22"]);
  });

  it("reports an unknown module once, without also judging its members", () => {
    expect(checkCodes('importar { a, b } de "nada"')).toEqual(["unknown_module@1:22"]);
  });

  it("does not check members of a namespace import or user files", () => {
    expect(checkCodes('importar "matematica"')).toEqual([]);
    expect(checkCodes('importar { qualquer } de "./ficheiro"')).toEqual([]);
  });

  it("treats a name with a slash as a simple name, never as a file", () => {
    expect(checkCodes('importar "a/b" como x')).toEqual(["unknown_module@1:10"]);
  });
});

describe("importar: direct execution without the resolver", () => {
  function execute(source: string) {
    const { program } = parse(source, { file: "t.vx" });
    return runProgram(program, { file: "t.vx", source, lang: "pt", output: createBufferOutput() });
  }

  it("does not crash on an unknown simple name, a file without a graph or an unknown member", () => {
    expect(execute('importar "nada"').errors[0]?.code).toBe("module_not_loaded");
    expect(execute('importar "./nada"').errors[0]).toMatchObject({
      code: "module_not_loaded",
      line: 1,
      column: 10,
    });
    expect(execute('importar { zzz } de "matematica"').errors[0]).toMatchObject({
      code: "unknown_member",
      column: 12,
    });
  });
});

describe("matematica", () => {
  const run = (body: string, options: Partial<RunOptions> = {}) =>
    outputOf(`importar "matematica" como m\n${body}`, options);

  it("computes the basic functions", async () => {
    expect(await run("mostrar(m.raiz(16), m.potencia(2, 10), m.absoluto(-3))")).toBe("4 1024 3\n");
    expect(await run("mostrar(m.piso(-1.5), m.teto(1.2), m.piso(2), m.teto(-2))")).toBe(
      "-2 2 2 -2\n",
    );
    expect(
      await run("mostrar(m.minimo(3, 1, 2), m.maximo(3, 1, 2), m.minimo(5), m.maximo(-1))"),
    ).toBe("1 3 5 -1\n");
    expect(await run("mostrar(m.PI)")).toBe("3.141592653589793\n");
  });

  it("rounds half away from zero", async () => {
    expect(await run("mostrar(m.arredondar(2.5), m.arredondar(-2.5), m.arredondar(2.4))")).toBe(
      "3 -3 2\n",
    );
    expect(await run("mostrar(m.arredondar(0.5), m.arredondar(-0.5), m.arredondar(1.5))")).toBe(
      "1 -1 2\n",
    );
  });

  it("never produces a negative zero", async () => {
    expect(
      await run("mostrar(m.arredondar(-0.4), m.teto(-0.5), m.absoluto(-0), m.potencia(-0, 1))"),
    ).toBe("0 0 0 0\n");
  });

  it("rejects results that are not finite numbers", async () => {
    for (const call of [
      "m.raiz(-1)",
      "m.potencia(0, -1)",
      "m.potencia(-8, 0.5)",
      "m.potencia(10, 400)",
    ]) {
      expect((await runError(`importar "matematica" como m\nmostrar(${call})`)).code).toBe(
        "number_out_of_range",
      );
    }
  });

  it("checks argument types and counts, naming the function in the language of the run", async () => {
    const wrong = await runError('importar "matematica" como m\nm.raiz("a")');
    expect(wrong.code).toBe("argument_type");
    expect(wrong.message).toContain("raiz()");
    const second = await runError('importar "matematica" como m\nm.minimo(1, "a")');
    expect(second.message).toContain("2");
    const english = await runError('import "math" as m\nm.sqrt("a")', { lang: "en" });
    expect(english.message).toContain("sqrt()");
    expect((await runError('importar "matematica" como m\nm.minimo()')).code).toBe("wrong_arity");
    expect((await runError('importar "matematica" como m\nm.raiz(1, 2)')).code).toBe("wrong_arity");
  });

  it("draws random numbers only from the injected source", async () => {
    expect(await run("mostrar(m.aleatorio())", { random: () => 0.25 })).toBe("0.25\n");
    const values = [0.5, 0, 0.999];
    let next = 0;
    const out = await outputOf(
      'importar { aleatorio } de "matematica"\nmostrar(aleatorio(), aleatorio(), aleatorio())',
      {
        random: () => values[next++] ?? 0,
      },
    );
    expect(out).toBe("0.5 0 0.999\n");
  });

  it("uses a real random source by default", async () => {
    const out = await outputOf('importar "matematica"\nmostrar(matematica.aleatorio() < 1)');
    expect(out).toBe("verdadeiro\n");
  });

  it("treats a broken random source as a bug of the host, not of the program", async () => {
    for (const bad of [() => 1, () => -0.1, () => Number.NaN, () => Number.POSITIVE_INFINITY]) {
      await expect(
        runVx('importar "matematica"\nmatematica.aleatorio()', { random: bad }),
      ).rejects.toBeInstanceOf(TypeError);
    }
  });
});

describe("texto", () => {
  const run = (body: string, options: Partial<RunOptions> = {}) =>
    outputOf(`importar "texto" como t\n${body}`, options);

  it("changes case and trims", async () => {
    expect(await run('mostrar(t.maiusculas("olá"), t.minusculas("ÀB"))')).toBe("OLÁ àb\n");
    expect(await run('mostrar(t.aparar("  a b \\n"), t.aparar("") == "")')).toBe(
      "a b verdadeiro\n",
    );
  });

  it("splits", async () => {
    expect(await run('mostrar(t.dividir("a,b,,c", ","))')).toBe('["a", "b", "", "c"]\n');
    expect(await run('mostrar(t.dividir("abc", ""))')).toBe('["a", "b", "c"]\n');
    expect(await run('mostrar(t.dividir("", ","))')).toBe('[""]\n');
    expect(await run('mostrar(t.dividir("a--b", "--"))')).toBe('["a", "b"]\n');
  });

  it("joins texts, with or without a separator", async () => {
    expect(await run('mostrar(t.juntar(["a", "b", "c"], "-"))')).toBe("a-b-c\n");
    expect(await run('mostrar(t.juntar(["a", "b"]), t.juntar([], "-") == "")')).toBe(
      "ab verdadeiro\n",
    );
  });

  it("refuses to join anything but texts, saying which element", async () => {
    const error = await runError('importar "texto" como t\nt.juntar(["a", 2])');
    expect(error.code).toBe("join_not_text");
    expect(error.message).toContain("elemento 1");
    expect(error.hint).toContain("texto(x)");
  });

  it("looks for a piece of text", async () => {
    expect(
      await run('mostrar(t.contem("banana", "nan"), t.contem("banana", "x"), t.contem("a", ""))'),
    ).toBe("verdadeiro falso verdadeiro\n");
  });

  it("replaces every occurrence", async () => {
    expect(
      await run('mostrar(t.substituir("a-b-c", "-", "+"), t.substituir("aaa", "a", "bb"))'),
    ).toBe("a+b+c bbbbbb\n");
    expect(await run('mostrar(t.substituir("abc", "x", "y"), t.substituir("a.b", ".", ""))')).toBe(
      "abc ab\n",
    );
  });

  it("does not interpret the search text as a pattern", async () => {
    expect(
      await run('mostrar(t.substituir("a.b*c", ".*", "!"), t.substituir("a+b", "+", "-"))'),
    ).toBe("a.b*c a-b\n");
  });

  it("refuses an empty search text, naming the argument", async () => {
    const error = await runError('importar "texto" como t\nt.substituir("abc", "", "x")');
    expect(error.code).toBe("argument_empty");
    expect(error.message).toContain("argumento 2");
  });

  it("checks types and counts", async () => {
    const wrong = await runError('importar "texto" como t\nt.maiusculas(1)');
    expect(wrong.code).toBe("argument_type");
    expect(wrong.message).toContain("maiusculas()");
    expect((await runError('importar "texto" como t\nt.dividir("a")')).code).toBe("wrong_arity");
    expect((await runError('importar "texto" como t\nt.juntar("a")')).code).toBe("argument_type");
  });

  it("checks the size limit before building big results", async () => {
    const limits = { limits: { maxCollectionSize: 10 } };
    for (const call of [
      't.maiusculas("abcdefghijk")',
      't.substituir("aaaa", "a", "bbbb")',
      't.juntar(["abcdef", "abcdef"], "-")',
      't.dividir("abcdefghijk", "")',
    ]) {
      const ran = await runVx(`importar "texto" como t\nmostrar(${call})`, limits);
      expect(ran.errors[0]?.code, call).toBe("limit_collection");
    }
  });

  it("works with the English names", async () => {
    expect(await outputOf('import "text" as t\nprint(t.upper("a"), t.split("a b", " "))')).toBe(
      'A ["a", "b"]\n',
    );
  });
});

describe("lista", () => {
  const run = (body: string, options = {}) => outputOf(`importar "lista" como l\n${body}`, options);
  const fail = (body: string, options = {}) =>
    runError(`importar "lista" como l\n${body}`, options);

  it("adds to a list in place and returns nulo", async () => {
    expect(await run("variável xs = [1]\nmostrar(l.adicionar(xs, 2), xs)")).toBe("nulo [1, 2]\n");
  });

  it("removes by index in place and returns the removed element", async () => {
    expect(await run('variável xs = [1, "b", 3]\nmostrar(l.remover(xs, 1), xs)')).toBe(
      "b [1, 3]\n",
    );
  });

  it("reports invalid indexes in remover like indexing does", async () => {
    expect((await fail('l.remover([1], "a")')).code).toBe("index_type");
    expect((await fail("l.remover([1], 0.5)")).code).toBe("index_not_integer");
    expect((await fail("l.remover([1], -1)")).code).toBe("index_negative");
    expect((await fail("l.remover([1], 1)")).code).toBe("index_out_of_range");
    expect((await fail("l.remover([], 0)")).code).toBe("index_out_of_range");
    expect((await fail('l.remover("abc", 0)')).code).toBe("argument_type");
  });

  it("maps, filters and reduces with anonymous functions", async () => {
    expect(await run("mostrar(l.mapear([1, 2, 3], função(x) { retornar x * 2 }))")).toBe(
      "[2, 4, 6]\n",
    );
    expect(await run("mostrar(l.filtrar([1, 2, 3, 4], função(x) { retornar x % 2 == 0 }))")).toBe(
      "[2, 4]\n",
    );
    expect(await run("mostrar(l.reduzir([1, 2, 3, 4], função(a, x) { retornar a + x }, 0))")).toBe(
      "10\n",
    );
    expect(await run("mostrar(l.reduzir([], função(a, x) { retornar a + x }, 7))")).toBe("7\n");
    expect(await run("mostrar(l.mapear([], função(x) { retornar x }))")).toBe("[]\n");
  });

  it("accepts declared and native functions as callbacks", async () => {
    expect(await run("função dobro(x) { retornar x * 2 }\nmostrar(l.mapear([1, 2], dobro))")).toBe(
      "[2, 4]\n",
    );
    expect(await run('importar { raiz } de "matematica"\nmostrar(l.mapear([1, 4, 9], raiz))')).toBe(
      "[1, 2, 3]\n",
    );
    expect(await run("mostrar(l.mapear([1, nulo], texto))")).toBe('["1", "nulo"]\n');
  });

  it("filters by truthiness: only falso and nulo are false", async () => {
    expect(await run('mostrar(l.filtrar([0, nulo, "", falso, 1], função(x) { retornar x }))')).toBe(
      '[0, "", 1]\n',
    );
  });

  it("sorts numbers and texts into a new list", async () => {
    expect(await run("mostrar(l.ordenar([3, -1, 2.5, 10, 2]))")).toBe("[-1, 2, 2.5, 3, 10]\n");
    expect(await run('mostrar(l.ordenar(["b", "a", "B", "ab"]))')).toBe('["B", "a", "ab", "b"]\n');
    expect(await run("mostrar(l.ordenar([]), l.ordenar([1]))")).toBe("[] [1]\n");
    expect(await run("variável xs = [2, 1]\nvariável s = l.ordenar(xs)\nmostrar(xs, s)")).toBe(
      "[2, 1] [1, 2]\n",
    );
  });

  it("refuses to sort what has no order, naming the types", async () => {
    const mixed = await fail('l.ordenar([1, "a"])');
    expect(mixed.code).toBe("sort_unsupported");
    expect(mixed.message).toContain("número e texto");
    expect(mixed.hint).toContain("só de números ou só de textos");
    const lists = await fail("l.ordenar([[1], [2]])");
    expect(lists.message).toContain("lista");
    expect(lists.message).not.toContain(" e ");
    expect((await fail("l.ordenar([verdadeiro])")).code).toBe("sort_unsupported");
    expect((await fail('l.ordenar(["a", 1])')).message).toContain("texto e número");
  });

  it("reverses into a new list", async () => {
    expect(await run("variável xs = [1, 2, 3]\nmostrar(l.inverter(xs), xs, l.inverter([]))")).toBe(
      "[3, 2, 1] [1, 2, 3] []\n",
    );
  });

  it("validates callbacks and lists", async () => {
    const notCallable = await fail("l.mapear([1], 5)");
    expect(notCallable.code).toBe("argument_type");
    expect(notCallable.message).toContain("mapear()");
    expect((await fail("l.mapear(5, função(x) { })")).code).toBe("argument_type");
    expect((await fail("l.reduzir([1], função(a, x) { })")).code).toBe("wrong_arity");
    expect((await fail("l.mapear([1])")).code).toBe("wrong_arity");
  });

  it("checks the arity of a callback at the place of the call", async () => {
    const error = await fail("l.mapear([1], função(a, b) { })");
    expect(error).toMatchObject({ code: "wrong_arity", line: 2 });
    expect(error.message).toContain("'<anónima>'");
  });

  it("attributes errors inside a callback to the call of the native function", async () => {
    const error = await runError(
      'importar { mapear } de "lista"\nmapear([1, 0], função(x) { retornar 1 / x })',
    );
    expect(error).toMatchObject({ code: "division_by_zero", line: 2 });
    expect(error.callStack).toEqual([{ fn: "<anónima>", line: 2, column: 1 }]);
  });

  it("keeps nested callbacks in the call stack, innermost first", async () => {
    const error = await runError(
      [
        'importar { mapear } de "lista"',
        "função f(x) { retornar 1 / x }",
        "mapear([1], função(a) { retornar mapear([0], f) })",
      ].join("\n"),
    );
    expect(error.callStack?.map((frame) => `${frame.fn}@${frame.line}:${frame.column}`)).toEqual([
      "f@3:34",
      "<anónima>@3:1",
    ]);
  });

  it("iterates over a snapshot, so a callback that grows the list cannot loop forever", async () => {
    expect(
      await run(
        "variável xs = [1, 2]\nl.mapear(xs, função(x) { l.adicionar(xs, x) })\nmostrar(xs)",
      ),
    ).toBe("[1, 2, 1, 2]\n");
  });

  it("lets callbacks return nulo and call each other", async () => {
    expect(await run("mostrar(l.mapear([1], função(x) { }))")).toBe("[nulo]\n");
  });

  it("applies the step limit inside callbacks", async () => {
    const ran = await runVx(
      'importar { mapear } de "lista"\nmapear([1], função(x) { enquanto verdadeiro { } })',
      {
        limits: { maxSteps: 1000 },
      },
    );
    expect(ran.errors[0]?.code).toBe("limit_steps");
  });

  it("applies the call depth limit through callbacks", async () => {
    const ran = await runVx(
      'importar { mapear } de "lista"\nfunção f(x) { retornar mapear([1], f) }\nf(1)',
      { limits: { maxCallDepth: 20 } },
    );
    expect(ran.errors[0]?.code).toBe("limit_call_depth");
    expect(ran.errors[0]?.callStack).toHaveLength(20);
  });

  it("applies the size limit to adding and to results", async () => {
    const limits = { limits: { maxCollectionSize: 2 } };
    expect(
      (await runVx('importar "lista" como l\nvariável xs = [1, 2]\nl.adicionar(xs, 3)', limits))
        .errors[0]?.code,
    ).toBe("limit_collection");
    expect(
      (
        await runVx(
          'importar "lista" como l\nl.mapear([1, 2, 3], função(x) { retornar x })',
          limits,
        )
      ).errors[0]?.code,
    ).toBe("limit_collection");
  });

  it("works with the English names", async () => {
    expect(
      await outputOf(
        'import "list" as l\nlet xs = [3, 1, 2]\nl.push(xs, 0)\nprint(l.sort(xs), l.map(xs, fn(x) { return x }), l.filter(xs, fn(x) { return x > 1 }), l.reduce(xs, fn(a, x) { return a + x }, 0), l.remove(xs, 0))',
      ),
    ).toBe("[0, 1, 2, 3] [3, 1, 2, 0] [3, 2] 6 3\n");
  });
});

describe("tempo", () => {
  it("reads the time only from the injected clock", async () => {
    expect(
      await outputOf('importar { agora } de "tempo"\nmostrar(agora())', { clock: () => 1234 }),
    ).toBe("1234\n");
    let now = 100;
    expect(
      await outputOf('importar "tempo"\nmostrar(tempo.agora(), tempo.agora())', {
        clock: () => (now += 50),
      }),
    ).toBe("150 200\n");
  });

  it("has English names and a real clock by default", async () => {
    expect(await outputOf('import { now } from "time"\nprint(now())', { clock: () => 5 })).toBe(
      "5\n",
    );
    expect(await outputOf('importar "tempo"\nmostrar(tempo.agora() > 1600000000000)')).toBe(
      "verdadeiro\n",
    );
  });

  it("treats a broken clock as a bug of the host", async () => {
    for (const bad of [() => Number.NaN, () => Number.POSITIVE_INFINITY]) {
      await expect(runVx('importar "tempo"\ntempo.agora()', { clock: bad })).rejects.toBeInstanceOf(
        TypeError,
      );
    }
    expect(await outputOf('importar "tempo"\nmostrar(tempo.agora())', { clock: () => -0 })).toBe(
      "0\n",
    );
  });

  it("checks the number of arguments", async () => {
    expect((await runError('importar "tempo"\ntempo.agora(1)')).code).toBe("wrong_arity");
  });
});
