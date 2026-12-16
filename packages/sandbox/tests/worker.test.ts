import { describe, expect, it } from "vitest";
import { execute, serve } from "../src/worker.js";
import type { DoneMessage, WorkerMessage } from "../src/protocol.js";

async function collect(request: Parameters<typeof execute>[0]): Promise<WorkerMessage[]> {
  const messages: WorkerMessage[] = [];
  await execute(request, (message) => messages.push(message));
  return messages;
}

function doneOf(messages: readonly WorkerMessage[]): DoneMessage {
  const last = messages.at(-1);
  if (last?.type !== "done") {
    throw new Error(`expected a done message, got ${JSON.stringify(last)}`);
  }
  return last;
}

describe("execute", () => {
  it("streams stdout in order and ends with done", async () => {
    const messages = await collect({ type: "run", source: 'mostrar("a")\nmostrar("b")' });
    expect(messages.map((m) => m.type)).toEqual(["stdout", "stdout", "done"]);
    const text = messages.flatMap((m) => (m.type === "stdout" ? [m.text] : [])).join("");
    expect(text).toBe("a\nb\n");
    expect(doneOf(messages)).toMatchObject({ ok: true, errors: [], steps: 4 });
  });

  it("reports the errors of the program as data in done, not as an error message", async () => {
    const done = doneOf(await collect({ type: "run", source: "mostrar(x)", file: "p.vx" }));
    expect(done.ok).toBe(false);
    expect(done.errors).toHaveLength(1);
    expect(done.errors[0]).toMatchObject({ code: "undeclared_variable", file: "p.vx", line: 1 });
    expect(done.sources).toEqual([["p.vx", "mostrar(x)"]]);
  });

  it("applies lang and limits", async () => {
    const done = doneOf(
      await collect({
        type: "run",
        source: "enquanto verdadeiro { }",
        lang: "en",
        limits: { maxSteps: 50 },
      }),
    );
    expect(done.errors[0]?.code).toBe("limit_steps");
    expect(done.errors[0]?.message).toContain("exceeded");
  });

  it("serves user modules from the virtual files", async () => {
    const messages = await collect({
      type: "run",
      file: "main.vx",
      source: 'importar { dobro } de "./util"\nmostrar(dobro(21))',
      files: { "util.vx": "exportar função dobro(n) { retornar n * 2 }" },
    });
    expect(messages.flatMap((m) => (m.type === "stdout" ? [m.text] : [])).join("")).toBe("42\n");
    expect(doneOf(messages).sources.map(([path]) => path)).toEqual(["main.vx", "util.vx"]);
  });

  it("turns a host-level mistake into an error message instead of throwing", async () => {
    const invalidLimits = await collect({ type: "run", source: "", limits: { maxSteps: 0 } });
    expect(invalidLimits).toEqual([expect.objectContaining({ type: "error", name: "RangeError" })]);
    const invalidFiles = await collect({ type: "run", source: "", files: { "../x.vx": "" } });
    expect(invalidFiles).toEqual([expect.objectContaining({ type: "error", name: "TypeError" })]);
  });

  it("names a thrown value that is not an Error", async () => {
    const messages: WorkerMessage[] = [];
    await execute({ type: "run", source: "" }, (message) => {
      messages.push(message);
      if (message.type === "done") {
        throw "boom"; // eslint-disable-line @typescript-eslint/only-throw-error
      }
    });
    expect(messages.at(-1)).toEqual({ type: "error", name: "Error", message: "boom" });
  });
});

describe("serve", () => {
  function endpoint(): {
    posted: WorkerMessage[];
    send(data: unknown): void;
    done(): Promise<void>;
  } {
    const posted: WorkerMessage[] = [];
    let listener: ((data: unknown) => void) | undefined;
    serve({
      post: (message) => posted.push(message),
      onMessage: (l) => {
        listener = l;
      },
    });
    return {
      posted,
      send: (data) => listener?.(data),
      done: async () => {
        for (let i = 0; i < 50 && !posted.some((m) => m.type === "done"); i++) {
          await Promise.resolve();
        }
      },
    };
  }

  it("runs the first run message and ignores everything else", async () => {
    const worker = endpoint();
    worker.send("not a message");
    worker.send({ type: "cancel" });
    worker.send({ type: "run", source: 'mostrar("1")' });
    worker.send({ type: "run", source: 'mostrar("2")' });
    await worker.done();
    const text = worker.posted.flatMap((m) => (m.type === "stdout" ? [m.text] : [])).join("");
    expect(text).toBe("1\n");
    expect(worker.posted.filter((m) => m.type === "done")).toHaveLength(1);
  });
});
