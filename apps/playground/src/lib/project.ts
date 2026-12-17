import type { Lang } from "@vortex-lang/core";
import { MAX_FILES, MAX_TOTAL_CHARS } from "./config.js";

/**
 * The playground's project: a set of virtual files, the active one (the program that runs) and
 * the language of the diagnostics (docs/spec.md D-64).
 *
 * Responsibility: validate file names and apply user actions to the project as a pure reducer.
 * Invariants: there is always at least one file; `active` is a valid index; names are unique,
 *   valid and at most {@link MAX_FILES}; the total text never exceeds {@link MAX_TOTAL_CHARS}
 *   (an action that would break an invariant leaves the project unchanged).
 */

export interface ProjectFile {
  readonly name: string;
  readonly text: string;
}

export interface Project {
  readonly files: readonly ProjectFile[];
  readonly active: number;
  readonly lang: Lang;
}

export type ProjectAction =
  | { readonly type: "edit"; readonly index: number; readonly text: string }
  | { readonly type: "select"; readonly index: number }
  | { readonly type: "add"; readonly name: string }
  | { readonly type: "remove"; readonly index: number }
  | { readonly type: "setLang"; readonly lang: Lang }
  | { readonly type: "load"; readonly project: Project };

/** Name of the first file of a new project. */
export const MAIN_FILE = "main.vx";

const NAME_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
const EXTENSION = ".vx";

export type NameCheck =
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly reason: "empty" | "invalid" | "duplicate" | "full" };

/** Validates what the user typed as a new file name (`.vx` is added when missing). */
export function checkNewName(existing: readonly string[], typed: string): NameCheck {
  const trimmed = typed.trim();
  if (trimmed === "" || trimmed === EXTENSION) {
    return { ok: false, reason: "empty" };
  }
  const name = trimmed.endsWith(EXTENSION) ? trimmed : trimmed + EXTENSION;
  if (!NAME_PATTERN.test(name)) {
    return { ok: false, reason: "invalid" };
  }
  if (existing.includes(name)) {
    return { ok: false, reason: "duplicate" };
  }
  if (existing.length >= MAX_FILES) {
    return { ok: false, reason: "full" };
  }
  return { ok: true, name };
}

/** Whether `name` is acceptable for a file that already exists in a project. */
export function isValidName(name: string): boolean {
  return name.endsWith(EXTENSION) && NAME_PATTERN.test(name);
}

export function totalChars(files: readonly ProjectFile[]): number {
  return files.reduce((sum, file) => sum + file.text.length, 0);
}

/** Checks the invariants of a project (used for data that comes from a share link). */
export function isValidProject(project: Project): boolean {
  const names = new Set(project.files.map((file) => file.name));
  return (
    project.files.length >= 1 &&
    project.files.length <= MAX_FILES &&
    names.size === project.files.length &&
    project.files.every((file) => isValidName(file.name)) &&
    Number.isInteger(project.active) &&
    project.active >= 0 &&
    project.active < project.files.length &&
    totalChars(project.files) <= MAX_TOTAL_CHARS
  );
}

/** A project with one empty `main.vx`. */
export function emptyProject(lang: Lang = "pt"): Project {
  return { files: [{ name: MAIN_FILE, text: "" }], active: 0, lang };
}

/** `{ "main.vx": "…" }`, the `files` the sandbox expects (D-56). */
export function toFileRecord(files: readonly ProjectFile[]): Record<string, string> {
  const record: Record<string, string> = {};
  for (const file of files) {
    record[file.name] = file.text;
  }
  return record;
}

/** Whether replacing the text of file `index` with `text` keeps the project within its limit. */
export function fitsAfterEdit(project: Project, index: number, text: string): boolean {
  const current = project.files[index];
  return (
    current !== undefined &&
    totalChars(project.files) - current.text.length + text.length <= MAX_TOTAL_CHARS
  );
}

export function projectReducer(state: Project, action: ProjectAction): Project {
  switch (action.type) {
    case "edit": {
      if (!fitsAfterEdit(state, action.index, action.text)) {
        return state;
      }
      return {
        ...state,
        files: state.files.map((file, index) =>
          index === action.index ? { name: file.name, text: action.text } : file,
        ),
      };
    }
    case "select":
      return action.index >= 0 && action.index < state.files.length
        ? { ...state, active: action.index }
        : state;
    case "add": {
      const checked = checkNewName(
        state.files.map((file) => file.name),
        action.name,
      );
      if (!checked.ok) {
        return state;
      }
      return {
        ...state,
        files: [...state.files, { name: checked.name, text: "" }],
        active: state.files.length,
      };
    }
    case "remove": {
      if (state.files.length <= 1 || action.index < 0 || action.index >= state.files.length) {
        return state;
      }
      const files = state.files.filter((_file, index) => index !== action.index);
      const shifted = state.active > action.index ? state.active - 1 : state.active;
      return { ...state, files, active: Math.min(shifted, files.length - 1) };
    }
    case "setLang":
      return state.lang === action.lang ? state : { ...state, lang: action.lang };
    case "load":
      return isValidProject(action.project) ? action.project : state;
  }
}
