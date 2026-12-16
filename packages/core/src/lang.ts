/** Languages supported for user-facing messages. */
export type Lang = "pt" | "en";

/** Language used for messages when the caller does not choose one. */
export const DEFAULT_LANG: Lang = "pt";

/** Type guard for values coming from untrusted input (CLI flags, worker messages, URLs). */
export function isLang(value: unknown): value is Lang {
  return value === "pt" || value === "en";
}
