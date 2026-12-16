import {
  joinModulePath,
  moduleFileCandidates,
  type ModuleResolver,
  type ResolvedModule,
} from "@vortex-lang/core";

/**
 * File-backed `ModuleResolver` (docs/spec.md §6 and §9.3, D-49 and D-58).
 *
 * Responsibility: apply the core's path rules (relative to the importer, `/x` from the root,
 *   optional `.vx`) on top of a reader that knows how to fetch a canonical path. The reader is
 *   injected, so this module never touches a file system itself.
 * Input/output: `read(canonicalPath)` resolves with the source text or `null` when there is no
 *   such file; `resolve` resolves with `{ path, source }` or `null`.
 * Errors: whatever `read` rejects with propagates unchanged (a host problem, D-49).
 * Invariants: `path` is the same canonical form the core uses (no leading `/`, no `.`/`..`),
 *   so the cache and cycle detection of the core see one name per file.
 */

/** Fetches the text of the module with this canonical path, or `null` when it does not exist. */
export type ReadModule = (canonicalPath: string) => Promise<string | null>;

/** Creates the resolver of the CLI over `read`. */
export function createFileResolver(read: ReadModule): ModuleResolver {
  return {
    async resolve(specifier: string, importer: string): Promise<ResolvedModule | null> {
      const target = joinModulePath(specifier, importer);
      if (target === undefined || target === "") {
        return null;
      }
      for (const candidate of moduleFileCandidates(target)) {
        const source = await read(candidate);
        if (source !== null) {
          return { path: candidate, source };
        }
      }
      return null;
    },
  };
}
