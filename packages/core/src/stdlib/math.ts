import type { NativeFunction } from "../interpreter/values.js";
import { defineNative, expectNumber, numberResult } from "./args.js";

/**
 * The `matematica` / `math` module (docs/spec.md §7).
 *
 * Responsibility: numeric helpers. Every result goes through `numberResult`, so NaN and
 *   infinities (`raiz(-1)`, `potencia(0, -1)`) are reported as errors and `-0` becomes `0`.
 * Errors: wrong argument types; results that are not finite numbers.
 * Dependencies: argument helpers and JavaScript's `Math`.
 * Invariants: functions are pure except `aleatorio`, which only uses the injected random source.
 */

/** Rounds half away from zero (`arredondar(2.5)` is 3 and `arredondar(-2.5)` is -3). */
function roundHalfAwayFromZero(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value));
}

function unary(name: string, alias: string, operation: (value: number) => number): NativeFunction {
  return defineNative({ name, alias, minArity: 1, maxArity: 1 }, (context, args, self) =>
    numberResult(context, operation(expectNumber(context, self, args, 1))),
  );
}

/** Folds all arguments (at least one number) with `pick`, naming the position on type errors. */
function extreme(
  name: string,
  alias: string,
  pick: (a: number, b: number) => number,
): NativeFunction {
  return defineNative(
    { name, alias, minArity: 1, maxArity: Number.POSITIVE_INFINITY },
    (context, args, self) => {
      let best = expectNumber(context, self, args, 1);
      for (let position = 2; position <= args.length; position++) {
        best = pick(best, expectNumber(context, self, args, position));
      }
      return numberResult(context, best);
    },
  );
}

export const MATH_FUNCTIONS: readonly NativeFunction[] = [
  unary("raiz", "sqrt", Math.sqrt),
  defineNative(
    { name: "potencia", alias: "pow", minArity: 2, maxArity: 2 },
    (context, args, self) =>
      numberResult(
        context,
        Math.pow(expectNumber(context, self, args, 1), expectNumber(context, self, args, 2)),
      ),
  ),
  unary("absoluto", "abs", Math.abs),
  unary("arredondar", "round", roundHalfAwayFromZero),
  unary("piso", "floor", Math.floor),
  unary("teto", "ceil", Math.ceil),
  extreme("minimo", "min", Math.min),
  extreme("maximo", "max", Math.max),
  defineNative({ name: "aleatorio", alias: "random", minArity: 0, maxArity: 0 }, (context) =>
    numberResult(context, context.random()),
  ),
];

export const MATH_CONSTANTS: Readonly<Record<string, number>> = { PI: Math.PI };
