import { describe, expect, it } from "vitest";
import {
  createBufferOutput,
  Environment,
  Interpreter,
  runProgram,
  type Expr,
  type Program,
  type Span,
} from "../src/index.js";
import { parseOk } from "./helpers.js";

/**
 * These tests drive the interpreter on parsed programs WITHOUT running the resolver, to check the
 * defensive runtime guards that `run()` can never reach for valid programs.
 */
function direct(source: string): {
  errors: readonly { code: string; message: string }[];
  text: string;
} {
  const output = createBufferOutput();
  const result = runProgram(parseOk(source), { file: "d.vx", source, lang: "pt", output });
  return { errors: result.errors, text: output.text() };
}

const span: Span = { start: 0, end: 1, line: 1, column: 1 };

describe("runtime guards behind the resolver", () => {
  it("reports a name used before its declaration ran (temporal dead zone)", () => {
    const { errors } = direct("mostrar(x)\nvariável x = 1");
    expect(errors[0]).toMatchObject({
      code: "uninitialized_variable",
      message: "'x' usado antes de ser inicializado.",
    });
  });

  it("reports assigning to a name before its declaration ran", () => {
    expect(direct("x = 1\nvariável x").errors[0]?.code).toBe("uninitialized_variable");
  });

  it("reports an unknown name", () => {
    expect(direct("mostrar(fantasma)").errors[0]).toMatchObject({
      code: "undefined_variable",
      message: "'fantasma' não está definido.",
    });
    expect(direct("fantasma = 1").errors[0]?.code).toBe("undefined_variable");
  });

  it("refuses to assign to constants and built-ins", () => {
    expect(direct("constante c = 1\nc = 2").errors[0]).toMatchObject({
      code: "assign_to_constant",
    });
    expect(direct("mostrar = 1").errors[0]?.code).toBe("assign_to_constant");
  });

  it("treats a stray top-level `retornar` as the end of the program", () => {
    expect(direct('mostrar("a")\nretornar 5\nmostrar("b")').text).toBe("a\n");
    expect(direct("retornar").errors).toEqual([]);
  });

  it("stops a loop on `retornar` and propagates it out of nested loops", () => {
    expect(direct('para i em [1, 2] { mostrar(i)\nretornar }\nmostrar("fim")').text).toBe("1\n");
    expect(direct('enquanto verdadeiro { mostrar("x")\nretornar }\nmostrar("fim")').text).toBe(
      "x\n",
    );
    expect(direct('para i em [1] { se verdadeiro { retornar } }\nmostrar("fim")').text).toBe("");
  });

  it("hoists declarations of exported statements too", () => {
    expect(direct("exportar variável a = 1\nmostrar(a)").text).toBe("1\n");
    expect(direct("mostrar(a)\nexportar constante a = 1").errors[0]?.code).toBe(
      "uninitialized_variable",
    );
  });
});

describe("robustness", () => {
  it("turns a JavaScript stack overflow into a RuntimeError instead of crashing", () => {
    const one: Expr = { kind: "NumberLiteral", value: 1, span };
    let deep: Expr = one;
    for (let depth = 0; depth < 200_000; depth++) {
      deep = { kind: "Unary", operator: "-", operand: deep, span };
    }
    const program: Program = {
      kind: "Program",
      span,
      body: [{ kind: "ExpressionStatement", expression: deep, span }],
    };
    const result = runProgram(program, {
      file: "deep.vx",
      source: "x",
      lang: "pt",
      output: createBufferOutput(),
    });
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatchObject({ kind: "RuntimeError", code: "limit_native_stack" });
  });

  it("rethrows exceptions that are not Vortex errors (interpreter bugs must not be hidden)", () => {
    const num = (value: number): Expr => ({ kind: "NumberLiteral", value, span });
    const broken = {
      kind: "Binary",
      operator: "^",
      span,
      left: num(1),
      right: num(2),
    } as unknown as Expr;
    const program: Program = {
      kind: "Program",
      span,
      body: [{ kind: "ExpressionStatement", expression: broken, span }],
    };
    const options = { file: "x", source: "x", lang: "pt", output: createBufferOutput() } as const;
    expect(() => runProgram(program, options)).toThrow("unknown operator ^");
  });

  it("evaluates a single expression through the public `evaluate` method", () => {
    const interpreter = new Interpreter({
      file: "e.vx",
      source: "",
      lang: "pt",
      output: createBufferOutput(),
    });
    expect(interpreter.evaluate({ kind: "NumberLiteral", value: 7, span })).toBe(7);
    expect(interpreter.steps).toBe(0);
  });
});

describe("Environment", () => {
  it("looks names up through the parent chain and prefers the innermost binding", () => {
    const outer = new Environment();
    outer.define("x", 1, true);
    const inner = new Environment(outer);
    expect(inner.lookup("x")?.value).toBe(1);
    inner.define("x", 2, false);
    expect(inner.lookup("x")).toMatchObject({ value: 2, mutable: false, initialized: true });
    expect(outer.lookup("x")?.value).toBe(1);
    expect(inner.lookup("y")).toBeUndefined();
    expect(inner.parent).toBe(outer);
  });

  it("keeps hoisted names uninitialised until defined", () => {
    const env = new Environment();
    env.hoist("a", true);
    expect(env.lookup("a")).toMatchObject({ initialized: false, mutable: true });
    env.define("a", 5, true);
    expect(env.lookup("a")).toMatchObject({ initialized: true, value: 5 });
  });
});
