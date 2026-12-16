import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  createBufferOutput,
  createMemoryResolver,
  formatError,
  run,
  type ErrorKind,
  type Lang,
  type Limits,
} from "../src/index.js";

/**
 * One program per error code. Guarantees that every code the compiler can produce
 * (1) really is produced by some program, (2) has a non-empty message in both languages that
 * differ from each other, (3) keeps the same position and `code` whatever the language and
 * (4) renders without leaking `undefined`/`[object ...]`/TypeScript internals.
 */
interface Entry {
  readonly kind: ErrorKind;
  readonly source: string;
  readonly limits?: Partial<Limits>;
  /** Virtual files for the module resolver; without it the program runs with no resolver. */
  readonly files?: Readonly<Record<string, string>>;
}

const HUGE = "9".repeat(200);

const CATALOG: Readonly<Record<string, Entry>> = {
  // ---- lexer ----
  "lex:unexpected_character": { kind: "LexError", source: "variável x = @\n" },
  "lex:unterminated_string": { kind: "LexError", source: 'mostrar("abc)\n' },
  "lex:invalid_escape": { kind: "LexError", source: 'mostrar("a\\qb")\n' },
  "lex:unterminated_block_comment": { kind: "LexError", source: "/* nunca fecha\n" },
  "lex:number_followed_by_letters": { kind: "LexError", source: "mostrar(3abc)\n" },
  "lex:number_out_of_range": { kind: "LexError", source: `mostrar(${"9".repeat(400)})\n` },
  "lex:bang_operator": { kind: "LexError", source: "se !x { }\n" },
  "lex:logical_symbol": { kind: "LexError", source: "se a && b { }\n" },
  // ---- parser ----
  "parse:expected_expression": { kind: "ParseError", source: "variável x = ;\n" },
  "parse:expected_token": { kind: "ParseError", source: "mostrar(1\n" },
  "parse:expected_block": { kind: "ParseError", source: "se verdadeiro mostrar(1)\n" },
  "parse:expected_name": { kind: "ParseError", source: "variável = 3\n" },
  "parse:keyword_as_identifier": { kind: "ParseError", source: "variável se = 3\n" },
  "parse:expected_statement_end": { kind: "ParseError", source: "mostrar(1) mostrar(2)\n" },
  "parse:invalid_assignment_target": { kind: "ParseError", source: "1 = 2\n" },
  "parse:required_after_optional": { kind: "ParseError", source: "função f(a = 1, b) { }\n" },
  "parse:const_requires_initializer": { kind: "ParseError", source: "constante x\n" },
  "parse:empty_interpolation": { kind: "ParseError", source: 'mostrar("a{}b")\n' },
  "parse:unexpected_in_interpolation": { kind: "ParseError", source: 'mostrar("a{a b}c")\n' },
  "parse:export_not_declaration": { kind: "ParseError", source: "exportar 1\n" },
  "parse:export_not_top_level": { kind: "ParseError", source: "{ exportar variável x = 1 }\n" },
  "parse:import_target": { kind: "ParseError", source: "importar 1\n" },
  "parse:import_interpolated": { kind: "ParseError", source: 'importar "a{b}"\n' },
  "parse:invalid_map_key": { kind: "ParseError", source: "variável m = { a: 1 }\n" },
  "parse:unexpected_else": { kind: "ParseError", source: "senão { }\n" },
  // ---- resolver ----
  "resolve:duplicate_declaration": {
    kind: "ResolveError",
    source: "variável a = 1\nvariável a = 2\n",
  },
  "resolve:assign_to_constant": { kind: "ResolveError", source: "constante a = 1\na = 2\n" },
  "resolve:assign_to_immutable": { kind: "ResolveError", source: "função f() { }\nf = 1\n" },
  "resolve:undeclared_variable": { kind: "ResolveError", source: "mostrar(x)\n" },
  "resolve:use_before_declaration": {
    kind: "ResolveError",
    source: "mostrar(a)\nvariável a = 1\n",
  },
  "resolve:return_outside_function": { kind: "ResolveError", source: "retornar 1\n" },
  "resolve:break_outside_loop": { kind: "ResolveError", source: "parar\n" },
  "resolve:import_not_top_level": {
    kind: "ResolveError",
    source: 'se verdadeiro { importar "m" }\n',
  },
  "resolve:unknown_module": { kind: "ResolveError", source: 'importar "matematic"\n' },
  "resolve:unknown_export": {
    kind: "ResolveError",
    source: 'importar { raiiz } de "matematica"\n',
  },
  "resolve:invalid_namespace_name": { kind: "ResolveError", source: 'importar "./meu-modulo"\n' },
  "resolve:module_not_found": {
    kind: "ResolveError",
    source: 'importar "./nao-existe" como m\n',
    files: {},
  },
  "resolve:circular_import": {
    kind: "ResolveError",
    source: 'importar "./catalogo" como c\n',
    files: { "catalogo.vx": "" },
  },
  "resolve:modules_unavailable": { kind: "ResolveError", source: 'importar "./m" como m\n' },
  // ---- runtime ----
  "runtime:invalid_operands": { kind: "RuntimeError", source: 'mostrar(1 + "a")\n' },
  "runtime:invalid_operand": { kind: "RuntimeError", source: 'mostrar(-"a")\n' },
  "runtime:division_by_zero": { kind: "RuntimeError", source: "mostrar(1 / 0)\n" },
  "runtime:number_out_of_range": { kind: "RuntimeError", source: `mostrar(${HUGE} * ${HUGE})\n` },
  "runtime:not_callable": { kind: "RuntimeError", source: "1()\n" },
  "runtime:wrong_arity": { kind: "RuntimeError", source: "função f(a) { }\nf()\n" },
  "runtime:not_iterable": { kind: "RuntimeError", source: "para i em 5 { }\n" },
  "runtime:not_indexable": { kind: "RuntimeError", source: "mostrar(5[0])\n" },
  "runtime:index_type": { kind: "RuntimeError", source: "mostrar([1][verdadeiro])\n" },
  "runtime:index_not_integer": { kind: "RuntimeError", source: "mostrar([1][0.5])\n" },
  "runtime:index_negative": { kind: "RuntimeError", source: "mostrar([1][-1])\n" },
  "runtime:index_out_of_range": { kind: "RuntimeError", source: "mostrar([1][5])\n" },
  "runtime:map_key_not_text": { kind: "RuntimeError", source: 'mostrar({"a": 1}[1])\n' },
  "runtime:text_assignment": { kind: "RuntimeError", source: 'variável s = "ab"\ns[0] = "x"\n' },
  "runtime:member_unsupported": { kind: "RuntimeError", source: "variável l = []\nmostrar(l.x)\n" },
  "runtime:uninitialized_variable": {
    kind: "RuntimeError",
    source: "função f() { retornar a }\nf()\nvariável a = 1\n",
  },
  "runtime:limit_call_depth": {
    kind: "RuntimeError",
    source: "função f() { retornar f() }\nf()\n",
  },
  "runtime:limit_steps": {
    kind: "RuntimeError",
    source: "enquanto verdadeiro { }\n",
    limits: { maxSteps: 1000 },
  },
  "runtime:limit_output": {
    kind: "RuntimeError",
    source: 'mostrar("abcdefgh")\n',
    limits: { maxOutputBytes: 3 },
  },
  "runtime:limit_collection": {
    kind: "RuntimeError",
    source: 'variável s = "a"\nenquanto verdadeiro { s = s + s }\n',
    limits: { maxCollectionSize: 10 },
  },
  "runtime:argument_type": { kind: "RuntimeError", source: 'mostrar(intervalo("a", 2))\n' },
  "runtime:argument_not_integer": { kind: "RuntimeError", source: "mostrar(intervalo(0.5, 3))\n" },
  "runtime:range_step_zero": { kind: "RuntimeError", source: "mostrar(intervalo(0, 5, 0))\n" },
  "runtime:length_unsupported": { kind: "RuntimeError", source: "mostrar(tamanho(5))\n" },
  "runtime:unknown_member": {
    kind: "RuntimeError",
    source: 'importar "matematica"\nmostrar(matematica.raiiz(4))\n',
  },
  "runtime:namespace_readonly": {
    kind: "RuntimeError",
    source: 'importar "matematica"\nmatematica.PI = 3\n',
  },
  "runtime:sort_unsupported": {
    kind: "RuntimeError",
    source: 'importar "lista"\nmostrar(lista.ordenar([1, "a"]))\n',
  },
  "runtime:join_not_text": {
    kind: "RuntimeError",
    source: 'importar "texto"\nmostrar(texto.juntar(["a", 2]))\n',
  },
  "runtime:argument_empty": {
    kind: "RuntimeError",
    source: 'importar "texto"\nmostrar(texto.substituir("a", "", "b"))\n',
  },
  "runtime:number_unsupported": { kind: "RuntimeError", source: "mostrar(numero([]))\n" },
};

/**
 * Codes that exist in the message tables but cannot be produced by a whole program today
 * (they are defensive branches); each one says why. Remove an entry as soon as a program
 * triggers it.
 */
const UNREACHABLE: Readonly<Record<string, string>> = {
  "runtime:undefined_variable":
    "the resolver rejects undeclared names before execution (spec §5.2)",
  "runtime:assign_to_constant": "the resolver rejects assignments to constants before execution",
  "runtime:module_not_loaded":
    "only reachable by calling the interpreter without a module graph; run() loads or rejects every import first",
  "runtime:limit_native_stack":
    "needs a host-dependent JavaScript stack overflow; covered in limits tests",
};

/** Every `readonly code: "x"` declared in the message tables, qualified as `stage:code`. */
function declaredCodes(): Set<string> {
  const codes = new Set<string>();
  for (const stage of ["lex", "parse", "resolve", "runtime"]) {
    const text = readFileSync(`${import.meta.dirname}/../src/errors/${stage}-messages.ts`, "utf8");
    for (const match of text.matchAll(/readonly code: "([a-z_]+)"/g)) {
      codes.add(`${stage}:${match[1] ?? ""}`);
    }
  }
  return codes;
}

async function resultFor(entry: Entry, lang: Lang) {
  return run(entry.source, {
    file: "catalogo.vx",
    lang,
    output: createBufferOutput(),
    ...(entry.limits === undefined ? {} : { limits: entry.limits }),
    ...(entry.files === undefined ? {} : { resolver: createMemoryResolver(entry.files) }),
  });
}

describe("error catalog", () => {
  it("covers every declared error code (or explains why not)", () => {
    const covered = new Set([...Object.keys(CATALOG), ...Object.keys(UNREACHABLE)]);
    expect([...declaredCodes()].filter((code) => !covered.has(code))).toEqual([]);
    expect(Object.keys(UNREACHABLE).filter((code) => !declaredCodes().has(code))).toEqual([]);
  });

  it.each(Object.entries(CATALOG))("%s", async (code, entry) => {
    const [ptRun, enRun] = [await resultFor(entry, "pt"), await resultFor(entry, "en")];
    const [pt, en] = [ptRun.errors, enRun.errors];
    const bare = code.slice(code.indexOf(":") + 1);
    const first = pt.find((error) => error.code === bare);
    const firstEn = en.find((error) => error.code === bare);
    expect(first, `${code} not produced in pt: ${pt.map((e) => e.code).join()}`).toBeDefined();
    expect(firstEn, `${code} not produced in en: ${en.map((e) => e.code).join()}`).toBeDefined();
    if (first === undefined || firstEn === undefined) {
      return;
    }
    expect(first.kind).toBe(entry.kind);
    expect([first.line, first.column, first.length]).toEqual([
      firstEn.line,
      firstEn.column,
      firstEn.length,
    ]);
    expect(first.message.length).toBeGreaterThan(0);
    expect(first.message).not.toBe(firstEn.message);
    for (const [error, lang] of [
      [first, "pt"],
      [firstEn, "en"],
    ] as const) {
      const text = formatError(error, ptRun.sources, { lang });
      expect(text).not.toMatch(/undefined|\[object|\bat .*\.ts:\d+/);
      expect(text.split("\n")[0]).toContain(`${error.file}:${error.line}:${error.column}`);
    }
  });
});
