import { createMemoryResolver, type ModuleResolver } from "@vortex-lang/core";
import { describe, expect, it } from "vitest";
import { createReplSession, isIncomplete, runRepl, type ReplSession } from "../src/repl.js";
import { createFakeHost, type FakeHost, type FakeHostOptions } from "./support.js";

describe("isIncomplete", () => {
  it("is true while a block, a list or an operand is still open", () => {
    for (const chunk of [
      "se verdadeiro {",
      "se verdadeiro {\n",
      "se verdadeiro {\n  mostrar(1)",
      "função f(a) {\n  retornar a",
      "variável x =",
      "x = 1 +",
      "variável x = [1,",
      "/* um comentário",
    ]) {
      expect(isIncomplete(chunk, "pt")).toBe(true);
    }
    expect(isIncomplete("if true {", "en")).toBe(true);
  });

  it("is false for a complete statement, an empty input and a real error", () => {
    for (const chunk of [
      "mostrar(1)",
      "função f(a) {\n  retornar a\n}",
      "",
      "   ",
      "mostrar(1))",
      "variável x = ;",
      '"sem fim',
      "mostrar(1))\nse x {",
    ]) {
      expect(isIncomplete(chunk, "pt")).toBe(false);
    }
  });
});

interface Clock {
  next(): number;
}

function counter(start: number, step: number): Clock {
  let value = start - step;
  return {
    next(): number {
      value += step;
      return value;
    },
  };
}

function newSession(
  options: { files?: Record<string, string>; resolver?: ModuleResolver } = {},
): ReplSession {
  const random = counter(0.1, 0.1);
  const now = counter(100, 100);
  return createReplSession({
    lang: "pt",
    resolver: options.resolver ?? createMemoryResolver(options.files ?? {}),
    random: () => random.next(),
    now: () => now.next(),
  });
}

describe("createReplSession", () => {
  it("keeps variables and functions between inputs", async () => {
    const session = newSession();
    expect(await session.evaluate("variável x = 2")).toEqual({ ok: true, output: "" });
    expect(await session.evaluate("função dobro(n) { retornar n * 2 }")).toEqual({
      ok: true,
      output: "",
    });
    expect(await session.evaluate("mostrar(dobro(x))")).toEqual({ ok: true, output: "4\n" });
    expect(await session.evaluate("x = x + 1")).toEqual({ ok: true, output: "" });
    expect(await session.evaluate("mostrar(x)")).toEqual({ ok: true, output: "3\n" });
  });

  it("shows only the output the new input added", async () => {
    const session = newSession();
    expect(await session.evaluate('mostrar("a")')).toEqual({ ok: true, output: "a\n" });
    expect(await session.evaluate('mostrar("b")')).toEqual({ ok: true, output: "b\n" });
    expect(await session.evaluate("variável z = 1")).toEqual({ ok: true, output: "" });
  });

  it("discards a failing input as a whole, but keeps what it printed", async () => {
    const session = newSession();
    await session.evaluate('mostrar("início")');
    const failed = await session.evaluate("variável y = 1\nmostrar(10)\nmostrar(1 / 0)");
    expect(failed.ok).toBe(false);
    expect(failed.output).toBe("10\n");
    if (!failed.ok) {
      expect(failed.errors[0]?.kind).toBe("RuntimeError");
      expect(failed.sources.has("<repl>")).toBe(true);
    }
    const undeclared = await session.evaluate("mostrar(y)");
    expect(undeclared.ok).toBe(false);
    if (!undeclared.ok) {
      expect(undeclared.errors[0]?.kind).toBe("ResolveError");
    }
    expect(await session.evaluate('mostrar("depois")')).toEqual({ ok: true, output: "depois\n" });
  });

  it("does not let a compile error spoil the session", async () => {
    const session = newSession();
    expect((await session.evaluate("variável = 1")).ok).toBe(false);
    expect(await session.evaluate("mostrar(1)")).toEqual({ ok: true, output: "1\n" });
  });

  it("refuses to declare a name twice, like a file would", async () => {
    const session = newSession();
    await session.evaluate("variável x = 1");
    const again = await session.evaluate("variável x = 2");
    expect(again.ok).toBe(false);
    if (!again.ok) {
      expect(again.errors[0]?.kind).toBe("ResolveError");
    }
    expect(await session.evaluate("mostrar(x)")).toEqual({ ok: true, output: "1\n" });
  });

  it("counts lines from the start of the session", async () => {
    const session = newSession();
    await session.evaluate("variável a = 1");
    await session.evaluate("variável b = 2");
    const result = await session.evaluate("mostrar(zzz)");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.line).toBe(3);
      expect(result.errors[0]?.file).toBe("<repl>");
    }
  });

  it("replays random numbers, so earlier inputs behave as the first time", async () => {
    const session = newSession();
    await session.evaluate('importar { aleatorio } de "matematica"');
    await session.evaluate("variável a = aleatorio()");
    expect(await session.evaluate("mostrar(a)")).toEqual({ ok: true, output: "0.1\n" });
    expect(await session.evaluate("mostrar(aleatorio())")).toEqual({ ok: true, output: "0.2\n" });
    expect((await session.evaluate("mostrar(aleatorio() / 0)")).ok).toBe(false);
    expect(await session.evaluate("mostrar(a)")).toEqual({ ok: true, output: "0.1\n" });
  });

  it("replays the clock too", async () => {
    const session = newSession();
    await session.evaluate('importar { agora } de "tempo"');
    await session.evaluate("variável t = agora()");
    expect(await session.evaluate("mostrar(t)")).toEqual({ ok: true, output: "100\n" });
    expect(await session.evaluate("mostrar(agora())")).toEqual({ ok: true, output: "200\n" });
    expect((await session.evaluate("mostrar(agora() / 0)")).ok).toBe(false);
    expect(await session.evaluate("mostrar(t)")).toEqual({ ok: true, output: "100\n" });
  });

  it("forgets everything on reset", async () => {
    const session = newSession();
    await session.evaluate("variável x = 5");
    await session.evaluate('mostrar("a")');
    session.reset();
    expect((await session.evaluate("mostrar(x)")).ok).toBe(false);
    expect(await session.evaluate("variável x = 6")).toEqual({ ok: true, output: "" });
    expect(await session.evaluate('mostrar("a")')).toEqual({ ok: true, output: "a\n" });
  });

  it("imports user modules", async () => {
    const session = newSession({ files: { "m.vx": "exportar constante k = 9" } });
    expect((await session.evaluate('importar { k } de "./m"')).ok).toBe(true);
    expect(await session.evaluate("mostrar(k)")).toEqual({ ok: true, output: "9\n" });
  });

  it("rejects when the host fails", async () => {
    const session = newSession({
      resolver: { resolve: () => Promise.reject(new Error("disk on fire")) },
    });
    await expect(session.evaluate('importar "./m"')).rejects.toThrow("disk on fire");
  });
});

async function session(
  input: readonly string[],
  options: FakeHostOptions = {},
  lang: "pt" | "en" = "pt",
): Promise<{ code: number; host: FakeHost }> {
  const host = createFakeHost({ ...options, input });
  const code = await runRepl(host, lang);
  return { code, host };
}

describe("runRepl", () => {
  it("evaluates piped input silently (no banner, no prompts)", async () => {
    const { code, host } = await session(["variável x = 4", "mostrar(x + 1)"]);
    expect(code).toBe(0);
    expect(host.out()).toBe("5\n");
    expect(host.err()).toBe("");
    expect(host.prompts).toEqual(["", "", ""]);
  });

  it("shows the banner and the prompts on a terminal, continuing incomplete input", async () => {
    const { code, host } = await session(["se verdadeiro {", '  mostrar("dentro")', "}", ".sair"], {
      interactive: true,
    });
    expect(code).toBe(0);
    expect(host.prompts).toEqual([">>> ", "... ", "... ", ">>> "]);
    expect(host.out()).toContain("Vortex");
    expect(host.out()).toContain(".sair");
    expect(host.out()).toContain("dentro\n");
    expect(host.err()).toBe("");
  });

  it("ends a terminal session at the end of input with a line break", async () => {
    const { code, host } = await session([], { interactive: true });
    expect(code).toBe(0);
    expect(host.out().endsWith("\n\n")).toBe(true);
  });

  it("writes the banner in English", async () => {
    const { host } = await session([".exit"], { interactive: true }, "en");
    expect(host.out()).toContain("Type .help");
  });

  it("sends an incomplete input as it is when a blank line is typed", async () => {
    const { host } = await session(["se verdadeiro {", "", 'mostrar("vivo")']);
    expect(host.err()).toContain("Erro de sintaxe em <repl>");
    expect(host.out()).toBe("vivo\n");
  });

  it("sends the pending input at the end of input", async () => {
    const { code, host } = await session(["se verdadeiro {"]);
    expect(code).toBe(0);
    expect(host.err()).toContain("Erro de sintaxe em <repl>");
  });

  it("goes on after an error, showing it with excerpt and caret", async () => {
    const { code, host } = await session(["mostrar(1 / 0)", 'mostrar("vivo")']);
    expect(code).toBe(0);
    expect(host.out()).toBe("vivo\n");
    expect(host.err()).toContain("Erro de execução em <repl>:1");
    expect(host.err()).toContain("^");
  });

  it("shows what an input printed before it failed, and shows it only once", async () => {
    const { host } = await session([
      "se verdadeiro {",
      '  mostrar("a")',
      "  mostrar(1 / 0)",
      "}",
      'mostrar("b")',
    ]);
    expect(host.out()).toBe("a\nb\n");
    expect(host.err()).toContain("Erro de execução em <repl>:3");
  });

  it("ignores blank input at a fresh prompt", async () => {
    const { host } = await session(["", "   ", 'mostrar("x")']);
    expect(host.out()).toBe("x\n");
    expect(host.err()).toBe("");
  });

  it("answers the commands in Portuguese and English", async () => {
    const pt = await session([".ajuda"]);
    expect(pt.host.out()).toContain(".sair");
    const en = await session([".help"], {}, "en");
    expect(en.host.out()).toContain(".exit");
  });

  it("clears the session with .limpar and .clear", async () => {
    const pt = await session(["variável x = 1", ".limpar", "mostrar(x)", "variável x = 2"]);
    expect(pt.host.out()).toContain("Sessão limpa.");
    expect(pt.host.err()).toContain("Erro semântico");
    const en = await session(["variável x = 1", ".clear"], {}, "en");
    expect(en.host.out()).toContain("Session cleared.");
  });

  it("reports an unknown command and goes on", async () => {
    const { host } = await session([".foo", 'mostrar("x")']);
    expect(host.err()).toContain("Comando desconhecido: '.foo'");
    expect(host.out()).toBe("x\n");
    const en = await session([".foo"], {}, "en");
    expect(en.host.err()).toContain("Unknown command: '.foo'");
  });

  it("stops reading at .sair and .exit", async () => {
    const pt = await session([".sair", 'mostrar("nunca")']);
    expect(pt.host.out()).toBe("");
    expect(pt.host.prompts).toHaveLength(1);
    const en = await session(["  .exit  ", 'mostrar("never")']);
    expect(en.host.out()).toBe("");
  });

  it("treats a dot inside a pending input as part of it", async () => {
    const { host } = await session(["se verdadeiro {", ".sair"]);
    expect(host.err()).toContain("Erro");
    expect(host.prompts).toHaveLength(3);
  });

  it("imports files relative to the current directory", async () => {
    const { host } = await session(['importar { k } de "./m"', "mostrar(k)"], {
      files: { "/work/m.vx": "exportar constante k = 9" },
    });
    expect(host.out()).toBe("9\n");
  });

  it("survives a host failure and goes on", async () => {
    const { code, host } = await session(['importar { k } de "./m"', 'mostrar("vivo")'], {
      files: { "/work/m.vx": "exportar constante k = 9" },
      unreadable: ["/work/m.vx"],
    });
    expect(code).toBe(0);
    expect(host.err()).toContain("Erro do sistema: EACCES");
    expect(host.out()).toBe("vivo\n");
  });

  it("gives the program the random and clock of the host", async () => {
    const { host } = await session(
      ['importar { aleatorio } de "matematica"', "mostrar(aleatorio())"],
      { random: () => 0.75 },
    );
    expect(host.out()).toBe("0.75\n");
    const clock = await session(['importar { agora } de "tempo"', "mostrar(agora())"], {
      now: () => 42,
    });
    expect(clock.host.out()).toBe("42\n");
  });
});
