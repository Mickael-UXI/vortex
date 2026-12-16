import { describe, expect, it } from "vitest";
import { createFileResolver } from "../src/fs-resolver.js";

function readerOf(files: Readonly<Record<string, string>>): {
  read: (path: string) => Promise<string | null>;
  asked: string[];
} {
  const asked: string[] = [];
  return {
    asked,
    read(path: string): Promise<string | null> {
      asked.push(path);
      return Promise.resolve(files[path] ?? null);
    },
  };
}

describe("createFileResolver", () => {
  it("resolves relative to the importer, trying the file and then the .vx extension", async () => {
    const { read, asked } = readerOf({ "lib/util.vx": "x" });
    const resolver = createFileResolver(read);
    expect(await resolver.resolve("./util", "lib/main.vx")).toEqual({
      path: "lib/util.vx",
      source: "x",
    });
    expect(asked).toEqual(["lib/util", "lib/util.vx"]);
  });

  it("does not add the extension twice", async () => {
    const { read, asked } = readerOf({ "a.vx": "a" });
    const resolver = createFileResolver(read);
    expect(await resolver.resolve("./a.vx", "main.vx")).toEqual({ path: "a.vx", source: "a" });
    expect(asked).toEqual(["a.vx"]);
  });

  it("prefers the exact name over the one with the extension", async () => {
    const { read } = readerOf({ a: "plain", "a.vx": "ext" });
    expect(await createFileResolver(read).resolve("./a", "main.vx")).toEqual({
      path: "a",
      source: "plain",
    });
  });

  it("resolves `..` and absolute specifiers from the root", async () => {
    const { read } = readerOf({ "shared/k.vx": "k", "top.vx": "t" });
    const resolver = createFileResolver(read);
    expect(await resolver.resolve("../shared/k", "lib/main.vx")).toEqual({
      path: "shared/k.vx",
      source: "k",
    });
    expect(await resolver.resolve("/top", "lib/deep/main.vx")).toEqual({
      path: "top.vx",
      source: "t",
    });
  });

  it("resolves from the REPL pseudo-file, which has no directory", async () => {
    const { read } = readerOf({ "m.vx": "m" });
    expect(await createFileResolver(read).resolve("./m", "<repl>")).toEqual({
      path: "m.vx",
      source: "m",
    });
  });

  it("returns null for a missing module, for the root and for a path above the root", async () => {
    const { read, asked } = readerOf({});
    const resolver = createFileResolver(read);
    expect(await resolver.resolve("./nope", "main.vx")).toBeNull();
    expect(await resolver.resolve("/", "main.vx")).toBeNull();
    asked.length = 0;
    expect(await resolver.resolve("../../x", "main.vx")).toBeNull();
    expect(asked).toEqual([]);
  });

  it("lets a failing reader reject (a problem of the host)", async () => {
    const resolver = createFileResolver(() => Promise.reject(new Error("disk on fire")));
    await expect(resolver.resolve("./a", "main.vx")).rejects.toThrow("disk on fire");
  });
});
