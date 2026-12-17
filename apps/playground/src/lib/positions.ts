/**
 * Offsets, lines and columns (docs/spec.md §2.1, D-66).
 *
 * Responsibility: convert between the `line`/`column` of a `VortexError` and offsets in the
 *   editor text, with the lexer's rules: lines are 1-based, columns count UTF-16 code units and
 *   a line break is `\n`, `\r\n` or `\r` (counted once).
 * Invariants: every function is total and clamps instead of throwing; results are valid offsets
 *   in `source` (`0 <= offset <= source.length`).
 */

/** Offset where each line starts (always at least `[0]`). */
export function lineStarts(source: string): number[] {
  const starts = [0];
  for (let index = 0; index < source.length; index++) {
    const code = source.charCodeAt(index);
    if (code === 10) {
      starts.push(index + 1);
    } else if (code === 13) {
      if (source.charCodeAt(index + 1) === 10) {
        index++;
      }
      starts.push(index + 1);
    }
  }
  return starts;
}

/** Offset just before the line break that ends the line starting at `start` (or the end). */
function contentEnd(source: string, start: number): number {
  let index = start;
  while (index < source.length) {
    const code = source.charCodeAt(index);
    if (code === 10 || code === 13) {
      break;
    }
    index++;
  }
  return index;
}

/** The offset of 1-based `line`/`column`, clamped to the text and to that line. */
export function offsetOf(source: string, line: number, column: number): number {
  const starts = lineStarts(source);
  if (line > starts.length) {
    return source.length;
  }
  const start = starts[Math.max(line, 1) - 1] ?? 0;
  return Math.min(start + Math.max(column, 1) - 1, contentEnd(source, start));
}

/** A selection in the editor, as offsets (`start <= end`). */
export interface Selection {
  readonly start: number;
  readonly end: number;
}

/**
 * What to select to show an error: `length` code units from `line`/`column`, never beyond the
 * end of that line. A position past the end of the text selects nothing at the end.
 */
export function errorSelection(
  source: string,
  line: number,
  column: number,
  length: number,
): Selection {
  const start = offsetOf(source, line, column);
  const end = Math.min(start + Math.max(length, 1), contentEnd(source, start));
  return { start, end: Math.max(start, end) };
}

/** 1-based line and column of an offset (clamped into the text). */
export function cursorOf(source: string, offset: number): { line: number; column: number } {
  const target = Math.min(Math.max(offset, 0), source.length);
  const starts = lineStarts(source);
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((starts[middle] ?? 0) <= target) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return { line: low + 1, column: target - (starts[low] ?? 0) + 1 };
}

/** Number of lines (an empty text has one). */
export function lineCount(source: string): number {
  return lineStarts(source).length;
}
