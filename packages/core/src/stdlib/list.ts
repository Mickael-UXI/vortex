import { isTruthy, typeOf } from "../interpreter/values.js";
import type { NativeContext, NativeFunction, Value } from "../interpreter/values.js";
import { defineNative, expectCallable, expectList, newList } from "./args.js";

/**
 * The `lista` / `list` module (docs/spec.md §7).
 *
 * Responsibility: list helpers. `adicionar` and `remover` mutate the list they receive;
 *   `ordenar` and `inverter` return a NEW list; `mapear`, `filtrar` and `reduzir` call a Vortex
 *   function through `NativeContext.call` (D-44), so the callback is subject to the same limits
 *   and appears in the call stack like any other call.
 * Errors: wrong argument types, invalid indexes in `remover`, lists `ordenar` cannot order.
 * Dependencies: argument helpers and value helpers only.
 * Invariants: callbacks iterate over a snapshot taken before the first call, so a callback that
 *   mutates the list cannot make the iteration endless (same rule as `para`, §5.5); callbacks
 *   receive the element only (and the accumulator first, for `reduzir`), never an index (D-42).
 */

/** Validates `index` for `remover` with the same errors as `lista[i]` (§4.4). */
function expectIndex(context: NativeContext, index: Value | undefined, length: number): number {
  if (typeof index !== "number") {
    return context.fail({
      code: "index_type",
      container: "list",
      type: index === undefined ? "null" : typeOf(index),
    });
  }
  if (!Number.isInteger(index)) {
    return context.fail({ code: "index_not_integer", index });
  }
  if (index < 0) {
    return context.fail({ code: "index_negative", index });
  }
  if (index >= length) {
    return context.fail({ code: "index_out_of_range", index, length });
  }
  return index;
}

/** `sort` needs numbers only or texts only; anything else is reported with the offending types. */
function sortedItems(context: NativeContext, items: readonly Value[]): Value[] {
  const [first] = items;
  if (first === undefined) {
    return [];
  }
  const numbers = items.filter((item): item is number => typeof item === "number");
  if (numbers.length === items.length) {
    return numbers.sort((a, b) => a - b);
  }
  const texts = items.filter((item): item is string => typeof item === "string");
  if (texts.length === items.length) {
    // Same order as the `<` operator on texts: by UTF-16 code unit (docs/spec.md §4.3).
    return texts.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }
  const type = typeOf(first);
  const other = items.map(typeOf).find((candidate) => candidate !== type);
  return context.fail({ code: "sort_unsupported", type, mixedWith: other });
}

export const LIST_FUNCTIONS: readonly NativeFunction[] = [
  defineNative(
    { name: "adicionar", alias: "push", minArity: 2, maxArity: 2 },
    (context, args, self) => {
      const list = expectList(context, self, args, 1);
      context.checkSize(list.items.length + 1);
      list.items.push(args[1] ?? null);
      return null;
    },
  ),
  defineNative(
    { name: "remover", alias: "remove", minArity: 2, maxArity: 2 },
    (context, args, self) => {
      const list = expectList(context, self, args, 1);
      const index = expectIndex(context, args[1], list.items.length);
      return list.items.splice(index, 1)[0] ?? null;
    },
  ),
  defineNative(
    { name: "mapear", alias: "map", minArity: 2, maxArity: 2 },
    (context, args, self) => {
      const snapshot = [...expectList(context, self, args, 1).items];
      const callback = expectCallable(context, self, args, 2);
      return newList(
        context,
        snapshot.map((item) => context.call(callback, [item])),
      );
    },
  ),
  defineNative(
    { name: "filtrar", alias: "filter", minArity: 2, maxArity: 2 },
    (context, args, self) => {
      const snapshot = [...expectList(context, self, args, 1).items];
      const callback = expectCallable(context, self, args, 2);
      return newList(
        context,
        snapshot.filter((item) => isTruthy(context.call(callback, [item]))),
      );
    },
  ),
  defineNative(
    { name: "reduzir", alias: "reduce", minArity: 3, maxArity: 3 },
    (context, args, self) => {
      const snapshot = [...expectList(context, self, args, 1).items];
      const callback = expectCallable(context, self, args, 2);
      let accumulator = args[2] ?? null;
      for (const item of snapshot) {
        accumulator = context.call(callback, [accumulator, item]);
      }
      return accumulator;
    },
  ),
  defineNative(
    { name: "ordenar", alias: "sort", minArity: 1, maxArity: 1 },
    (context, args, self) =>
      newList(context, sortedItems(context, expectList(context, self, args, 1).items)),
  ),
  defineNative(
    { name: "inverter", alias: "reverse", minArity: 1, maxArity: 1 },
    (context, args, self) =>
      newList(context, [...expectList(context, self, args, 1).items].reverse()),
  ),
];
