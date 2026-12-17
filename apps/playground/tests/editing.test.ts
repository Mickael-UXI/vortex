import { describe, expect, it } from "vitest";
import { enterEdit, indentEdit } from "../src/lib/editing.js";

describe("indentEdit", () => {
  it("Tab without a selection inserts one indent at the cursor", () => {
    expect(indentEdit("ab", 1, 1, false)).toEqual({
      value: "a  b",
      selectionStart: 3,
      selectionEnd: 3,
    });
  });

  it("Tab with a selection indents every touched line and keeps the selection", () => {
    const edit = indentEdit("a\nb\nc", 0, 3, false);
    expect(edit.value).toBe("  a\n  b\nc");
    expect([edit.selectionStart, edit.selectionEnd]).toEqual([2, 7]);
  });

  it("leaves a last line alone when the selection only reaches its start", () => {
    expect(indentEdit("a\nb\n", 0, 2, false).value).toBe("  a\nb\n");
  });

  it("Shift+Tab removes up to one indent from each line", () => {
    const edit = indentEdit("  a\n b\nc", 0, 8, true);
    expect(edit.value).toBe("a\nb\nc");
    expect(edit.selectionStart).toBe(0);
  });

  it("Shift+Tab on one line without a selection outdents that line", () => {
    const edit = indentEdit("x\n    y", 6, 6, true);
    expect(edit.value).toBe("x\n  y");
    expect([edit.selectionStart, edit.selectionEnd]).toEqual([4, 4]);
  });

  it("Shift+Tab on an unindented line changes nothing", () => {
    expect(indentEdit("abc", 1, 1, true)).toEqual({
      value: "abc",
      selectionStart: 1,
      selectionEnd: 1,
    });
  });

  it("Shift+Tab removes a tab character", () => {
    expect(indentEdit("\tx", 2, 2, true).value).toBe("x");
  });
});

describe("enterEdit", () => {
  it("keeps the indentation of the current line", () => {
    const edit = enterEdit("  abc", 5, 5);
    expect(edit.value).toBe("  abc\n  ");
    expect(edit.selectionStart).toBe(8);
  });

  it("adds a level after an opening brace", () => {
    expect(enterEdit("se x {", 6, 6).value).toBe("se x {\n  ");
    expect(enterEdit("  se x { ", 9, 9).value).toBe("  se x { \n    ");
  });

  it("opens a block between braces on its own line", () => {
    const edit = enterEdit("f() {}", 5, 5);
    expect(edit.value).toBe("f() {\n  \n}");
    expect(edit.selectionStart).toBe(8);
    expect(edit.selectionEnd).toBe(8);
  });

  it("replaces the selection", () => {
    expect(enterEdit("abcdef", 2, 4).value).toBe("ab\nef");
  });
});
