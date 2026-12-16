import { describe, expect, it } from "vitest";
import { DEFAULT_LANG, VortexError, isLang } from "../src/index.js";

describe("VortexError", () => {
  it("carries position data and is a real Error", () => {
    const error = new VortexError({
      kind: "ParseError",
      code: "demo",
      message: "boom",
      line: 3,
      column: 14,
      length: 1,
      file: "exemplo.vx",
      hint: "try again",
    });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("VortexError");
    expect(error.message).toBe("boom");
    expect(error).toMatchObject({
      kind: "ParseError",
      code: "demo",
      line: 3,
      column: 14,
      length: 1,
      file: "exemplo.vx",
      hint: "try again",
    });
  });

  it("leaves hint undefined when none is given", () => {
    const error = new VortexError({
      kind: "RuntimeError",
      code: "demo",
      message: "boom",
      line: 1,
      column: 1,
      length: 1,
      file: "f.vx",
    });
    expect(error.hint).toBeUndefined();
    expect("hint" in error).toBe(false);
  });
});

describe("lang module", () => {
  it("is re-exported by the package entry point", () => {
    expect(DEFAULT_LANG).toBe("pt");
    expect(isLang("en")).toBe(true);
    expect(isLang("xx")).toBe(false);
  });
});
