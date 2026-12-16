import { describe, expect, it } from "vitest";
import { VortexError } from "@vortex-lang/core";
import { isHostMessage, isWorkerMessage } from "../src/protocol.js";
import { fromWireError, toWireError } from "../src/serialize.js";

describe("wire guards", () => {
  it("accepts well-formed worker messages", () => {
    expect(isWorkerMessage({ type: "stdout", text: "oi" })).toBe(true);
    expect(isWorkerMessage({ type: "done", ok: true, errors: [], steps: 3, sources: [] })).toBe(
      true,
    );
    expect(isWorkerMessage({ type: "error", name: "RangeError", message: "x" })).toBe(true);
  });

  it.each([
    ["null", null],
    ["a string", "stdout"],
    ["no type", { text: "oi" }],
    ["an unknown type", { type: "cancel" }],
    ["stdout without text", { type: "stdout", text: 1 }],
    ["done without errors", { type: "done", ok: true, steps: 1, sources: [] }],
    ["done with a wrong ok", { type: "done", ok: "yes", errors: [], steps: 1, sources: [] }],
    ["error without a name", { type: "error", message: "x" }],
  ])("rejects %s", (_name, value) => {
    expect(isWorkerMessage(value)).toBe(false);
  });

  it("accepts a run request and nothing else as a host message", () => {
    expect(isHostMessage({ type: "run", source: "mostrar(1)" })).toBe(true);
    expect(isHostMessage({ type: "run" })).toBe(false);
    expect(isHostMessage({ type: "stdout", text: "x" })).toBe(false);
    expect(isHostMessage(undefined)).toBe(false);
  });
});

describe("error serialisation", () => {
  const full = new VortexError({
    kind: "RuntimeError",
    code: "division_by_zero",
    message: "Divisão por zero.",
    line: 2,
    column: 12,
    length: 5,
    file: "util.vx",
    hint: "Verifica o divisor.",
    callStack: [
      { fn: "dividir", line: 4, column: 12, file: "main.vx" },
      { fn: "media", line: 7, column: 9 },
    ],
  });
  const bare = new VortexError({
    kind: "ParseError",
    code: "expected_expression",
    message: "Esperava uma expressão.",
    line: 1,
    column: 24,
    length: 1,
    file: "main.vx",
  });

  it("round-trips every field, also through structuredClone", () => {
    const back = fromWireError(structuredClone(toWireError(full)));
    expect(back).toBeInstanceOf(VortexError);
    expect(back).toMatchObject({
      kind: "RuntimeError",
      code: "division_by_zero",
      message: "Divisão por zero.",
      line: 2,
      column: 12,
      length: 5,
      file: "util.vx",
      hint: "Verifica o divisor.",
    });
    expect(back.callStack).toEqual([
      { fn: "dividir", line: 4, column: 12, file: "main.vx" },
      { fn: "media", line: 7, column: 9 },
    ]);
  });

  it("keeps optional fields absent, not undefined", () => {
    const wire = toWireError(bare);
    expect("hint" in wire).toBe(false);
    expect("callStack" in wire).toBe(false);
    const back = fromWireError(wire);
    expect("hint" in back).toBe(false);
    expect("callStack" in back).toBe(false);
  });

  it("produces JSON-safe data", () => {
    expect(JSON.parse(JSON.stringify(toWireError(full)))).toEqual(toWireError(full));
  });
});
