/**
 * "Did you mean X?" support.
 *
 * Responsibility: pick the most similar known name for a misspelled one.
 * Input/output: a name and a set of candidates in, the best candidate (or `undefined`) out.
 * Errors: none; the functions are total.
 * Dependencies: none.
 * Invariants: never suggests the name itself; a suggestion is always one of the candidates;
 *   the result is deterministic (ties are broken alphabetically).
 */

/** Levenshtein edit distance between `a` and `b`, counted in UTF-16 code units. */
export function levenshtein(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a.length === 0) {
    return b.length;
  }
  if (b.length === 0) {
    return a.length;
  }
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const substitution =
        (previous[j - 1] ?? 0) + (a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1);
      const deletion = (previous[j] ?? 0) + 1;
      const insertion = (current[j - 1] ?? 0) + 1;
      current.push(Math.min(substitution, deletion, insertion));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/**
 * Largest edit distance still considered a plausible typo for a name of this length
 * (proportional to the length, capped at 3). Names of one or two characters only match
 * when they differ by letter case.
 */
export function maxSuggestionDistance(length: number): number {
  return Math.min(3, Math.floor(length / 3));
}

/** The closest candidate to `name`, or `undefined` when nothing is similar enough. */
export function suggest(name: string, candidates: Iterable<string>): string | undefined {
  const target = name.normalize("NFC");
  const lowered = target.toLowerCase();
  const limit = maxSuggestionDistance(target.length);
  let best: string | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    if (candidate === target) {
      continue;
    }
    const sameLetters = candidate.toLowerCase() === lowered;
    const distance = sameLetters ? 0 : levenshtein(lowered, candidate.toLowerCase());
    if (distance > limit) {
      continue;
    }
    if (
      distance < bestDistance ||
      (distance === bestDistance && best !== undefined && candidate < best)
    ) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}
