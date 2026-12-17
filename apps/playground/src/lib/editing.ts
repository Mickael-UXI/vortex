import { INDENT } from "./config.js";

/**
 * Keyboard edits of the code editor (docs/spec.md D-65), as pure functions over the text and the
 * selection so they can be tested without a browser.
 *
 * A `<textarea>` value only uses `\n` as line break, so these functions do not handle `\r`.
 */

/** The text and the selection after an edit. */
export interface Edit {
  readonly value: string;
  readonly selectionStart: number;
  readonly selectionEnd: number;
}

function lineStartOf(value: string, offset: number): number {
  return value.lastIndexOf("\n", offset - 1) + 1;
}

/** Leading spaces/tabs of the line that starts at `lineStart`. */
function leadingWhitespace(value: string, lineStart: number): string {
  const match = /^[ \t]*/.exec(value.slice(lineStart));
  return match?.[0] ?? "";
}

/**
 * `Tab` and `Shift+Tab`. With no selection, `Tab` inserts one indent at the cursor and
 * `Shift+Tab` outdents the current line; with a selection, every line it touches is indented or
 * outdented (a last line that the selection only reaches at its very start is left alone).
 */
export function indentEdit(value: string, start: number, end: number, outdent: boolean): Edit {
  if (start === end && !outdent) {
    return {
      value: value.slice(0, start) + INDENT + value.slice(end),
      selectionStart: start + INDENT.length,
      selectionEnd: start + INDENT.length,
    };
  }
  const firstLine = lineStartOf(value, start);
  const reachesLineStart = end > start && value.charAt(end - 1) === "\n";
  const lastOffset = reachesLineStart ? end - 1 : end;
  let lastLineEnd = value.indexOf("\n", lastOffset);
  if (lastLineEnd === -1) {
    lastLineEnd = value.length;
  }
  const lines = value.slice(firstLine, lastLineEnd).split("\n");
  let removedFirst = 0;
  let removedTotal = 0;
  const changed = lines.map((line, index) => {
    if (!outdent) {
      return INDENT + line;
    }
    const removed = line.startsWith(INDENT) ? INDENT.length : /^[ \t]/.test(line) ? 1 : 0;
    if (index === 0) {
      removedFirst = removed;
    }
    removedTotal += removed;
    return line.slice(removed);
  });
  const next = value.slice(0, firstLine) + changed.join("\n") + value.slice(lastLineEnd);
  if (outdent) {
    return {
      value: next,
      selectionStart: Math.max(firstLine, start - removedFirst),
      selectionEnd: Math.max(firstLine, end - removedTotal),
    };
  }
  return {
    value: next,
    selectionStart: start + INDENT.length,
    selectionEnd: end + INDENT.length * lines.length,
  };
}

/**
 * `Enter`: keeps the indentation of the current line, adds one level after an opening `{` and,
 * between `{` and `}`, opens the block on its own line.
 */
export function enterEdit(value: string, start: number, end: number): Edit {
  const lineStart = lineStartOf(value, start);
  const indent = leadingWhitespace(value, lineStart);
  const before = value.slice(lineStart, start).trimEnd();
  const opens = before.endsWith("{");
  const closesNext = value.charAt(end) === "}";
  const inner = opens ? indent + INDENT : indent;
  if (opens && closesNext) {
    const text = `\n${inner}\n${indent}`;
    return {
      value: value.slice(0, start) + text + value.slice(end),
      selectionStart: start + 1 + inner.length,
      selectionEnd: start + 1 + inner.length,
    };
  }
  const text = `\n${inner}`;
  return {
    value: value.slice(0, start) + text + value.slice(end),
    selectionStart: start + text.length,
    selectionEnd: start + text.length,
  };
}
