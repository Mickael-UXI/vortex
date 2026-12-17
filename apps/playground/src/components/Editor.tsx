import {
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type UIEvent,
} from "react";
import { EDITOR_LINE_HEIGHT_PX } from "../lib/config.js";
import { cn } from "../lib/cn.js";
import { cursorOf, lineCount } from "../lib/positions.js";
import { enterEdit, indentEdit, type Edit } from "../lib/editing.js";
import { highlight, type HighlightKind } from "../lib/highlight.js";
import { UI } from "../lib/strings.js";

/**
 * The code editor (docs/spec.md D-65): a real `<textarea>` with a syntax-highlighted copy of the
 * text behind it, line numbers and a `line:column` readout.
 *
 * The textarea owns focus, selection, IME and undo; its text is transparent and the highlighted
 * `<pre>` (`aria-hidden`) shows the colours. Both use the same font, padding and line height and
 * scroll together, which is why lines never wrap.
 */

export interface EditorHandle {
  focus(): void;
  /** Focuses the editor, selects `start..end` and scrolls the line into view. */
  select(start: number, end: number): void;
}

interface EditorProps {
  readonly value: string;
  /** Returns `false` when the change was refused (the editor keeps the old text). */
  readonly onChange: (value: string) => boolean;
  readonly ref?: Ref<EditorHandle>;
}

const KIND_CLASS: Record<HighlightKind, string> = {
  plain: "text-fg",
  keyword: "text-tok-keyword font-semibold",
  literal: "text-tok-literal",
  number: "text-tok-number",
  string: "text-tok-string",
  operator: "text-tok-operator",
  punct: "text-tok-punct",
  function: "text-tok-function",
  comment: "text-tok-comment italic",
};

const MODIFIER_KEYS: ReadonlySet<string> = new Set(["Shift", "Control", "Alt", "Meta", "Escape"]);

/** Shared by the three layers so the text, the colours and the numbers line up. */
const LAYER = "font-mono text-[13px] leading-6 whitespace-pre [tab-size:2]";

export function Editor({ value, onChange, ref }: EditorProps): ReactNode {
  const input = useRef<HTMLTextAreaElement>(null);
  const colours = useRef<HTMLPreElement>(null);
  const gutter = useRef<HTMLPreElement>(null);
  const escaped = useRef(false);
  const pending = useRef<{ start: number; end: number } | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });

  const segments = useMemo(() => highlight(value), [value]);
  const numbers = useMemo(
    () => Array.from({ length: lineCount(value) }, (_unused, index) => index + 1).join("\n"),
    [value],
  );

  const report = (): void => {
    const element = input.current;
    if (element !== null) {
      setCursor(cursorOf(element.value, element.selectionStart));
    }
  };

  useImperativeHandle(ref, () => ({
    focus(): void {
      input.current?.focus();
    },
    select(start: number, end: number): void {
      const element = input.current;
      if (element === null) {
        return;
      }
      element.focus();
      element.setSelectionRange(start, end);
      const { line } = cursorOf(element.value, start);
      element.scrollTop = Math.max(
        0,
        (line - 1) * EDITOR_LINE_HEIGHT_PX - element.clientHeight / 3,
      );
      report();
    },
  }));

  // After a keyboard edit the new text arrives through `value`; the selection is restored then.
  useLayoutEffect(() => {
    const element = input.current;
    const wanted = pending.current;
    if (element !== null && wanted !== null) {
      element.setSelectionRange(wanted.start, wanted.end);
      pending.current = null;
    }
    report();
  }, [value]);

  const apply = (edit: Edit): void => {
    const element = input.current;
    if (element === null) {
      return;
    }
    if (edit.value === value) {
      element.setSelectionRange(edit.selectionStart, edit.selectionEnd);
      report();
      return;
    }
    if (onChange(edit.value)) {
      pending.current = { start: edit.selectionStart, end: edit.selectionEnd };
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    const element = event.currentTarget;
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
    if (event.key === "Escape") {
      // Esc then Tab leaves the editor, so the keyboard is never trapped (WCAG 2.1.2).
      escaped.current = true;
      return;
    }
    if (event.key === "Tab" && plain) {
      if (escaped.current) {
        escaped.current = false;
        return;
      }
      event.preventDefault();
      apply(
        indentEdit(element.value, element.selectionStart, element.selectionEnd, event.shiftKey),
      );
      return;
    }
    if (event.key === "Enter" && plain && !event.shiftKey) {
      event.preventDefault();
      apply(enterEdit(element.value, element.selectionStart, element.selectionEnd));
      return;
    }
    if (!MODIFIER_KEYS.has(event.key)) {
      escaped.current = false;
    }
  };

  const onScroll = (event: UIEvent<HTMLTextAreaElement>): void => {
    const { scrollTop, scrollLeft } = event.currentTarget;
    if (colours.current !== null) {
      colours.current.scrollTop = scrollTop;
      colours.current.scrollLeft = scrollLeft;
    }
    if (gutter.current !== null) {
      gutter.current.scrollTop = scrollTop;
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 overflow-hidden bg-bg focus-within:ring-2 focus-within:ring-accent focus-within:ring-inset">
        <pre
          ref={gutter}
          aria-hidden="true"
          className={cn(
            LAYER,
            "m-0 min-w-12 shrink-0 overflow-hidden border-r border-line bg-surface px-3 pt-3 pb-6 text-right text-muted select-none",
          )}
        >
          {numbers}
        </pre>
        <div className="relative min-w-0 flex-1">
          <pre
            ref={colours}
            aria-hidden="true"
            className={cn(
              LAYER,
              "pointer-events-none absolute inset-0 m-0 overflow-hidden p-3 pr-6 pb-6",
            )}
          >
            <code>
              {segments.map((segment, index) => (
                <span key={index} className={KIND_CLASS[segment.kind]}>
                  {segment.text}
                </span>
              ))}
              {value.endsWith("\n") ? " " : ""}
            </code>
          </pre>
          <textarea
            id="editor-input"
            ref={input}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
            }}
            onKeyDown={onKeyDown}
            onKeyUp={report}
            onSelect={report}
            onMouseUp={report}
            onScroll={onScroll}
            aria-label={UI.editorLabel}
            aria-describedby="editor-hint"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            wrap="off"
            className={cn(
              LAYER,
              "absolute inset-0 m-0 block h-full w-full resize-none overflow-auto border-0 bg-transparent p-3 text-transparent caret-fg outline-none selection:bg-accent/30",
            )}
          />
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 border-t border-line bg-surface px-3 py-1 text-xs text-muted">
        <span id="editor-hint">{UI.editorHint}</span>
        <span aria-label={UI.cursor(cursor.line, cursor.column)}>
          {cursor.line.toString()}:{cursor.column.toString()}
        </span>
      </div>
    </div>
  );
}
