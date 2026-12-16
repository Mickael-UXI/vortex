import { describe, expect, it } from "vitest";
import { VortexError } from "../src/index.js";
import { runError, runVx } from "./helpers.js";

describe("call stack of runtime errors (docs/spec.md §5.4, §8.1)", () => {
  it("lists active calls innermost first, with the function name and the call position", async () => {
    const source = `função a(x) { retornar b(x) }
função b(x) { retornar c(x) }
função c(x) { retornar x / 0 }
a(1)`;
    const error = await runError(source);
    expect(error.code).toBe("division_by_zero");
    expect(error.callStack).toEqual([
      { fn: "c", line: 2, column: 24 },
      { fn: "b", line: 1, column: 24 },
      { fn: "a", line: 4, column: 1 },
    ]);
  });

  it("has no callStack property at all for errors outside functions", async () => {
    const error = await runError("mostrar(1 / 0)");
    expect("callStack" in error).toBe(false);
    expect(error.callStack).toBeUndefined();
  });

  it("has no callStack for lexical, syntax and semantic errors", async () => {
    for (const source of ['"aberto', "variável = 1", "zzz"]) {
      const ran = await runVx(source);
      expect(ran.errors[0] !== undefined && "callStack" in ran.errors[0]).toBe(false);
    }
  });

  it("is empty again after a function returns (no stale frames)", async () => {
    const error = await runError("função ok() { retornar 1 }\nok()\nok()\nmostrar(1 / 0)");
    expect(error.callStack).toBeUndefined();
  });

  it("includes a function that is called from a loop, with the call position", async () => {
    const error = await runError(
      "função f(i) { retornar 10 / i }\npara i em [1, 0] {\n  mostrar(f(i))\n}",
    );
    expect(error.callStack).toEqual([{ fn: "f", line: 3, column: 11 }]);
    expect(error.line).toBe(1);
  });

  it("includes only user functions when a native function fails inside them", async () => {
    const error = await runError("função f() { retornar tamanho() }\nf()");
    expect(error.code).toBe("wrong_arity");
    expect(error.callStack).toEqual([{ fn: "f", line: 2, column: 1 }]);
    const native = await runError("função g() { retornar intervalo(0, 5, 0) }\ng()");
    expect(native.code).toBe("range_step_zero");
    expect(native.callStack).toEqual([{ fn: "g", line: 2, column: 1 }]);
  });

  it("includes the callee frame for errors raised while evaluating a default value", async () => {
    const error = await runError("função f(a = 1 / 0) { }\nf()");
    expect(error.code).toBe("division_by_zero");
    expect(error.callStack).toEqual([{ fn: "f", line: 2, column: 1 }]);
  });

  it("follows closures: the frame is the called function's own name", async () => {
    const source = `função fabrica() {
  função interna() { retornar 1 / 0 }
  retornar interna
}
constante f = fabrica()
f()`;
    const error = await runError(source);
    expect(error.callStack).toEqual([{ fn: "interna", line: 6, column: 1 }]);
  });

  it("shows recursion as repeated frames, innermost first", async () => {
    const error = await runError(
      "função f(n) { se n == 0 { retornar 1 / n } retornar f(n - 1) }\nf(2)",
    );
    expect(error.code).toBe("division_by_zero");
    expect(error.callStack?.map((frame) => frame.fn)).toEqual(["f", "f", "f"]);
    expect(error.callStack?.map((frame) => `${frame.line}:${frame.column}`)).toEqual([
      "1:53",
      "1:53",
      "2:1",
    ]);
  });

  it("attaches the stack to limit errors too", async () => {
    const error = await runError("função f() { enquanto verdadeiro { } }\nf()", {
      limits: { maxSteps: 50 },
    });
    expect(error.code).toBe("limit_steps");
    expect(error.callStack).toEqual([{ fn: "f", line: 2, column: 1 }]);
  });

  it("is frozen and independent of later calls", async () => {
    const error = await runError("função f() { retornar 1 / 0 }\nf()");
    expect(Object.isFrozen(error.callStack)).toBe(true);
    expect(error).toBeInstanceOf(VortexError);
  });

  it("uses the same frame format in both languages (names are the user's own)", async () => {
    const pt = await runError("função falha() { retornar 1 / 0 }\nfalha()", { lang: "pt" });
    const en = await runError("fn falha() { return 1 / 0 }\nfalha()", { lang: "en" });
    expect(pt.callStack).toEqual(en.callStack);
  });
});

describe("maximum call depth (docs/spec.md §9)", () => {
  it("stops infinite recursion with a RuntimeError and a full call stack", async () => {
    const error = await runError("função f() { retornar f() }\nf()");
    expect(error).toMatchObject({
      kind: "RuntimeError",
      code: "limit_call_depth",
      message: "O programa excedeu a profundidade máxima de 500 chamadas.",
    });
    expect(error.hint).toContain("caso de paragem");
    expect(error.callStack).toHaveLength(500);
    expect(error.callStack?.[0]).toEqual({ fn: "f", line: 1, column: 23 });
    expect(error.callStack?.at(-1)).toEqual({ fn: "f", line: 2, column: 1 });
  });

  it("allows exactly maxCallDepth nested calls and rejects one more", async () => {
    const source = (n: number): string => `função r(n) { se n > 0 { r(n - 1) } }\nr(${n})`;
    const limits = { maxCallDepth: 10 };
    expect((await runVx(source(9), { limits })).ok).toBe(true);
    const error = await runError(source(10), { limits });
    expect(error.code).toBe("limit_call_depth");
    expect(error.callStack).toHaveLength(10);
  });

  it("counts only active calls: many sequential calls are fine", async () => {
    const source = "função f() { }\npara i em intervalo(0, 1000) { f() }";
    expect((await runVx(source, { limits: { maxCallDepth: 2 } })).ok).toBe(true);
  });

  it("restores the depth after an error is caught by the runner (independent runs)", async () => {
    const source = "função f() { retornar f() }\nf()";
    const first = await runVx(source, { limits: { maxCallDepth: 5 } });
    const second = await runVx(source, { limits: { maxCallDepth: 5 } });
    expect(first.errors[0]?.callStack).toHaveLength(5);
    expect(second.errors[0]?.callStack).toHaveLength(5);
  });

  it("explains the limit in English", async () => {
    const error = await runError("fn f() { return f() }\nf()", {
      lang: "en",
      limits: { maxCallDepth: 3 },
    });
    expect(error.message).toBe("The program exceeded the maximum call depth of 3.");
    expect(error.hint).toBe("Check whether a recursion has no base case.");
  });

  it("mutual infinite recursion is also stopped", async () => {
    const error = await runError("função a() { retornar b() }\nfunção b() { retornar a() }\na()", {
      limits: { maxCallDepth: 6 },
    });
    expect(error.callStack?.map((frame) => frame.fn)).toEqual(["b", "a", "b", "a", "b", "a"]);
    expect(error.callStack).toHaveLength(6);
  });

  it("turns a JavaScript stack overflow into a clean error that keeps the call stack", async () => {
    const body = "[[[[[[[[(1 + (2 * (3 + f(n - 1))))]]]]]]]] [0][0][0][0][0][0][0][0]";
    const source = `função f(n) { se n > 0 { retornar ${body} } retornar 0 }\nf(499)`;
    const error = await runError(source, {
      limits: { maxCallDepth: 100_000, maxSteps: 100_000_000 },
    });
    expect(error.code).toBe("limit_native_stack");
    expect(error.message).toBe("A expressão está demasiado aninhada para ser avaliada.");
    expect(error.callStack?.length).toBeGreaterThan(10);
  });
});
