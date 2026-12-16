/**
 * Module resolver contract (docs/spec.md §6, D-49)
 * ------------------------------------------------
 * Responsibility: define how the host turns the text of an `importar "./x"` into the source of a
 *   user module, and provide the pure path arithmetic plus an in-memory resolver that the
 *   playground and the tests share. The core itself never touches a file system.
 * Input/output: `ModuleResolver.resolve(specifier, importer)` resolves with `{ path, source }` or
 *   with `null` when the module does not exist.
 * Errors: a resolver reports "does not exist" by returning `null`. Anything it throws (an I/O
 *   failure, a permission problem) is a problem of the host: it is NOT converted into a
 *   `VortexError`, it rejects the promise of `run`/`checkModules` unchanged (D-49).
 * Dependencies: none. No DOM, no Node.
 * Invariants:
 *   - `path` is canonical: the same module always resolves to the same `path`, whatever the
 *     specifier or the importer. The module cache, the cycle detection and the diagnostics
 *     (`VortexError.file`) all use it.
 *   - `importer` is the `path` of the importing module; for the entry program it is the `file`
 *     option given to `run`, so a host must pass `file` in the same canonical form.
 *   - Paths are POSIX-like (`/` separators) and never escape the root of the resolver.
 */

/** A user module that exists: its canonical path and its source text. */
export interface ResolvedModule {
  readonly path: string;
  readonly source: string;
}

/** Injected by the host; the core never reads files itself. */
export interface ModuleResolver {
  /**
   * Resolves `specifier` (starts with `./`, `../` or `/`; the `.vx` extension is optional)
   * relative to `importer`; returns `null` when the module does not exist.
   */
  resolve(specifier: string, importer: string): Promise<ResolvedModule | null>;
}

/** Extension of Vortex source files. */
const EXTENSION = ".vx";

/**
 * Normalises a POSIX-like path: collapses empty and `.` segments and resolves `..`. A leading
 * `/` only marks "from the root" and is dropped (the canonical form has no leading slash).
 * Returns `undefined` when a `..` would climb above the root.
 */
export function normalizeModulePath(path: string): string | undefined {
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (segments.pop() === undefined) {
        return undefined;
      }
      continue;
    }
    segments.push(segment);
  }
  return segments.join("/");
}

/**
 * The path `specifier` designates, before the extension is tried: `/x` is absolute (from the
 * root), `./x` and `../x` are relative to the directory of `importer`. `undefined` when the
 * result would leave the root.
 */
export function joinModulePath(specifier: string, importer: string): string | undefined {
  if (specifier.startsWith("/")) {
    return normalizeModulePath(specifier);
  }
  const slash = importer.lastIndexOf("/");
  const directory = slash === -1 ? "" : importer.slice(0, slash);
  return normalizeModulePath(`${directory}/${specifier}`);
}

/** The file names to try for `path`: itself, then with the `.vx` extension (D-49). */
export function moduleFileCandidates(path: string): readonly string[] {
  return path.endsWith(EXTENSION) ? [path] : [path, `${path}${EXTENSION}`];
}

function isMap(
  files: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
): files is ReadonlyMap<string, string> {
  return files instanceof Map;
}

/**
 * A resolver over a virtual file system held in memory (a `Map` or a plain record from path to
 * source). Keys are normalised like specifiers, so `"/lib/a.vx"` and `"lib/a.vx"` are the same
 * file. The `path` it returns is the normalised key.
 *
 * @throws TypeError when a key escapes the root (a bug of the host, not of the Vortex program).
 */
export function createMemoryResolver(
  files: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
): ModuleResolver {
  const entries = isMap(files) ? [...files.entries()] : Object.entries(files);
  const table = new Map<string, string>();
  for (const [key, source] of entries) {
    const path = normalizeModulePath(key);
    if (path === undefined || path === "") {
      throw new TypeError(`Invalid path in the virtual file system: ${JSON.stringify(key)}`);
    }
    table.set(path, source);
  }
  return {
    resolve(specifier: string, importer: string): Promise<ResolvedModule | null> {
      const target = joinModulePath(specifier, importer);
      if (target === undefined) {
        return Promise.resolve(null);
      }
      for (const candidate of moduleFileCandidates(target)) {
        const source = table.get(candidate);
        if (source !== undefined) {
          return Promise.resolve({ path: candidate, source });
        }
      }
      return Promise.resolve(null);
    },
  };
}
