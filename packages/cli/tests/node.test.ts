import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runCli } from "../src/cli.js";
import { createNodeHost, type NodeEnvironment } from "../src/node.js";
import { toPosix } from "../src/paths.js";

interface Fake {
  readonly environment: NodeEnvironment;
  readonly out: string[];
  readonly err: string[];
}

function fakeEnvironment(
  options: { input?: readonly string[]; tty?: boolean; cwd?: string } = {},
): Fake {
  const out: string[] = [];
  const err: string[] = [];
  const stdin = Object.assign(Readable.from(options.input ?? []), {
    isTTY: options.tty === true,
  });
  return {
    out,
    err,
    environment: {
      cwd: () => options.cwd ?? "/work",
      stdin,
      stdout: {
        write(text: string): boolean {
          out.push(text);
          return true;
        },
      },
      stderr: {
        write(text: string): boolean {
          err.push(text);
          return true;
        },
      },
    },
  };
}

let directory = "";

beforeAll(async () => {
  directory = toPosix(await mkdtemp(join(tmpdir(), "vortex-cli-")));
  await writeFile(`${directory}/main.vx`, 'importar { dobro } de "./lib/util"\nmostrar(dobro(21))');
  await mkdir(`${directory}/lib`, { recursive: true });
  await writeFile(`${directory}/lib/util.vx`, "exportar função dobro(n) { retornar n * 2 }");
  await writeFile(`${directory}/bom.vx`, "\uFEFFmostrar(1)");
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("createNodeHost", () => {
  it("writes to the streams of the environment and reports its current directory", () => {
    const { environment, out, err } = fakeEnvironment({ cwd: "C:\\Users\\me" });
    const host = createNodeHost(environment);
    host.stdout.write("a");
    host.stderr.write("b");
    expect(out).toEqual(["a"]);
    expect(err).toEqual(["b"]);
    expect(host.cwd).toBe("C:/Users/me");
    host.close();
  });

  it("is interactive only on a terminal", () => {
    expect(createNodeHost(fakeEnvironment().environment).interactive).toBe(false);
    expect(createNodeHost(fakeEnvironment({ tty: true }).environment).interactive).toBe(true);
  });

  it("reads files, and drops a byte order mark", async () => {
    const host = createNodeHost(fakeEnvironment().environment);
    expect(await host.readFile(`${directory}/lib/util.vx`)).toBe(
      "exportar função dobro(n) { retornar n * 2 }",
    );
    expect(await host.readFile(`${directory}/bom.vx`)).toBe("mostrar(1)");
  });

  it("reads a missing file, a directory and a file below a file as null", async () => {
    const host = createNodeHost(fakeEnvironment().environment);
    expect(await host.readFile(`${directory}/nada.vx`)).toBeNull();
    expect(await host.readFile(`${directory}/lib`)).toBeNull();
    expect(await host.readFile(`${directory}/main.vx/x`)).toBeNull();
  });

  it("rejects when reading fails for another reason", async () => {
    const host = createNodeHost(fakeEnvironment().environment);
    await expect(host.readFile(`${directory}/a\u0000b`)).rejects.toThrow();
  });

  it("reads lines lazily, showing the prompt, until the end of input", async () => {
    const { environment, out } = fakeEnvironment({ input: ["uno\ndos\n", "tres"] });
    const host = createNodeHost(environment);
    expect(out).toEqual([]);
    expect(await host.readLine("> ")).toBe("uno");
    expect(await host.readLine("")).toBe("dos");
    expect(await host.readLine("> ")).toBe("tres");
    expect(await host.readLine("> ")).toBeNull();
    expect(out).toEqual(["> ", "> ", "> "]);
    host.close();
  });

  it("closes without having read anything", () => {
    createNodeHost(fakeEnvironment().environment).close();
  });

  it("has a random source in [0, 1) and a clock in milliseconds", () => {
    const host = createNodeHost(fakeEnvironment().environment);
    const value = host.random();
    expect(value).toBeGreaterThan(-1);
    expect(value).toBeLessThan(1);
    expect(host.now()).toBeGreaterThan(1_600_000_000_000);
  });
});

describe("runCli on the real file system", () => {
  it("runs a program that imports another file", async () => {
    const { environment, out, err } = fakeEnvironment({ cwd: directory });
    const host = createNodeHost(environment);
    expect(await runCli(["run", "main.vx"], host)).toBe(0);
    expect(out.join("")).toBe("42\n");
    expect(err).toEqual([]);
    host.close();
  });

  it("finds the file by absolute path from another directory", async () => {
    const { environment, out } = fakeEnvironment({ cwd: "/" });
    const host = createNodeHost(environment);
    expect(await runCli(["run", `${directory}/main.vx`], host)).toBe(0);
    expect(out.join("")).toBe("42\n");
    host.close();
  });

  it("exits 2 for a file that does not exist", async () => {
    const { environment, err } = fakeEnvironment({ cwd: directory });
    const host = createNodeHost(environment);
    expect(await runCli(["run", "nada.vx"], host)).toBe(2);
    expect(err.join("")).toContain("Não encontrei o ficheiro 'nada.vx'.");
    host.close();
  });

  it("runs the REPL over the input stream", async () => {
    const { environment, out } = fakeEnvironment({
      cwd: directory,
      input: [
        "variável x = 20\n",
        "importar { dobro } de ",
        '"./lib/util"\n',
        "mostrar(dobro(x) + 2)\n",
      ],
    });
    const host = createNodeHost(environment);
    expect(await runCli(["repl"], host)).toBe(0);
    expect(out.join("")).toBe("42\n");
    host.close();
  });
});
