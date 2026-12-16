import { describe, expect, it, vi } from "vitest";
import { formatErrors } from "@vortex-lang/core";
import { createSandbox, DEFAULT_TIMEOUT_MS } from "../src/sandbox.js";
import { fakeFactory, loopbackFactory } from "./support.js";

const done = {
  type: "done",
  ok: true,
  errors: [],
  steps: 7,
  sources: [["<input>", "mostrar(1)"]],
};

describe("run (scripted worker)", () => {
  it("posts the run request, registering the listeners first", () => {
    const { worker, factory } = fakeFactory();
    createSandbox(factory).run({
      source: "mostrar(1)",
      file: "a.vx",
      lang: "en",
      limits: { maxSteps: 10 },
      files: { "b.vx": "" },
    });
    expect(worker.posted).toEqual([
      {
        type: "run",
        source: "mostrar(1)",
        file: "a.vx",
        lang: "en",
        limits: { maxSteps: 10 },
        files: { "b.vx": "" },
      },
    ]);
  });

  it("sends only the fields it was given", () => {
    const { worker, factory } = fakeFactory();
    createSandbox(factory).run({ source: "x" });
    expect(worker.posted).toEqual([{ type: "run", source: "x" }]);
  });

  it("streams output, then resolves done with rebuilt errors and sources", async () => {
    const { worker, factory } = fakeFactory();
    const seen: string[] = [];
    const run = createSandbox(factory).run({ source: "x", onOutput: (t) => seen.push(t) });
    worker.emit({ type: "stdout", text: "a" });
    worker.emit({ type: "stdout", text: "b\n" });
    worker.emit({
      ...done,
      ok: false,
      errors: [
        {
          kind: "RuntimeError",
          code: "division_by_zero",
          message: "Divisão por zero.",
          line: 1,
          column: 9,
          length: 5,
          file: "<input>",
        },
      ],
    });
    const result = await run.result;
    expect(seen).toEqual(["a", "b\n"]);
    if (result.status !== "done") {
      throw new Error(`unexpected status ${result.status}`);
    }
    expect(result.output).toBe("ab\n");
    expect(result.steps).toBe(7);
    expect(result.errors[0]?.code).toBe("division_by_zero");
    expect(formatErrors(result.errors, result.sources)).toContain(
      "Erro de execução em <input>:1:9",
    );
    expect(worker.terminations).toBe(1);
  });

  it("ignores foreign messages and anything after the run settled", async () => {
    const { worker, factory } = fakeFactory();
    const seen: string[] = [];
    const run = createSandbox(factory).run({ source: "x", onOutput: (t) => seen.push(t) });
    worker.emit("garbage");
    worker.emit({ type: "cancel" });
    worker.emit(done);
    worker.emit({ type: "stdout", text: "late" });
    worker.emit(done);
    worker.fail({ reason: "crashed", message: "late" });
    expect(await run.result).toMatchObject({ status: "done", output: "" });
    expect(seen).toEqual([]);
    expect(worker.terminations).toBe(1);
  });

  it("rejects when the worker reports an unexpected exception", async () => {
    const { worker, factory } = fakeFactory();
    const run = createSandbox(factory).run({ source: "x" });
    worker.emit({ type: "error", name: "RangeError", message: "Invalid limit" });
    await expect(run.result).rejects.toMatchObject({
      name: "RangeError",
      message: "Invalid limit",
    });
    expect(worker.terminations).toBe(1);
  });

  it("rejects, and stops the worker, when the output callback throws", async () => {
    const { worker, factory } = fakeFactory();
    const run = createSandbox(factory).run({
      source: "x",
      onOutput: () => {
        throw new Error("a consola falhou");
      },
    });
    worker.emit({ type: "stdout", text: "a" });
    await expect(run.result).rejects.toThrow("a consola falhou");
    expect(worker.terminations).toBe(1);
    const second = fakeFactory();
    const other = createSandbox(second.factory).run({
      source: "x",
      onOutput: () => {
        throw "texto"; // eslint-disable-line @typescript-eslint/only-throw-error
      },
    });
    second.worker.emit({ type: "stdout", text: "a" });
    await expect(other.result).rejects.toThrow("texto");
  });

  it("rejects when posting to the worker fails", async () => {
    const { worker, factory } = fakeFactory();
    worker.postMessage = (): void => {
      throw new Error("DataCloneError");
    };
    await expect(createSandbox(factory).run({ source: "x" }).result).rejects.toThrow(
      "DataCloneError",
    );
    const second = fakeFactory();
    second.worker.postMessage = (): void => {
      throw "falhou"; // eslint-disable-line @typescript-eslint/only-throw-error
    };
    await expect(createSandbox(second.factory).run({ source: "x" }).result).rejects.toThrow(
      "falhou",
    );
  });

  it("maps worker failures to out_of_memory and crashed, keeping the output", async () => {
    const first = fakeFactory();
    const oom = createSandbox(first.factory).run({ source: "x" });
    first.worker.emit({ type: "stdout", text: "parcial" });
    first.worker.fail({ reason: "out_of_memory", message: "oom" });
    expect(await oom.result).toEqual({ status: "out_of_memory", output: "parcial" });

    const second = fakeFactory();
    const crash = createSandbox(second.factory).run({ source: "x" });
    second.worker.fail({ reason: "crashed", message: "boom" });
    expect(await crash.result).toEqual({ status: "crashed", message: "boom", output: "" });
    expect(second.worker.terminations).toBe(1);
  });

  it("times out, terminating the worker and keeping the partial output", async () => {
    const { worker, factory } = fakeFactory();
    const run = createSandbox(factory).run({ source: "x", timeoutMs: 20 });
    worker.emit({ type: "stdout", text: "antes\n" });
    expect(await run.result).toEqual({ status: "timeout", timeoutMs: 20, output: "antes\n" });
    expect(worker.terminations).toBe(1);
  });

  it("cancels: terminates the worker, keeps the output and is idempotent", async () => {
    const { worker, factory } = fakeFactory();
    const run = createSandbox(factory).run({ source: "x", timeoutMs: 60_000 });
    worker.emit({ type: "stdout", text: "um\n" });
    run.cancel();
    run.cancel();
    expect(await run.result).toEqual({ status: "cancelled", output: "um\n" });
    expect(worker.terminations).toBe(1);
  });

  it("cancel after the run ended changes nothing", async () => {
    const { worker, factory } = fakeFactory();
    const run = createSandbox(factory).run({ source: "x" });
    worker.emit(done);
    run.cancel();
    expect((await run.result).status).toBe("done");
    expect(worker.terminations).toBe(1);
  });

  it("clears its timer when the run ends before the timeout", async () => {
    vi.useFakeTimers();
    try {
      const { worker, factory } = fakeFactory();
      const run = createSandbox(factory).run({ source: "x" });
      expect(vi.getTimerCount()).toBe(1);
      worker.emit(done);
      await run.result;
      expect(vi.getTimerCount()).toBe(0);
      expect(DEFAULT_TIMEOUT_MS).toBe(5000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses the default timeout", async () => {
    vi.useFakeTimers();
    try {
      const { factory } = fakeFactory();
      const run = createSandbox(factory).run({ source: "x" });
      vi.advanceTimersByTime(DEFAULT_TIMEOUT_MS - 1);
      vi.advanceTimersByTime(1);
      expect(await run.result).toMatchObject({ status: "timeout", timeoutMs: DEFAULT_TIMEOUT_MS });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("run (invalid options)", () => {
  it.each([[0], [-1], [Number.NaN], [Number.POSITIVE_INFINITY]])(
    "rejects timeoutMs %s before creating a worker",
    (timeoutMs) => {
      const spawn = vi.fn(fakeFactory().factory);
      expect(() => createSandbox(spawn).run({ source: "x", timeoutMs })).toThrow(RangeError);
      expect(spawn).not.toHaveBeenCalled();
    },
  );

  it("rejects invalid limits and invalid files before creating a worker", () => {
    const spawn = vi.fn(fakeFactory().factory);
    const sandbox = createSandbox(spawn);
    expect(() => sandbox.run({ source: "x", limits: { maxSteps: 0 } })).toThrow(RangeError);
    expect(() => sandbox.run({ source: "x", files: { "../fora.vx": "" } })).toThrow(TypeError);
    expect(spawn).not.toHaveBeenCalled();
  });
});

describe("run (both sides, in one thread)", () => {
  it("runs a program end to end through the real protocol", async () => {
    const sandbox = createSandbox(loopbackFactory());
    const seen: string[] = [];
    const result = await sandbox.run({
      file: "main.vx",
      source: 'importar "./util" como u\nmostrar(u.nome)\nmostrar(1 / 0)',
      files: { "util.vx": 'exportar constante nome = "util"' },
      onOutput: (text) => seen.push(text),
    }).result;
    if (result.status !== "done") {
      throw new Error(`unexpected status ${result.status}`);
    }
    expect(result.ok).toBe(false);
    expect(result.output).toBe("util\n");
    expect(seen.join("")).toBe("util\n");
    expect(result.errors[0]).toMatchObject({ code: "division_by_zero", file: "main.vx", line: 3 });
    expect([...result.sources.keys()]).toEqual(["main.vx", "util.vx"]);
  });

  it("keeps simultaneous runs apart", async () => {
    const sandbox = createSandbox(loopbackFactory());
    const results = await Promise.all(
      ["1", "2", "3"].map((n) => sandbox.run({ source: `mostrar(${n})` }).result),
    );
    expect(results.map((r) => r.output)).toEqual(["1\n", "2\n", "3\n"]);
  });
});
