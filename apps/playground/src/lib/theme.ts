/**
 * Theme preference (docs/spec.md D-68).
 *
 * `system` follows `prefers-color-scheme`; `light` and `dark` are explicit. The choice is kept in
 * `localStorage` when the browser allows it (it can be blocked: every access is guarded).
 */
export type ThemePreference = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "vortex-theme";

export const THEME_ORDER: readonly ThemePreference[] = ["system", "light", "dark"];

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

/** Whether the page should use the dark palette. */
export function resolveDark(preference: ThemePreference, systemPrefersDark: boolean): boolean {
  return preference === "dark" || (preference === "system" && systemPrefersDark);
}

/** The preference after a click on the theme button. */
export function nextTheme(current: ThemePreference): ThemePreference {
  const index = THEME_ORDER.indexOf(current);
  return THEME_ORDER[(index + 1) % THEME_ORDER.length] ?? "system";
}

/** The stored preference, or `system` when there is none or storage is unavailable. */
export function readStoredTheme(storage: Pick<Storage, "getItem"> | undefined): ThemePreference {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return isThemePreference(value) ? value : "system";
  } catch {
    return "system";
  }
}

export function storeTheme(
  storage: Pick<Storage, "setItem"> | undefined,
  preference: ThemePreference,
): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    /* blocked storage: the choice just lasts until the page closes */
  }
}
