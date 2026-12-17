import { describe, expect, it } from "vitest";
import { MAX_FILES, MAX_TOTAL_CHARS } from "../src/lib/config.js";
import {
  checkNewName,
  emptyProject,
  fitsAfterEdit,
  isValidName,
  isValidProject,
  projectReducer,
  toFileRecord,
  totalChars,
  type Project,
} from "../src/lib/project.js";

const two: Project = {
  files: [
    { name: "main.vx", text: "a" },
    { name: "util.vx", text: "bb" },
  ],
  active: 0,
  lang: "pt",
};

describe("checkNewName", () => {
  it("adds .vx when it is missing", () => {
    expect(checkNewName(["main.vx"], "util")).toEqual({ ok: true, name: "util.vx" });
    expect(checkNewName(["main.vx"], "  util.vx ")).toEqual({ ok: true, name: "util.vx" });
  });

  it("rejects empty, invalid, duplicate names and a full project", () => {
    expect(checkNewName([], "")).toEqual({ ok: false, reason: "empty" });
    expect(checkNewName([], " .vx ")).toEqual({ ok: false, reason: "empty" });
    expect(checkNewName([], "a/b")).toEqual({ ok: false, reason: "invalid" });
    expect(checkNewName([], "..x")).toEqual({ ok: false, reason: "invalid" });
    expect(checkNewName([], "a b")).toEqual({ ok: false, reason: "invalid" });
    expect(checkNewName(["a.vx"], "a")).toEqual({ ok: false, reason: "duplicate" });
    const full = Array.from({ length: MAX_FILES }, (_unused, i) => `f${i.toString()}.vx`);
    expect(checkNewName(full, "novo")).toEqual({ ok: false, reason: "full" });
  });
});

describe("isValidName / isValidProject", () => {
  it("only accepts flat .vx names", () => {
    expect(isValidName("main.vx")).toBe(true);
    expect(isValidName("a-b_c.1.vx")).toBe(true);
    expect(isValidName("main")).toBe(false);
    expect(isValidName(".vx")).toBe(false);
    expect(isValidName("a/b.vx")).toBe(false);
  });

  it("checks files, active index and total size", () => {
    expect(isValidProject(two)).toBe(true);
    expect(isValidProject({ ...two, active: 2 })).toBe(false);
    expect(isValidProject({ ...two, files: [] })).toBe(false);
    expect(
      isValidProject({ ...two, files: [{ name: "x.vx", text: "a".repeat(MAX_TOTAL_CHARS + 1) }] }),
    ).toBe(false);
  });
});

describe("helpers", () => {
  it("builds the file record and the empty project", () => {
    expect(toFileRecord(two.files)).toEqual({ "main.vx": "a", "util.vx": "bb" });
    expect(emptyProject()).toEqual({
      files: [{ name: "main.vx", text: "" }],
      active: 0,
      lang: "pt",
    });
    expect(emptyProject("en").lang).toBe("en");
    expect(totalChars(two.files)).toBe(3);
  });

  it("knows whether an edit fits", () => {
    expect(fitsAfterEdit(two, 0, "a".repeat(MAX_TOTAL_CHARS - 2))).toBe(true);
    expect(fitsAfterEdit(two, 0, "a".repeat(MAX_TOTAL_CHARS))).toBe(false);
    expect(fitsAfterEdit(two, 5, "x")).toBe(false);
  });
});

describe("projectReducer", () => {
  it("edits the text of one file", () => {
    const next = projectReducer(two, { type: "edit", index: 1, text: "novo" });
    expect(next.files[1]?.text).toBe("novo");
    expect(next.files[0]).toBe(two.files[0]);
  });

  it("ignores an edit that exceeds the limit", () => {
    expect(projectReducer(two, { type: "edit", index: 0, text: "x".repeat(MAX_TOTAL_CHARS) })).toBe(
      two,
    );
  });

  it("selects a valid file only", () => {
    expect(projectReducer(two, { type: "select", index: 1 }).active).toBe(1);
    expect(projectReducer(two, { type: "select", index: 2 })).toBe(two);
    expect(projectReducer(two, { type: "select", index: -1 })).toBe(two);
  });

  it("adds a file and selects it; ignores a bad name", () => {
    const next = projectReducer(two, { type: "add", name: "extra" });
    expect(next.files.map((f) => f.name)).toEqual(["main.vx", "util.vx", "extra.vx"]);
    expect(next.active).toBe(2);
    expect(projectReducer(two, { type: "add", name: "util" })).toBe(two);
  });

  it("removes a file, keeps the active one and never removes the last", () => {
    const selected = { ...two, active: 1 };
    const removedFirst = projectReducer(selected, { type: "remove", index: 0 });
    expect(removedFirst.files.map((f) => f.name)).toEqual(["util.vx"]);
    expect(removedFirst.active).toBe(0);
    const removedActive = projectReducer(selected, { type: "remove", index: 1 });
    expect(removedActive.active).toBe(0);
    expect(projectReducer(removedFirst, { type: "remove", index: 0 })).toBe(removedFirst);
    expect(projectReducer(two, { type: "remove", index: 9 })).toBe(two);
  });

  it("changes the language, and only when it changes", () => {
    expect(projectReducer(two, { type: "setLang", lang: "en" }).lang).toBe("en");
    expect(projectReducer(two, { type: "setLang", lang: "pt" })).toBe(two);
  });

  it("loads a valid project and refuses an invalid one", () => {
    const other = emptyProject("en");
    expect(projectReducer(two, { type: "load", project: other })).toBe(other);
    expect(projectReducer(two, { type: "load", project: { ...other, active: 4 } })).toBe(two);
  });
});
