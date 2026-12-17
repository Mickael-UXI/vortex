import { MAX_FILES, MAX_TOTAL_CHARS } from "./config.js";
import { isValidName, totalChars, type Project, type ProjectFile } from "./project.js";

/**
 * Opening `.vx` files from the user's computer into the project (docs/spec.md D-79).
 *
 * Responsibility: decide, as a pure function, which of the files fit. A file with the name of an
 * existing one replaces it; the others are added. Nothing is silently dropped: every file that is
 * not taken comes back with the reason.
 * Invariants: the returned project satisfies `isValidProject` whenever the input did.
 */

export type ImportRejection = "invalid_name" | "too_large" | "full";

export interface ImportResult {
  readonly project: Project;
  /** Names that were added as new files. */
  readonly added: readonly string[];
  /** Names that replaced the text of an existing file. */
  readonly replaced: readonly string[];
  readonly rejected: readonly { readonly name: string; readonly reason: ImportRejection }[];
}

const BYTE_ORDER_MARK = "\uFEFF";

export function importFiles(project: Project, incoming: readonly ProjectFile[]): ImportResult {
  let files: ProjectFile[] = [...project.files];
  let active = project.active;
  const added: string[] = [];
  const replaced: string[] = [];
  const rejected: { name: string; reason: ImportRejection }[] = [];

  for (const candidate of incoming) {
    const name = candidate.name;
    const text = candidate.text.startsWith(BYTE_ORDER_MARK)
      ? candidate.text.slice(BYTE_ORDER_MARK.length)
      : candidate.text;
    if (!isValidName(name)) {
      rejected.push({ name, reason: "invalid_name" });
      continue;
    }
    const index = files.findIndex((file) => file.name === name);
    const current = files[index];
    if (current !== undefined) {
      if (totalChars(files) - current.text.length + text.length > MAX_TOTAL_CHARS) {
        rejected.push({ name, reason: "too_large" });
        continue;
      }
      files = files.map((file, position) => (position === index ? { name, text } : file));
      replaced.push(name);
      active = index;
      continue;
    }
    if (files.length >= MAX_FILES) {
      rejected.push({ name, reason: "full" });
      continue;
    }
    if (totalChars(files) + text.length > MAX_TOTAL_CHARS) {
      rejected.push({ name, reason: "too_large" });
      continue;
    }
    files = [...files, { name, text }];
    added.push(name);
    active = files.length - 1;
  }

  return { project: { ...project, files, active }, added, replaced, rejected };
}
