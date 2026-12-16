import { describe, expect, it } from "vitest";
import { levenshtein, maxSuggestionDistance, suggest } from "../src/errors/suggest.js";

describe("levenshtein", () => {
  it.each([
    ["", "", 0],
    ["abc", "abc", 0],
    ["", "abc", 3],
    ["abc", "", 3],
    ["kitten", "sitting", 3],
    ["contador", "contadr", 1],
    ["função", "funcao", 2],
    ["ab", "ba", 2],
  ] as const)("distance(%s, %s) = %d", (a, b, expected) => {
    expect(levenshtein(a, b)).toBe(expected);
    expect(levenshtein(b, a)).toBe(expected);
  });
});

describe("maxSuggestionDistance", () => {
  it("grows with the name length and is capped at 3", () => {
    expect([1, 2, 3, 5, 6, 8, 9, 30].map(maxSuggestionDistance)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });
});

describe("suggest", () => {
  it("suggests the closest candidate", () => {
    expect(suggest("contadr", ["contador", "nome", "total"])).toBe("contador");
  });

  it("returns undefined when nothing is close enough", () => {
    expect(suggest("zzzzzz", ["contador", "nome"])).toBeUndefined();
    expect(suggest("x", ["y", "z"])).toBeUndefined();
  });

  it("never suggests the name itself", () => {
    expect(suggest("nome", ["nome"])).toBeUndefined();
  });

  it("suggests a candidate that differs only by letter case, even for short names", () => {
    expect(suggest("X", ["x"])).toBe("x");
    expect(suggest("Nome", ["nome", "nomes"])).toBe("nome");
  });

  it("prefers the smaller distance and breaks ties alphabetically", () => {
    expect(suggest("mostrr", ["mostrar", "mostrarr"])).toBe("mostrar");
    expect(suggest("abcd", ["abce", "abcf"])).toBe("abce");
    expect(suggest("abcd", ["abcf", "abce"])).toBe("abce");
  });

  it("accepts any iterable of candidates", () => {
    expect(suggest("lista", new Set(["listas"]))).toBe("listas");
  });

  it("normalises the name to NFC before comparing", () => {
    expect(suggest("funca\u0303o", ["função", "x"])).toBe("função");
    expect(suggest("fun\u00e7\u00e3o", ["funcao"])).toBe("funcao");
  });
});
