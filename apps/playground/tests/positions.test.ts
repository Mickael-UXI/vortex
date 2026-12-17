import { describe, expect, it } from "vitest";
import { cursorOf, errorSelection, lineCount, lineStarts, offsetOf } from "../src/lib/positions.js";

describe("lineStarts", () => {
  it("counts \\n, \\r\\n and \\r as one break each", () => {
    expect(lineStarts("a\nb\r\nc\rd")).toEqual([0, 2, 5, 7]);
  });

  it("has one line for empty text and a last empty line after a final break", () => {
    expect(lineStarts("")).toEqual([0]);
    expect(lineStarts("ab\n")).toEqual([0, 3]);
    expect(lineCount("ab\n")).toBe(2);
    expect(lineCount("")).toBe(1);
  });
});

describe("offsetOf", () => {
  it("maps 1-based line and column to an offset", () => {
    expect(offsetOf("ab\ncd", 1, 1)).toBe(0);
    expect(offsetOf("ab\ncd", 2, 2)).toBe(4);
    expect(offsetOf("ab\r\ncd", 2, 1)).toBe(4);
  });

  it("clamps columns to the line and lines to the text", () => {
    expect(offsetOf("ab\ncd", 1, 99)).toBe(2);
    expect(offsetOf("ab\ncd", 99, 1)).toBe(5);
    expect(offsetOf("ab\ncd", 0, 0)).toBe(0);
    expect(offsetOf("", 3, 3)).toBe(0);
  });
});

describe("errorSelection", () => {
  it("selects `length` code units from the error position", () => {
    expect(errorSelection("mostrar(contadro)", 1, 9, 8)).toEqual({ start: 8, end: 16 });
  });

  it("never leaves the line of the error", () => {
    expect(errorSelection("ab\ncd", 1, 2, 10)).toEqual({ start: 1, end: 2 });
    expect(errorSelection("ab\r\ncd", 1, 1, 10)).toEqual({ start: 0, end: 2 });
  });

  it("gives an empty selection at a position past the end", () => {
    expect(errorSelection("ab\n", 2, 1, 1)).toEqual({ start: 3, end: 3 });
    expect(errorSelection("ab", 5, 5, 3)).toEqual({ start: 2, end: 2 });
  });

  it("treats a length below 1 as 1", () => {
    expect(errorSelection("abc", 1, 1, 0)).toEqual({ start: 0, end: 1 });
  });

  it("counts UTF-16 units like the lexer (an emoji is 2 columns)", () => {
    const source = 'mostrar("😀", x)';
    expect(errorSelection(source, 1, 15, 1)).toEqual({ start: 14, end: 15 });
    expect(source.slice(14, 15)).toBe("x");
  });
});

describe("cursorOf", () => {
  it("is the inverse of offsetOf", () => {
    const source = "ab\ncd\r\nef\rgh";
    for (let offset = 0; offset <= source.length; offset++) {
      // An offset between the \r and the \n of a \r\n is not a position (a textarea value only
      // has \n), and offsetOf clamps it to the end of the line.
      if (source.charAt(offset - 1) === "\r" && source.charAt(offset) === "\n") {
        continue;
      }
      const { line, column } = cursorOf(source, offset);
      expect(offsetOf(source, line, column)).toBe(offset);
    }
  });

  it("clamps offsets outside the text", () => {
    expect(cursorOf("ab\ncd", -5)).toEqual({ line: 1, column: 1 });
    expect(cursorOf("ab\ncd", 99)).toEqual({ line: 2, column: 3 });
    expect(cursorOf("", 0)).toEqual({ line: 1, column: 1 });
  });
});
