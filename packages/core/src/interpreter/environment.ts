import type { Value } from "./values.js";

/** A name bound in an {@link Environment}. */
export interface Binding {
  value: Value;
  /** `false` between the start of the block (hoisting) and the execution of the declaration. */
  initialized: boolean;
  /** `false` for constants, functions and built-ins. */
  readonly mutable: boolean;
}

/**
 * A lexical scope: a name table plus the enclosing scope.
 *
 * Invariants: a name is declared at most once per environment (the resolver guarantees it for
 * valid programs); lookups walk outwards and return the innermost binding.
 */
export class Environment {
  private readonly bindings = new Map<string, Binding>();

  constructor(readonly parent?: Environment) {}

  /** Declares `name` without a value (temporal dead zone) until {@link define} initializes it. */
  hoist(name: string, mutable: boolean): void {
    this.bindings.set(name, { value: null, initialized: false, mutable });
  }

  /** Initializes `name` (declaring it first if it was not hoisted). */
  define(name: string, value: Value, mutable: boolean): void {
    const existing = this.bindings.get(name);
    if (existing === undefined) {
      this.bindings.set(name, { value, initialized: true, mutable });
      return;
    }
    existing.value = value;
    existing.initialized = true;
  }

  /** The innermost binding named `name`, or `undefined`. */
  lookup(name: string): Binding | undefined {
    const own = this.bindings.get(name);
    if (own !== undefined) {
      return own;
    }
    let scope = this.parent;
    while (scope !== undefined) {
      const binding = scope.bindings.get(name);
      if (binding !== undefined) {
        return binding;
      }
      scope = scope.parent;
    }
    return undefined;
  }
}
