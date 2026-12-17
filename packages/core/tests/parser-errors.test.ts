import { describe, expect, it } from "vitest";
import { VortexError, parse, parseTokens, printProgram, tokenize } from "../src/index.js";
import { errorsOf } from "./helpers.js";

describe("error positions and messages", () => {
  it("reports the specification example exactly", () => {
    const result = parse("variável x = ;", { file: "exemplo.vx" });
    expect(result.errors).toHaveLength(1);
    const [error] = result.errors;
    expect(error).toBeInstanceOf(VortexError);
    expect(error).toMatchObject({
      kind: "ParseError",
      code: "expected_expression",
      message: "Esperava uma expressão depois de '='.",
      line: 1,
      column: 14,
      length: 1,
      file: "exemplo.vx",
    });
  });

  it("uses '<input>' as the default file name", () => {
    expect(errorsOf("variável x = ;")[0]?.file).toBe("<input>");
  });

  it("describes the offending token when there is no useful previous token", () => {
    expect(errorsOf(")")[0]?.message).toBe("Esperava uma expressão mas encontrei ')'.");
    expect(errorsOf("x = 1\n)")[0]).toMatchObject({ line: 2, column: 1 });
  });

  it("continues after a trailing operator, so the error points past the line break", () => {
    // A line ending in '=' continues on the next line (spec §2.8); the file ends there.
    expect(errorsOf("variável x =\n")[0]).toMatchObject({
      code: "expected_expression",
      message: "Esperava uma expressão depois de '='.",
      line: 2,
      column: 1,
      length: 1,
    });
  });

  it("reports missing closing delimiters at the end of the file", () => {
    expect(errorsOf("f(1, 2")[0]).toMatchObject({
      code: "expected_token",
      message: "Esperava ')' mas encontrei o fim do ficheiro.",
      line: 1,
      column: 7,
    });
    expect(errorsOf("f(1, 2")[0]?.hint).toContain("parêntese");
    expect(errorsOf("x = [1, 2")[0]).toMatchObject({ code: "expected_token" });
    expect(errorsOf("função g() {")[0]).toMatchObject({
      code: "expected_token",
      message: "Esperava '}' mas encontrei o fim do ficheiro.",
      line: 1,
      column: 13,
    });
    expect(errorsOf("função g() {")[0]?.hint).toContain("'}'");
  });

  it("reports a missing block", () => {
    expect(errorsOf("se a b")[0]).toMatchObject({ code: "expected_block", line: 1, column: 6 });
    expect(errorsOf("função f()")[0]).toMatchObject({ code: "expected_block" });
    expect(errorsOf("enquanto x\n{ }")[0]).toMatchObject({ code: "expected_block", line: 1 });
  });

  it("reports missing names and reserved words used as names", () => {
    expect(errorsOf("variável = 1")[0]).toMatchObject({
      code: "expected_name",
      message: "Esperava o nome da variável mas encontrei '='.",
      column: 10,
    });
    expect(errorsOf("constante 5 = 1")[0]).toMatchObject({ code: "expected_name" });
    expect(errorsOf("para 1 em x { }")[0]).toMatchObject({ code: "expected_name" });
    expect(errorsOf("a.1")[0]).toMatchObject({ code: "expected_name" });
    expect(errorsOf('importar { 1 } de "m"')[0]).toMatchObject({ code: "expected_name" });
    expect(errorsOf('importar "m" como 1')[0]).toMatchObject({ code: "expected_name" });
    expect(errorsOf("função f(1) { }")[0]).toMatchObject({ code: "expected_name" });
    expect(errorsOf("variável se = 1")).toHaveLength(1);
    expect(errorsOf("variável se = 1")[0]).toMatchObject({
      code: "keyword_as_identifier",
      column: 10,
      length: 2,
    });
  });

  it("explains that a declaration (here, an exported one) needs a name", () => {
    const [error] = errorsOf("exportar função (a) { }");
    expect(error).toMatchObject({ code: "expected_name" });
    expect(error?.hint).toContain("precisa de nome");
  });

  it("rejects invalid assignment targets and underlines the whole target", () => {
    expect(errorsOf("1 = 2")[0]).toMatchObject({
      code: "invalid_assignment_target",
      line: 1,
      column: 1,
      length: 1,
    });
    expect(errorsOf("f() = 3")[0]).toMatchObject({ code: "invalid_assignment_target", length: 3 });
    expect(errorsOf("a + b = c")[0]).toMatchObject({
      code: "invalid_assignment_target",
      column: 1,
      length: 5,
    });
    expect(errorsOf("-a = 1")[0]).toMatchObject({ code: "invalid_assignment_target" });
  });

  it("requires mandatory parameters to precede optional ones, reporting each offender", () => {
    const errors = errorsOf("função f(a = 1, b, c) { }");
    expect(errors.map((e) => e.code)).toEqual([
      "required_after_optional",
      "required_after_optional",
    ]);
    expect(errors[0]).toMatchObject({ column: 17, length: 1 });
    expect(errors[1]).toMatchObject({ column: 20 });
    expect(errors[0]?.message).toContain("'b'");
  });

  it("requires an initializer for constants", () => {
    expect(errorsOf("constante k")[0]).toMatchObject({
      code: "const_requires_initializer",
      message: "A constante 'k' precisa de um valor inicial.",
      column: 11,
    });
    expect(errorsOf("constante k\nvariável x = 1")).toHaveLength(1);
  });

  it("reports malformed interpolation", () => {
    expect(errorsOf('"{}"')[0]).toMatchObject({
      code: "empty_interpolation",
      line: 1,
      column: 2,
      length: 2,
    });
    expect(errorsOf('"{a b}"')[0]).toMatchObject({
      code: "unexpected_in_interpolation",
      line: 1,
      column: 5,
    });
    expect(errorsOf('"a{ + }b"')[0]).toMatchObject({ code: "expected_expression" });
  });

  it("restricts export", () => {
    expect(errorsOf("exportar x")[0]).toMatchObject({ code: "export_not_declaration", column: 10 });
    expect(errorsOf("{ exportar variável x }")[0]).toMatchObject({
      code: "export_not_top_level",
      column: 3,
      length: 8,
    });
    expect(errorsOf("função f() { exportar função g() { } }")[0]).toMatchObject({
      code: "export_not_top_level",
    });
    expect(errorsOf("exportar")[0]).toMatchObject({ code: "export_not_declaration" });
  });

  it("reports malformed imports", () => {
    expect(errorsOf("importar")[0]).toMatchObject({ code: "import_target" });
    expect(errorsOf("importar 5")[0]).toMatchObject({ code: "import_target", column: 10 });
    expect(errorsOf('importar "a{x}b"')[0]).toMatchObject({ code: "import_interpolated" });
    expect(errorsOf('importar { a } "m"')[0]).toMatchObject({
      code: "expected_token",
      message: "Esperava 'de' mas encontrei '\"m\"'.",
    });
    expect(errorsOf("importar { a } de m")[0]).toMatchObject({ code: "import_target" });
    expect(errorsOf('importar { a de "m"')[0]).toMatchObject({ code: "expected_token" });
  });

  it("reports malformed map literals", () => {
    expect(errorsOf("x = { a: 1 }")[0]).toMatchObject({
      code: "invalid_map_key",
      message: "As chaves de mapa têm de ser textos entre aspas, mas encontrei 'a'.",
      column: 7,
    });
    expect(errorsOf('x = { "a" 1 }')[0]).toMatchObject({
      code: "expected_token",
      message: "Esperava ':' mas encontrei '1'.",
    });
    expect(errorsOf('x = { "a": 1 "b": 2 }')[0]).toMatchObject({ code: "expected_token" });
    expect(errorsOf('x = { "a": ')[0]).toMatchObject({ code: "expected_expression" });
  });

  it("reports a bare map key once and keeps reading the map (D-81)", () => {
    const only = errorsOf('x = { nome: "Ana" }');
    expect(only).toHaveLength(1);
    expect(only[0]).toMatchObject({
      code: "invalid_map_key",
      message: "As chaves de mapa têm de ser textos entre aspas, mas encontrei 'nome'.",
      line: 1,
      column: 7,
      length: 4,
    });
    expect(errorsOf('x = { a: 1, b: 2, "c": 3, 4: 5 }').map((e) => e.column)).toEqual([7, 13, 27]);
    // A keyword or a number written as a key is the same mistake.
    expect(errorsOf("x = { se: 1, senão: 2 }").map((e) => e.code)).toEqual([
      "invalid_map_key",
      "invalid_map_key",
    ]);
    // The recovery does not hide what comes after the map.
    expect(errorsOf("x = { a: 1 }\nmostrar(y").map((e) => e.code)).toEqual([
      "invalid_map_key",
      "expected_token",
    ]);
    // Without a ':' after the name it is not a forgotten pair of quotes: the first error is the
    // same and the recovery is still the per-statement one (which may add a follow-up error).
    expect(errorsOf("x = { a }")[0]).toMatchObject({ code: "invalid_map_key", column: 7 });
  });

  it("recovers a bare key as if it were quoted, so the map keeps its other entries", () => {
    const parsed = parse('x = { nome: "Ana", "idade": 3 }');
    expect(parsed.errors).toHaveLength(1);
    expect(printProgram(parsed.program)).toContain('"nome"');
    expect(printProgram(parsed.program)).toContain('"idade"');
  });

  it("reports a stray senão", () => {
    expect(errorsOf("senão { }")).toHaveLength(1);
    expect(errorsOf("senão { }")[0]).toMatchObject({ code: "unexpected_else", length: 5 });
    expect(errorsOf("se a { }\nx = 1\nsenão { }")[0]).toMatchObject({
      code: "unexpected_else",
      line: 3,
    });
  });

  it("requires a separator between statements on the same line", () => {
    expect(errorsOf("x = 1 2")[0]).toMatchObject({
      code: "expected_statement_end",
      message: "Esperava o fim da instrução mas encontrei '2'.",
      column: 7,
    });
    expect(errorsOf("variável a = 1 variável b = 2")[0]).toMatchObject({
      code: "expected_statement_end",
      column: 16,
    });
    expect(errorsOf("x = 1)")[0]).toMatchObject({ code: "expected_statement_end", column: 6 });
  });

  it("does not continue a line that starts with '.' or an operator", () => {
    expect(errorsOf("a\n.b")[0]).toMatchObject({ code: "expected_expression", line: 2, column: 1 });
    expect(errorsOf("a\n* b")[0]).toMatchObject({ code: "expected_expression", line: 2 });
  });

  it("does not allow a map literal where a condition is expected", () => {
    expect(errorsOf('se { "a": 1 } { x }')).toHaveLength(1);
    expect(errorsOf('se { "a": 1 } { x }')[0]).toMatchObject({
      code: "expected_expression",
      message: "Esperava uma expressão depois de 'se'.",
      column: 4,
    });
    expect(errorsOf('enquanto { "a": 1 } { }')[0]).toMatchObject({ code: "expected_expression" });
    expect(errorsOf('para k em { "a": 1 } { }')[0]).toMatchObject({ code: "expected_expression" });
  });

  it("keeps the user's keyword spelling in messages", () => {
    expect(errorsOf("if { }")[0]?.message).toBe("Esperava uma expressão depois de 'if'.");
  });
});

describe("every parse error code is localised", () => {
  const CASES: readonly (readonly [string, string])[] = [
    ["variável x = ;", "expected_expression"],
    ["f(1", "expected_token"],
    ["se a b", "expected_block"],
    ["variável = 1", "expected_name"],
    ["variável se = 1", "keyword_as_identifier"],
    ["x = 1 2", "expected_statement_end"],
    ["1 = 2", "invalid_assignment_target"],
    ["função f(a = 1, b) { }", "required_after_optional"],
    ["constante k", "const_requires_initializer"],
    ['"{}"', "empty_interpolation"],
    ['"{a b}"', "unexpected_in_interpolation"],
    ["exportar x", "export_not_declaration"],
    ["{ exportar variável x }", "export_not_top_level"],
    ["importar 5", "import_target"],
    ['importar "a{x}b"', "import_interpolated"],
    ["x = { a: 1 }", "invalid_map_key"],
    ["senão { }", "unexpected_else"],
  ];

  it.each(CASES)("%s -> %s", (source, code) => {
    const pt = errorsOf(source, { lang: "pt" })[0];
    const en = errorsOf(source, { lang: "en" })[0];
    expect(pt?.code).toBe(code);
    expect(en?.code).toBe(code);
    expect(pt?.message.length).toBeGreaterThan(0);
    expect(en?.message.length).toBeGreaterThan(0);
    expect(pt?.message).not.toBe(en?.message);
    expect(pt?.message).not.toContain("ParseAbort");
    expect(pt?.stack?.includes("ParseAbort")).toBe(false);
  });

  it("produces English messages with lang: 'en'", () => {
    expect(errorsOf("variável x = ;", { lang: "en" })[0]?.message).toBe(
      "Expected an expression after '='.",
    );
    expect(errorsOf("função g() {", { lang: "en" })[0]?.message).toBe(
      "Expected '}' but found the end of the file.",
    );
  });
});

describe("error recovery", () => {
  it("reports several errors from one run and keeps the valid statements", () => {
    const result = parse(
      "variável a = 1\nvariável b = ;\nconstante k\nvariável c = 3\nx = 1 2\nvariável d = 4",
    );
    expect(result.errors.map((e) => [e.code, e.line])).toEqual([
      ["expected_expression", 2],
      ["const_requires_initializer", 3],
      ["expected_statement_end", 5],
    ]);
    expect(result.program.body.map((s) => s.kind)).toEqual([
      "VarDeclaration",
      "VarDeclaration",
      "VarDeclaration",
    ]);
  });

  it("recovers inside a block without losing the surrounding function", () => {
    const result = parse("função f() {\n  variável = 1\n  retornar 2\n}\nvariável z = ;");
    expect(result.errors.map((e) => [e.code, e.line])).toEqual([
      ["expected_name", 2],
      ["expected_expression", 5],
    ]);
    const [fn] = result.program.body;
    expect(fn?.kind).toBe("FunctionDeclaration");
    expect(fn).toMatchObject({ body: { body: [{ kind: "Return" }] } });
  });

  it("recovers at a statement keyword when no separator follows the error", () => {
    const result = parse("variável a = (\nvariável b = 1");
    expect(result.errors).toHaveLength(1);
    expect(result.program.body.map((s) => s.kind)).toEqual(["VarDeclaration"]);
  });

  it("does not cascade after a stray closing brace", () => {
    const result = parse("}\nvariável a = 1\n}\nvariável b = 2");
    expect(result.errors).toHaveLength(2);
    expect(result.program.body.map((s) => s.kind)).toEqual(["VarDeclaration", "VarDeclaration"]);
  });

  it("skips the whole block of a broken statement instead of cascading", () => {
    const result = parse('se { "a": 1 } { x }\nvariável ok = 1');
    expect(result.errors).toHaveLength(1);
    expect(result.program.body.map((s) => s.kind)).toEqual(["VarDeclaration"]);
  });

  it("reports an unclosed block once, not once per enclosing block", () => {
    const result = parse("função a() {\n se x {\n  enquanto y {\n   z");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ code: "expected_token" });
  });

  it("recovers after a broken interpolation", () => {
    const result = parse('variável s = "{ + }"\nvariável t = 1');
    expect(result.errors).toHaveLength(1);
    expect(result.program.body.map((s) => s.kind)).toEqual(["VarDeclaration"]);
  });

  it("keeps parsing after a recoverable parameter error", () => {
    const result = parse("função f(a = 1, b) { retornar b }\nvariável x = 1");
    expect(result.errors).toHaveLength(1);
    expect(result.program.body.map((s) => s.kind)).toEqual([
      "FunctionDeclaration",
      "VarDeclaration",
    ]);
  });
});

describe("interaction with the lexer", () => {
  it("returns only the lexer errors, with an empty program, when the lexer fails", () => {
    const result = parse('variável x = "abc\nvariável y = ;');
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.every((e) => e.kind === "LexError")).toBe(true);
    expect(result.program.body).toHaveLength(0);
  });

  it("passes file and lang through to lexer errors", () => {
    const [error] = parse("variável x = ?", { file: "a.vx", lang: "en" }).errors;
    expect(error).toMatchObject({ kind: "LexError", file: "a.vx" });
    expect(error?.message).toContain("Unexpected character");
  });

  it("parses an existing token array with parseTokens", () => {
    const { tokens } = tokenize("variável x = 1");
    const result = parseTokens(tokens);
    expect(result.errors).toHaveLength(0);
    expect(result.program.body).toHaveLength(1);
  });

  it("tolerates token arrays that are empty or lack the final EOF", () => {
    expect(parseTokens([]).program.body).toHaveLength(0);
    expect(parseTokens([]).errors).toHaveLength(0);
    const { tokens } = tokenize("variável x = 1\nvariável y");
    const truncated = parseTokens(tokens.slice(0, -1));
    expect(truncated.errors).toHaveLength(0);
    expect(truncated.program.body).toHaveLength(2);
    const cut = parseTokens(tokens.slice(0, 3));
    expect(cut.errors).toHaveLength(1);
  });
});

describe("robustness", () => {
  const PIECES = [
    "variável",
    "constante",
    "função",
    "retornar",
    "se",
    "senão",
    "enquanto",
    "para",
    "em",
    "parar",
    "continuar",
    "importar",
    "exportar",
    "de",
    "como",
    "e",
    "ou",
    "não",
    "x",
    "y",
    "1",
    "2.5",
    '"s"',
    '"a{x}b"',
    '"{"',
    "verdadeiro",
    "nulo",
    "(",
    ")",
    "[",
    "]",
    "{",
    "}",
    ",",
    ";",
    ":",
    ".",
    "=",
    "==",
    "!=",
    "<",
    ">=",
    "+",
    "-",
    "*",
    "/",
    "%",
    "\n",
    "\n",
    "//c\n",
    "/*c*/",
    "!",
    "&&",
    '"abc',
  ];

  function lcg(seed: number): () => number {
    let state = seed;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  }

  it("never throws and always terminates, whatever the token soup", () => {
    const random = lcg(12345);
    for (let run = 0; run < 1500; run += 1) {
      const count = 1 + Math.floor(random() * 30);
      let source = "";
      for (let i = 0; i < count; i += 1) {
        source += `${PIECES[Math.floor(random() * PIECES.length)] ?? ""} `;
      }
      const result = parse(source);
      for (const error of result.errors) {
        expect(error).toBeInstanceOf(VortexError);
        expect(error.line).toBeGreaterThanOrEqual(1);
        expect(error.column).toBeGreaterThanOrEqual(1);
        expect(error.length).toBeGreaterThanOrEqual(1);
        expect(["LexError", "ParseError"]).toContain(error.kind);
      }
      expect(result.program.kind).toBe("Program");
    }
  });

  it("handles deeply nested but valid input", () => {
    const depth = 200;
    const nestedParens = `${"(".repeat(depth)}1${")".repeat(depth)}`;
    const nestedLists = `${"[".repeat(depth)}${"]".repeat(depth)}`;
    const source = `${nestedParens}\n${nestedLists}`;
    expect(parse(source).errors).toHaveLength(0);
  });
});
