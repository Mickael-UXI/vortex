import { VERSION } from "@vortex-lang/core";
import { describe, expect, it } from "vitest";
import { EXIT_OK, EXIT_PROGRAM_ERROR, EXIT_USAGE, runCli } from "../src/cli.js";
import { createFakeHost, type FakeHostOptions } from "./support.js";

async function cli(
  argv: readonly string[],
  options: FakeHostOptions = {},
): Promise<{ code: number; out: string; err: string; reads: readonly string[] }> {
  const host = createFakeHost(options);
  const code = await runCli(argv, host);
  return { code, out: host.out(), err: host.err(), reads: host.reads };
}

describe("exit codes", () => {
  it("are 0, 1 and 2", () => {
    expect([EXIT_OK, EXIT_PROGRAM_ERROR, EXIT_USAGE]).toEqual([0, 1, 2]);
  });
});

describe("vortex run", () => {
  it("runs a program, writing its output to stdout", async () => {
    const result = await cli(["run", "main.vx"], {
      files: { "/work/main.vx": 'mostrar("olá")\nmostrar(1 + 2)' },
    });
    expect(result).toEqual({ code: 0, out: "olá\n3\n", err: "", reads: ["/work/main.vx"] });
  });

  it("runs keywords in English too", async () => {
    const result = await cli(["run", "main.vx"], {
      files: { "/work/main.vx": "let x = 2\nprint(x * 5)" },
    });
    expect(result.out).toBe("10\n");
  });

  it("follows imports of other files, relative to the importer", async () => {
    const result = await cli(["run", "sub/main.vx"], {
      files: {
        "/work/sub/main.vx": 'importar { dobro } de "./util"\nmostrar(dobro(4))',
        "/work/sub/util.vx": "exportar função dobro(n) { retornar n * 2 }",
      },
    });
    expect(result).toMatchObject({ code: 0, out: "8\n", err: "" });
  });

  it("uses the directory of a file outside the current directory as the root", async () => {
    const result = await cli(["run", "/other/main.vx"], {
      files: {
        "/other/main.vx": 'importar "./u"\nmostrar(u.x)',
        "/other/u.vx": "exportar constante x = 7",
      },
    });
    expect(result).toMatchObject({ code: 0, out: "7\n" });
  });

  it("works with Windows paths", async () => {
    const files = { "C:/Users/me/sub/main.vx": 'mostrar("ok")' };
    const result = await cli(["run", "sub\\main.vx"], { files, cwd: "C:/Users/me" });
    expect(result).toMatchObject({ code: 0, out: "ok\n", err: "" });
  });

  it("gives the program the random and clock of the host", async () => {
    const files = {
      "/work/r.vx": 'importar { aleatorio } de "matematica"\nmostrar(aleatorio())',
      "/work/t.vx": 'importar { agora } de "tempo"\nmostrar(agora())',
    };
    expect((await cli(["run", "r.vx"], { files, random: () => 0.25 })).out).toBe("0.25\n");
    expect((await cli(["run", "t.vx"], { files, now: () => 1234 })).out).toBe("1234\n");
  });

  it("reports a syntax error with excerpt and caret, nothing on stdout, exits 1", async () => {
    const result = await cli(["run", "main.vx"], {
      files: { "/work/main.vx": "variável x = ;" },
    });
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("Erro de sintaxe em main.vx:1:14");
    expect(result.err).toContain("variável x = ;");
    expect(result.err).toContain("^");
    expect(result.err.endsWith("\n")).toBe(true);
  });

  it("shows the output produced before a runtime error, then the error, and exits 1", async () => {
    const result = await cli(["run", "main.vx"], {
      files: { "/work/main.vx": 'mostrar("antes")\nmostrar(1 / 0)' },
    });
    expect(result.code).toBe(1);
    expect(result.out).toBe("antes\n");
    expect(result.err).toContain("Erro de execução em main.vx:2");
  });

  it("excerpts an error that happened in another file from that file", async () => {
    const result = await cli(["run", "main.vx"], {
      files: {
        "/work/main.vx": 'importar { f } de "./lib"\nmostrar(f())',
        "/work/lib.vx": "exportar função f() {\n  retornar 1 / 0\n}",
      },
    });
    expect(result.code).toBe(1);
    expect(result.err).toContain("lib.vx:2");
    expect(result.err).toContain("retornar 1 / 0");
  });

  it("reports an import of a file that does not exist, with the file that imports it", async () => {
    const result = await cli(["run", "main.vx"], {
      files: { "/work/main.vx": 'importar "./nada"' },
    });
    expect(result.code).toBe(1);
    expect(result.err).toContain("main.vx:1");
    expect(result.err).toContain("nada");
  });

  it("names the files by their canonical path, with forward slashes", async () => {
    const result = await cli(["run", "sub\\main.vx"], {
      files: { "/work/sub/main.vx": "variável x = ;" },
    });
    expect(result.err).toContain("sub/main.vx:1:14");
  });

  it("exits 2 when the file does not exist", async () => {
    const result = await cli(["run", "nada.vx"]);
    expect(result).toEqual({
      code: 2,
      out: "",
      err: "Não encontrei o ficheiro 'nada.vx'.\n",
      reads: ["/work/nada.vx"],
    });
  });

  it("exits 2 without reading anything when the path designates no file", async () => {
    const result = await cli(["run", "/"], { files: {} });
    expect(result.code).toBe(2);
    expect(result.reads).toEqual([]);
  });

  it("writes messages in English with --lang en", async () => {
    const missing = await cli(["run", "nada.vx", "--lang", "en"]);
    expect(missing.err).toBe("Could not find the file 'nada.vx'.\n");
    const failing = await cli(["--lang=en", "run", "main.vx"], {
      files: { "/work/main.vx": "print(1 / 0)" },
    });
    expect(failing.err).toContain("Runtime error in main.vx:1");
  });

  it("exits 2 when the host cannot read a module, whatever the language", async () => {
    const options = {
      files: { "/work/main.vx": 'importar "./lib"', "/work/lib.vx": "" },
      unreadable: ["/work/lib.vx"],
    };
    const pt = await cli(["run", "main.vx"], options);
    expect(pt.code).toBe(2);
    expect(pt.err).toContain("Erro do sistema: EACCES");
    const en = await cli(["run", "main.vx", "--lang", "en"], options);
    expect(en.err).toContain("System error: EACCES");
  });

  it("exits 2 when the host cannot read the entry file", async () => {
    const result = await cli(["run", "main.vx"], {
      files: { "/work/main.vx": "" },
      unreadable: ["/work/main.vx"],
    });
    expect(result.code).toBe(2);
    expect(result.err).toContain("Erro do sistema");
  });
});

describe("vortex check", () => {
  it("says there are no errors without running the program", async () => {
    const result = await cli(["check", "a.vx"], { files: { "/work/a.vx": "mostrar(1)" } });
    expect(result).toMatchObject({ code: 0, out: "a.vx: sem erros.\n", err: "" });
    const en = await cli(["check", "a.vx", "--lang", "en"], {
      files: { "/work/a.vx": "mostrar(1)" },
    });
    expect(en.out).toBe("a.vx: no errors.\n");
  });

  it("reports errors with excerpts and exits 1", async () => {
    const result = await cli(["check", "a.vx"], { files: { "/work/a.vx": "mostrar(contadro)" } });
    expect(result.code).toBe(1);
    expect(result.out).toBe("");
    expect(result.err).toContain("Erro semântico em a.vx:1");
  });

  it("follows the imports of user files", async () => {
    const result = await cli(["check", "a.vx"], {
      files: { "/work/a.vx": 'importar "./nada"' },
    });
    expect(result.code).toBe(1);
    expect(result.err).toContain("nada");
  });

  it("checks several files and exits with the highest code", async () => {
    const files = { "/work/a.vx": "mostrar(1)", "/work/c.vx": "mostrar(" };
    const failing = await cli(["check", "a.vx", "c.vx"], { files });
    expect(failing.code).toBe(1);
    expect(failing.out).toBe("a.vx: sem erros.\n");
    const missing = await cli(["check", "a.vx", "nada.vx", "c.vx"], { files });
    expect(missing.code).toBe(2);
    expect(missing.out).toBe("a.vx: sem erros.\n");
    expect(missing.err).toContain("Não encontrei o ficheiro 'nada.vx'.");
    expect(missing.err).toContain("c.vx:1");
  });
});

describe("vortex help, version and usage errors", () => {
  it("shows the help in Portuguese or English", async () => {
    const pt = await cli(["--help"]);
    expect(pt).toMatchObject({ code: 0, err: "" });
    expect(pt.out).toContain("vortex run <ficheiro.vx>");
    expect(pt.out).toContain("Códigos de saída");
    const en = await cli(["help", "--lang", "en"]);
    expect(en.out).toContain("Usage:");
    expect(en.out).toContain("Exit codes");
  });

  it("shows the version", async () => {
    expect(await cli(["--version"])).toMatchObject({ code: 0, out: `vortex ${VERSION}\n` });
  });

  it("exits 2 with a message on stderr for incorrect usage", async () => {
    const none = await cli([]);
    expect(none.code).toBe(2);
    expect(none.out).toBe("");
    expect(none.err).toContain("Falta o comando.");
    expect(none.err).toContain("vortex --help");
    const unknown = await cli(["frobnicate"]);
    expect(unknown.err).toContain("Comando desconhecido: 'frobnicate'.");
    const en = await cli(["--lang", "en"]);
    expect(en.err).toContain("The command is missing.");
    expect(en.err).toContain("Use 'vortex --help'");
  });

  it("explains every usage problem", async () => {
    const cases: readonly [readonly string[], string][] = [
      [["run", "a.vx", "-x"], "Opção desconhecida: '-x'."],
      [["run", "a.vx", "--lang"], "precisa de um valor"],
      [["run", "a.vx", "--lang", "fr"], "Língua inválida: 'fr'."],
      [["run"], "O comando 'run' precisa de um ficheiro."],
      [["check"], "O comando 'check' precisa de um ficheiro."],
      [["run", "a.vx", "b.vx"], "O comando 'run' aceita um só ficheiro."],
      [["repl", "a.vx"], "O comando 'repl' não aceita o argumento 'a.vx'."],
    ];
    for (const [argv, text] of cases) {
      const result = await cli(argv);
      expect(result.code).toBe(2);
      expect(result.err).toContain(text);
    }
    const english: readonly [readonly string[], string][] = [
      [["--lang", "en", "x"], "Unknown command: 'x'."],
      [["--lang", "en", "run", "-x"], "Unknown option: '-x'."],
      [["--lang", "en", "run", "--lang"], "needs a value"],
      [["--lang", "en", "run", "--lang", "fr"], "Invalid language: 'fr'."],
      [["--lang", "en", "run"], "The command 'run' needs a file."],
      [["--lang", "en", "run", "a", "b"], "accepts a single file"],
      [["--lang", "en", "repl", "a"], "does not accept the argument 'a'"],
    ];
    for (const [argv, text] of english) {
      expect((await cli(argv)).err).toContain(text);
    }
  });
});

describe("vortex repl", () => {
  it("runs the session over standard input and exits 0", async () => {
    const result = await cli(["repl"], { input: ["variável x = 2", "mostrar(x * 3)"] });
    expect(result).toMatchObject({ code: 0, out: "6\n", err: "" });
  });
});
