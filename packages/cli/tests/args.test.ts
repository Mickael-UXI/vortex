import { describe, expect, it } from "vitest";
import { parseArgs, type ArgProblem } from "../src/args.js";

function problemOf(argv: readonly string[]): ArgProblem | undefined {
  const parsed = parseArgs(argv);
  return parsed.kind === "error" ? parsed.problem : undefined;
}

describe("parseArgs: commands", () => {
  it("parses run with one file", () => {
    expect(parseArgs(["run", "a.vx"])).toEqual({ kind: "run", lang: "pt", file: "a.vx" });
  });

  it("parses check with one or more files", () => {
    expect(parseArgs(["check", "a.vx", "b.vx"])).toEqual({
      kind: "check",
      lang: "pt",
      files: ["a.vx", "b.vx"],
    });
  });

  it("parses repl", () => {
    expect(parseArgs(["repl"])).toEqual({ kind: "repl", lang: "pt" });
  });

  it("parses the help command and the help and version flags", () => {
    expect(parseArgs(["help"]).kind).toBe("help");
    expect(parseArgs(["-h"]).kind).toBe("help");
    expect(parseArgs(["--help"]).kind).toBe("help");
    expect(parseArgs(["-v"]).kind).toBe("version");
    expect(parseArgs(["--version"]).kind).toBe("version");
  });

  it("lets help win over version, and both over problems", () => {
    expect(parseArgs(["--version", "--help"]).kind).toBe("help");
    expect(parseArgs(["--bogus", "--version"]).kind).toBe("version");
    expect(parseArgs(["frobnicate", "--help"]).kind).toBe("help");
  });
});

describe("parseArgs: --lang", () => {
  it("accepts the separate and the inline form, before or after the command", () => {
    expect(parseArgs(["--lang", "en", "run", "a.vx"])).toEqual({
      kind: "run",
      lang: "en",
      file: "a.vx",
    });
    expect(parseArgs(["run", "a.vx", "--lang=en"])).toEqual({
      kind: "run",
      lang: "en",
      file: "a.vx",
    });
    expect(parseArgs(["repl", "--lang", "pt"]).lang).toBe("pt");
  });

  it("reports an invalid language, keeping the default language for the message", () => {
    const parsed = parseArgs(["run", "a.vx", "--lang", "fr"]);
    expect(parsed).toEqual({
      kind: "error",
      lang: "pt",
      problem: { code: "invalid_lang", value: "fr" },
    });
  });

  it("reports an invalid inline language", () => {
    expect(problemOf(["--lang=", "repl"])).toEqual({ code: "invalid_lang", value: "" });
  });

  it("reports a missing value", () => {
    expect(problemOf(["run", "a.vx", "--lang"])).toEqual({
      code: "missing_option_value",
      option: "--lang",
    });
  });

  it("uses the language that was asked for even when something else is wrong", () => {
    const parsed = parseArgs(["--lang", "en", "frobnicate"]);
    expect(parsed.lang).toBe("en");
    expect(parsed.kind).toBe("error");
  });

  it("keeps the first problem", () => {
    expect(problemOf(["--bogus", "--lang", "fr"])).toEqual({
      code: "unknown_option",
      option: "--bogus",
    });
  });
});

describe("parseArgs: problems", () => {
  it("reports no command", () => {
    expect(problemOf([])).toEqual({ code: "no_command" });
    expect(problemOf(["--lang", "en"])).toEqual({ code: "no_command" });
  });

  it("reports an unknown command", () => {
    expect(problemOf(["frobnicate"])).toEqual({ code: "unknown_command", command: "frobnicate" });
  });

  it("reports an unknown option", () => {
    expect(problemOf(["run", "a.vx", "-x"])).toEqual({ code: "unknown_option", option: "-x" });
  });

  it("treats a lone dash as a file name", () => {
    expect(parseArgs(["run", "-"])).toEqual({ kind: "run", lang: "pt", file: "-" });
  });

  it("reports a missing file", () => {
    expect(problemOf(["run"])).toEqual({ code: "missing_file", command: "run" });
    expect(problemOf(["check"])).toEqual({ code: "missing_file", command: "check" });
  });

  it("reports too many files for run", () => {
    expect(problemOf(["run", "a.vx", "b.vx"])).toEqual({
      code: "too_many_files",
      command: "run",
    });
  });

  it("reports an argument that repl does not accept", () => {
    expect(problemOf(["repl", "a.vx"])).toEqual({
      code: "unexpected_argument",
      command: "repl",
      argument: "a.vx",
    });
  });
});
