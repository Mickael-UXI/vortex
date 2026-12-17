/**
 * Limits and timings of the playground (docs/spec.md D-64, D-67, D-70). Every number the UI
 * depends on lives here, so tests and components agree on it.
 */

/** Wall-clock limit of a run, Worker start-up included. */
export const RUN_TIMEOUT_MS = 5000;
/** Delay before the Tokens and AST views follow the editor. */
export const VIEW_DEBOUNCE_MS = 250;
/** Most files in a project. */
export const MAX_FILES = 8;
/** Most characters in all the files of a project together. */
export const MAX_TOTAL_CHARS = 100_000;
/** Most characters of console output that are kept; the rest is dropped with a notice. */
export const MAX_DISPLAY_CHARS = 200_000;
/** Longest share-link value (after `#v1=`) the playground will create. */
export const MAX_SHARE_CREATE_CHARS = 16_000;
/** Longest share-link value the playground will even try to read. */
export const MAX_SHARE_READ_CHARS = 64_000;
/** Most rows of the Tokens view and lines of the AST view. */
export const MAX_VIEW_ROWS = 2000;
/** Spaces inserted by Tab. */
export const INDENT = "  ";
/** Line height of the editor in CSS pixels (must match the `leading-6` class of the editor). */
export const EDITOR_LINE_HEIGHT_PX = 24;
/** `localStorage` key of the automatically saved project (docs/spec.md D-78). */
export const PROJECT_STORAGE_KEY = "vortex-project";
/** Quiet time after the last change before the project is saved. */
export const AUTOSAVE_DELAY_MS = 500;
/** Largest file (in bytes) the playground reads when the user opens a file (D-79). */
export const MAX_UPLOAD_BYTES = 400_000;
