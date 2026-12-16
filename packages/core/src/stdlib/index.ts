import { stringify, typeOf, nativeValue } from "../interpreter/values.js";
import type { NativeFunction, Value } from "../interpreter/values.js";
import type { ValueType } from "../interpreter/values.js";
import { defineNative, expectInteger } from "./args.js";

/**
 * Global native functions (docs/spec.md §7, "Globais").
 *
 * Responsibility: the always-available functions `mostrar`, `tipo`, `tamanho`, `texto`,
 *   `numero` and `intervalo` (each with its English alias).
 * Errors: wrong argument types and invalid values are reported through `NativeContext.fail`.
 * Dependencies: interpreter value types only.
 * Invariants: every function validates its own argument types; arity is validated by the
 *   interpreter from `minArity`/`maxArity`.
 * The `matematica`, `texto`, `lista` and `tempo` modules live in their own files and are
 *   registered in `modules.ts`.
 */

/** Names returned by `tipo(x)` in Portuguese (no accents, docs/spec.md §7). */
const PT_TYPE_NAMES: Readonly<Record<ValueType, string>> = {
  number: "numero",
  text: "texto",
  boolean: "booleano",
  null: "nulo",
  list: "lista",
  map: "mapa",
  function: "funcao",
  module: "modulo",
};

const NUMBER_TEXT = /^[+-]?[0-9]+(?:\.[0-9]+)?$/;

/** `numero(texto)`: the syntax of docs/spec.md §2.4 with optional sign and surrounding spaces. */
export function parseNumberText(text: string): number | null {
  const trimmed = text.trim();
  if (!NUMBER_TEXT.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value)) {
    return null;
  }
  return value === 0 ? 0 : value;
}

const show: NativeFunction = {
  name: "mostrar",
  alias: "print",
  minArity: 0,
  maxArity: Number.POSITIVE_INFINITY,
  call(context, args) {
    context.write(`${args.map((arg) => stringify(arg, context.lang)).join(" ")}\n`);
    return null;
  },
};

const typeFunction: NativeFunction = {
  name: "tipo",
  alias: "type",
  minArity: 1,
  maxArity: 1,
  call(context, args) {
    const type = typeOf(args[0] ?? null);
    return context.lang === "en" ? type : PT_TYPE_NAMES[type];
  },
};

const lengthFunction: NativeFunction = {
  name: "tamanho",
  alias: "length",
  minArity: 1,
  maxArity: 1,
  call(context, args) {
    const value = args[0] ?? null;
    if (typeof value === "string") {
      return value.length;
    }
    if (value !== null && typeof value === "object") {
      if (value.kind === "list") {
        return value.items.length;
      }
      if (value.kind === "map") {
        return value.entries.size;
      }
    }
    return context.fail({ code: "length_unsupported", type: typeOf(value) });
  },
};

const stringFunction: NativeFunction = {
  name: "texto",
  alias: "string",
  minArity: 1,
  maxArity: 1,
  call(context, args) {
    const text = stringify(args[0] ?? null, context.lang);
    context.checkSize(text.length);
    return text;
  },
};

const numberFunction: NativeFunction = {
  name: "numero",
  alias: "number",
  minArity: 1,
  maxArity: 1,
  call(context, args) {
    const value = args[0] ?? null;
    if (typeof value === "number") {
      return value;
    }
    if (typeof value === "string") {
      return parseNumberText(value);
    }
    return context.fail({ code: "number_unsupported", type: typeOf(value) });
  },
};

const rangeFunction = defineNative(
  { name: "intervalo", alias: "range", minArity: 2, maxArity: 3 },
  (context, args, self) => {
    const start = expectInteger(context, self, args, 1);
    const stop = expectInteger(context, self, args, 2);
    const step = args.length > 2 ? expectInteger(context, self, args, 3) : 1;
    if (step === 0) {
      return context.fail({ code: "range_step_zero" });
    }
    const distance = step > 0 ? stop - start : start - stop;
    const count = distance <= 0 ? 0 : Math.ceil(distance / Math.abs(step));
    context.checkSize(count);
    const items: Value[] = [];
    for (let index = 0; index < count; index++) {
      items.push(start + index * step);
    }
    return { kind: "list", items };
  },
);

/** The global native functions, in a stable order. */
export const GLOBAL_FUNCTIONS: readonly NativeFunction[] = [
  show,
  typeFunction,
  lengthFunction,
  stringFunction,
  numberFunction,
  rangeFunction,
];

/** Every global name (Portuguese names and English aliases). */
export function globalNames(): string[] {
  return GLOBAL_FUNCTIONS.flatMap((fn) => [fn.name, fn.alias]);
}

/** The global functions as `[name, value]` pairs; both names of a function share one value. */
export function globalBindings(): [string, Value][] {
  return GLOBAL_FUNCTIONS.flatMap((fn): [string, Value][] => {
    const value = nativeValue(fn);
    return [
      [fn.name, value],
      [fn.alias, value],
    ];
  });
}
