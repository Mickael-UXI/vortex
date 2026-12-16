import type { CliHost } from "../src/host.js";

/** Options of {@link createFakeHost}. */
export interface FakeHostOptions {
  /** Files by absolute POSIX-like path. */
  readonly files?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  /** Lines the person types (standard input). */
  readonly input?: readonly string[];
  readonly interactive?: boolean;
  readonly random?: () => number;
  readonly now?: () => number;
  /** Paths whose reading fails like a permission problem (rejects). */
  readonly unreadable?: readonly string[];
}

/** An in-memory {@link CliHost} that records everything the CLI writes. */
export interface FakeHost extends CliHost {
  /** Everything written to stdout. */
  out(): string;
  /** Everything written to stderr. */
  err(): string;
  /** Every prompt passed to `readLine`, in order. */
  readonly prompts: string[];
  /** Every path passed to `readFile`, in order. */
  readonly reads: string[];
}

export function createFakeHost(options: FakeHostOptions = {}): FakeHost {
  const files = options.files ?? {};
  const unreadable = options.unreadable ?? [];
  const input = [...(options.input ?? [])];
  const stdout: string[] = [];
  const stderr: string[] = [];
  const prompts: string[] = [];
  const reads: string[] = [];
  return {
    stdout: {
      write(text: string): void {
        stdout.push(text);
      },
    },
    stderr: {
      write(text: string): void {
        stderr.push(text);
      },
    },
    cwd: options.cwd ?? "/work",
    interactive: options.interactive ?? false,
    readFile(path: string): Promise<string | null> {
      reads.push(path);
      if (unreadable.includes(path)) {
        return Promise.reject(new Error(`EACCES: permission denied, open '${path}'`));
      }
      return Promise.resolve(files[path] ?? null);
    },
    readLine(prompt: string): Promise<string | null> {
      prompts.push(prompt);
      return Promise.resolve(input.shift() ?? null);
    },
    random: options.random ?? ((): number => 0.5),
    now: options.now ?? ((): number => 1_000),
    out: () => stdout.join(""),
    err: () => stderr.join(""),
    prompts,
    reads,
  };
}
