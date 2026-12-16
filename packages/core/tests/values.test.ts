import { describe, expect, it } from "vitest";
import {
  isTruthy,
  nativeDisplayName,
  nativeValue,
  quoteText,
  stringify,
  typeOf,
  valuesEqual,
  type ListValue,
  type MapValue,
  type NativeFunction,
  type Value,
} from "../src/index.js";

const list = (...items: Value[]): ListValue => ({ kind: "list", items });
const map = (entries: [string, Value][]): MapValue => ({ kind: "map", entries: new Map(entries) });

const fn: NativeFunction = {
  name: "mostrar",
  alias: "print",
  minArity: 0,
  maxArity: Number.POSITIVE_INFINITY,
  call: () => null,
};

describe("typeOf", () => {
  it.each([
    [1, "number"],
    ["a", "text"],
    [true, "boolean"],
    [null, "null"],
  ] as const)("%s is %s", (value, type) => {
    expect(typeOf(value)).toBe(type);
  });

  it("recognises lists, maps and functions", () => {
    expect(typeOf(list())).toBe("list");
    expect(typeOf(map([]))).toBe("map");
    expect(typeOf(nativeValue(fn))).toBe("function");
  });
});

describe("isTruthy (docs/spec.md §4.1)", () => {
  it("only false and null are falsy", () => {
    expect(isTruthy(false)).toBe(false);
    expect(isTruthy(null)).toBe(false);
  });

  it.each([0, "", true, 1, "a"] as const)("%s is truthy", (value) => {
    expect(isTruthy(value)).toBe(true);
  });

  it("treats empty collections as truthy", () => {
    expect(isTruthy(list())).toBe(true);
    expect(isTruthy(map([]))).toBe(true);
  });
});

describe("valuesEqual (docs/spec.md §4.3)", () => {
  it("compares primitives by value and never across types", () => {
    expect(valuesEqual(1, 1)).toBe(true);
    expect(valuesEqual("a", "a")).toBe(true);
    expect(valuesEqual(null, null)).toBe(true);
    expect(valuesEqual(1, "1")).toBe(false);
    expect(valuesEqual(0, false)).toBe(false);
    expect(valuesEqual(null, false)).toBe(false);
  });

  it("compares lists, maps and functions by identity", () => {
    const a = list(1);
    expect(valuesEqual(a, a)).toBe(true);
    expect(valuesEqual(a, list(1))).toBe(false);
    const m = map([]);
    expect(valuesEqual(m, m)).toBe(true);
    expect(valuesEqual(m, map([]))).toBe(false);
    const f = nativeValue(fn);
    expect(valuesEqual(f, f)).toBe(true);
    expect(valuesEqual(f, nativeValue(fn))).toBe(false);
  });
});

describe("stringify (docs/spec.md §4.5)", () => {
  it("renders numbers like JavaScript, without -0", () => {
    expect(stringify(120, "pt")).toBe("120");
    expect(stringify(3.14, "pt")).toBe("3.14");
    expect(stringify(-0, "pt")).toBe("0");
    expect(stringify(-2.5, "en")).toBe("-2.5");
  });

  it("renders top-level texts as they are", () => {
    expect(stringify('a "b"\n', "pt")).toBe('a "b"\n');
  });

  it("renders booleans and null according to the language", () => {
    expect(stringify(true, "pt")).toBe("verdadeiro");
    expect(stringify(false, "pt")).toBe("falso");
    expect(stringify(null, "pt")).toBe("nulo");
    expect(stringify(true, "en")).toBe("true");
    expect(stringify(false, "en")).toBe("false");
    expect(stringify(null, "en")).toBe("null");
  });

  it("renders lists and maps, quoting nested texts", () => {
    expect(stringify(list(1, "a", true, null), "pt")).toBe('[1, "a", verdadeiro, nulo]');
    expect(stringify(list(), "pt")).toBe("[]");
    expect(
      stringify(
        map([
          ["k", 1],
          ["b", list("x")],
        ]),
        "en",
      ),
    ).toBe('{"k": 1, "b": ["x"]}');
    expect(stringify(map([]), "pt")).toBe("{}");
  });

  it("escapes quotes, backslashes, control characters and '{' inside nested texts", () => {
    expect(stringify(list('a"b\\c\n\t\r{d}'), "pt")).toBe('["a\\"b\\\\c\\n\\t\\r\\{d}"]');
    expect(quoteText("x")).toBe('"x"');
  });

  it("renders native functions", () => {
    expect(stringify(nativeValue(fn), "pt")).toBe("<função nativa mostrar>");
    expect(stringify(nativeValue(fn), "en")).toBe("<native function print>");
    expect(nativeDisplayName(fn, "pt")).toBe("mostrar");
    expect(nativeDisplayName(fn, "en")).toBe("print");
  });

  it("cuts cyclic structures instead of recursing forever", () => {
    const a = list(1);
    a.items.push(a);
    expect(stringify(a, "pt")).toBe("[1, [...]]");
    const m = map([]);
    m.entries.set("self", m);
    expect(stringify(m, "pt")).toBe('{"self": {...}}');
  });

  it("does not treat a repeated (non-cyclic) reference as a cycle", () => {
    const shared = list(1);
    expect(stringify(list(shared, shared), "pt")).toBe("[[1], [1]]");
  });
});
