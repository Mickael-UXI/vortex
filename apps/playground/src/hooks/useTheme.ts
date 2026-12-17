import { useCallback, useEffect, useState } from "react";
import {
  nextTheme,
  readStoredTheme,
  resolveDark,
  storeTheme,
  type ThemePreference,
} from "../lib/theme.js";
import { useMediaQuery } from "./useMediaQuery.js";

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** The theme preference, applied as the `dark` class of `<html>` (docs/spec.md D-68). */
export function useTheme(): { preference: ThemePreference; cycle: () => void } {
  const [preference, setPreference] = useState<ThemePreference>(() => readStoredTheme(storage()));
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolveDark(preference, systemDark));
  }, [preference, systemDark]);
  const cycle = useCallback((): void => {
    setPreference((current) => {
      const next = nextTheme(current);
      storeTheme(storage(), next);
      return next;
    });
  }, []);
  return { preference, cycle };
}
