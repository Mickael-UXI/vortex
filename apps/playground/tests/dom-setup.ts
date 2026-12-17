import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

/**
 * Shared set-up of the jsdom tests: tells React it runs under `act`, cleans the page between
 * tests and lets a test pretend the browser is wide (or dark) through `matchMedia`.
 * Vitest runs without globals, so Testing Library's own auto-cleanup is not active.
 */
export function setupDom(): void {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.className = "";
    window.history.replaceState(null, "", "/");
    Reflect.deleteProperty(window, "matchMedia");
    Reflect.deleteProperty(navigator, "clipboard");
  });
}

/** Makes `window.matchMedia` answer with `matches(query)`. */
export function mockMatchMedia(matches: (query: string) => boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string): MediaQueryList =>
      ({
        matches: matches(query),
        media: query,
        addEventListener: (): void => undefined,
        removeEventListener: (): void => undefined,
      }) as unknown as MediaQueryList,
  });
}

/** A wide (desktop) viewport. */
export const WIDE = (query: string): boolean => query.includes("min-width");
