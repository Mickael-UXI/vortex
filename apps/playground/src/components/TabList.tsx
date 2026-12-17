import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "../lib/cn.js";

/**
 * An accessible tab list (WAI-ARIA tabs pattern): `role="tablist"`, one tab in the Tab order
 * (roving tabindex), arrows/Home/End move between tabs. The matching panel is rendered by
 * {@link TabPanel} with the same `idPrefix` and tab id.
 */

export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly icon?: ReactNode;
  /** Short text after the label (a count, for example). */
  readonly badge?: string;
}

export const tabDomId = (prefix: string, id: string): string => `${prefix}-tab-${id}`;
export const panelDomId = (prefix: string, id: string): string => `${prefix}-panel-${id}`;

interface TabListProps {
  readonly idPrefix: string;
  readonly label: string;
  readonly items: readonly TabItem[];
  readonly selected: string;
  readonly onSelect: (id: string) => void;
  /** Extra controls after a tab (a close button); they stay out of the `tab` element. */
  readonly after?: (item: TabItem) => ReactNode;
  readonly className?: string;
}

/** Index of the tab a key moves to, or `undefined` for keys that do not move. */
function targetIndex(key: string, current: number, count: number): number | undefined {
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return undefined;
  }
}

export function TabList({
  idPrefix,
  label,
  items,
  selected,
  onSelect,
  after,
  className,
}: TabListProps): ReactNode {
  const list = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const index = items.findIndex((item) => item.id === selected);
    const target = targetIndex(event.key, index, items.length);
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    const next = items[target];
    if (next !== undefined) {
      onSelect(next.id);
      list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[target]?.focus();
    }
  };

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn("flex min-w-0 items-stretch overflow-x-auto", className)}
    >
      {items.map((item) => {
        const isSelected = item.id === selected;
        return (
          <div key={item.id} role="presentation" className="flex shrink-0 items-stretch">
            <button
              type="button"
              role="tab"
              id={tabDomId(idPrefix, item.id)}
              aria-selected={isSelected}
              aria-controls={panelDomId(idPrefix, item.id)}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => {
                onSelect(item.id);
              }}
              className={cn(
                "flex min-h-11 items-center gap-1.5 border-b-2 px-3 text-sm font-medium whitespace-nowrap lg:min-h-9",
                isSelected
                  ? "border-accent text-fg"
                  : "border-transparent text-muted hover:text-fg",
              )}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="rounded-full bg-surface-strong px-1.5 text-xs text-fg">
                  {item.badge}
                </span>
              )}
            </button>
            {after?.(item)}
          </div>
        );
      })}
    </div>
  );
}

interface TabPanelProps {
  readonly idPrefix: string;
  readonly id: string;
  readonly visible: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}

export function TabPanel({ idPrefix, id, visible, children, className }: TabPanelProps): ReactNode {
  return (
    <div
      role="tabpanel"
      id={panelDomId(idPrefix, id)}
      aria-labelledby={tabDomId(idPrefix, id)}
      hidden={!visible}
      className={cn(visible && "min-h-0 flex-1 overflow-auto", className)}
    >
      {children}
    </div>
  );
}
