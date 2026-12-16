import { describe, expect, it } from "vitest";
import { parse, type Span } from "../src/index.js";

interface Spanned {
  readonly span: Span;
}

function isSpanned(value: unknown): value is Spanned {
  if (value === null || typeof value !== "object" || !("span" in value)) {
    return false;
  }
  const span = value.span;
  return (
    span !== null &&
    typeof span === "object" &&
    "start" in span &&
    "end" in span &&
    typeof span.start === "number" &&
    typeof span.end === "number"
  );
}

/** Nearest spanned descendants of `value` (arrays and plain wrappers are looked through). */
function spannedChildren(value: unknown): Spanned[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => spannedChildren(item));
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  const found: Spanned[] = [];
  for (const [key, child] of Object.entries(value)) {
    if (key === "span" || key === "argsSpan" || key === "specifierSpan") {
      continue;
    }
    if (isSpanned(child)) {
      found.push(child);
    } else {
      found.push(...spannedChildren(child));
    }
  }
  return found;
}

function check(node: Spanned, path: string): void {
  expect(node.span.start <= node.span.end).toBe(true);
  expect(node.span.line).toBeGreaterThanOrEqual(1);
  expect(node.span.column).toBeGreaterThanOrEqual(1);
  for (const child of spannedChildren(node)) {
    expect(child.span.start >= node.span.start && child.span.end <= node.span.end).toBe(true);
    check(child, `${path}/child`);
  }
}

const PROGRAMS = [
  'importar { a, b } de "m"\nimportar "x" como y',
  "exportar função f(a, b = a + 1) {\n  se a { retornar } senão se b { parar } senão { continuar }\n}",
  'variável m = { "k": [1, 2, { "n": "t{x}u" }], "z": -1 }\nm["k"][0] = m.z',
  "enquanto (a ou b) e não c { para i em intervalo(0, 3) { f(i)(i)[0].x = 1 } }",
  'variável s = "um {a + b} dois {f("x")} três"',
  "a = b = c\n(a)\n(a + b) * c",
];

describe("AST span invariants", () => {
  it.each(PROGRAMS)("every child span lies inside its parent: %s", (source) => {
    const result = parse(source);
    expect(result.errors).toHaveLength(0);
    check(result.program, "program");
  });
});
