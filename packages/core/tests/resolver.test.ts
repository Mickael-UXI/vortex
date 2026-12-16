import { describe, expect, it } from "vitest";
import { check, deriveNamespaceName, resolveProgram } from "../src/index.js";
import { checkCodes, parseOk } from "./helpers.js";

/** Semantic errors of `source` as `code@line:column`. */
const codes = (source: string): string[] => checkCodes(source);

describe("valid programs", () => {
  it.each([
    "variável x = 1\nx = x + 1",
    "constante a = 1\nmostrar(a)",
    "variável x\nx = 1",
    "se verdadeiro { variável x = 1 }\nvariável x = 2",
    "para i em intervalo(0, 3) { mostrar(i) }",
    "enquanto falso { parar }",
    "para i em [1, 2] { se i == 1 { continuar } }",
    "função f(a, b = a) { retornar a + b }",
    "função f() { retornar }",
    "função par(n) { retornar n == 0 ou impar(n - 1) }\nfunção impar(n) { retornar n != 0 e par(n - 1) }",
    "variável mostrar = 1",
    "variável x = 1\n{ variável x = 2 }",
    'constante m = {"a": 1}\nm.a = 2\nm["b"] = 3',
    'importar "matematica"\nmostrar(matematica)',
    'importar "./util" como u\nmostrar(u)',
    'importar { a, b } de "./util"\nmostrar(a, b)',
    'variável nome = "x"\nmostrar("Olá, {nome}!")',
    "exportar constante PI2 = 6.28",
    "exportar função f() { }",
  ])("accepts %j", (source) => {
    expect(codes(source)).toEqual([]);
  });

  it("accepts the English spelling of every construct", () => {
    expect(
      codes(
        "let x = 1\nconst y = 2\nfn f(a) { return a }\nwhile x < 3 { x = x + 1\n if x == 2 { continue }\n break }\nfor i in range(0, 2) { print(i) }",
      ),
    ).toEqual([]);
  });

  it("lets a user declaration shadow a built-in (docs/spec.md §5.1)", () => {
    expect(codes("variável tipo = 1\nmostrar(tipo)")).toEqual([]);
  });

  it("reports ok through check()", () => {
    expect(check("variável x = 1")).toEqual({ ok: true, errors: [] });
  });
});

describe("duplicate declarations", () => {
  it("rejects the same name twice in one scope, pointing at the second declaration", () => {
    expect(codes("variável x = 1\nvariável x = 2")).toEqual(["duplicate_declaration@2:10"]);
    expect(codes("constante x = 1\nvariável x = 2")).toEqual(["duplicate_declaration@2:10"]);
    expect(codes("variável f = 1\nfunção f() { }")).toEqual(["duplicate_declaration@2:8"]);
  });

  it("mentions the line of the first declaration", () => {
    const [error] = check("variável x = 1\nvariável x = 2").errors;
    expect(error?.message).toContain("linha 1");
    expect(error?.kind).toBe("ResolveError");
    expect(error?.length).toBe(1);
  });

  it("treats a parameter and a local of the same name as duplicates (docs/spec.md §5.1)", () => {
    expect(codes("função f(a) { variável a = 1 }")).toEqual(["duplicate_declaration@1:24"]);
  });

  it("rejects repeated parameter names", () => {
    expect(codes("função f(a, a) { }")).toEqual(["duplicate_declaration@1:13"]);
  });

  it("rejects an import that repeats a declared name", () => {
    expect(codes('variável a = 1\nimportar { a } de "./m"')).toEqual([
      "duplicate_declaration@2:12",
    ]);
  });
});

describe("assignment targets", () => {
  it("rejects assignment to a constant", () => {
    expect(codes("constante c = 1\nc = 2")).toEqual(["assign_to_constant@2:1"]);
  });

  it("rejects assignment to functions, imports and built-ins", () => {
    expect(codes("função f() { }\nf = 1")).toEqual(["assign_to_immutable@2:1"]);
    expect(codes('importar { a } de "./m"\na = 1')).toEqual(["assign_to_immutable@2:1"]);
    expect(codes("mostrar = 1")).toEqual(["assign_to_immutable@1:1"]);
  });

  it("allows assignment to variables, parameters and loop variables", () => {
    expect(codes("função f(a) { a = 1 }")).toEqual([]);
    expect(codes("para i em [1] { i = 5 }")).toEqual([]);
  });

  it("allows mutating through a constant's indexes and members", () => {
    expect(codes("constante l = [1]\nl[0] = 2")).toEqual([]);
  });

  it("explains how to fix a constant assignment", () => {
    const [error] = check("constante c = 1\nc = 2").errors;
    expect(error?.hint).toContain("variável");
    expect(check("const c = 1\nc = 2", { lang: "en" }).errors[0]?.message).toBe(
      "Cannot assign to 'c': it is a constant.",
    );
  });
});

describe("undeclared names", () => {
  it("rejects an unknown identifier and suggests a similar name", () => {
    const result = check("variável contador = 0\nmostrar(contadr)");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({
      kind: "ResolveError",
      code: "undeclared_variable",
      line: 2,
      column: 9,
      length: 7,
      hint: "Querias dizer 'contador'?",
    });
  });

  it("suggests built-ins too", () => {
    expect(check("mostar(1)").errors[0]?.hint).toBe("Querias dizer 'mostrar'?");
    expect(check("mostar(1)", { lang: "en" }).errors[0]?.hint).toBe("Did you mean 'mostrar'?");
  });

  it("gives no hint when nothing is similar", () => {
    const [error] = check("zzzzzzzz").errors;
    expect(error?.code).toBe("undeclared_variable");
    expect(error?.hint).toBeUndefined();
  });

  it("also rejects unknown names used as assignment targets and callees", () => {
    expect(codes("y = 1")).toEqual(["undeclared_variable@1:1"]);
    expect(codes("nada(1)")).toEqual(["undeclared_variable@1:1"]);
  });

  it("looks inside string interpolations, list and map literals", () => {
    expect(codes('mostrar("a {ghost}")')).toEqual(["undeclared_variable@1:13"]);
    expect(codes("mostrar([ghost])")).toEqual(["undeclared_variable@1:10"]);
    expect(codes('mostrar({"k": ghost})')).toEqual(["undeclared_variable@1:15"]);
    expect(codes('mostrar({"a{ghost}": 1})')).toEqual(["undeclared_variable@1:13"]);
  });

  it("does not treat a member name as a variable reference", () => {
    expect(codes("constante m = {}\nmostrar(m.desconhecido)")).toEqual([]);
  });

  it("does not see names declared in a finished inner scope", () => {
    expect(codes("se verdadeiro { variável x = 1 }\nmostrar(x)")).toEqual([
      "undeclared_variable@2:9",
    ]);
    expect(codes("para i em [1] { }\nmostrar(i)")).toEqual(["undeclared_variable@2:9"]);
  });
});

describe("use before declaration (docs/spec.md §5.3, D-03)", () => {
  it("rejects a use above the declaration in the same body", () => {
    expect(codes("mostrar(x)\nvariável x = 1")).toEqual(["use_before_declaration@1:9"]);
    expect(codes("x = 1\nvariável x")).toEqual(["use_before_declaration@1:1"]);
  });

  it("rejects an initializer that reads the variable being declared", () => {
    expect(codes("variável x = x + 1")).toEqual(["use_before_declaration@1:14"]);
    expect(codes("constante c = c")).toEqual(["use_before_declaration@1:15"]);
  });

  it("rejects the use from a nested block of the same function", () => {
    expect(codes("se verdadeiro { mostrar(x) }\nvariável x = 1")).toEqual([
      "use_before_declaration@1:25",
    ]);
  });

  it("mentions the line of the declaration", () => {
    expect(check("mostrar(x)\nvariável x = 1").errors[0]?.message).toContain("linha 2");
  });

  it("allows mutual recursion between top-level functions", () => {
    expect(codes("função a() { retornar b() }\nfunção b() { retornar 1 }")).toEqual([]);
  });

  it("allows a function body to use an enclosing name declared after the function", () => {
    expect(codes("função f() { retornar x }\nvariável x = 1")).toEqual([]);
  });

  it("allows a nested function to use a name of its parent declared later", () => {
    expect(
      codes("função f() {\n  função g() { retornar y }\n  variável y = 1\n  retornar g()\n}"),
    ).toEqual([]);
  });

  it("still rejects an early use inside the same function body", () => {
    expect(codes("função f() {\n  mostrar(y)\n  variável y = 1\n}")).toEqual([
      "use_before_declaration@2:11",
    ]);
  });

  it("lets a default value use earlier parameters but not later ones or itself", () => {
    expect(codes("função f(a, b = a) { }")).toEqual([]);
    expect(codes("função f(a = b, b = 1) { }")).toEqual(["use_before_declaration@1:14"]);
    expect(codes("função f(a = a) { }")).toEqual(["use_before_declaration@1:14"]);
  });

  it("allows a function to call itself", () => {
    expect(codes("função f(n) { retornar f(n - 1) }")).toEqual([]);
  });
});

describe("return, break and continue placement", () => {
  it("rejects 'retornar' outside a function and underlines the keyword", () => {
    const [error] = check("retornar 1 + 2").errors;
    expect(error).toMatchObject({ code: "return_outside_function", line: 1, column: 1, length: 8 });
    expect(check("return 1", { lang: "en" }).errors[0]?.length).toBe(6);
    expect(codes("se verdadeiro { retornar }")).toEqual(["return_outside_function@1:17"]);
  });

  it("rejects 'parar' and 'continuar' outside a loop", () => {
    expect(codes("parar")).toEqual(["break_outside_loop@1:1"]);
    expect(codes("continuar")).toEqual(["continue_outside_loop@1:1"]);
    expect(codes("se verdadeiro { parar }")).toEqual(["break_outside_loop@1:17"]);
  });

  it("accepts them inside while and for bodies, also nested in ifs", () => {
    expect(codes("enquanto verdadeiro { se verdadeiro { parar } }")).toEqual([]);
    expect(codes("para i em [1] { se verdadeiro { continuar } }")).toEqual([]);
  });

  it("does not let a function inherit the loop it was declared in (docs/spec.md §5.2)", () => {
    const result = check("enquanto verdadeiro {\n  função f() { parar }\n}");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ code: "break_outside_loop", line: 2, column: 16 });
    expect(result.errors[0]?.hint).toContain("não herda");
  });

  it("gives no inheritance hint for a plain stray 'parar' in a function", () => {
    const [error] = check("função f() { parar }").errors;
    expect(error?.code).toBe("break_outside_loop");
    expect(error?.hint).toBeUndefined();
  });

  it("accepts a loop inside a function that is inside a loop", () => {
    expect(
      codes("enquanto verdadeiro {\n  função f() { enquanto verdadeiro { parar } }\n  parar\n}"),
    ).toEqual([]);
  });

  it("restores the loop depth after a function", () => {
    expect(codes("enquanto verdadeiro {\n  função f() { }\n  parar\n}")).toEqual([]);
  });
});

describe("imports", () => {
  it("rejects 'importar' outside the top level and underlines the keyword", () => {
    const [error] = check('se verdadeiro { importar "./m" }').errors;
    expect(error).toMatchObject({ code: "import_not_top_level", line: 1, column: 17, length: 8 });
  });

  it("derives the namespace name from the last path segment without extension", () => {
    expect(deriveNamespaceName("matematica")).toBe("matematica");
    expect(deriveNamespaceName("./util.vx")).toBe("util");
    expect(deriveNamespaceName("../a/b/c")).toBe("c");
    expect(deriveNamespaceName("./.hidden")).toBe(".hidden");
    expect(deriveNamespaceName("a/")).toBe("");
  });

  it("rejects a namespace whose derived name is not an identifier, suggesting 'como'", () => {
    const [error] = check('importar "./meu-modulo"').errors;
    expect(error).toMatchObject({ code: "invalid_namespace_name", line: 1, column: 10 });
    expect(error?.hint).toContain("como");
    expect(codes('importar "./1abc"')).toEqual(["invalid_namespace_name@1:10"]);
    expect(codes('importar "./se"')).toEqual(["invalid_namespace_name@1:10"]);
    expect(codes('importar "./"')).toEqual(["invalid_namespace_name@1:10"]);
  });

  it("accepts a Unicode namespace name and an explicit alias for an invalid one", () => {
    expect(codes('importar "./módulo"\nmostrar(módulo)')).toEqual([]);
    expect(codes('importar "./meu-modulo" como m\nmostrar(m)')).toEqual([]);
  });

  it("declares imported names so later uses resolve, and flags uses before the import", () => {
    expect(codes('mostrar(a)\nimportar { a } de "./m"')).toEqual(["use_before_declaration@1:9"]);
  });

  it("only declares top-level imports (a nested one reports a single error)", () => {
    expect(codes('se verdadeiro { importar { a } de "./m" }')).toEqual([
      "import_not_top_level@1:17",
    ]);
  });

  it("looks through exported declarations", () => {
    expect(codes("exportar variável x = y")).toEqual(["undeclared_variable@1:23"]);
  });
});

describe("error reporting", () => {
  it("reports every error, sorted by position", () => {
    const result = check("retornar\nvariável a = 1\nvariável a = 2\nzzz\nparar");
    expect(result.errors.map((e) => `${e.code}@${e.line}`)).toEqual([
      "return_outside_function@1",
      "duplicate_declaration@3",
      "undeclared_variable@4",
      "break_outside_loop@5",
    ]);
    expect(result.ok).toBe(false);
  });

  it("keeps the underline on one line for multi-line nodes", () => {
    const [error] = check("retornar [\n  1,\n  2\n]").errors;
    expect(error?.code).toBe("return_outside_function");
    expect(error?.length).toBe(8);
  });

  it("localises messages", () => {
    expect(check("x", { lang: "en" }).errors[0]?.message).toBe("'x' is not declared.");
    expect(check("x", { lang: "pt" }).errors[0]?.message).toBe("'x' não foi declarado.");
    expect(check("x", { file: "a.vx" }).errors[0]?.file).toBe("a.vx");
    expect(check("x").errors[0]?.file).toBe("<input>");
  });

  it("does not run semantic analysis when there are syntax errors", () => {
    const result = check("variável = ;\nzzz");
    expect(result.ok).toBe(false);
    expect(result.errors.every((e) => e.kind === "ParseError")).toBe(true);
  });

  it("accepts a custom list of built-in names", () => {
    const program = parseOk("mostrar(1)");
    expect(resolveProgram(program, "mostrar(1)", { builtins: [] })[0]?.code).toBe(
      "undeclared_variable",
    );
    expect(resolveProgram(program, "mostrar(1)", { builtins: ["mostrar"] })).toEqual([]);
  });

  it("is idempotent: analysing twice gives the same answer", () => {
    const source = "variável a = 1\nvariável a = 2\nzzz";
    expect(codes(source)).toEqual(codes(source));
  });
});

describe("every message exists in both languages", () => {
  const programs = [
    "variável x = 1\nvariável x = 2",
    "constante c = 1\nc = 2",
    "mostrar = 1",
    "função f() { }\nf = 1",
    'importar { a } de "./m"\na = 1',
    'importar "./m-n"',
    "zz",
    "mostar",
    "mostrar(x)\nvariável x = 1",
    "retornar",
    "parar",
    "continuar",
    "enquanto verdadeiro { função f() { parar } }",
    'se verdadeiro { importar "./m" }',
  ];

  it.each(programs)("%j", (source) => {
    const pt = check(source, { lang: "pt" }).errors;
    const en = check(source, { lang: "en" }).errors;
    expect(pt.length).toBeGreaterThan(0);
    expect(pt.map((e) => e.code)).toEqual(en.map((e) => e.code));
    expect(pt.map((e) => e.message)).not.toEqual(en.map((e) => e.message));
  });
});
