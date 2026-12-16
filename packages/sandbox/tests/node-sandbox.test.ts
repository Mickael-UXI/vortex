import { describe, expect, it } from "vitest";
import { formatErrors } from "@vortex-lang/core";
import { createSandbox, type SandboxResult } from "../src/sandbox.js";
import { createNodeWorkerFactory, DEFAULT_RESOURCE_LIMITS } from "../src/node.js";
import { WORKER_BUNDLE } from "./worker-bundle.js";

/**
 * Real isolation: every run starts a `worker_threads` Worker that loads the bundle built by
 * `global-setup.ts`. These are the "hostile programs" of docs/spec.md §9.2.
 */
const sandbox = createSandbox(createNodeWorkerFactory({ workerFile: WORKER_BUNDLE }));
const smallHeap = createSandbox(
  createNodeWorkerFactory({
    workerFile: WORKER_BUNDLE,
    resourceLimits: { maxOldGenerationSizeMb: 64 },
  }),
);

/** More steps than any test could ever execute: only the timeout or cancellation can stop it. */
const UNLIMITED_STEPS = 2_000_000_000;

function done(result: SandboxResult): Extract<SandboxResult, { status: "done" }> {
  if (result.status !== "done") {
    throw new Error(`expected status done, got ${result.status}`);
  }
  return result;
}

/** The code of the single runtime error of a finished run. */
function codeOf(result: SandboxResult): string | undefined {
  return done(result).errors[0]?.code;
}

describe("a normal run in a real Worker", () => {
  it("runs a program, streaming its output", async () => {
    const seen: string[] = [];
    const result = done(
      await sandbox.run({
        source: 'mostrar("olá")\nmostrar(1 + 2)',
        onOutput: (text) => seen.push(text),
      }).result,
    );
    expect(result).toMatchObject({ ok: true, errors: [], steps: 4, output: "olá\n3\n" });
    expect(seen).toEqual(["olá\n", "3\n"]);
  });

  it("returns errors that can be rendered with the right file and excerpt", async () => {
    const result = done(
      await sandbox.run({
        file: "main.vx",
        source: 'importar { dividir } de "./util"\nmostrar(dividir(1, 0))',
        files: { "util.vx": "exportar função dividir(a, b) {\n  retornar a / b\n}" },
      }).result,
    );
    expect(result.ok).toBe(false);
    expect(formatErrors(result.errors, result.sources)).toBe(
      [
        "Erro de execução em util.vx:2:12",
        "  2 |   retornar a / b",
        "                 ^^^^^",
        "Divisão por zero.",
        "Pilha de chamadas:",
        "  em dividir (main.vx:2:9)",
      ].join("\n"),
    );
  });

  it("runs in the requested language", async () => {
    const result = done(await sandbox.run({ source: "mostrar(x)", lang: "en" }).result);
    expect(result.errors[0]?.message).toBe("'x' is not declared.");
  });

  it("starts a fresh Worker for every run: nothing leaks between runs", async () => {
    const first = await sandbox.run({ source: "variável x = 1\nmostrar(x)" }).result;
    const second = await sandbox.run({ source: "mostrar(x)" }).result;
    expect(done(first).output).toBe("1\n");
    expect(codeOf(second)).toBe("undeclared_variable");
  });

  it("runs several programs at the same time", async () => {
    const results = await Promise.all(
      [1, 2, 3, 4].map((n) => sandbox.run({ source: `mostrar(${String(n)} * 10)` }).result),
    );
    expect(results.map((r) => done(r).output)).toEqual(["10\n", "20\n", "30\n", "40\n"]);
  });
});

describe("hostile programs", () => {
  it("an infinite loop stops at the default step limit", async () => {
    const result = await sandbox.run({ source: "enquanto verdadeiro { }" }).result;
    expect(codeOf(result)).toBe("limit_steps");
  });

  it("an infinite loop that never reaches the step limit is killed by the timeout", async () => {
    const started = Date.now();
    const result = await sandbox.run({
      source: 'mostrar("antes")\nenquanto verdadeiro { }',
      limits: { maxSteps: UNLIMITED_STEPS },
      timeoutMs: 500,
    }).result;
    expect(result).toEqual({ status: "timeout", timeoutMs: 500, output: "antes\n" });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it("keeps working after a timeout (the next run gets a fresh Worker)", async () => {
    await sandbox.run({
      source: "enquanto verdadeiro { }",
      limits: { maxSteps: UNLIMITED_STEPS },
      timeoutMs: 200,
    }).result;
    const after = await sandbox.run({ source: 'mostrar("vivo")' }).result;
    expect(done(after).output).toBe("vivo\n");
  });

  it("cancellation kills a Worker that is busy in a synchronous loop", async () => {
    const run = sandbox.run({
      source: 'mostrar("a correr")\nenquanto verdadeiro { }',
      limits: { maxSteps: UNLIMITED_STEPS },
      timeoutMs: 60_000,
    });
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 400);
    });
    run.cancel();
    expect(await run.result).toEqual({ status: "cancelled", output: "a correr\n" });
  });

  it("a busy Worker does not block the host or the other runs", async () => {
    const spinning = sandbox.run({
      source: "enquanto verdadeiro { }",
      limits: { maxSteps: UNLIMITED_STEPS },
      timeoutMs: 1500,
    });
    const quick = await sandbox.run({ source: 'mostrar("rápido")' }).result;
    expect(done(quick).output).toBe("rápido\n");
    expect((await spinning.result).status).toBe("timeout");
  });

  it("infinite recursion stops at the default call depth, with the stack", async () => {
    const result = done(
      await sandbox.run({ source: "função f(n) { retornar f(n + 1) }\nf(0)" }).result,
    );
    expect(result.errors[0]?.code).toBe("limit_call_depth");
    expect(result.errors[0]?.callStack).toHaveLength(500);
  });

  it("the default maxCallDepth is reachable inside the Worker before the native stack runs out", async () => {
    const recursion = "função f(n) { se n == 0 { retornar 0 }\n retornar 1 + f(n - 1) }";
    const atTheLimit = done(await sandbox.run({ source: `${recursion}\nmostrar(f(499))` }).result);
    expect(atTheLimit).toMatchObject({ ok: true, output: "499\n" });
    const beyond = done(await sandbox.run({ source: `${recursion}\nmostrar(f(500))` }).result);
    expect(beyond.errors[0]?.code).toBe("limit_call_depth");
  });

  it("with the call-depth limit removed, the Worker's own stack allows far more than 500 levels", async () => {
    const result = done(
      await sandbox.run({
        source: "função f(n) { retornar 1 + f(n + 1) }\nf(0)",
        limits: { maxCallDepth: 1_000_000, maxSteps: UNLIMITED_STEPS },
      }).result,
    );
    expect(result.errors[0]?.code).toBe("limit_native_stack");
    expect(result.errors[0]?.callStack?.length).toBeGreaterThan(1000);
  });

  it("a text that keeps doubling stops at the collection limit", async () => {
    const result = await sandbox.run({
      source: 'variável t = "x"\nenquanto verdadeiro { t = t + t }',
    }).result;
    expect(codeOf(result)).toBe("limit_collection");
  });

  it("a list that keeps growing stops at the collection limit", async () => {
    const source =
      'importar { adicionar } de "lista"\nvariável l = []\nenquanto verdadeiro { adicionar(l, 0) }';
    expect(codeOf(await sandbox.run({ source }).result)).toBe("limit_collection");
  });

  it("endless output stops at the output limit and arrives as it is written", async () => {
    const chunks: string[] = [];
    const result = done(
      await sandbox.run({
        source: 'enquanto verdadeiro { mostrar("aaaaaaaaaa") }',
        onOutput: (text) => chunks.push(text),
      }).result,
    );
    expect(result.errors[0]?.code).toBe("limit_output");
    expect(result.output.length).toBeGreaterThan(900_000);
    expect(result.output.length).toBeLessThanOrEqual(1_000_000);
    expect(chunks.join("")).toBe(result.output);
  });

  it("a flood of tiny writes is bounded by the output limit and finishes", async () => {
    const result = await sandbox.run({
      source: 'enquanto verdadeiro { mostrar("") }',
      timeoutMs: 20_000,
    }).result;
    expect(codeOf(result)).toBe("limit_output");
  });

  it("memory that grows through many allowed lists is stopped by the Worker's heap limit", async () => {
    const source = [
      'importar { adicionar, inverter } de "lista"',
      "variável base = []",
      "variável i = 0",
      "enquanto i < 300000 { adicionar(base, i)\n i = i + 1 }",
      "variável todas = []",
      "enquanto verdadeiro { adicionar(todas, inverter(base)) }",
    ].join("\n");
    const result = await smallHeap.run({
      source,
      limits: { maxSteps: UNLIMITED_STEPS },
      timeoutMs: 25_000,
    }).result;
    expect(result).toEqual({ status: "out_of_memory", output: "" });
  });
});

describe("failing Workers", () => {
  it("reports a Worker script that cannot be loaded as crashed", async () => {
    const broken = createSandbox(
      createNodeWorkerFactory({ workerFile: `${import.meta.dirname}/does-not-exist.mjs` }),
    );
    const result = await broken.run({ source: "mostrar(1)" }).result;
    expect(result.status).toBe("crashed");
  });

  it("reports a Worker that exits abnormally as crashed", async () => {
    const exiting = createSandbox(
      createNodeWorkerFactory({ workerFile: new URL("data:text/javascript,process.exit(3)") }),
    );
    const result = await exiting.run({ source: "mostrar(1)" }).result;
    expect(result).toEqual({
      status: "crashed",
      message: "The worker exited with code 3.",
      output: "",
    });
  });

  it("reports a Worker that throws while starting as crashed, with the message", async () => {
    const throwing = createSandbox(
      createNodeWorkerFactory({
        workerFile: new URL("data:text/javascript,throw new Error('arranque falhou')"),
      }),
    );
    const result = await throwing.run({ source: "mostrar(1)" }).result;
    expect(result).toEqual({ status: "crashed", message: "arranque falhou", output: "" });
  });

  it("exposes the default heap limit", () => {
    expect(DEFAULT_RESOURCE_LIMITS.maxOldGenerationSizeMb).toBe(256);
  });
});
