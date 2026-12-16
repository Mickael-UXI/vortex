/**
 * Where program output goes. The core never writes to `console`: the host injects an `Output`
 * (terminal, playground console, test buffer, ...).
 */
export interface Output {
  write(text: string): void;
}

/** An `Output` that keeps everything in memory; mostly useful for tests and the playground. */
export interface BufferOutput extends Output {
  /** Everything written so far. */
  text(): string;
}

export function createBufferOutput(): BufferOutput {
  const chunks: string[] = [];
  return {
    write(text: string): void {
      chunks.push(text);
    },
    text(): string {
      return chunks.join("");
    },
  };
}
