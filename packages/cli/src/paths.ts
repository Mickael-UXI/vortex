/**
 * Path arithmetic of the CLI (docs/spec.md §9.3, D-58).
 *
 * Responsibility: turn what the person typed (`vortex run exemplos/a.vx`) into the pair the
 *   core needs: a ROOT directory (where `importar "/x"` starts and which a module can never
 *   leave, D-49) and the canonical path of the entry file relative to that root. Pure string
 *   functions: no file system, no `process`.
 * Invariants: the root is the current directory when the file lives inside it, otherwise the
 *   directory of the file; the entry path never starts with `/` and has no `.`/`..` segments.
 */

const DRIVE = /^[A-Za-z]:/;

/** Windows separators become `/`, so the rest of the CLI only deals with one kind. */
export function toPosix(path: string): string {
  return path.split("\\").join("/");
}

interface ParsedPath {
  /** `""` or an upper-case drive such as `C:`. */
  readonly prefix: string;
  readonly segments: readonly string[];
}

function parseAbsolute(path: string): ParsedPath | undefined {
  const posix = toPosix(path);
  const drive = DRIVE.exec(posix);
  const prefix = drive === null ? "" : drive[0].toUpperCase();
  const rest = posix.slice(prefix.length);
  if (!rest.startsWith("/")) {
    return undefined;
  }
  const segments: string[] = [];
  for (const segment of rest.split("/")) {
    if (segment === "" || segment === ".") {
      continue;
    }
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return { prefix, segments };
}

function format(path: ParsedPath): string {
  return `${path.prefix}/${path.segments.join("/")}`;
}

function startsWith(segments: readonly string[], base: readonly string[]): boolean {
  return base.every((segment, index) => segments[index] === segment);
}

function isAbsolute(posix: string): boolean {
  return posix.startsWith("/") || DRIVE.test(posix);
}

/** Where a program lives: the root directory and its canonical path below it. */
export interface EntryLocation {
  /** Absolute, POSIX-like. */
  readonly root: string;
  /** Canonical module path of the entry file (also the `file` shown in diagnostics). */
  readonly entry: string;
}

/**
 * Locates `file` (absolute or relative to `cwd`). `undefined` when `cwd` is not an absolute
 * path or `file` designates no file (empty, a bare root, or a drive-relative path).
 */
export function locateEntry(cwd: string, file: string): EntryLocation | undefined {
  const base = parseAbsolute(cwd);
  const posix = toPosix(file);
  if (base === undefined || posix === "") {
    return undefined;
  }
  const target = parseAbsolute(isAbsolute(posix) ? posix : `${toPosix(cwd)}/${posix}`);
  const name = target?.segments.at(-1);
  if (target === undefined || name === undefined) {
    return undefined;
  }
  const inside =
    target.prefix === base.prefix &&
    target.segments.length > base.segments.length &&
    startsWith(target.segments, base.segments);
  if (inside) {
    return { root: format(base), entry: target.segments.slice(base.segments.length).join("/") };
  }
  const directory = { prefix: target.prefix, segments: target.segments.slice(0, -1) };
  return { root: format(directory), entry: name };
}

/** Joins an absolute root and a canonical (root-relative) module path. */
export function joinPath(root: string, canonical: string): string {
  return root.endsWith("/") ? `${root}${canonical}` : `${root}/${canonical}`;
}
