import { describe, expect, it } from "vitest";
import { buildExamples } from "../src/lib/examples.js";
import {
  SPLIT_DEFAULT,
  SPLIT_MAX,
  SPLIT_MIN,
  clampSplit,
  splitFromKey,
  splitFromPointer,
} from "../src/lib/split.js";
import { linkWarning, statusText, UI } from "../src/lib/strings.js";
import {
  THEME_STORAGE_KEY,
  isThemePreference,
  nextTheme,
  readStoredTheme,
  resolveDark,
  storeTheme,
} from "../src/lib/theme.js";
import { cn } from "../src/lib/cn.js";
import { PHASES } from "./phases.js";

describe("theme", () => {
  it("cycles system → light → dark → system", () => {
    expect(nextTheme("system")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
  });

  it("resolves dark from the preference and the system", () => {
    expect(resolveDark("dark", false)).toBe(true);
    expect(resolveDark("light", true)).toBe(false);
    expect(resolveDark("system", true)).toBe(true);
    expect(resolveDark("system", false)).toBe(false);
  });

  it("recognises preferences", () => {
    expect(isThemePreference("dark")).toBe(true);
    expect(isThemePreference("blue")).toBe(false);
    expect(isThemePreference(null)).toBe(false);
  });

  it("reads and stores the preference, surviving missing or blocked storage", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (key: string): string | null => data.get(key) ?? null,
      setItem: (key: string, value: string): void => {
        data.set(key, value);
      },
    };
    expect(readStoredTheme(storage)).toBe("system");
    storeTheme(storage, "dark");
    expect(data.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(readStoredTheme(storage)).toBe("dark");
    data.set(THEME_STORAGE_KEY, "garbage");
    expect(readStoredTheme(storage)).toBe("system");
    expect(readStoredTheme(undefined)).toBe("system");
    const blocked = {
      getItem: (): never => {
        throw new Error("blocked");
      },
      setItem: (): never => {
        throw new Error("blocked");
      },
    };
    expect(readStoredTheme(blocked)).toBe("system");
    expect(() => {
      storeTheme(blocked, "dark");
      storeTheme(undefined, "dark");
    }).not.toThrow();
  });
});

describe("split", () => {
  it("clamps to the allowed range and survives NaN", () => {
    expect(clampSplit(5)).toBe(SPLIT_MIN);
    expect(clampSplit(95)).toBe(SPLIT_MAX);
    expect(clampSplit(40)).toBe(40);
    expect(clampSplit(Number.NaN)).toBe(SPLIT_DEFAULT);
  });

  it("follows the pointer inside the container", () => {
    expect(splitFromPointer(300, 100, 800)).toBe(clampSplit(25));
    expect(splitFromPointer(500, 100, 800)).toBe(50);
    expect(splitFromPointer(500, 100, 0)).toBe(SPLIT_DEFAULT);
  });

  it("moves with the arrow keys, Home and End, and ignores other keys", () => {
    expect(splitFromKey(50, "ArrowLeft")).toBe(48);
    expect(splitFromKey(50, "ArrowRight")).toBe(52);
    expect(splitFromKey(26, "ArrowLeft")).toBe(SPLIT_MIN);
    expect(splitFromKey(50, "Home")).toBe(SPLIT_MIN);
    expect(splitFromKey(50, "End")).toBe(SPLIT_MAX);
    expect(splitFromKey(50, "a")).toBeUndefined();
  });
});

describe("strings", () => {
  it("has a status text for every phase", () => {
    for (const phase of PHASES) {
      expect(statusText(phase, "x", 0, 1).length).toBeGreaterThan(0);
    }
    expect(statusText("done", "", 0, 12)).toBe("Terminou sem erros (12 passos).");
    expect(statusText("done", "", 1, 0)).toBe("Terminou com 1 erro.");
    expect(statusText("done", "", 3, 0)).toBe("Terminou com 3 erros.");
    expect(statusText("timeout", "5000", 0, 0)).toContain("5 s");
    expect(statusText("crashed", "", 0, 0)).toBe("A execução falhou.");
    expect(statusText("crashed", "boom", 0, 0)).toBe("A execução falhou: boom");
  });

  it("warns about each kind of invalid link and about nothing else", () => {
    expect(linkWarning({ kind: "none" })).toBeUndefined();
    expect(linkWarning({ kind: "invalid", reason: "corrupt" })).toBe(UI.linkInvalid);
    expect(linkWarning({ kind: "invalid", reason: "too_large" })).toBe(UI.linkTooLarge);
    expect(linkWarning({ kind: "invalid", reason: "version" })).toBe(UI.linkVersion);
    expect(
      linkWarning({ kind: "ok", project: { files: [], active: 0, lang: "pt" } }),
    ).toBeUndefined();
  });

  it("formats counts and positions in pt-PT", () => {
    expect(UI.errorsCount(1)).toBe("1 erro");
    expect(UI.errorsCount(2)).toBe("2 erros");
    expect(UI.cursor(3, 4)).toBe("Linha 3, coluna 4");
    expect(UI.tokensTruncated(2, 9)).toContain("9");
    expect(UI.astTruncated(5)).toContain("5");
    expect(UI.shareTooLarge(20000)).toContain("20000");
    expect(UI.closeFile("a.vx")).toContain("a.vx");
    expect(UI.goToError("a.vx:1:2")).toContain("a.vx:1:2");
    expect(UI.theme("dark")).toContain("escuro");
  });
});

describe("cn", () => {
  it("joins the truthy class names", () => {
    expect(cn("a", false, undefined, null, "", "b")).toBe("a b");
  });
});

describe("buildExamples", () => {
  const raw = {
    "/x/examples/02-b.vx": "// Segundo\nmostrar(2)",
    "/x/examples/01-a.vx": "// Primeiro\nmostrar(1)",
    "/x/examples/03-multi/util.vx": "// util\n",
    "/x/examples/03-multi/main.vx": "// Vários ficheiros\nmostrar(3)",
    "/x/examples/03-multi/a.vx": "",
    "/x/examples/04-sem-main/outro.vx": "x",
    "/x/examples/05-fundo/a/b.vx": "x",
    "/x/other/ignored.vx": "x",
    "/x/examples/06-sem-titulo.vx": "mostrar(6)",
  };
  const examples = buildExamples(raw);

  it("sorts by id and opens single files as main.vx", () => {
    expect(examples.map((example) => example.id)).toEqual([
      "01-a",
      "02-b",
      "03-multi",
      "06-sem-titulo",
    ]);
    expect(examples[0]?.files).toEqual([{ name: "main.vx", text: "// Primeiro\nmostrar(1)" }]);
  });

  it("takes the title from the first comment, or falls back to the id", () => {
    expect(examples.map((example) => example.title)).toEqual([
      "Primeiro",
      "Segundo",
      "Vários ficheiros",
      "06-sem-titulo",
    ]);
  });

  it("puts main.vx first in a project and sorts the others", () => {
    expect(examples[2]?.files.map((file) => file.name)).toEqual(["main.vx", "a.vx", "util.vx"]);
  });

  it("drops projects without main.vx, too-deep paths and files outside examples/", () => {
    const ids = examples.map((example) => example.id);
    expect(ids).not.toContain("04-sem-main");
    expect(ids).not.toContain("05-fundo");
  });
});
