import { describe, expect, it } from "vitest";
import type { IfStatement, StringLiteral } from "../src/index.js";
import { expr, parseOk, sexp, stmt } from "./helpers.js";

describe("literals and primaries", () => {
  it.each([
    ["42", "42"],
    ["3.14", "3.14"],
    ["007", "7"],
    ['"hi"', '"hi"'],
    ['""', '""'],
    ["verdadeiro", "true"],
    ["falso", "false"],
    ["nulo", "null"],
    ["true", "true"],
    ["false", "false"],
    ["null", "null"],
    ["x", "x"],
    ["[]", "(list)"],
    ["[1, 2, 3]", "(list 1 2 3)"],
    ["[1, 2,]", "(list 1 2)"],
    ["[[1], [2, 3]]", "(list (list 1) (list 2 3))"],
    ["(42)", "42"],
    ["((x))", "x"],
  ])("parses %s", (source, printed) => {
    expect(expr(source)).toBe(printed);
  });

  it("parses Unicode identifiers and normalises them to NFC", () => {
    expect(expr("área")).toBe("área");
    expect(expr("cafe\u0301")).toBe("café");
  });

  it("parses map literals (always with quoted keys)", () => {
    expect(stmt('variável m = { "a": 1, "b": [2] }')).toBe('(var m (map "a" 1 "b" (list 2)))');
    expect(stmt("variável m = {}")).toBe("(var m (map))");
    expect(stmt('variável m = { "a": 1, }')).toBe('(var m (map "a" 1))');
  });

  it("allows newlines inside map literals around entries and commas", () => {
    expect(stmt('variável m = {\n  "a": 1,\n  "b": 2\n}')).toBe('(var m (map "a" 1 "b" 2))');
    expect(stmt('variável m = {\n  "a": 1,\n  "b": 2,\n}')).toBe('(var m (map "a" 1 "b" 2))');
    expect(stmt("variável m = {\n}")).toBe("(var m (map))");
  });
});

describe("operator precedence and associativity", () => {
  it.each([
    ["1 + 2 * 3", "(+ 1 (* 2 3))"],
    ["1 * 2 + 3", "(+ (* 1 2) 3)"],
    ["1 - 2 - 3", "(- (- 1 2) 3)"],
    ["8 / 4 / 2", "(/ (/ 8 4) 2)"],
    ["7 % 4 * 2", "(* (% 7 4) 2)"],
    ["a + b < c * d", "(< (+ a b) (* c d))"],
    ["a < b == c > d", "(== (< a b) (> c d))"],
    ["a < b < c", "(< (< a b) c)"],
    ["a == b != c", "(!= (== a b) c)"],
    ["a >= b <= c", "(<= (>= a b) c)"],
    ["a e b ou c", "(or (and a b) c)"],
    ["a ou b e c", "(or a (and b c))"],
    ["a ou b ou c", "(or (or a b) c)"],
    ["a e b e c", "(and (and a b) c)"],
    ["a == b e c != d", "(and (== a b) (!= c d))"],
    ["a and b or c", "(or (and a b) c)"],
    ["(1 + 2) * 3", "(* (+ 1 2) 3)"],
    ["1 * (2 + 3)", "(* 1 (+ 2 3))"],
  ])("%s", (source, printed) => {
    expect(expr(source)).toBe(printed);
  });

  it.each([
    ["-a", "(- a)"],
    ["- -a", "(- (- a))"],
    ["não a", "(not a)"],
    ["nao a", "(not a)"],
    ["not a", "(not a)"],
    ["não não a", "(not (not a))"],
    ["-a * b", "(* (- a) b)"],
    ["-a + b", "(+ (- a) b)"],
    ["1 - -2", "(- 1 (- 2))"],
    ["não a e b", "(and (not a) b)"],
    ["não a == b", "(== (not a) b)"],
    ["não (a == b)", "(not (== a b))"],
    ["-f(x)", "(- (call f x))"],
    ["-a.b", "(- (. a b))"],
    ["não a[0]", "(not (index a 0))"],
  ])("unary: %s", (source, printed) => {
    expect(expr(source)).toBe(printed);
  });

  it.each([
    ["a = 1", "(= a 1)"],
    ["a = b = c", "(= a (= b c))"],
    ["a = b ou c", "(= a (or b c))"],
    ["a = b + 1", "(= a (+ b 1))"],
    ["a[0] = 1", "(= (index a 0) 1)"],
    ["a.b = 2", "(= (. a b) 2)"],
    ["a.b[1].c = 3", "(= (. (index (. a b) 1) c) 3)"],
    ["(a) = 1", "(= a 1)"],
  ])("assignment: %s", (source, printed) => {
    expect(expr(source)).toBe(printed);
  });

  it.each([
    ["f()", "(call f)"],
    ["f(1)", "(call f 1)"],
    ["f(1, 2,)", "(call f 1 2)"],
    ["f(1)(2)", "(call (call f 1) 2)"],
    ["a.b.c", "(. (. a b) c)"],
    ["a[0][1]", "(index (index a 0) 1)"],
    ["f(x).y[2]", "(index (. (call f x) y) 2)"],
    ["a.b(1)", "(call (. a b) 1)"],
    ["f(a + 1, g(2))", "(call f (+ a 1) (call g 2))"],
    ["f(a = 1)", "(call f (= a 1))"],
    ["lista[i + 1]", "(index lista (+ i 1))"],
  ])("postfix: %s", (source, printed) => {
    expect(expr(source)).toBe(printed);
  });

  it("does not continue a call across a line break", () => {
    const { body } = parseOk("f\n(1)");
    expect(body.map((s) => s.kind)).toEqual(["ExpressionStatement", "ExpressionStatement"]);
  });
});

describe("string literals and interpolation", () => {
  it("keeps text and interpolation parts in order", () => {
    const { body } = parseOk('"Olá, {nome}!"');
    const [first] = body;
    expect(first?.kind).toBe("ExpressionStatement");
    const literal =
      first?.kind === "ExpressionStatement" ? (first.expression as StringLiteral) : undefined;
    expect(literal?.parts.map((part) => part.kind)).toEqual(["text", "interpolation", "text"]);
    expect(expr('"Olá, {nome}!"')).toBe('(str "Olá, " {nome} "!")');
  });

  it("parses full expressions inside interpolations", () => {
    expect(expr('"{a + 1}"')).toBe("(str {(+ a 1)})");
    expect(expr('"x{f(1)}y{b}"')).toBe('(str "x" {(call f 1)} "y" {b})');
    expect(expr('"a{ g("x") }b"')).toBe('(str "a" {(call g "x")} "b")');
  });

  it("decodes escapes, including escaped braces, into plain text", () => {
    expect(expr('"a\\{b\\}c"')).toBe('"a{b}c"');
    expect(expr('"linha\\n"')).toBe('"linha\\n"');
  });
});

describe("statements", () => {
  it("parses variable and constant declarations in both languages", () => {
    expect(stmt("variável x")).toBe("(var x)");
    expect(stmt("variavel x = 1")).toBe("(var x 1)");
    expect(stmt("var x = 1")).toBe("(var x 1)");
    expect(stmt("let x = 1")).toBe("(var x 1)");
    expect(stmt("constante c = 2")).toBe("(const c 2)");
    expect(stmt("const c = 2")).toBe("(const c 2)");
  });

  it("parses functions with parameters and default values", () => {
    expect(stmt("função f() { }")).toBe("(fn f (params) (block))");
    expect(stmt("função f(a, b) { retornar a }")).toBe("(fn f (params a b) (block (return a)))");
    expect(stmt("fn f(a, b = 1 + 1) { }")).toBe("(fn f (params a (b = (+ 1 1))) (block))");
    expect(stmt("function f(a,) { }")).toBe("(fn f (params a) (block))");
    expect(stmt("funcao f(a = 1, b = 2) { }")).toBe("(fn f (params (a = 1) (b = 2)) (block))");
  });

  it("parses if / else if / else chains", () => {
    expect(stmt("se a { b }")).toBe("(if a (block b))");
    expect(stmt("se a { b } senão { c }")).toBe("(if a (block b) (block c))");
    expect(stmt("se a { b } senão se c { d } senão { z }")).toBe(
      "(if a (block b) (if c (block d) (block z)))",
    );
    expect(stmt("if a { b } else if c { d }")).toBe("(if a (block b) (if c (block d)))");
    expect(stmt("se a { b } senao { c }")).toBe("(if a (block b) (block c))");
  });

  it("accepts senão on the line after the closing brace", () => {
    expect(stmt("se a { b }\nsenão { c }")).toBe("(if a (block b) (block c))");
    expect(stmt("se a { b }\n\n\nsenão se c { d }\nsenão { z }")).toBe(
      "(if a (block b) (if c (block d) (block z)))",
    );
  });

  it("does not attach a later unrelated statement to the if", () => {
    const { body } = parseOk("se a { b }\nc");
    expect(body.map((s) => s.kind)).toEqual(["If", "ExpressionStatement"]);
    const ifStatement = body[0] as IfStatement;
    expect(ifStatement.elseBranch).toBeUndefined();
  });

  it("parses loops and loop control", () => {
    expect(stmt("enquanto a < 3 { a = a + 1 }")).toBe("(while (< a 3) (block (= a (+ a 1))))");
    expect(stmt("while x { parar }")).toBe("(while x (block (break)))");
    expect(stmt("para i em lista { continuar }")).toBe("(for i lista (block (continue)))");
    expect(stmt("for i in intervalo(0, 3) { }")).toBe("(for i (call intervalo 0 3) (block))");
  });

  it("parses return with and without a value", () => {
    expect(stmt("função f() { retornar }")).toBe("(fn f (params) (block (return)))");
    expect(stmt("função f() { retornar 1 + 2 }")).toBe("(fn f (params) (block (return (+ 1 2))))");
    expect(stmt("função f() { return; }")).toBe("(fn f (params) (block (return)))");
  });

  it("parses nested and standalone blocks", () => {
    expect(stmt("{ a\n b }")).toBe("(block a b)");
    expect(stmt("{ { a } }")).toBe("(block (block a))");
    expect(stmt("{ }")).toBe("(block)");
  });

  it("parses every import form", () => {
    expect(stmt('importar "m"')).toBe('(import "m")');
    expect(stmt('importar "./util" como u')).toBe('(import "./util" (as u))');
    expect(stmt('importar { a, b } de "m"')).toBe('(import "m" (names a b))');
    expect(stmt('import { a } from "m"')).toBe('(import "m" (names a))');
    expect(stmt('importar {\n  a,\n  b,\n} de "m"')).toBe('(import "m" (names a b))');
    expect(stmt('importar { } de "m"')).toBe('(import "m" (names))');
    expect(stmt('import "m" as x')).toBe('(import "m" (as x))');
  });

  it("exposes the import specifier and binding in the AST", () => {
    const { body } = parseOk('importar { raiz } de "matematica"');
    const [first] = body;
    expect(first).toMatchObject({
      kind: "Import",
      specifier: "matematica",
      binding: { kind: "named", names: [{ name: "raiz" }] },
    });
  });

  it("parses export in front of declarations", () => {
    expect(stmt("exportar função f() { }")).toBe("(export (fn f (params) (block)))");
    expect(stmt("exportar constante c = 1")).toBe("(export (const c 1))");
    expect(stmt("export let v")).toBe("(export (var v))");
  });
});

describe("statement terminators (docs/spec.md §2.8)", () => {
  it("separates statements with newlines or semicolons", () => {
    expect(parseOk("a\nb\nc").body).toHaveLength(3);
    expect(parseOk("a; b; c").body).toHaveLength(3);
    expect(parseOk("a;\nb;\n").body).toHaveLength(2);
    expect(parseOk("variável a = 1; variável b = 2").body).toHaveLength(2);
  });

  it("treats extra semicolons and blank lines as empty statements", () => {
    expect(parseOk(";;;").body).toHaveLength(0);
    expect(parseOk("\n\n a \n\n\n b \n\n").body).toHaveLength(2);
    expect(parseOk("").body).toHaveLength(0);
    expect(parseOk("   // só um comentário\n").body).toHaveLength(0);
  });

  it("lets a closing brace or the end of the file terminate a simple statement", () => {
    expect(stmt("se a { retornar 1 }")).toBe("(if a (block (return 1)))");
    expect(stmt("se a { b = 1 }")).toBe("(if a (block (= b 1)))");
    expect(parseOk("x = 1").body).toHaveLength(1);
  });

  it("continues a statement when the line ends with an operator, comma or opener", () => {
    expect(stmt("variável x = 1 +\n  2")).toBe("(var x (+ 1 2))");
    expect(stmt("variável x = 1 e\n 2")).toBe("(var x (and 1 2))");
    expect(expr("f(1,\n  2)")).toBe("(call f 1 2)");
    expect(expr("f(\n  1\n)")).toBe("(call f 1)");
    expect(expr("[\n  1,\n  2\n]")).toBe("(list 1 2)");
    expect(expr("(1\n + 2)")).toBe("(+ 1 2)");
  });

  it("treats a block comment containing a line break as a line break", () => {
    expect(parseOk("variável a = 1 /* x\n y */ variável b = 2").body).toHaveLength(2);
  });

  it("ignores comments at the end of lines", () => {
    expect(parseOk("a // um\nb // dois").body).toHaveLength(2);
  });
});

describe("map literals versus blocks in conditions (D-05)", () => {
  it("opens the block after a plain condition", () => {
    expect(stmt("se x { y }")).toBe("(if x (block y))");
    expect(stmt("enquanto x { y }")).toBe("(while x (block y))");
    expect(stmt("para k em m { y }")).toBe("(for k m (block y))");
  });

  it("allows map literals inside parentheses, brackets and call arguments of a condition", () => {
    expect(stmt('se ({ "a": 1 })["a"] == 1 { x }')).toBe(
      '(if (== (index (map "a" 1) "a") 1) (block x))',
    );
    expect(stmt('se f({ "a": 1 }) { x }')).toBe('(if (call f (map "a" 1)) (block x))');
    expect(stmt('se [{ "a": 1 }] { x }')).toBe('(if (list (map "a" 1)) (block x))');
    expect(stmt('para k em ({ "a": 1 }) { x }')).toBe('(for k (map "a" 1) (block x))');
  });

  it("allows map literals again inside the body of the block", () => {
    expect(stmt('se x { variável m = { "a": 1 } }')).toBe('(if x (block (var m (map "a" 1))))');
  });

  it("allows map literals as assignment values at statement level", () => {
    expect(expr('m = { "a": 1 }')).toBe('(= m (map "a" 1))');
    expect(expr('f({ "a": 1 })')).toBe('(call f (map "a" 1))');
  });
});

describe("spans and positions", () => {
  it("records 1-based line and column on every node", () => {
    const { body } = parseOk("variável x = 1\n  y = 2 + 3");
    const [first, second] = body;
    expect(first?.span).toMatchObject({ start: 0, end: 14, line: 1, column: 1 });
    expect(second?.span).toMatchObject({ line: 2, column: 3 });
    expect(second).toMatchObject({
      kind: "ExpressionStatement",
      expression: {
        kind: "Assign",
        span: { line: 2, column: 3 },
        value: { kind: "Binary", span: { line: 2, column: 7 } },
      },
    });
  });

  it("gives calls an argsSpan covering the parentheses", () => {
    const { body } = parseOk("abc(1, 2)");
    expect(body[0]).toMatchObject({
      expression: {
        kind: "Call",
        span: { start: 0, end: 9, column: 1 },
        argsSpan: { start: 3, end: 9, column: 4 },
      },
    });
  });

  it("widens a parenthesised expression to include its parentheses", () => {
    const { body } = parseOk("(a + b) * c");
    expect(body[0]).toMatchObject({
      expression: {
        kind: "Binary",
        span: { start: 0, end: 11 },
        left: { kind: "Binary", span: { start: 0, end: 7 } },
      },
    });
  });

  it("covers the whole file with the program span", () => {
    const source = "a\nb\n";
    expect(parseOk(source).span).toMatchObject({
      start: 0,
      end: source.length,
      line: 1,
      column: 1,
    });
  });
});

describe("whole programs", () => {
  const PORTUGUESE = `importar { raiz } de "matematica"

constante nome = "Mundo"
variável contador = 0

função saudar(quem, vezes = 1) {
  para i em intervalo(0, vezes) {
    mostrar("Olá, " + quem + "!")
  }
}

função fatorial(n) {
  se n <= 1 { retornar 1 }
  retornar n * fatorial(n - 1)
}

saudar(nome, 2)
mostrar(fatorial(5))              // 120
mostrar(raiz(16))                 // 4

enquanto contador < 3 {
  contador = contador + 1
  se contador == 2 { continuar }
  mostrar(contador)
}
`;

  const ENGLISH = `import { raiz } from "matematica"

const nome = "Mundo"
let contador = 0

fn saudar(quem, vezes = 1) {
  for i in intervalo(0, vezes) {
    print("Olá, " + quem + "!")
  }
}

function fatorial(n) {
  if n <= 1 { return 1 }
  return n * fatorial(n - 1)
}

saudar(nome, 2)
print(fatorial(5))              // 120
print(raiz(16))                 // 4

while contador < 3 {
  contador = contador + 1
  if contador == 2 { continue }
  print(contador)
}
`;

  const MIXED = `import { raiz } de "matematica"
constante nome = "Mundo"
let contador = 0
função saudar(quem, vezes = 1) {
  for i em intervalo(0, vezes) { mostrar("Olá, " + quem + "!") }
}
fn fatorial(n) {
  se n <= 1 { return 1 }
  retornar n * fatorial(n - 1)
}
saudar(nome, 2)
mostrar(fatorial(5))
mostrar(raiz(16))
while contador < 3 {
  contador = contador + 1
  se contador == 2 { continue }
  mostrar(contador)
}
`.replace('de "matematica"', 'from "matematica"');

  it("parses the target example from the specification", () => {
    const { body } = parseOk(PORTUGUESE);
    expect(body.map((s) => s.kind)).toEqual([
      "Import",
      "ConstDeclaration",
      "VarDeclaration",
      "FunctionDeclaration",
      "FunctionDeclaration",
      "ExpressionStatement",
      "ExpressionStatement",
      "ExpressionStatement",
      "While",
    ]);
  });

  it("produces the same tree for Portuguese, English and mixed keywords", () => {
    const pt = sexp(PORTUGUESE);
    expect(sexp(ENGLISH).replaceAll("(call print", "(call mostrar")).toBe(pt);
    expect(sexp(MIXED)).toBe(pt);
  });

  it("is insensitive to accents in keywords", () => {
    const withAccents = sexp("função f() { se a { retornar 1 } senão { retornar 2 } }");
    const without = sexp("funcao f() { se a { retornar 1 } senao { retornar 2 } }");
    expect(without).toBe(withAccents);
  });
});
