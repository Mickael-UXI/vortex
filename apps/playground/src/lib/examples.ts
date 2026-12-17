import type { Lang } from "@vortex-lang/core";
import { MAIN_FILE, type Project, type ProjectFile } from "./project.js";

/**
 * The example programs (docs/spec.md D-69).
 *
 * `buildExamples` turns the files that `import.meta.glob` finds under the repository's
 * `examples/` directory into a sorted list: `examples/<id>.vx` is a one-file example (opened as
 * `main.vx`) and `examples/<id>/<file>.vx` is a project with several files. The title is the
 * comment on the first line of `main.vx`.
 */

export interface Example {
  readonly id: string;
  readonly title: string;
  readonly files: readonly ProjectFile[];
}

const MARKER = "examples/";

function titleOf(id: string, main: string): string {
  const match = /^\/\/ (\S[^\r\n]*)/.exec(main);
  return match?.[1]?.trim() ?? id;
}

/** `raw` maps a path ending in `examples/...vx` to the file text. */
export function buildExamples(raw: Readonly<Record<string, string>>): Example[] {
  const projects = new Map<string, ProjectFile[]>();
  for (const [path, text] of Object.entries(raw)) {
    const at = path.lastIndexOf(MARKER);
    if (at === -1) {
      continue;
    }
    const parts = path.slice(at + MARKER.length).split("/");
    const [first, second] = parts;
    if (first === undefined) {
      continue;
    }
    const id = parts.length === 1 ? first.replace(/\.vx$/, "") : first;
    const name = parts.length === 1 ? MAIN_FILE : second;
    if (name === undefined || parts.length > 2) {
      continue;
    }
    projects.set(id, [...(projects.get(id) ?? []), { name, text }]);
  }
  return [...projects.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, files]) => {
      const sorted = [...files].sort((a, b) =>
        a.name === MAIN_FILE ? -1 : b.name === MAIN_FILE ? 1 : a.name.localeCompare(b.name),
      );
      const main = sorted.find((file) => file.name === MAIN_FILE);
      return { id, title: titleOf(id, main?.text ?? ""), files: sorted };
    })
    .filter((example) => example.files.some((file) => file.name === MAIN_FILE));
}

export function projectFromExample(example: Example, lang: Lang): Project {
  return { files: example.files, active: 0, lang };
}
