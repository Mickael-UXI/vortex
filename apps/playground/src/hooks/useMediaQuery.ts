import { useCallback, useSyncExternalStore } from "react";

function matcher(): ((query: string) => MediaQueryList) | undefined {
  return "matchMedia" in window ? window.matchMedia.bind(window) : undefined;
}

/** Whether a CSS media query matches now, updated when it changes. `false` without `matchMedia`. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void): (() => void) => {
      const list = matcher()?.(query);
      list?.addEventListener("change", notify);
      return (): void => {
        list?.removeEventListener("change", notify);
      };
    },
    [query],
  );
  const getSnapshot = useCallback((): boolean => matcher()?.(query).matches ?? false, [query]);
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
