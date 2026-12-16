import { readFile } from "node:fs/promises";
import { createInterface, type Interface } from "node:readline";
import type { CliHost } from "./host.js";
import { toPosix } from "./paths.js";

/**
 * Node implementation of {@link CliHost} (docs/spec.md §9.3, D-57).
 *
 * Responsibility: connect the CLI to `process`, the file system and the terminal. It is the only
 *   file (with `bin.ts`) that touches Node.
 * Invariants: a file that does not exist, is a directory or has an invalid name reads as `null`
 *   (every other failure rejects); a leading UTF-8 byte order mark is dropped; standard input is
 *   only opened by the first `readLine` (so `run` and `check` never wait for it) and `close()`
 *   releases it.
 */

/** The parts of `process` the host uses; the tests pass a fake. */
export interface NodeEnvironment {
  cwd(): string;
  readonly stdin: Parameters<typeof createInterface>[0]["input"] & { readonly isTTY?: boolean };
  readonly stdout: { write(text: string): boolean };
  readonly stderr: { write(text: string): boolean };
}

/** A {@link CliHost} that holds standard input until it is closed. */
export interface NodeHost extends CliHost {
  close(): void;
}

const MISSING_CODES: ReadonlySet<string> = new Set(["ENOENT", "ENOTDIR", "EISDIR", "EINVAL"]);

function isMissing(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "code" in error) {
    const { code } = error;
    return typeof code === "string" && MISSING_CODES.has(code);
  }
  return false;
}

/** Creates the host of the real command line. */
export function createNodeHost(environment: NodeEnvironment = process): NodeHost {
  let reader: { readonly lines: AsyncIterator<string>; readonly input: Interface } | undefined;
  const open = (): AsyncIterator<string> => {
    if (reader === undefined) {
      const input = createInterface({ input: environment.stdin, terminal: false });
      reader = { lines: input[Symbol.asyncIterator](), input };
    }
    return reader.lines;
  };
  return {
    stdout: {
      write(text: string): void {
        environment.stdout.write(text);
      },
    },
    stderr: {
      write(text: string): void {
        environment.stderr.write(text);
      },
    },
    cwd: toPosix(environment.cwd()),
    interactive: environment.stdin.isTTY === true,
    async readFile(path: string): Promise<string | null> {
      try {
        const text = await readFile(path, "utf8");
        return text.startsWith("\uFEFF") ? text.slice(1) : text;
      } catch (error) {
        if (isMissing(error)) {
          return null;
        }
        throw error;
      }
    },
    async readLine(prompt: string): Promise<string | null> {
      if (prompt !== "") {
        environment.stdout.write(prompt);
      }
      const next = await open().next();
      return next.done === true ? null : next.value;
    },
    random(): number {
      return Math.random();
    },
    now(): number {
      return Date.now();
    },
    close(): void {
      reader?.input.close();
    },
  };
}
