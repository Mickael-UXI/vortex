import { describe, expect, it } from "vitest";
import { MAX_FILES, MAX_SHARE_CREATE_CHARS, MAX_SHARE_READ_CHARS } from "../src/lib/config.js";
import type { Project } from "../src/lib/project.js";
import { decodeShare, encodeShare, fromBase64Url, toBase64Url } from "../src/lib/share.js";

const project: Project = {
  files: [
    { name: "main.vx", text: 'importar "./util"\nmostrar("olá ✓ 😀")\n' },
    { name: "util.vx", text: "exportar constante x = 1" },
  ],
  active: 1,
  lang: "en",
};

/** A link built by hand from any JSON value. */
const link = (value: unknown): string => "#v1=" + toBase64Url(JSON.stringify(value));

const good = { l: "pt", a: 0, f: [["main.vx", "x"]] };

describe("base64url", () => {
  it("round-trips any text, emoji and long text included, without padding or +/", () => {
    for (const text of ["", "a", "ab", "abc", "ção ✓ 😀", "x".repeat(100_000), "\u0000\uffff"]) {
      const encoded = toBase64Url(text);
      expect(encoded).toMatch(/^[A-Za-z0-9_-]*$/);
      expect(fromBase64Url(encoded)).toBe(text);
    }
  });

  it("rejects characters outside the alphabet and invalid UTF-8", () => {
    expect(() => fromBase64Url("a+b")).toThrow();
    expect(() => fromBase64Url("a b")).toThrow();
    expect(() => fromBase64Url("_w")).toThrow(); // the single byte 0xFF is not UTF-8
  });
});

describe("encodeShare / decodeShare", () => {
  it("reopens exactly the same project", () => {
    const encoded = encodeShare(project);
    expect(encoded.ok).toBe(true);
    if (encoded.ok) {
      expect(encoded.hash.startsWith("v1=")).toBe(true);
      expect(decodeShare("#" + encoded.hash)).toEqual({ kind: "ok", project });
      expect(decodeShare(encoded.hash)).toEqual({ kind: "ok", project });
    }
  });

  it("refuses a program that would make a link longer than the limit", () => {
    const big: Project = {
      files: [{ name: "main.vx", text: "a".repeat(20_000) }],
      active: 0,
      lang: "pt",
    };
    const encoded = encodeShare(big);
    expect(encoded.ok).toBe(false);
    if (!encoded.ok) {
      expect(encoded.length).toBeGreaterThan(MAX_SHARE_CREATE_CHARS);
    }
  });

  it("accepts a program that fits", () => {
    const fits: Project = {
      files: [{ name: "main.vx", text: "a".repeat(9_000) }],
      active: 0,
      lang: "pt",
    };
    expect(encodeShare(fits).ok).toBe(true);
  });
});

describe("decodeShare never throws and reports why", () => {
  it("says there is no link for an empty fragment", () => {
    expect(decodeShare("")).toEqual({ kind: "none" });
    expect(decodeShare("#")).toEqual({ kind: "none" });
  });

  it("rejects an unknown version", () => {
    expect(decodeShare("#v2=abc")).toEqual({ kind: "invalid", reason: "version" });
    expect(decodeShare("#main")).toEqual({ kind: "invalid", reason: "version" });
  });

  it("rejects a link that is too large to read", () => {
    expect(decodeShare("#v1=" + "A".repeat(MAX_SHARE_READ_CHARS + 1))).toEqual({
      kind: "invalid",
      reason: "too_large",
    });
  });

  it("rejects corrupt data", () => {
    const corrupt = [
      "#v1=%%%",
      "#v1=@@",
      "#v1=" + toBase64Url("not json"),
      "#v1=" + toBase64Url("null"),
      "#v1=" + toBase64Url("42"),
      link([]),
      link({}),
      link({ ...good, l: "fr" }),
      link({ ...good, a: "0" }),
      link({ ...good, f: "x" }),
      link({ ...good, f: [["main.vx"]] }),
      link({ ...good, f: [["main.vx", 1]] }),
      link({ ...good, f: [] }),
      link({ ...good, a: 1 }),
      link({ ...good, a: -1 }),
      link({ ...good, a: 0.5 }),
      link({ ...good, f: [["../x.vx", ""]] }),
      link({ ...good, f: [["a/b.vx", ""]] }),
      link({ ...good, f: [["main.txt", ""]] }),
      link({
        ...good,
        f: [
          ["main.vx", ""],
          ["main.vx", ""],
        ],
      }),
      link({
        ...good,
        f: Array.from({ length: MAX_FILES + 1 }, (_unused, i) => [`f${i.toString()}.vx`, ""]),
      }),
    ];
    for (const hash of corrupt) {
      expect(decodeShare(hash)).toEqual({ kind: "invalid", reason: "corrupt" });
    }
  });

  it("accepts the maximum number of files", () => {
    const files = Array.from({ length: MAX_FILES }, (_unused, i) => [`f${i.toString()}.vx`, "x"]);
    expect(decodeShare(link({ ...good, f: files })).kind).toBe("ok");
  });
});
