import { typeOf } from "../interpreter/values.js";
import type { NativeFunction } from "../interpreter/values.js";
import { defineNative, expectList, expectNonEmptyText, expectText, newList } from "./args.js";

/**
 * The `texto` / `text` module (docs/spec.md §7).
 *
 * Responsibility: text helpers. Texts are sequences of UTF-16 code units, as everywhere in
 *   Vortex; case conversion and `aparar` use JavaScript's locale-independent rules (D-42).
 * Errors: wrong argument types; `substituir` with an empty search text; `juntar` with a list that
 *   has something other than texts; results above the collection size limit.
 * Dependencies: argument helpers only.
 * Invariants: functions never change their arguments; every produced text or list is checked
 *   against the size limit BEFORE it is built when its size can be computed cheaply.
 */

function transform(name: string, alias: string, change: (text: string) => string): NativeFunction {
  return defineNative({ name, alias, minArity: 1, maxArity: 1 }, (context, args, self) => {
    const result = change(expectText(context, self, args, 1));
    context.checkSize(result.length);
    return result;
  });
}

export const TEXT_FUNCTIONS: readonly NativeFunction[] = [
  transform("maiusculas", "upper", (text) => text.toUpperCase()),
  transform("minusculas", "lower", (text) => text.toLowerCase()),
  transform("aparar", "trim", (text) => text.trim()),
  defineNative(
    { name: "dividir", alias: "split", minArity: 2, maxArity: 2 },
    (context, args, self) => {
      const text = expectText(context, self, args, 1);
      const separator = expectText(context, self, args, 2);
      return newList(context, text.split(separator));
    },
  ),
  defineNative(
    { name: "juntar", alias: "join", minArity: 1, maxArity: 2 },
    (context, args, self) => {
      const list = expectList(context, self, args, 1);
      const separator = args.length > 1 ? expectText(context, self, args, 2) : "";
      const parts: string[] = [];
      let length = 0;
      for (const [index, item] of list.items.entries()) {
        if (typeof item !== "string") {
          return context.fail({ code: "join_not_text", index, type: typeOf(item) });
        }
        parts.push(item);
        length += item.length + (index > 0 ? separator.length : 0);
      }
      context.checkSize(length);
      return parts.join(separator);
    },
  ),
  defineNative(
    { name: "contem", alias: "contains", minArity: 2, maxArity: 2 },
    (context, args, self) =>
      expectText(context, self, args, 1).includes(expectText(context, self, args, 2)),
  ),
  defineNative(
    { name: "substituir", alias: "replace", minArity: 3, maxArity: 3 },
    (context, args, self) => {
      const text = expectText(context, self, args, 1);
      const search = expectNonEmptyText(context, self, args, 2);
      const replacement = expectText(context, self, args, 3);
      const parts = text.split(search);
      context.checkSize(text.length + (parts.length - 1) * (replacement.length - search.length));
      return parts.join(replacement);
    },
  ),
];
