import { describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };
import { DEFAULT_LANG, FILE_EXTENSION, LANGUAGE_NAME, VERSION, isLang } from "../src/index.js";

describe("core metadata", () => {
  it("exposes the language name and file extension", () => {
    expect(LANGUAGE_NAME).toBe("Vortex");
    expect(FILE_EXTENSION).toBe(".vx");
  });

  it("keeps VERSION in sync with package.json", () => {
    expect(VERSION).toBe(pkg.version);
  });

  it("defaults messages to Portuguese", () => {
    expect(DEFAULT_LANG).toBe("pt");
  });
});

describe("isLang", () => {
  it.each(["pt", "en"])("accepts %s", (value) => {
    expect(isLang(value)).toBe(true);
  });

  it.each([["fr"], [""], [null], [undefined], [1], [{}], ["PT"]])("rejects %j", (value) => {
    expect(isLang(value)).toBe(false);
  });
});
