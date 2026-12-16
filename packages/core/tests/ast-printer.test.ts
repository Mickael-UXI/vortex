import { describe, expect, it } from "vitest";
import {
  AstPrinter,
  acceptExpr,
  acceptStmt,
  parse,
  printProgram,
  type Expr,
  type ExprVisitor,
  type Node,
  type Stmt,
  type StmtVisitor,
} from "../src/index.js";
import { parseOk } from "./helpers.js";

/** Returns the `kind` of whatever node it visits: proves dispatch reaches the right method. */
class KindVisitor implements ExprVisitor<string>, StmtVisitor<string> {
  visitNumberLiteral = (): string => "NumberLiteral";
  visitStringLiteral = (): string => "StringLiteral";
  visitBooleanLiteral = (): string => "BooleanLiteral";
  visitNullLiteral = (): string => "NullLiteral";
  visitIdentifier = (): string => "Identifier";
  visitListLiteral = (): string => "ListLiteral";
  visitMapLiteral = (): string => "MapLiteral";
  visitUnary = (): string => "Unary";
  visitBinary = (): string => "Binary";
  visitLogical = (): string => "Logical";
  visitAssign = (): string => "Assign";
  visitCall = (): string => "Call";
  visitIndex = (): string => "Index";
  visitMember = (): string => "Member";
  visitFunctionExpression = (): string => "FunctionExpression";
  visitVarDeclaration = (): string => "VarDeclaration";
  visitConstDeclaration = (): string => "ConstDeclaration";
  visitFunctionDeclaration = (): string => "FunctionDeclaration";
  visitExportDeclaration = (): string => "ExportDeclaration";
  visitBlock = (): string => "Block";
  visitIf = (): string => "If";
  visitWhile = (): string => "While";
  visitFor = (): string => "For";
  visitReturn = (): string => "Return";
  visitBreak = (): string => "Break";
  visitContinue = (): string => "Continue";
  visitImport = (): string => "Import";
  visitExpressionStatement = (): string => "ExpressionStatement";
}

const EVERY_NODE = `importar "m" como m
exportar função f(a, b = 1) {
  se a { retornar } senão { parar }
}
constante k = 1
variável v = [1, "s{k}", verdadeiro, falso, nulo, { "a": 2 }]
enquanto v e não k { continuar }
para i em v { v[0] = -i + v.x * f(1) % 2 ou 3 / 4 }
`;

/** Collects every spanned node reachable from `value`. */
function collect(value: unknown, into: Node[]): void {
  if (Array.isArray(value)) {
    for (const item of value) {
      collect(item, into);
    }
  } else if (value !== null && typeof value === "object") {
    if (
      "kind" in value &&
      "span" in value &&
      typeof value.kind === "string" &&
      value.kind !== "text" &&
      value.kind !== "interpolation"
    ) {
      into.push(value as Node);
    }
    for (const child of Object.values(value)) {
      collect(child, into);
    }
  }
}

describe("visitor dispatch", () => {
  it("reaches the visitor method matching every expression and statement kind", () => {
    const nodes: Node[] = [];
    collect(parseOk(EVERY_NODE), nodes);
    const visitor = new KindVisitor();
    const seen = new Set<string>();
    for (const node of nodes) {
      if (node.kind === "Program") {
        continue;
      }
      const isStatement = [
        "VarDeclaration",
        "ConstDeclaration",
        "FunctionDeclaration",
        "ExportDeclaration",
        "Block",
        "If",
        "While",
        "For",
        "Return",
        "Break",
        "Continue",
        "Import",
        "ExpressionStatement",
      ].includes(node.kind);
      const result = isStatement
        ? acceptStmt(node as Stmt, visitor)
        : acceptExpr(node as Expr, visitor);
      expect(result).toBe(node.kind);
      seen.add(node.kind);
    }
    expect([...seen].sort()).toEqual(
      [
        "NumberLiteral",
        "StringLiteral",
        "BooleanLiteral",
        "NullLiteral",
        "Identifier",
        "ListLiteral",
        "MapLiteral",
        "Unary",
        "Binary",
        "Logical",
        "Assign",
        "Call",
        "Index",
        "Member",
        "VarDeclaration",
        "ConstDeclaration",
        "FunctionDeclaration",
        "ExportDeclaration",
        "Block",
        "If",
        "While",
        "For",
        "Return",
        "Break",
        "Continue",
        "Import",
        "ExpressionStatement",
      ].sort(),
    );
  });
});

describe("AstPrinter", () => {
  it("prints a program with one top-level statement per line", () => {
    const program = parseOk("variável x = 1 + 2 * 3\nmostrar(x)");
    expect(printProgram(program)).toBe("(program\n  (var x (+ 1 (* 2 3)))\n  (call mostrar x))");
  });

  it("prints an empty program", () => {
    expect(printProgram(parseOk(""))).toBe("(program)");
  });

  it("breaks long forms across lines and keeps them deterministic", () => {
    const source =
      "função muitoLonga(parametroUm, parametroDois) { retornar parametroUm + parametroDois }";
    const printed = new AstPrinter().printProgram(parseOk(source));
    expect(printed).toBe(
      [
        "(program",
        "  (fn",
        "    muitoLonga",
        "    (params parametroUm parametroDois)",
        "    (block (return (+ parametroUm parametroDois)))))",
      ].join("\n"),
    );
    expect(new AstPrinter().printProgram(parseOk(source))).toBe(printed);
  });

  it("prints every node kind without throwing", () => {
    const printed = printProgram(parseOk(EVERY_NODE));
    for (const fragment of [
      '(import "m" (as m))',
      "(export",
      "(fn",
      "(params a (b = 1))",
      "(return)",
      "(break)",
      "(continue)",
      '(map "a" 2)',
      "(str ",
      "true",
      "false",
      "null",
      "(not k)",
      "(and v (not k))",
      "(or ",
      "(index v 0)",
      "(. v x)",
    ]) {
      expect(printed).toContain(fragment);
    }
  });

  it("is available through parse() on a program with errors (best-effort tree)", () => {
    const result = parse("variável a = 1\nvariável b = ;\nvariável c = 3");
    expect(result.errors).toHaveLength(1);
    expect(printProgram(result.program)).toBe("(program\n  (var a 1)\n  (var c 3))");
  });
});
