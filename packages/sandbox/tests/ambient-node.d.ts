// Minimal typings for the host APIs the sandbox tests use (no `@types/node`).
interface ImportMeta {
  readonly dirname: string;
}

declare function structuredClone<T>(value: T): T;
declare function queueMicrotask(callback: () => void): void;
