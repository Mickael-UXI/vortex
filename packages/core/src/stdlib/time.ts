import type { NativeFunction } from "../interpreter/values.js";
import { defineNative } from "./args.js";

/**
 * The `tempo` / `time` module (docs/spec.md §7).
 *
 * Responsibility: the current time, read ONLY through the injected clock (`NativeContext.now`),
 *   so programs that use it are testable and the core never touches the host clock directly.
 * Errors: none (an invalid clock is a bug of the host, reported by the interpreter).
 * Dependencies: argument helpers only.
 */
export const TIME_FUNCTIONS: readonly NativeFunction[] = [
  defineNative({ name: "agora", alias: "now", minArity: 0, maxArity: 0 }, (context) =>
    context.now(),
  ),
];
