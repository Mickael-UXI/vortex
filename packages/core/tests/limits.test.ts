import { describe, expect, it } from "vitest";
import { createBufferOutput, DEFAULT_LIMITS, resolveLimits, utf8Length } from "../src/index.js";

describe("resolveLimits", () => {
  it("returns the defaults documented in docs/spec.md §9", () => {
    expect(resolveLimits()).toEqual({
      maxSteps: 5_000_000,
      maxCallDepth: 500,
      maxOutputBytes: 1_000_000,
      maxCollectionSize: 1_000_000,
    });
    expect(resolveLimits()).toEqual(DEFAULT_LIMITS);
  });

  it("merges overrides over the defaults", () => {
    expect(resolveLimits({ maxSteps: 10 })).toEqual({ ...DEFAULT_LIMITS, maxSteps: 10 });
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("rejects %s", (value) => {
    expect(() => resolveLimits({ maxSteps: value })).toThrow(RangeError);
  });
});

describe("utf8Length", () => {
  it.each([
    ["", 0],
    ["abc", 3],
    ["ã", 2],
    ["€", 3],
    ["😀", 4],
    ["a😀ã", 7],
    ["\ud800", 3],
    ["\ud800a", 4],
    ["\udc00", 3],
  ] as const)("%j takes %d bytes", (text, bytes) => {
    expect(utf8Length(text)).toBe(bytes);
  });
});

describe("createBufferOutput", () => {
  it("accumulates writes in order", () => {
    const output = createBufferOutput();
    expect(output.text()).toBe("");
    output.write("a");
    output.write("b\n");
    expect(output.text()).toBe("ab\n");
  });
});
