import { PROJECT_STORAGE_KEY } from "./config.js";
import type { Project } from "./project.js";
import { projectFromPayload, projectToPayload } from "./share.js";

/**
 * The project kept between visits (docs/spec.md D-78): the same JSON payload as a share link, in
 * `localStorage`, under {@link PROJECT_STORAGE_KEY}.
 *
 * Invariants: nothing here throws (storage can be blocked, full or hold anything); a project that
 * is read back always satisfies `isValidProject`.
 */

export interface ProjectStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type StoreResult = "stored" | "unavailable" | "failed";

/** The saved project, or `undefined` when there is none, it is corrupt or storage is blocked. */
export function readStoredProject(
  storage: Pick<ProjectStorage, "getItem"> | undefined,
): Project | undefined {
  try {
    const raw = storage?.getItem(PROJECT_STORAGE_KEY);
    return raw === null || raw === undefined ? undefined : projectFromPayload(JSON.parse(raw));
  } catch {
    return undefined;
  }
}

/**
 * Saves `project`. `unavailable` means there is no storage (blocked by the browser: not worth
 * telling the user); `failed` means it exists but refused the write (usually full).
 */
export function storeProject(
  storage: Pick<ProjectStorage, "setItem"> | undefined,
  project: Project,
): StoreResult {
  if (storage === undefined) {
    return "unavailable";
  }
  try {
    storage.setItem(PROJECT_STORAGE_KEY, JSON.stringify(projectToPayload(project)));
    return "stored";
  } catch {
    return "failed";
  }
}
