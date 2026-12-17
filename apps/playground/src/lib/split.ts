/**
 * Geometry of the resizable divider between the editor and the panels (docs/spec.md D-71).
 * Positions are percentages of the container width given to the editor.
 */
export const SPLIT_MIN = 25;
export const SPLIT_MAX = 75;
export const SPLIT_DEFAULT = 50;
export const SPLIT_KEY_STEP = 2;

export function clampSplit(percent: number): number {
  return Number.isFinite(percent)
    ? Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, percent))
    : SPLIT_DEFAULT;
}

/** The split that puts the divider under `clientX`, for a container with `left` and `width`. */
export function splitFromPointer(clientX: number, left: number, width: number): number {
  return width > 0 ? clampSplit(((clientX - left) / width) * 100) : SPLIT_DEFAULT;
}

/** The split after a key press on the divider, or `undefined` for keys it does not use. */
export function splitFromKey(current: number, key: string): number | undefined {
  switch (key) {
    case "ArrowLeft":
      return clampSplit(current - SPLIT_KEY_STEP);
    case "ArrowRight":
      return clampSplit(current + SPLIT_KEY_STEP);
    case "Home":
      return SPLIT_MIN;
    case "End":
      return SPLIT_MAX;
    default:
      return undefined;
  }
}
