import { useEffect, useRef } from "react";
import { AUTOSAVE_DELAY_MS } from "../lib/config.js";
import { storeProject, type ProjectStorage } from "../lib/persistence.js";
import type { Project } from "../lib/project.js";

/**
 * Saves the project shortly after the user stops changing it, and once more when the page is
 * hidden or closed (docs/spec.md D-78). `onFailure` is called at most once per page, the first
 * time a write is refused, so a full storage does not nag at every keystroke.
 */
export function useAutosave(
  project: Project,
  storage: Pick<ProjectStorage, "setItem"> | undefined,
  onFailure: () => void,
): void {
  const latest = useRef(project);
  const reported = useRef(false);
  const notify = useRef(onFailure);

  useEffect(() => {
    latest.current = project;
    notify.current = onFailure;
  });

  useEffect(() => {
    const save = (): void => {
      if (storeProject(storage, latest.current) === "failed" && !reported.current) {
        reported.current = true;
        notify.current();
      }
    };
    const timer = setTimeout(save, AUTOSAVE_DELAY_MS);
    window.addEventListener("pagehide", save);
    return (): void => {
      clearTimeout(timer);
      window.removeEventListener("pagehide", save);
    };
  }, [project, storage]);
}
