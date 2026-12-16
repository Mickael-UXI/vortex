import { describe, expect, it } from "vitest";
import { tokenize, type StringToken } from "../src/index.js";
import { lexOk, typesOf, typesWith } from "./helpers.js";

function firstString(source: string): StringToken {
  const token = lexOk(source)[0];
  if (token?.type !== "STRING") {
    throw new Error("expected a STRING token");
  }
  return token;
}

describe("identifiers", () => {
  it("accepts Unicode letters, underscores and non-leading digits", () => {
    for (const name of ["ação", "变量", "_x1", "__", "nome2", "Ünï", "\u{1D49C}b"]) {
      const [token] = lexOk(name);
      expect(token).toMatchObject({ type: "IDENTIFIER", lexeme: name });
    }
  });

  it("stores the NFC-normalised name while keeping the written lexeme", () => {
    const [token] = lexOk("ac\u0327\u00e3o"); // ç decomposed + ã precomposed
    expect(token?.type).toBe("IDENTIFIER");
    if (token?.type === "IDENTIFIER") {
      expect(token.name).toBe("a\u00e7\u00e3o");
      expect(token.lexeme).toBe("ac\u0327\u00e3o");
    }
  });

  it("does not start an identifier with a digit", () => {
    const result = tokenize("1a2");
    expect(result.errors.map((e) => e.code)).toEqual(["number_followed_by_letters"]);
    expect(result.tokens.map((t) => t.type)).toEqual(["EOF"]);
  });
});

describe("numbers", () => {
  it.each([
    ["0", 0],
    ["42", 42],
    ["3.14", 3.14],
    ["007", 7],
    ["0.5", 0.5],
    ["123456789012", 123456789012],
  ])("%s has value %s", (source, value) => {
    const [token] = lexOk(source);
    expect(token).toMatchObject({ type: "NUMBER", lexeme: source, value });
  });

  it("lexes `5.` as NUMBER then DOT and `.5` as DOT then NUMBER", () => {
    expect(typesOf("5.")).toEqual(["NUMBER", "DOT"]);
    expect(typesOf(".5")).toEqual(["DOT", "NUMBER"]);
  });

  it("lexes `3.14.15` as 3.14 DOT 15", () => {
    expect(typesOf("3.14.15")).toEqual(["NUMBER", "DOT", "NUMBER"]);
  });

  it("does not support exponents or digit separators", () => {
    for (const source of ["1e5", "1_000", "3abc", "0x10"]) {
      const result = tokenize(source);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]?.code).toBe("number_followed_by_letters");
      expect(result.tokens.map((t) => t.type)).toEqual(["EOF"]);
    }
  });

  it("reports numbers that do not fit in a finite double", () => {
    const result = tokenize("9".repeat(400));
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ code: "number_out_of_range", length: 400 });
  });
});

describe("operators and punctuation", () => {
  it("lexes every operator", () => {
    expect(typesOf("( ) { } [ ] , ; : . + - * / % = == != < <= > >=")).toEqual([
      "LEFT_PAREN",
      "RIGHT_PAREN",
      "LEFT_BRACE",
      "RIGHT_BRACE",
      "LEFT_BRACKET",
      "RIGHT_BRACKET",
      "COMMA",
      "SEMICOLON",
      "COLON",
      "DOT",
      "PLUS",
      "MINUS",
      "STAR",
      "SLASH",
      "PERCENT",
      "EQUAL",
      "EQUAL_EQUAL",
      "BANG_EQUAL",
      "LESS",
      "LESS_EQUAL",
      "GREATER",
      "GREATER_EQUAL",
    ]);
  });

  it("uses maximal munch for `===` and `<==`", () => {
    expect(typesOf("===")).toEqual(["EQUAL_EQUAL", "EQUAL"]);
    expect(typesOf("<==")).toEqual(["LESS_EQUAL", "EQUAL"]);
  });

  it("lexes operators without surrounding spaces", () => {
    expect(typesOf("a+b*c")).toEqual(["IDENTIFIER", "PLUS", "IDENTIFIER", "STAR", "IDENTIFIER"]);
  });
});

describe("strings", () => {
  it("decodes the supported escapes", () => {
    const token = firstString('"a\\nb\\tc\\rd\\"e\\\\f\\{g\\}h"');
    expect(token.parts).toHaveLength(1);
    expect(token.parts[0]).toMatchObject({ kind: "text", value: 'a\nb\tc\rd"e\\f{g}h' });
  });

  it("spans text parts over their raw source, including leading escapes", () => {
    const part = firstString('"\\nab{x}cd"').parts[0];
    expect(part).toMatchObject({ kind: "text", value: "\nab" });
    expect(part?.span).toMatchObject({ start: 1, end: 5, column: 2 });
  });

  it("gives the empty string no parts", () => {
    expect(firstString('""').parts).toEqual([]);
  });

  it("keeps the source text as lexeme", () => {
    expect(firstString('"a\\nb"').lexeme).toBe('"a\\nb"');
  });

  it("treats a lone `}` as a literal", () => {
    expect(firstString('"a}b"').parts[0]).toMatchObject({ kind: "text", value: "a}b" });
  });

  it("splits interpolations into text and expression parts", () => {
    const token = firstString('"Olá, {nome}! {1 + 2}"');
    expect(token.parts.map((part) => part.kind)).toEqual(["text", "expr", "text", "expr"]);
    const [, first, , second] = token.parts;
    if (first?.kind !== "expr" || second?.kind !== "expr") {
      throw new Error("expected expression parts");
    }
    expect(first.tokens.map((t) => t.type)).toEqual(["IDENTIFIER", "EOF"]);
    expect(second.tokens.map((t) => t.type)).toEqual(["NUMBER", "PLUS", "NUMBER", "EOF"]);
  });

  it("gives interpolation tokens exact positions in the original source", () => {
    const source = 'x = "ab{ nome }"';
    const token = lexOk(source)[2];
    if (token?.type !== "STRING") {
      throw new Error("expected string");
    }
    const part = token.parts[1];
    if (part?.kind !== "expr") {
      throw new Error("expected expr part");
    }
    expect(part.span).toMatchObject({ start: 7, end: 15, line: 1, column: 8 });
    expect(part.tokens[0]?.span).toMatchObject({ start: 9, line: 1, column: 10 });
    expect(part.tokens[1]?.span.start).toBe(14); // EOF sits on the closing brace
  });

  it("supports strings and map literals nested in an interpolation", () => {
    const token = firstString('"a {f("x")} b {{"k": 1}["k"]}"');
    const kinds = token.parts.map((part) => part.kind);
    expect(kinds).toEqual(["text", "expr", "text", "expr"]);
    const nested = token.parts[1];
    if (nested?.kind !== "expr") {
      throw new Error("expected expr part");
    }
    expect(nested.tokens.map((t) => t.type)).toEqual([
      "IDENTIFIER",
      "LEFT_PAREN",
      "STRING",
      "RIGHT_PAREN",
      "EOF",
    ]);
    const map = token.parts[3];
    if (map?.kind !== "expr") {
      throw new Error("expected expr part");
    }
    expect(map.tokens.map((t) => t.type)).toEqual([
      "LEFT_BRACE",
      "STRING",
      "COLON",
      "NUMBER",
      "RIGHT_BRACE",
      "LEFT_BRACKET",
      "STRING",
      "RIGHT_BRACKET",
      "EOF",
    ]);
  });

  it("supports interpolated strings nested in interpolations", () => {
    const token = firstString('"{"{x}"}"');
    const outer = token.parts[0];
    if (outer?.kind !== "expr") {
      throw new Error("expected expr part");
    }
    expect(outer.tokens.map((t) => t.type)).toEqual(["STRING", "EOF"]);
  });

  it("represents an empty interpolation as a single EOF token (the parser reports it)", () => {
    for (const source of ['"{}"', '"{   }"']) {
      const result = tokenize(source);
      expect(result.errors).toEqual([]);
      const token = result.tokens[0];
      if (token?.type !== "STRING") {
        throw new Error("expected string");
      }
      const part = token.parts[0];
      if (part?.kind !== "expr") {
        throw new Error("expected expr part");
      }
      expect(part.tokens.map((t) => t.type)).toEqual(["EOF"]);
    }
  });

  it("accepts non-ASCII text, including astral characters", () => {
    expect(firstString('"ação 😀"').parts[0]).toMatchObject({ value: "ação 😀" });
  });
});

describe("string errors", () => {
  it("reports an unterminated string at the opening quote and keeps lexing the next line", () => {
    const result = tokenize('x = "abc\ny = 1');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({
      kind: "LexError",
      code: "unterminated_string",
      line: 1,
      column: 5,
      length: 1,
    });
    expect(result.tokens.map((t) => t.type)).toEqual([
      "IDENTIFIER",
      "EQUAL",
      "IDENTIFIER",
      "EQUAL",
      "NUMBER",
      "EOF",
    ]);
  });

  it("reports an unterminated string at end of file", () => {
    const result = tokenize('"abc');
    expect(result.errors.map((e) => e.code)).toEqual(["unterminated_string"]);
  });

  it("reports an unterminated interpolation", () => {
    for (const source of ['"a {b', '"a {b\nc}"']) {
      expect(tokenize(source).errors.map((e) => e.code)).toContain("unterminated_string");
    }
  });

  it("reports a block comment with a line break inside an interpolation as unterminated", () => {
    expect(tokenize('"{ /* a\nb */ }"').errors.map((e) => e.code)).toContain("unterminated_string");
  });

  it("allows a block comment on one line inside an interpolation", () => {
    const token = firstString('"{ /* c */ x }"');
    const part = token.parts[0];
    if (part?.kind !== "expr") {
      throw new Error("expected expr part");
    }
    expect(part.tokens.map((t) => t.type)).toEqual(["IDENTIFIER", "EOF"]);
  });

  it("reports an invalid escape with its exact span and still produces no STRING token", () => {
    const result = tokenize('"a\\qb"');
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ code: "invalid_escape", column: 3, length: 2 });
    expect(result.errors[0]?.message).toContain("\\q");
    expect(result.tokens.map((t) => t.type)).toEqual(["EOF"]);
  });

  it("reports an invalid escape of an astral character with the right length", () => {
    const result = tokenize('"\\😀"');
    expect(result.errors[0]).toMatchObject({ code: "invalid_escape", length: 3 });
  });

  it("reports a backslash at the end of the line or file as unterminated", () => {
    expect(tokenize('"abc\\').errors.map((e) => e.code)).toEqual(["unterminated_string"]);
    expect(tokenize('"abc\\\nx').errors.map((e) => e.code)).toEqual(["unterminated_string"]);
    expect(tokenize('"abc\\\r\nx').errors.map((e) => e.code)).toEqual(["unterminated_string"]);
  });

  it("reports several errors in one run", () => {
    const result = tokenize('"\\q" @ "\\z"');
    expect(result.errors.map((e) => e.code)).toEqual([
      "invalid_escape",
      "unexpected_character",
      "invalid_escape",
    ]);
  });
});

describe("comments", () => {
  it("ignores line comments, including at end of file without newline", () => {
    expect(typesWith("a // note\nb // end")).toEqual(["IDENTIFIER", "NEWLINE", "IDENTIFIER"]);
  });

  it("ignores block comments", () => {
    expect(typesOf("a /* x */ b")).toEqual(["IDENTIFIER", "IDENTIFIER"]);
  });

  it("does not nest block comments", () => {
    expect(typesWith("/* a /* b */ c */")).toEqual(["IDENTIFIER", "STAR", "SLASH"]);
  });

  it("treats a block comment with a line break as a line break", () => {
    expect(typesWith("a /* x\ny */ b")).toEqual(["IDENTIFIER", "NEWLINE", "IDENTIFIER"]);
  });

  it("does not treat `//` inside a string as a comment", () => {
    expect(firstString('"http://x"').parts[0]).toMatchObject({ value: "http://x" });
  });

  it("reports an unterminated block comment at its opening", () => {
    const result = tokenize("a\n  /* never closed");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({
      code: "unterminated_block_comment",
      line: 2,
      column: 3,
      length: 2,
    });
  });

  it("lexes a lone slash as division", () => {
    expect(typesOf("a / b")).toEqual(["IDENTIFIER", "SLASH", "IDENTIFIER"]);
  });
});

describe("statement terminators (spec §2.8)", () => {
  it("emits NEWLINE after tokens that can end a statement", () => {
    for (const ender of ["x", "1", '"s"', "verdadeiro", "falso", "nulo", ")", "]", "}"]) {
      expect(typesWith(`${ender}\n`).at(-1)).toBe("NEWLINE");
    }
    for (const word of ["retornar", "parar", "continuar"]) {
      expect(typesWith(`${word}\n`)).toEqual([expect.any(String), "NEWLINE"]);
    }
  });

  it("does not emit NEWLINE after operators, commas, openers or semicolons", () => {
    for (const before of ["+", ",", "(", "[", "{", "=", ";", ":", "e", "se"]) {
      expect(typesWith(`${before}\n`)).not.toContain("NEWLINE");
    }
  });

  it("ignores line breaks inside parentheses and brackets", () => {
    expect(typesWith("f(\n a,\n b\n)")).toEqual([
      "IDENTIFIER",
      "LEFT_PAREN",
      "IDENTIFIER",
      "COMMA",
      "IDENTIFIER",
      "RIGHT_PAREN",
    ]);
    expect(typesWith("[\n1,\n2\n]\n")).toEqual([
      "LEFT_BRACKET",
      "NUMBER",
      "COMMA",
      "NUMBER",
      "RIGHT_BRACKET",
      "NEWLINE",
    ]);
  });

  it("resumes emitting NEWLINE after the parentheses close", () => {
    expect(typesWith("f(a)\nb")).toEqual([
      "IDENTIFIER",
      "LEFT_PAREN",
      "IDENTIFIER",
      "RIGHT_PAREN",
      "NEWLINE",
      "IDENTIFIER",
    ]);
  });

  it("survives unbalanced closers without going negative", () => {
    expect(typesWith(")\na")).toEqual(["RIGHT_PAREN", "NEWLINE", "IDENTIFIER"]);
    expect(typesWith("}\na")).toEqual(["RIGHT_BRACE", "NEWLINE", "IDENTIFIER"]);
  });

  it("collapses blank lines and never starts with NEWLINE", () => {
    expect(typesWith("\n\n a \n\n\n b \n\n")).toEqual([
      "IDENTIFIER",
      "NEWLINE",
      "IDENTIFIER",
      "NEWLINE",
    ]);
  });

  it("does not emit NEWLINE at end of file without a final line break", () => {
    expect(typesWith("a")).toEqual(["IDENTIFIER"]);
  });

  it("handles LF, CRLF and CR identically", () => {
    for (const eol of ["\n", "\r\n", "\r"]) {
      expect(typesWith(`a${eol}b`)).toEqual(["IDENTIFIER", "NEWLINE", "IDENTIFIER"]);
    }
  });

  it("gives NEWLINE the text of the line break", () => {
    const newline = lexOk("a\r\nb").find((t) => t.type === "NEWLINE");
    expect(newline?.lexeme).toBe("\r\n");
  });
});

describe("positions", () => {
  it("reports 1-based line and column with exact offsets", () => {
    const tokens = lexOk("a = 1\n  bb");
    const spans = tokens.filter((t) => t.type !== "NEWLINE").map((t) => t.span);
    expect(spans[0]).toEqual({ start: 0, end: 1, line: 1, column: 1 });
    expect(spans[2]).toEqual({ start: 4, end: 5, line: 1, column: 5 });
    expect(spans[3]).toEqual({ start: 8, end: 10, line: 2, column: 3 });
  });

  it("counts lines correctly for CRLF and CR sources", () => {
    for (const eol of ["\r\n", "\r"]) {
      const tokens = lexOk(`a${eol}b${eol}c`);
      const lines = tokens.filter((t) => t.type === "IDENTIFIER").map((t) => t.span.line);
      expect(lines).toEqual([1, 2, 3]);
    }
  });

  it("counts columns in UTF-16 code units (an astral character counts 2)", () => {
    const [string, name] = lexOk('"😀" x');
    expect(string?.span.column).toBe(1);
    expect(name?.span.column).toBe(6);
  });

  it("places the EOF token at the end of the source", () => {
    const tokens = lexOk("ab\ncd");
    expect(tokens.at(-1)).toMatchObject({
      type: "EOF",
      lexeme: "",
      span: { start: 5, end: 5, line: 2, column: 3 },
    });
  });

  it("returns only an EOF token for empty or blank input", () => {
    for (const source of ["", "   ", "\n\n", "// only a comment", "\uFEFF"]) {
      expect(lexOk(source).map((t) => t.type)).toEqual(["EOF"]);
    }
  });

  it("emits tokens in increasing, non-overlapping order", () => {
    const tokens = lexOk('importar { raiz } de "m"\nconstante s = "a{raiz(4)}b" // fim\n');
    let previousEnd = 0;
    for (const token of tokens) {
      expect(token.span.start).toBeGreaterThanOrEqual(previousEnd);
      expect(token.span.end).toBeGreaterThanOrEqual(token.span.start);
      previousEnd = token.span.end;
    }
  });
});

describe("character errors", () => {
  it("reports an unexpected character and keeps lexing", () => {
    const result = tokenize("a @ b");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({
      kind: "LexError",
      code: "unexpected_character",
      line: 1,
      column: 3,
      length: 1,
      file: "<input>",
    });
    expect(result.errors[0]?.message).toBe("Caractere inesperado '@'.");
    expect(result.tokens.map((t) => t.type)).toEqual(["IDENTIFIER", "IDENTIFIER", "EOF"]);
  });

  it("underlines astral characters with length 2", () => {
    expect(tokenize("😀").errors[0]).toMatchObject({ code: "unexpected_character", length: 2 });
  });

  it("shows invisible characters as code points", () => {
    expect(tokenize("\u0007").errors[0]?.message).toContain("U+0007");
    expect(tokenize("\u200b").errors[0]?.message).toContain("U+200B");
  });

  it("reports a lone surrogate without crashing", () => {
    const result = tokenize("\ud800");
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.length).toBe(1);
  });

  it("reports a combining mark that cannot start an identifier", () => {
    expect(tokenize("\u0301").errors.map((e) => e.code)).toEqual(["unexpected_character"]);
  });

  it("offers hints for common mistakes from other languages", () => {
    expect(tokenize("'a'").errors[0]?.hint).toContain("aspas duplas");
    expect(tokenize("`a`").errors[0]?.hint).toContain("aspas duplas");
    expect(tokenize("# c").errors[0]?.hint).toContain("//");
    expect(tokenize("a & b").errors[0]?.hint).toContain("'e'");
    expect(tokenize("a | b").errors[0]?.hint).toContain("'ou'");
  });

  it("gives no hint for other characters", () => {
    expect(tokenize("@").errors[0]?.hint).toBeUndefined();
  });

  it("explains `!`, `&&` and `||`", () => {
    const bang = tokenize("!a").errors[0];
    expect(bang).toMatchObject({ code: "bang_operator", length: 1 });
    expect(bang?.hint).toContain("não");
    const and = tokenize("a && b").errors[0];
    expect(and).toMatchObject({ code: "logical_symbol", length: 2 });
    expect(and?.hint).toContain("'e'");
    const or = tokenize("a || b").errors[0];
    expect(or).toMatchObject({ code: "logical_symbol", length: 2 });
    expect(or?.hint).toContain("'ou'");
  });

  it("still lexes `!=` normally", () => {
    expect(typesOf("a != b")).toEqual(["IDENTIFIER", "BANG_EQUAL", "IDENTIFIER"]);
  });
});

describe("options", () => {
  it("records the file name in errors", () => {
    const result = tokenize("@", { file: "exemplo.vx" });
    expect(result.errors[0]?.file).toBe("exemplo.vx");
  });

  it("localises messages and hints in English", () => {
    const cases: [string, string][] = [
      ["@", "Unexpected character '@'."],
      ['"abc', "Unterminated string."],
      ['"\\q"', "Invalid escape sequence '\\q'."],
      ["/*", "Unterminated block comment."],
      ["1a", "Number followed by letters: '1a'."],
      ["9".repeat(400), "Number is too large."],
      ["!", "The symbol '!' on its own does not exist."],
      ["&&", "The operator '&&' does not exist."],
    ];
    for (const [source, message] of cases) {
      expect(tokenize(source, { lang: "en" }).errors[0]?.message).toBe(message);
    }
    expect(tokenize("a & b", { lang: "en" }).errors[0]?.hint).toContain("and");
    expect(tokenize("a || b", { lang: "en" }).errors[0]?.hint).toContain("'or'");
    expect(tokenize("'", { lang: "en" }).errors[0]?.hint).toContain("double quotes");
    expect(tokenize("#", { lang: "en" }).errors[0]?.hint).toContain("Comments");
    expect(tokenize("|", { lang: "en" }).errors[0]?.hint).toContain("or");
  });

  it("defaults to Portuguese messages", () => {
    expect(tokenize('"abc').errors[0]?.message).toBe("Texto não terminado.");
  });
});

describe("robustness", () => {
  it("never throws and always ends with exactly one top-level EOF", () => {
    const samples = [
      "",
      '"',
      "{",
      "}",
      '"{',
      '"{"',
      "/*",
      "/",
      "\\",
      "\ud83d",
      "a\u0000b",
      "((((",
      "))))",
      '"{{{{',
      '"{"{"{"',
      "1.",
      "1..2",
      "..",
      "@@@",
      "\r",
      "\r\r\n\n",
    ];
    for (const sample of samples) {
      const { tokens } = tokenize(sample);
      expect(tokens.filter((t) => t.type === "EOF")).toHaveLength(1);
      expect(tokens.at(-1)?.type).toBe("EOF");
    }
  });

  it("lexes pseudo-random printable input without throwing", () => {
    const alphabet = [
      '"',
      "{",
      "}",
      "(",
      ")",
      "\\",
      "/",
      "*",
      "a",
      "1",
      ".",
      " ",
      "\n",
      "é",
      "=",
      "!",
    ];
    let seed = 12345;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let run = 0; run < 300; run += 1) {
      let source = "";
      const length = next() % 40;
      for (let i = 0; i < length; i += 1) {
        source += alphabet[next() % alphabet.length] ?? "";
      }
      const { tokens } = tokenize(source);
      expect(tokens.at(-1)?.type).toBe("EOF");
    }
  });
});
