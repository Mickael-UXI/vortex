import { describe, expect, it } from "vitest";
import { PROJECT_STORAGE_KEY } from "../src/lib/config.js";
import { readStoredProject, storeProject } from "../src/lib/persistence.js";
import type { Project } from "../src/lib/project.js";

const project: Project = {
  lang: "en",
  active: 1,
  files: [
    { name: "main.vx", text: 'import "./util"\nprint(1)' },
    { name: "util.vx", text: "export const x = 1 // é 😀" },
  ],
};

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  } as unknown as Storage;
}

describe("stored project", () => {
  it("reads back exactly what was stored", () => {
    const storage = memoryStorage();
    expect(storeProject(storage, project)).toBe("stored");
    expect(readStoredProject(storage)).toEqual(project);
  });

  it("has no project when nothing was stored or storage is blocked", () => {
    expect(readStoredProject(memoryStorage())).toBeUndefined();
    expect(readStoredProject(undefined)).toBeUndefined();
    expect(storeProject(undefined, project)).toBe("unavailable");
  });

  it.each([
    ["not JSON", "{oops"],
    ["not an object", "42"],
    ["null", "null"],
    ["wrong language", '{"l":"fr","a":0,"f":[["main.vx",""]]}'],
    ["active out of range", '{"l":"pt","a":3,"f":[["main.vx",""]]}'],
    ["bad file name", '{"l":"pt","a":0,"f":[["../x.vx",""]]}'],
    ["no files", '{"l":"pt","a":0,"f":[]}'],
    ["too large", JSON.stringify({ l: "pt", a: 0, f: [["main.vx", "x".repeat(100_001)]] })],
  ])("ignores corrupt data: %s", (_name, raw) => {
    expect(readStoredProject(memoryStorage({ [PROJECT_STORAGE_KEY]: raw }))).toBeUndefined();
  });

  it("never throws when the storage does", () => {
    const hostile = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(readStoredProject(hostile)).toBeUndefined();
    expect(storeProject(hostile, project)).toBe("failed");
  });
});
