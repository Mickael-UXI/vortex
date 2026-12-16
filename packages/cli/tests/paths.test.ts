import { describe, expect, it } from "vitest";
import { joinPath, locateEntry, toPosix } from "../src/paths.js";

describe("toPosix", () => {
  it("turns Windows separators into slashes", () => {
    expect(toPosix("C:\\Users\\me\\a.vx")).toBe("C:/Users/me/a.vx");
    expect(toPosix("/a/b")).toBe("/a/b");
  });
});

describe("locateEntry", () => {
  it("uses the current directory as root for a file inside it", () => {
    expect(locateEntry("/work", "a.vx")).toEqual({ root: "/work", entry: "a.vx" });
    expect(locateEntry("/work", "./sub/a.vx")).toEqual({ root: "/work", entry: "sub/a.vx" });
    expect(locateEntry("/work", "/work/sub/../a.vx")).toEqual({ root: "/work", entry: "a.vx" });
  });

  it("uses the directory of the file as root when it is outside the current directory", () => {
    expect(locateEntry("/work", "../other/a.vx")).toEqual({ root: "/other", entry: "a.vx" });
    expect(locateEntry("/work", "/elsewhere/a.vx")).toEqual({ root: "/elsewhere", entry: "a.vx" });
    expect(locateEntry("/work", "/workshop/a.vx")).toEqual({ root: "/workshop", entry: "a.vx" });
    expect(locateEntry("/work/sub", "/work/a.vx")).toEqual({ root: "/work", entry: "a.vx" });
  });

  it("handles a file directly below the root of the file system", () => {
    expect(locateEntry("/work", "/a.vx")).toEqual({ root: "/", entry: "a.vx" });
    expect(locateEntry("/", "a.vx")).toEqual({ root: "/", entry: "a.vx" });
  });

  it("clamps `..` at the root", () => {
    expect(locateEntry("/work", "../../../a.vx")).toEqual({ root: "/", entry: "a.vx" });
  });

  it("handles Windows paths and drives", () => {
    expect(locateEntry("C:/Users/me", "a.vx")).toEqual({ root: "C:/Users/me", entry: "a.vx" });
    expect(locateEntry("C:\\Users\\me", "sub\\a.vx")).toEqual({
      root: "C:/Users/me",
      entry: "sub/a.vx",
    });
    expect(locateEntry("c:/Users/me", "C:\\Users\\me\\a.vx")).toEqual({
      root: "C:/Users/me",
      entry: "a.vx",
    });
    expect(locateEntry("C:/Users/me", "D:\\x\\a.vx")).toEqual({ root: "D:/x", entry: "a.vx" });
  });

  it("gives up when there is no file", () => {
    expect(locateEntry("/work", "")).toBeUndefined();
    expect(locateEntry("/work", "/")).toBeUndefined();
    expect(locateEntry("/work", "C:a.vx")).toBeUndefined();
    expect(locateEntry("work", "a.vx")).toBeUndefined();
  });
});

describe("joinPath", () => {
  it("joins a root and a canonical path", () => {
    expect(joinPath("/work", "sub/a.vx")).toBe("/work/sub/a.vx");
    expect(joinPath("/", "a.vx")).toBe("/a.vx");
    expect(joinPath("C:/", "a.vx")).toBe("C:/a.vx");
  });
});
