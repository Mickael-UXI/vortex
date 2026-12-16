import type { Lang } from "../lang.js";
import type { RuntimeProblem } from "../errors/runtime-messages.js";
import type { BlockStatement, Param } from "../parser/ast.js";
import type { ErrorSite } from "../errors/locate.js";
import type { Environment } from "./environment.js";

/**
 * Runtime value contract
 * ----------------------
 * Responsibility: the representation of Vortex values at run time and the pure operations on
 *   them that do not depend on the interpreter (type names, truthiness, equality, rendering).
 * Representation: `número` = JS number, `texto` = JS string, `booleano` = JS boolean,
 *   `nulo` = `null`; `lista` and `mapa` are mutable reference objects; functions are
 *   {@link NativeFunctionValue} (implemented in TypeScript) or {@link UserFunctionValue}
 *   (declared with `função`, carrying the environment it closes over).
 * Invariants: a number value is always finite and never `-0` (docs/spec.md §4.2); maps only
 *   have text keys and iterate in insertion order.
 * Dependencies: error message types only. No DOM, no Node.
 */

/** A mutable Vortex list. Equality is by identity. */
export interface ListValue {
  readonly kind: "list";
  readonly items: Value[];
}

/** A mutable Vortex map. Keys are texts; iteration order is insertion order. */
export interface MapValue {
  readonly kind: "map";
  readonly entries: Map<string, Value>;
}

/**
 * The namespace an `importar "modulo"` binds: a read-only table of members (docs/spec.md §4.4,
 * D-41). `name` is the Portuguese module name and `alias` the English one; both resolve to the
 * same module. For a user module (D-50) both are its canonical path and `members` is the snapshot
 * of its exports taken when it finished running. Equality is by identity.
 */
export interface ModuleValue {
  readonly kind: "module";
  readonly name: string;
  readonly alias: string;
  readonly members: ReadonlyMap<string, Value>;
}

/** What a native function can do to the running program. */
export interface NativeContext {
  /** Language of user-facing text (messages and `tipo()` names). */
  readonly lang: Lang;
  /** Writes to the injected `Output` (subject to the output limit). */
  write(text: string): void;
  /** Raises a `RuntimeError` located at the call being executed. Never returns. */
  fail(problem: RuntimeProblem): never;
  /** Fails with `limit_collection` when `size` exceeds the configured maximum. */
  checkSize(size: number): void;
  /**
   * Calls a Vortex function (user-defined or native) from native code, as `mapear` does with its
   * callback. It counts as a step, respects the call-depth limit and shows up in the call stack
   * at the place where the native function itself was called (D-44). Not a function → error.
   */
  call(callee: Value, args: readonly Value[]): Value;
  /** The injected random source, a number in `[0, 1)` (D-43). */
  random(): number;
  /** The injected clock: milliseconds since the Unix epoch (D-43). */
  now(): number;
}

/**
 * A function implemented in TypeScript. `name` is the Portuguese name and `alias` the English
 * one; both are bound to the same function value. `maxArity` is `Infinity` for variadic functions.
 * The interpreter validates arity before `call`, so `args.length` is within the declared range.
 */
export interface NativeFunction {
  readonly name: string;
  readonly alias: string;
  readonly minArity: number;
  readonly maxArity: number;
  call(context: NativeContext, args: readonly Value[]): Value;
}

export interface NativeFunctionValue {
  readonly kind: "native";
  readonly fn: NativeFunction;
}

/**
 * A function declared in Vortex. `closure` is the environment where the declaration was
 * executed (lexical capture); each call creates a fresh scope whose parent is `closure`.
 * Equality is by identity: every execution of a declaration creates a new value.
 */
export interface UserFunctionValue {
  readonly kind: "function";
  readonly name: string;
  readonly params: readonly Param[];
  readonly body: BlockStatement;
  readonly closure: Environment;
  /**
   * The file the function was declared in. While its body runs, errors are located in this file
   * (a function imported from a module keeps reporting the module's own lines, D-47).
   */
  readonly origin: ErrorSite;
  /** Number of parameters without a default value (they are always listed first). */
  readonly minArity: number;
}

export type Value =
  | number
  | string
  | boolean
  | null
  | ListValue
  | MapValue
  | NativeFunctionValue
  | UserFunctionValue
  | ModuleValue;

/** Canonical (English) names of the value types. */
export type ValueType =
  "number" | "text" | "boolean" | "null" | "list" | "map" | "function" | "module";

/** The type of `value`. */
export function typeOf(value: Value): ValueType {
  if (value === null) {
    return "null";
  }
  if (typeof value === "number") {
    return "number";
  }
  if (typeof value === "string") {
    return "text";
  }
  if (typeof value === "boolean") {
    return "boolean";
  }
  return value.kind === "native" ? "function" : value.kind;
}

/** Only `falso` and `nulo` are falsy (docs/spec.md §4.1). */
export function isTruthy(value: Value): boolean {
  return value !== false && value !== null;
}

/**
 * Strict equality (docs/spec.md §4.3): different types are never equal; primitives compare by
 * value; lists, maps and functions compare by identity.
 */
export function valuesEqual(left: Value, right: Value): boolean {
  return left === right;
}

/** Name of an anonymous function value (`função(x) { ... }`): identifiers are never empty. */
export const ANONYMOUS = "";

/** How a user function is named in messages, stack traces and `texto(f)`. */
export function functionLabel(name: string, lang: Lang): string {
  if (name !== ANONYMOUS) {
    return name;
  }
  return lang === "pt" ? "<anónima>" : "<anonymous>";
}

/** The module name shown in `lang`. */
export function moduleDisplayName(module: ModuleValue, lang: Lang): string {
  return lang === "pt" ? module.name : module.alias;
}

/** Wraps a native function as a value. */
export function nativeValue(fn: NativeFunction): NativeFunctionValue {
  return { kind: "native", fn };
}

/** The name a function is shown with in `lang`. */
export function nativeDisplayName(fn: NativeFunction, lang: Lang): string {
  return lang === "pt" ? fn.name : fn.alias;
}

const ESCAPES: Readonly<Record<string, string>> = {
  "\\": "\\\\",
  '"': '\\"',
  "\n": "\\n",
  "\t": "\\t",
  "\r": "\\r",
  "{": "\\{",
};

/** A text as it appears inside lists and maps: quoted, with the language's escapes. */
export function quoteText(text: string): string {
  return `"${text.replace(/[\\"\n\t\r{]/g, (char) => ESCAPES[char] ?? char)}"`;
}

function formatNumber(value: number): string {
  return Object.is(value, -0) ? "0" : String(value);
}

function render(value: Value, lang: Lang, nested: boolean, visiting: Set<object>): string {
  if (value === null) {
    return lang === "pt" ? "nulo" : "null";
  }
  if (typeof value === "number") {
    return formatNumber(value);
  }
  if (typeof value === "string") {
    return nested ? quoteText(value) : value;
  }
  if (typeof value === "boolean") {
    return lang === "pt" ? (value ? "verdadeiro" : "falso") : String(value);
  }
  if (value.kind === "function") {
    if (value.name === ANONYMOUS) {
      return lang === "pt" ? "<função anónima>" : "<anonymous function>";
    }
    return lang === "pt" ? `<função ${value.name}>` : `<function ${value.name}>`;
  }
  if (value.kind === "module") {
    const name = moduleDisplayName(value, lang);
    return lang === "pt" ? `<módulo ${name}>` : `<module ${name}>`;
  }
  if (value.kind === "native") {
    const name = nativeDisplayName(value.fn, lang);
    return lang === "pt" ? `<função nativa ${name}>` : `<native function ${name}>`;
  }
  if (visiting.has(value)) {
    return value.kind === "list" ? "[...]" : "{...}";
  }
  visiting.add(value);
  try {
    if (value.kind === "list") {
      return `[${value.items.map((item) => render(item, lang, true, visiting)).join(", ")}]`;
    }
    const parts = [...value.entries].map(
      ([key, item]) => `${quoteText(key)}: ${render(item, lang, true, visiting)}`,
    );
    return `{${parts.join(", ")}}`;
  } finally {
    visiting.delete(value);
  }
}

/**
 * Text representation of a value (docs/spec.md §4.5): what `texto(x)`, `mostrar` and string
 * interpolation produce. Cyclic structures are cut with `[...]` / `{...}`.
 */
export function stringify(value: Value, lang: Lang): string {
  return render(value, lang, false, new Set<object>());
}
