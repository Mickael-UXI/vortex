import { typeOf } from "../interpreter/values.js";
import type {
  ListValue,
  NativeContext,
  NativeFunction,
  Value,
  ValueType,
} from "../interpreter/values.js";

/**
 * Argument validation shared by the native functions (docs/spec.md §7).
 *
 * Responsibility: turn "argument N is not a number/text/list/function" and "result is not
 *   finite" into located `RuntimeError`s through `NativeContext.fail`, and give natives a way to
 *   name themselves in those errors.
 * Errors: every `expect*` function either returns a value of the requested type or never returns.
 * Dependencies: interpreter value types only.
 * Invariants: positions are 1-based (they are shown to people); the function is named in the
 *   language of the run, as the user wrote it.
 */

/** What defines a native function, without its implementation. */
export interface NativeSpec {
  readonly name: string;
  readonly alias: string;
  readonly minArity: number;
  readonly maxArity: number;
}

/**
 * Builds a {@link NativeFunction} whose implementation receives the function itself, so argument
 * errors can name it without repeating the name in every call.
 */
export function defineNative(
  spec: NativeSpec,
  implementation: (context: NativeContext, args: readonly Value[], self: NativeFunction) => Value,
): NativeFunction {
  const self: NativeFunction = {
    ...spec,
    call: (context, args) => implementation(context, args, self),
  };
  return self;
}

/** The name of `fn` in the language of the run. */
export function nameIn(context: NativeContext, fn: NativeSpec): string {
  return context.lang === "pt" ? fn.name : fn.alias;
}

function mismatch(
  context: NativeContext,
  fn: NativeSpec,
  position: number,
  expected: ValueType,
  value: Value | undefined,
): never {
  return context.fail({
    code: "argument_type",
    fn: nameIn(context, fn),
    position,
    expected,
    received: value === undefined ? "null" : typeOf(value),
  });
}

/** Argument `position` (1-based) as a number. */
export function expectNumber(
  context: NativeContext,
  fn: NativeSpec,
  args: readonly Value[],
  position: number,
): number {
  const value = args[position - 1];
  return typeof value === "number" ? value : mismatch(context, fn, position, "number", value);
}

/** Argument `position` as an integer number. */
export function expectInteger(
  context: NativeContext,
  fn: NativeSpec,
  args: readonly Value[],
  position: number,
): number {
  const value = expectNumber(context, fn, args, position);
  return Number.isInteger(value)
    ? value
    : context.fail({ code: "argument_not_integer", fn: nameIn(context, fn), position });
}

/** Argument `position` as a text. */
export function expectText(
  context: NativeContext,
  fn: NativeSpec,
  args: readonly Value[],
  position: number,
): string {
  const value = args[position - 1];
  return typeof value === "string" ? value : mismatch(context, fn, position, "text", value);
}

/** Argument `position` as a text that is not empty. */
export function expectNonEmptyText(
  context: NativeContext,
  fn: NativeSpec,
  args: readonly Value[],
  position: number,
): string {
  const value = expectText(context, fn, args, position);
  return value === ""
    ? context.fail({ code: "argument_empty", fn: nameIn(context, fn), position })
    : value;
}

/** Argument `position` as a list. */
export function expectList(
  context: NativeContext,
  fn: NativeSpec,
  args: readonly Value[],
  position: number,
): ListValue {
  const value = args[position - 1];
  if (value !== null && value !== undefined && typeof value === "object" && value.kind === "list") {
    return value;
  }
  return mismatch(context, fn, position, "list", value);
}

/** Argument `position` as something callable (a user or native function). */
export function expectCallable(
  context: NativeContext,
  fn: NativeSpec,
  args: readonly Value[],
  position: number,
): Value {
  const value = args[position - 1];
  if (
    value !== null &&
    value !== undefined &&
    typeof value === "object" &&
    (value.kind === "function" || value.kind === "native")
  ) {
    return value;
  }
  return mismatch(context, fn, position, "function", value);
}

/** Rejects NaN and infinities (docs/spec.md §4.2) and normalises `-0` to `0`. */
export function numberResult(context: NativeContext, result: number): number {
  if (!Number.isFinite(result)) {
    return context.fail({ code: "number_out_of_range" });
  }
  return result === 0 ? 0 : result;
}

/** A new list holding `items`, after checking the size limit. */
export function newList(context: NativeContext, items: Value[]): ListValue {
  context.checkSize(items.length);
  return { kind: "list", items };
}
