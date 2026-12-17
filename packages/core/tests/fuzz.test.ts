import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  check,
  createBufferOutput,
  formatErrors,
  parse,
  run,
  tokenize,
  type VortexError,
} from "../src/index.js";

/**
 * Robustness: no input, however broken, may make the pipeline throw or produce a malformed error.
 *
 * The inputs are generated from a fixed seed, so a failure is reproducible: the test names the case
 * (`seed` and `index`) and prints the program. They come from two sources: the example programs
 * mutated at random (deleted, duplicated or swapped characters and tokens) and "token soup".
 */
const examplesRoot = `${import.meta.dirname}/../../../examples`;
const SEED = 0x5eed_c0de;
const MUTATED_CASES = 600;
const SOUP_CASES = 400;
const TYPED_CASES = 500;

/** Small deterministic PRNG (mulberry32), so the cases never change between runs. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function loadSeedPrograms(): string[] {
  const programs: string[] = [];
  for (const entry of readdirSync(examplesRoot).sort()) {
    if (entry.endsWith(".vx")) {
      programs.push(readFileSync(`${examplesRoot}/${entry}`, "utf8"));
    }
  }
  return programs;
}

const FRAGMENTS = [
  "variável",
  "constante",
  "função",
  "fn",
  "se",
  "senão",
  "enquanto",
  "para",
  "em",
  "retornar",
  "parar",
  "continuar",
  "importar",
  "exportar",
  "de",
  "como",
  "mostrar",
  "print",
  "verdadeiro",
  "falso",
  "nulo",
  "e",
  "ou",
  "não",
  "{",
  "}",
  "(",
  ")",
  "[",
  "]",
  ",",
  ":",
  ".",
  "=",
  "==",
  "!=",
  "<=",
  "+",
  "-",
  "*",
  "/",
  "%",
  '"',
  '"texto {x}"',
  "'",
  "\\",
  "//",
  "\n",
  "\r\n",
  "\t",
  " ",
  "0",
  "12.5",
  "1e999",
  "x",
  "nome",
  "é",
  "😀",
  "\u0000",
  "\u2028",
];

function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)] as T;
}

function mutate(random: () => number, source: string): string {
  let text = source;
  const edits = 1 + Math.floor(random() * 6);
  for (let i = 0; i < edits; i += 1) {
    const at = Math.floor(random() * (text.length + 1));
    switch (Math.floor(random() * 4)) {
      case 0:
        text = text.slice(0, at) + text.slice(at + 1 + Math.floor(random() * 3));
        break;
      case 1:
        text = text.slice(0, at) + pick(random, FRAGMENTS) + text.slice(at);
        break;
      case 2:
        text = text.slice(0, at) + text.slice(at, at + 8) + text.slice(at);
        break;
      default:
        text = text.slice(0, at);
        break;
    }
  }
  return text;
}

const LITERALS = ["0", "-1", "1e9", '"x"', "nulo", "[]", "{}", "verdadeiro", "0.5", '""'];
const OPERATORS = ["+", "-", "*", "/", "%", "<", "==", "e", "ou"];

/**
 * Keeps the syntax intact and only swaps literals and operators, so the program usually still
 * parses and fails (or not) at run time: type errors, division by zero, bad indexes and so on.
 */
function retype(random: () => number, source: string): string {
  let text = source;
  const edits = 1 + Math.floor(random() * 4);
  for (let i = 0; i < edits; i += 1) {
    const pattern = random() < 0.6 ? /\b\d+(?:\.\d+)?\b/g : /(?<= )[-+*/%](?= )/g;
    const matches = [...text.matchAll(pattern)];
    const match = matches.length === 0 ? undefined : pick(random, matches);
    if (match !== undefined) {
      const replacement = pick(random, pattern.source.startsWith("\\b") ? LITERALS : OPERATORS);
      text = text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length);
    }
  }
  return text;
}

function soup(random: () => number): string {
  const length = Math.floor(random() * 40);
  let text = "";
  for (let i = 0; i < length; i += 1) {
    text += pick(random, FRAGMENTS) + (random() < 0.5 ? " " : "");
  }
  return text;
}

function buildCases(): string[] {
  const random = createRandom(SEED);
  const seeds = loadSeedPrograms();
  const cases: string[] = [];
  for (let i = 0; i < MUTATED_CASES; i += 1) {
    cases.push(mutate(random, pick(random, seeds)));
  }
  for (let i = 0; i < TYPED_CASES; i += 1) {
    cases.push(retype(random, pick(random, seeds)));
  }
  for (let i = 0; i < SOUP_CASES; i += 1) {
    cases.push(soup(random));
  }
  return cases;
}

/** Why an error is malformed, or `undefined` when it respects the `VortexError` invariants. */
function malformed(error: VortexError, source: string): string | undefined {
  if (!Number.isInteger(error.line) || error.line < 1) return `line ${error.line}`;
  if (!Number.isInteger(error.column) || error.column < 1) return `column ${error.column}`;
  if (!Number.isInteger(error.length) || error.length < 1) return `length ${error.length}`;
  if (error.message.trim() === "") return "empty message";
  if (
    error.file === "<input>" &&
    error.line > source.split(/\r\n|\r|\n|\u2028|\u2029/).length + 1
  ) {
    return `line ${error.line} beyond the source`;
  }
  return undefined;
}

describe("robustness (seed 0x5eedc0de)", () => {
  const cases = buildCases();

  it("generates the planned number of cases", () => {
    expect(cases).toHaveLength(MUTATED_CASES + TYPED_CASES + SOUP_CASES);
  });

  it("tokenize, parse and check never throw and report well-formed errors", () => {
    cases.forEach((source, index) => {
      const context = `case ${index}: ${JSON.stringify(source)}`;
      const lexed = tokenize(source);
      expect(lexed.tokens.at(-1)?.type, context).toBe("EOF");
      const parsed = parse(source);
      const checked = check(source);
      for (const error of [...lexed.errors, ...parsed.errors, ...checked.errors]) {
        expect(malformed(error, source), `${context}\n${error.code}`).toBeUndefined();
      }
      // A program that checks clean must also parse clean.
      if (checked.ok) {
        expect(parsed.errors, context).toHaveLength(0);
      }
    });
  });

  it("run always settles within small limits and never throws", async () => {
    for (const [index, source] of cases.entries()) {
      const context = `case ${index}: ${JSON.stringify(source)}`;
      const output = createBufferOutput();
      const result = await run(source, {
        file: "fuzz.vx",
        output,
        limits: { maxSteps: 20_000, maxCallDepth: 50 },
      });
      expect(result.ok, context).toBe(result.errors.length === 0);
      for (const error of result.errors) {
        expect(malformed(error, source), `${context}\n${error.code}`).toBeUndefined();
      }
      // Rendering a diagnostic must not throw either, in both languages.
      if (!result.ok) {
        expect(() => formatErrors(result.errors, source), context).not.toThrow();
        expect(() => formatErrors(result.errors, source, { lang: "en" }), context).not.toThrow();
      }
    }
  });
});
