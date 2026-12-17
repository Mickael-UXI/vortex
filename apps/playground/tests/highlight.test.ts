import { describe, expect, it } from "vitest";
import { highlight, type HighlightKind } from "../src/lib/highlight.js";

const rebuild = (source: string): string =>
  highlight(source)
    .map((segment) => segment.text)
    .join("");

const kinds = (source: string): [string, HighlightKind][] =>
  highlight(source)
    .map((segment): [string, HighlightKind] => [segment.text.trim(), segment.kind])
    .filter(([text]) => text !== "");

describe("highlight", () => {
  it("classifies keywords, literals, numbers, strings, operators and calls", () => {
    expect(kinds('variável x = verdadeiro + 1.5 + "a"')).toEqual([
      ["variável", "keyword"],
      ["x", "plain"],
      ["=", "operator"],
      ["verdadeiro", "literal"],
      ["+", "operator"],
      ["1.5", "number"],
      ["+", "operator"],
      ['"a"', "string"],
    ]);
    expect(kinds("mostrar(1)")).toEqual([
      ["mostrar", "function"],
      ["(", "punct"],
      ["1", "number"],
      [")", "punct"],
    ]);
  });

  it("knows English keywords and accent-free spellings", () => {
    expect(kinds("let a = null")).toEqual([
      ["let", "keyword"],
      ["a", "plain"],
      ["=", "operator"],
      ["null", "literal"],
    ]);
    expect(kinds("funcao f() {}")[0]).toEqual(["funcao", "keyword"]);
  });

  it("colours comments, including block comments and unterminated ones", () => {
    expect(kinds("x // nota\ny")).toEqual([
      ["x", "plain"],
      ["// nota", "comment"],
      ["y", "plain"],
    ]);
    expect(kinds("/* a\nb */ x")[0]).toEqual(["/* a\nb */", "comment"]);
    expect(kinds("x /* aberto")[1]).toEqual(["/* aberto", "comment"]);
  });

  it("highlights the expressions inside text interpolations", () => {
    expect(kinds('"olá {nome + 1}!"')).toEqual([
      ['"olá', "string"],
      ["{", "punct"],
      ["nome", "plain"],
      ["+", "operator"],
      ["1", "number"],
      ["}", "punct"],
      ['!"', "string"],
    ]);
  });

  it("merges neighbours of the same kind", () => {
    const segments = highlight("a  b");
    expect(segments).toEqual([{ text: "a  b", kind: "plain" }]);
  });

  it("returns nothing for an empty program", () => {
    expect(highlight("")).toEqual([]);
  });

  it("never loses or duplicates a character, even with lexical errors", () => {
    const samples = [
      "",
      '"sem fim',
      "x # y",
      "a && b",
      "/* aberto",
      '"a {b" c',
      '"{}"',
      "😀 = 1",
      "a\r\nb\rc\n",
      "\t\t",
      "1.2.3",
      '"\\u{41}"',
      'se x { mostrar("{x}") } senão { }',
    ];
    for (const sample of samples) {
      expect(rebuild(sample)).toBe(sample);
    }
  });

  it("holds the same invariant for random text", () => {
    const alphabet = [
      '"',
      "{",
      "}",
      "/",
      "*",
      "\n",
      "\r",
      " ",
      "a",
      "1",
      ".",
      "=",
      "(",
      ")",
      "é",
      "😀",
      "#",
    ];
    let seed = 12345;
    const next = (): number => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    for (let round = 0; round < 300; round++) {
      let text = "";
      const length = next() % 40;
      for (let index = 0; index < length; index++) {
        text += alphabet[next() % alphabet.length] ?? "";
      }
      expect(rebuild(text)).toBe(text);
    }
  });
});
