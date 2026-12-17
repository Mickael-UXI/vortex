import { isLang } from "@vortex-lang/core";
import { MAX_SHARE_CREATE_CHARS, MAX_SHARE_READ_CHARS } from "./config.js";
import { isValidProject, type Project } from "./project.js";

/**
 * Share links (docs/spec.md D-70): the whole project and the language in the URL fragment, so a
 * link works on any static host and nothing is sent to a server.
 *
 * Format: `#v1=<base64url(utf8(json))>` with `{ "l": "pt"|"en", "a": activeIndex,
 *   "f": [[name, text], …] }`.
 * Invariants: {@link decodeShare} never throws, whatever the input; a decoded project always
 *   satisfies {@link isValidProject}; {@link encodeShare} refuses (instead of truncating) a link
 *   longer than {@link MAX_SHARE_CREATE_CHARS}.
 */

const PREFIX = "v1=";

export type EncodeResult =
  | { readonly ok: true; readonly hash: string }
  | { readonly ok: false; readonly reason: "too_large"; readonly length: number };

export type DecodeResult =
  | { readonly kind: "none" }
  | { readonly kind: "ok"; readonly project: Project }
  | { readonly kind: "invalid"; readonly reason: "version" | "too_large" | "corrupt" };

/** `base64url` of the UTF-8 bytes of `text`, without padding. */
export function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Inverse of {@link toBase64Url}; throws on malformed input (callers catch). */
export function fromBase64Url(encoded: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(encoded)) {
    throw new Error("not base64url");
  }
  const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** The JSON-able form of a project, shared by share links and the saved project (D-78). */
export function projectToPayload(project: Project): { l: string; a: number; f: string[][] } {
  return {
    l: project.lang,
    a: project.active,
    f: project.files.map((file) => [file.name, file.text]),
  };
}

/** Builds the fragment (without `#`) that reopens `project`. */
export function encodeShare(project: Project): EncodeResult {
  const hash = PREFIX + toBase64Url(JSON.stringify(projectToPayload(project)));
  const length = hash.length - PREFIX.length;
  return length > MAX_SHARE_CREATE_CHARS
    ? { ok: false, reason: "too_large", length }
    : { ok: true, hash };
}

function isPair(value: unknown): value is [string, string] {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === "string" &&
    typeof value[1] === "string"
  );
}

/** Rebuilds a project from parsed JSON, or `undefined` when it is not a valid project. */
export function projectFromPayload(data: unknown): Project | undefined {
  if (typeof data !== "object" || data === null) {
    return undefined;
  }
  const { l, a, f } = data as Record<string, unknown>;
  if (!isLang(l) || typeof a !== "number" || !Array.isArray(f) || !f.every(isPair)) {
    return undefined;
  }
  const project: Project = {
    lang: l,
    active: a,
    files: f.map(([name, text]) => ({ name, text })),
  };
  return isValidProject(project) ? project : undefined;
}

/** Reads a `location.hash` (with or without the leading `#`). */
export function decodeShare(hash: string): DecodeResult {
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  if (fragment === "") {
    return { kind: "none" };
  }
  if (!fragment.startsWith(PREFIX)) {
    return { kind: "invalid", reason: "version" };
  }
  const encoded = fragment.slice(PREFIX.length);
  if (encoded.length > MAX_SHARE_READ_CHARS) {
    return { kind: "invalid", reason: "too_large" };
  }
  try {
    const project = projectFromPayload(JSON.parse(fromBase64Url(encoded)));
    return project === undefined ? { kind: "invalid", reason: "corrupt" } : { kind: "ok", project };
  } catch {
    return { kind: "invalid", reason: "corrupt" };
  }
}
