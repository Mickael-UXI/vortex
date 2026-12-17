import { describe, expect, it } from "vitest";
import type { SandboxResult } from "@vortex-lang/sandbox";
import { createRunner, type RunEvents } from "../src/lib/runner.js";
import { fakeFactory, loopbackFactory } from "./support.js";

interface Recorded {
  readonly events: RunEvents;
  readonly output: string[];
  readonly settled: Promise<SandboxResult>;
  readonly failures: string[];
}

function record(): Recorded {
  const output: string[] = [];
  const failures: string[] = [];
  let resolve: (result: SandboxResult) => void = () => undefined;
  const settled = new Promise<SandboxResult>((done) => {
    resolve = done;
  });
  return {
    output,
    failures,
    settled,
    events: {
      onOutput: (text) => output.push(text),
      onSettled: resolve,
      onFailure: (message) => failures.push(message),
    },
  };
}

describe("createRunner", () => {
  it("streams the output and settles with the result of the active file", async () => {
    const runner = createRunner(loopbackFactory());
    const seen = record();
    runner.start(
      {
        files: [{ name: "main.vx", text: 'mostrar("a")\nmostrar("b")' }],
        entry: "main.vx",
        lang: "pt",
      },
      seen.events,
    );
    const result = await seen.settled;
    expect(seen.output).toEqual(["a\n", "b\n"]);
    expect(result).toMatchObject({ status: "done", ok: true });
  });

  it("makes every file of the project importable from the entry", async () => {
    const runner = createRunner(loopbackFactory());
    const seen = record();
    runner.start(
      {
        files: [
          { name: "main.vx", text: 'importar { x } de "./util"\nmostrar(x)' },
          { name: "util.vx", text: "exportar constante x = 42" },
        ],
        entry: "main.vx",
        lang: "pt",
      },
      seen.events,
    );
    expect(await seen.settled).toMatchObject({ status: "done", ok: true });
    expect(seen.output.join("")).toBe("42\n");
  });

  it("runs the chosen entry, not the first file, and reports errors in the chosen language", async () => {
    const runner = createRunner(loopbackFactory());
    const seen = record();
    runner.start(
      {
        files: [
          { name: "main.vx", text: 'mostrar("principal")' },
          { name: "b.vx", text: "mostrar(inexistente)" },
        ],
        entry: "b.vx",
        lang: "en",
      },
      seen.events,
    );
    const result = await seen.settled;
    expect(result.status).toBe("done");
    if (result.status === "done") {
      expect(result.ok).toBe(false);
      expect(result.errors[0]?.file).toBe("b.vx");
      expect(result.errors[0]?.message).toContain("is not declared");
    }
    expect(seen.output).toEqual([]);
  });

  it("cancels by terminating the worker and settles as cancelled, once", async () => {
    const { workers, factory } = fakeFactory();
    const runner = createRunner(factory);
    const seen = record();
    const handle = runner.start(
      {
        files: [{ name: "main.vx", text: "enquanto verdadeiro { }" }],
        entry: "main.vx",
        lang: "pt",
      },
      seen.events,
    );
    expect(workers).toHaveLength(1);
    handle.cancel();
    handle.cancel();
    expect(await seen.settled).toMatchObject({ status: "cancelled" });
    expect(workers[0]?.terminations).toBe(1);
  });

  it("reports an unknown entry file as a failure without starting a worker", () => {
    const { workers, factory } = fakeFactory();
    const seen = record();
    const handle = createRunner(factory).start(
      { files: [], entry: "nope.vx", lang: "pt" },
      seen.events,
    );
    handle.cancel();
    expect(seen.failures).toEqual(["File not found: nope.vx"]);
    expect(workers).toHaveLength(0);
  });

  it("reports a factory that throws as a failure", () => {
    const seen = record();
    const runner = createRunner(() => {
      throw new Error("no workers here");
    });
    runner
      .start({ files: [{ name: "main.vx", text: "" }], entry: "main.vx", lang: "pt" }, seen.events)
      .cancel();
    expect(seen.failures).toEqual(["no workers here"]);
  });

  it("reports an unexpected worker exception as a failure", async () => {
    const { workers, factory } = fakeFactory();
    const seen = record();
    createRunner(factory).start(
      { files: [{ name: "main.vx", text: "" }], entry: "main.vx", lang: "pt" },
      seen.events,
    );
    workers[0]?.emit({ type: "error", name: "Error", message: "kaboom" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen.failures).toEqual(["kaboom"]);
  });

  it("describes a non-Error rejection", async () => {
    const { workers, factory } = fakeFactory();
    const seen = record();
    createRunner(factory).start(
      { files: [{ name: "main.vx", text: "" }], entry: "main.vx", lang: "pt" },
      seen.events,
    );
    workers[0]?.emit({ type: "error", name: "Weird", message: "text only" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen.failures.length).toBe(1);
  });
});
