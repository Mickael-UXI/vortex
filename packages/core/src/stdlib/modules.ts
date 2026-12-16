import { nativeValue } from "../interpreter/values.js";
import type { Lang } from "../lang.js";
import type { ModuleValue, NativeFunction, Value } from "../interpreter/values.js";
import { LIST_FUNCTIONS } from "./list.js";
import { MATH_CONSTANTS, MATH_FUNCTIONS } from "./math.js";
import { TEXT_FUNCTIONS } from "./text.js";
import { TIME_FUNCTIONS } from "./time.js";

/**
 * Registry of the standard library modules that `importar "nome"` can load (docs/spec.md §6, §7).
 *
 * Responsibility: describe each module (names, functions, constants), look modules up by name or
 *   English alias, and build the read-only namespace value a program receives.
 * Input/output: names in, descriptors or {@link ModuleValue}s out.
 * Errors: none; unknown names give `undefined` and the caller decides how to report them (the
 *   resolver does, with a "did you mean" suggestion).
 * Dependencies: the module implementations; no interpreter state.
 * Invariants: module and member names are unique within their scope (both languages share one
 *   table, so `raiz` and `sqrt` are two names of one member); a namespace built twice from the
 *   same descriptor has the same members.
 */
export interface StdlibModule {
  /** Portuguese name, e.g. `matematica`. */
  readonly name: string;
  /** English alias, e.g. `math`. */
  readonly alias: string;
  readonly functions: readonly NativeFunction[];
  /** Numeric constants (same name in both languages). */
  readonly constants: Readonly<Record<string, number>>;
}

export const STDLIB_MODULES: readonly StdlibModule[] = [
  { name: "matematica", alias: "math", functions: MATH_FUNCTIONS, constants: MATH_CONSTANTS },
  { name: "texto", alias: "text", functions: TEXT_FUNCTIONS, constants: {} },
  { name: "lista", alias: "list", functions: LIST_FUNCTIONS, constants: {} },
  { name: "tempo", alias: "time", functions: TIME_FUNCTIONS, constants: {} },
];

/**
 * `true` when `specifier` names a user file (starts with `./`, `../` or `/`); every other
 * specifier is a simple name and refers to a standard library module (docs/spec.md §6).
 */
export function isFileSpecifier(specifier: string): boolean {
  return specifier.startsWith("./") || specifier.startsWith("../") || specifier.startsWith("/");
}

/** Looks a module up by its Portuguese name or English alias. */
export function findStdlibModule(specifier: string): StdlibModule | undefined {
  return STDLIB_MODULES.find((module) => module.name === specifier || module.alias === specifier);
}

/** Module names in `lang`, in a stable order. */
export function stdlibModuleNames(lang: Lang): string[] {
  return STDLIB_MODULES.map((module) => (lang === "pt" ? module.name : module.alias));
}

/** Every importable member name of `module`, Portuguese names and English aliases together. */
export function moduleMemberNames(module: StdlibModule): string[] {
  return [
    ...module.functions.flatMap((fn) => [fn.name, fn.alias]),
    ...Object.keys(module.constants),
  ];
}

/** The namespace value of `module`; both names of a function share one function value. */
export function createModuleValue(module: StdlibModule): ModuleValue {
  const members = new Map<string, Value>();
  for (const fn of module.functions) {
    const value = nativeValue(fn);
    members.set(fn.name, value);
    members.set(fn.alias, value);
  }
  for (const [name, value] of Object.entries(module.constants)) {
    members.set(name, value);
  }
  return { kind: "module", name: module.name, alias: module.alias, members };
}
