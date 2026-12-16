/**
 * Execution limits (docs/spec.md §9).
 *
 * Responsibility: describe and validate the configurable resource limits of one run.
 * Errors: `resolveLimits` throws `RangeError` for invalid limits; that is a bug in the host
 *   program (not in the Vortex program being run), so it is not a `VortexError`.
 * Invariants: every resolved limit is an integer >= 1.
 */

export interface Limits {
  /** Statements executed + function calls + loop iterations. */
  readonly maxSteps: number;
  /** Maximum nesting of function calls (enforced from Phase 4, when user functions exist). */
  readonly maxCallDepth: number;
  /** Maximum UTF-8 bytes written through `Output`. */
  readonly maxOutputBytes: number;
  /** Maximum elements of a list or UTF-16 units of a text. */
  readonly maxCollectionSize: number;
}

/**
 * Defaults, confirmed with measurements in Phase 8 (docs/spec.md §9.2, D-55). Inside a Node
 * Worker: `maxSteps` stops an empty infinite loop in ≈ 0.7 s; `maxCallDepth` (500) is far below
 * the ≈ 3500 frames the Worker's stack holds (≈ 800 in the main thread); a doubling text or a
 * growing list stops in < 1 s; `maxOutputBytes` bounds even a flood of 1 M tiny writes (≈ 3.5 s).
 * They bound steps and the size of ONE list or text, not the total memory of a run (D-55).
 */
export const DEFAULT_LIMITS: Limits = {
  maxSteps: 5_000_000,
  maxCallDepth: 500,
  maxOutputBytes: 1_000_000,
  maxCollectionSize: 1_000_000,
};

/** Merges user overrides over {@link DEFAULT_LIMITS}, validating every value. */
export function resolveLimits(overrides: Partial<Limits> = {}): Limits {
  const merged: Limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const [name, value] of Object.entries(merged)) {
    if (!Number.isInteger(value) || value < 1) {
      throw new RangeError(`Invalid limit ${name}: expected an integer >= 1, got ${String(value)}`);
    }
  }
  return merged;
}

/** Number of bytes `text` occupies in UTF-8 (lone surrogates count as U+FFFD, 3 bytes). */
export function utf8Length(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index++) {
    const unit = text.charCodeAt(index);
    if (unit < 0x80) {
      bytes += 1;
    } else if (unit < 0x800) {
      bytes += 2;
    } else if (unit >= 0xd800 && unit <= 0xdbff && isLowSurrogate(text.charCodeAt(index + 1))) {
      bytes += 4;
      index++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}
