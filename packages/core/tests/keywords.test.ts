import { describe, expect, it } from "vitest";
import { KEYWORDS, KEYWORD_TABLE, tokenize, type KeywordType } from "../src/index.js";
import { lexOk, typesOf } from "./helpers.js";

const entries = Object.entries(KEYWORD_TABLE) as [KeywordType, readonly string[]][];
const cases = entries.flatMap(([type, spellings]) =>
  spellings.map((spelling): [string, KeywordType] => [spelling, type]),
);

describe("KEYWORDS table", () => {
  it("has no spelling assigned to two different token types", () => {
    const total = entries.reduce((sum, [, spellings]) => sum + spellings.length, 0);
    expect(KEYWORDS.size).toBe(total);
  });

  it("covers every canonical keyword type from the spec", () => {
    expect(entries.map(([type]) => type).sort()).toEqual(
      [
        "VAR",
        "CONST",
        "FUNCTION",
        "RETURN",
        "IF",
        "ELSE",
        "WHILE",
        "FOR",
        "IN",
        "BREAK",
        "CONTINUE",
        "AND",
        "OR",
        "NOT",
        "TRUE",
        "FALSE",
        "NULL",
        "IMPORT",
        "EXPORT",
        "FROM",
        "AS",
      ].sort(),
    );
  });
});

describe("keyword aliases", () => {
  it.each(cases)("%s lexes as %s", (spelling, type) => {
    const [token] = lexOk(spelling);
    expect(token?.type).toBe(type);
    expect(token?.lexeme).toBe(spelling);
  });

  it("accepts accented and unaccented spellings", () => {
    expect(typesOf("função funcao senão senao não nao variável variavel")).toEqual([
      "FUNCTION",
      "FUNCTION",
      "ELSE",
      "ELSE",
      "NOT",
      "NOT",
      "VAR",
      "VAR",
    ]);
  });

  it("recognises keywords written with combining accents (NFD)", () => {
    const decomposed = "func\u0327a\u0303o"; // função with ç and ã decomposed
    expect(decomposed).not.toBe("função");
    const [token] = lexOk(decomposed);
    expect(token?.type).toBe("FUNCTION");
  });

  it("allows mixing Portuguese and English in one file", () => {
    expect(typesOf("const x = verdadeiro e true ou false")).toEqual([
      "CONST",
      "IDENTIFIER",
      "EQUAL",
      "TRUE",
      "AND",
      "TRUE",
      "OR",
      "FALSE",
    ]);
  });

  it("lexes `senão se` as two tokens", () => {
    expect(typesOf("senão se")).toEqual(["ELSE", "IF"]);
  });
});

describe("words that are not keywords", () => {
  it.each(["mostrar", "print", "sé", "Se", "FUNÇÃO", "funcaoX", "variaveis", "matematica"])(
    "%s is an identifier",
    (word) => {
      expect(typesOf(word)).toEqual(["IDENTIFIER"]);
    },
  );

  it("never produces an identifier for a reserved word", () => {
    for (const [spelling] of cases) {
      expect(tokenize(spelling).tokens[0]?.type).not.toBe("IDENTIFIER");
    }
  });
});
