import {
  useRef,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { SPLIT_MAX, SPLIT_MIN, splitFromKey, splitFromPointer } from "../lib/split.js";

interface SplitterProps {
  /** Current width of the left pane, in percent of the container. */
  readonly value: number;
  readonly onChange: (percent: number) => void;
  /** The element whose width the percentage refers to. */
  readonly container: RefObject<HTMLElement | null>;
  readonly label: string;
}

/** A vertical divider you can drag (mouse or touch) or move with the arrow keys (D-71). */
export function Splitter({ value, onChange, container, label }: SplitterProps): ReactNode {
  const dragging = useRef(false);

  const move = (event: PointerEvent<HTMLDivElement>): void => {
    const box = container.current?.getBoundingClientRect();
    if (dragging.current && box !== undefined) {
      onChange(splitFromPointer(event.clientX, box.left, box.width));
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const next = splitFromKey(value, event.key);
    if (next !== undefined) {
      event.preventDefault();
      onChange(next);
    }
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={SPLIT_MIN}
      aria-valuemax={SPLIT_MAX}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={move}
      onPointerUp={(event) => {
        dragging.current = false;
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => {
        dragging.current = false;
      }}
      className="w-1.5 cursor-col-resize touch-none bg-line transition-colors hover:bg-accent focus-visible:bg-accent"
    />
  );
}
