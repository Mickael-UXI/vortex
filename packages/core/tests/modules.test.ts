import { describe, expect, it } from "vitest";
import {
  check,
  checkModules,
  createBufferOutput,
  createMemoryResolver,
  formatError,
  formatErrors,
  joinModulePath,
  moduleFileCandidates,
  normalizeModulePath,
  run,
  type ModuleResolver,
  type ResolvedModule,
  type RunOptions,
  type VortexError,
} from "../src/index.js";

type Files = Record<string, string>;

interface Project {
  readonly ok: boolean;
  readonly errors: readonly VortexError[];
  readonly steps: number;
  readonly output: string;
  readonly sources: ReadonlyMap<string, string>;
}

/** Runs `main.vx` of a virtual project (a path → source record) with the in-memory resolver. */
async function project(
  files: Files,
  options: Partial<RunOptions> = {},
  entry = "main.vx",
): Promise<Project> {
  const output = createBufferOutput();
  const result = await run(files[entry] ?? "", {
    file: entry,
    resolver: createMemoryResolver(files),
    ...options,
    output,
  });
  return { ...result, output: output.text() };
}

async function outputOfProject(files: Files, options: Partial<RunOptions> = {}): Promise<string> {
  const ran = await project(files, options);
  expect(ran.errors.map((e) => `${e.file}:${e.line}:${e.column} ${e.code}`)).toEqual([]);
  return ran.output;
}

/** The single error of a project run. */
async function projectError(files: Files, options: Partial<RunOptions> = {}): Promise<VortexError> {
  const { errors } = await project(files, options);
  const [only] = errors;
  if (errors.length !== 1 || only === undefined) {
    throw new Error(`expected exactly one error, got ${errors.map((e) => e.code).join()}`);
  }
  return only;
}

/** The first error, failing the test if there is none (no `!`/`as` needed at the call sites). */
function first(errors: readonly VortexError[]): VortexError {
  const [head] = errors;
  if (head === undefined) {
    throw new Error("expected at least one error");
  }
  return head;
}

function summary(errors: readonly VortexError[]): string[] {
  return errors.map((e) => `${e.code}@${e.file}:${e.line}:${e.column}`);
}

const UTIL: Files = {
  "util.vx": [
    "exportar função dobro(n) { retornar n * 2 }",
    'exportar constante nome = "util"',
    "constante segredo = 1",
  ].join("\n"),
};

describe("module paths", () => {
  it("normalises paths", () => {
    expect(normalizeModulePath("a/./b//c")).toBe("a/b/c");
    expect(normalizeModulePath("/a/b")).toBe("a/b");
    expect(normalizeModulePath("a/../b")).toBe("b");
    expect(normalizeModulePath("")).toBe("");
  });

  it("refuses to climb above the root", () => {
    expect(normalizeModulePath("../a")).toBeUndefined();
    expect(normalizeModulePath("a/../../b")).toBeUndefined();
  });

  it("joins a specifier to the directory of the importer", () => {
    expect(joinModulePath("./x", "main.vx")).toBe("x");
    expect(joinModulePath("./x", "lib/a.vx")).toBe("lib/x");
    expect(joinModulePath("../x", "lib/a.vx")).toBe("x");
    expect(joinModulePath("../x", "main.vx")).toBeUndefined();
    expect(joinModulePath("/x/y", "lib/a.vx")).toBe("x/y");
    expect(joinModulePath("./x", "<input>")).toBe("x");
  });

  it("tries the path itself and then the .vx extension", () => {
    expect(moduleFileCandidates("a")).toEqual(["a", "a.vx"]);
    expect(moduleFileCandidates("a.vx")).toEqual(["a.vx"]);
    expect(moduleFileCandidates("a.b")).toEqual(["a.b", "a.b.vx"]);
  });
});

describe("createMemoryResolver", () => {
  const resolver = createMemoryResolver({ "/lib/a.vx": "A", "b.vx": "B", x: "X", "x.vx": "XVX" });

  it("finds a module with or without the extension and returns its canonical path", async () => {
    expect(await resolver.resolve("./b", "main.vx")).toEqual({ path: "b.vx", source: "B" });
    expect(await resolver.resolve("./b.vx", "main.vx")).toEqual({ path: "b.vx", source: "B" });
    expect(await resolver.resolve("./lib/a", "main.vx")).toEqual({ path: "lib/a.vx", source: "A" });
  });

  it("resolves relative to the importer and absolute from the root", async () => {
    expect(await resolver.resolve("../b", "lib/a.vx")).toEqual({ path: "b.vx", source: "B" });
    expect(await resolver.resolve("/lib/a", "deep/er/m.vx")).toEqual({
      path: "lib/a.vx",
      source: "A",
    });
  });

  it("prefers the exact file name over the one with the extension", async () => {
    expect(await resolver.resolve("./x", "main.vx")).toEqual({ path: "x", source: "X" });
    expect(await resolver.resolve("./x.vx", "main.vx")).toEqual({ path: "x.vx", source: "XVX" });
  });

  it("answers null for a missing module or a path that leaves the root", async () => {
    expect(await resolver.resolve("./nada", "main.vx")).toBeNull();
    expect(await resolver.resolve("../b", "main.vx")).toBeNull();
  });

  it("accepts a Map and rejects keys outside the root", async () => {
    const fromMap = createMemoryResolver(new Map([["m.vx", "M"]]));
    expect(await fromMap.resolve("./m", "main.vx")).toEqual({ path: "m.vx", source: "M" });
    expect(() => createMemoryResolver({ "../fora.vx": "" })).toThrow(TypeError);
    expect(() => createMemoryResolver({ "": "" })).toThrow(TypeError);
  });
});

describe("importing user modules", () => {
  it("binds a namespace named after the file", async () => {
    const files = {
      ...UTIL,
      "main.vx": 'importar "./util"\nmostrar(util.dobro(21))\nmostrar(util.nome)',
    };
    expect(await outputOfProject(files)).toBe("42\nutil\n");
  });

  it("binds the namespace given with `como`, with the extension and in English", async () => {
    const files = {
      ...UTIL,
      "main.vx":
        'importar "./util.vx" como u\nimport "./util" as v\nmostrar(u.dobro(1) + v.dobro(2))',
    };
    expect(await outputOfProject(files)).toBe("6\n");
  });

  it("imports listed names", async () => {
    const files = {
      ...UTIL,
      "main.vx": 'importar { dobro, nome } de "./util"\nmostrar(dobro(4))\nmostrar(nome)',
    };
    expect(await outputOfProject(files)).toBe("8\nutil\n");
  });

  it("resolves relative paths from the importing file and absolute ones from the root", async () => {
    const files = {
      "main.vx": 'importar "./lib/a" como a\nmostrar(a.ambos())',
      "lib/a.vx":
        'importar "../b" como b\nimportar "/lib/c" como c\nexportar função ambos() { retornar b.nome + c.nome }',
      "b.vx": 'exportar constante nome = "b"',
      "lib/c.vx": 'exportar constante nome = "c"',
    };
    expect(await outputOfProject(files)).toBe("bc\n");
  });

  it("calls the resolver with the specifier and the path of the importer", async () => {
    const calls: string[] = [];
    const inner = createMemoryResolver({
      "lib/a.vx": 'importar "../b" como b',
      "b.vx": "",
    });
    const resolver: ModuleResolver = {
      resolve(specifier, importer) {
        calls.push(`${specifier}<${importer}`);
        return inner.resolve(specifier, importer);
      },
    };
    const ran = await run('importar "./lib/a" como a', {
      file: "main.vx",
      resolver,
      output: createBufferOutput(),
    });
    expect(ran.ok).toBe(true);
    expect(calls).toEqual(["./lib/a<main.vx", "../b<lib/a.vx"]);
  });

  it("runs a module once, at its first import, and shares one namespace", async () => {
    const files = {
      "main.vx": [
        'mostrar("início")',
        'importar "./c" como a',
        'importar "./c" como b',
        "mostrar(a == b)",
      ].join("\n"),
      "c.vx": 'mostrar("c carregado")',
    };
    expect(await outputOfProject(files)).toBe("início\nc carregado\nverdadeiro\n");
  });

  it("runs a shared dependency once (diamond) and in import order", async () => {
    const files = {
      "main.vx": 'importar "./a"\nimportar "./b"\nmostrar("main")',
      "a.vx": 'importar "./d"\nmostrar("a")',
      "b.vx": 'importar "./d"\nmostrar("b")',
      "d.vx": 'mostrar("d")',
    };
    expect(await outputOfProject(files)).toBe("d\na\nb\nmain\n");
  });

  it("exports a snapshot of the values when the module finished running", async () => {
    const files = {
      "contador.vx": [
        "exportar variável n = 0",
        "exportar função inc() { n = n + 1\n retornar n }",
      ].join("\n"),
      "main.vx": [
        'importar { n, inc } de "./contador"',
        'importar "./contador" como c',
        "mostrar(n)",
        "inc()",
        "inc()",
        "mostrar(n)",
        "mostrar(c.n)",
        "mostrar(inc())",
      ].join("\n"),
    };
    expect(await outputOfProject(files)).toBe("0\n0\n0\n3\n");
  });

  it("keeps module-private state private and lets functions close over it", async () => {
    const files = {
      "m.vx": "variável privado = 10\nexportar função ler() { retornar privado }",
      "main.vx": 'importar { ler } de "./m"\nmostrar(ler())',
    };
    expect(await outputOfProject(files)).toBe("10\n");
  });

  it("gives a module its own scope: the importer's names are invisible to it", async () => {
    const files = { "main.vx": 'constante x = 1\nimportar "./m"', "m.vx": "mostrar(x)" };
    const { errors } = await project(files);
    expect(summary(errors)).toEqual(["undeclared_variable@m.vx:1:9"]);
  });

  it("lets a module use the built-ins and import the standard library", async () => {
    const files = {
      "m.vx": 'importar { raiz } de "matematica"\nexportar função r(n) { retornar raiz(n) }',
      "main.vx": 'importar "./m" como m\nmostrar(m.r(16))\nmostrar(tamanho("abc"))',
    };
    expect(await outputOfProject(files)).toBe("4\n3\n");
  });

  it("shows a user module with its path and reports its type as a module", async () => {
    const files = {
      "vazio.vx": "",
      "main.vx": 'importar "./vazio" como v\nmostrar(v)\nmostrar(tipo(v))',
    };
    expect(await outputOfProject(files)).toBe("<módulo vazio.vx>\nmodulo\n");
  });

  it("makes imported names read-only", async () => {
    const files = { ...UTIL, "main.vx": 'importar { dobro } de "./util"\ndobro = 1' };
    expect(summary((await project(files)).errors)).toEqual(["assign_to_immutable@main.vx:2:1"]);
  });

  it("reports a missing member of the namespace at run time, with a suggestion", async () => {
    const files = { ...UTIL, "main.vx": 'importar "./util" como u\nmostrar(u.dobr(1))' };
    const error = await projectError(files);
    expect(error).toMatchObject({ kind: "RuntimeError", code: "unknown_member", file: "main.vx" });
    expect(error.message).toBe("O módulo 'util.vx' não tem o membro 'dobr'.");
    expect(error.hint).toBe("Querias dizer 'dobro'?");
    expect(
      (await projectError({ ...files, "main.vx": 'importar "./util" como u\nu.nome = 1' })).code,
    ).toBe("namespace_readonly");
  });

  it("accepts `exportar` in the entry program and ignores it", async () => {
    expect(
      await outputOfProject({ "main.vx": "exportar função f() { retornar 1 }\nmostrar(f())" }),
    ).toBe("1\n");
  });

  it("loads a long chain of modules", async () => {
    const files: Files = { "main.vx": 'importar "./m0" como m\nmostrar(m.valor)' };
    const total = 300;
    for (let index = 0; index < total; index++) {
      files[`m${index}.vx`] =
        index === total - 1
          ? "exportar constante valor = 0"
          : `importar "./m${index + 1}" como p\nexportar constante valor = p.valor + 1`;
    }
    expect(await outputOfProject(files)).toBe(`${total - 1}\n`);
  });
});

describe("module loading errors", () => {
  it("reports a missing module where it is imported", async () => {
    const ran = await project({ "main.vx": 'mostrar(1)\nimportar "./falta" como f' });
    expect(summary(ran.errors)).toEqual(["module_not_found@main.vx:2:10"]);
    expect(ran.errors[0]).toMatchObject({ kind: "ResolveError", length: 9 });
    expect(ran.errors[0]?.message).toBe('Não encontrei o módulo "./falta".');
    expect(ran.errors[0]?.hint).toContain("extensão '.vx' é opcional");
    expect(ran.output).toBe("");
    expect(ran.steps).toBe(0);
  });

  it("reports a missing module of a dependency in the dependency's file", async () => {
    const files = {
      "main.vx": 'importar "./lib/a" como a',
      "lib/a.vx": 'importar "./nao" como n',
    };
    const { errors, sources } = await project(files);
    expect(summary(errors)).toEqual(["module_not_found@lib/a.vx:1:10"]);
    expect(formatError(first(errors), sources).split("\n").slice(0, 3)).toEqual([
      "Erro semântico em lib/a.vx:1:10",
      '  1 | importar "./nao" como n',
      `${" ".repeat(15)}^^^^^^^`,
    ]);
  });

  it("reports an import that climbs above the root as a missing module", async () => {
    const ran = await project({ "main.vx": 'importar "../x" como x' });
    expect(summary(ran.errors)).toEqual(["module_not_found@main.vx:1:10"]);
  });

  it("explains that there is no resolver when none was given", async () => {
    const output = createBufferOutput();
    const ran = await run('importar "./m" como m', { file: "main.vx", output });
    expect(summary(ran.errors)).toEqual(["modules_unavailable@main.vx:1:10"]);
    expect(ran.errors[0]?.message).toBe("Este ambiente não permite importar ficheiros.");
  });

  it.each([
    [
      "direct",
      { "main.vx": 'importar "./a"', "a.vx": 'importar "./b"', "b.vx": 'importar "./a"' },
      ["circular_import@b.vx:1:10"],
      "Dependência circular: a.vx → b.vx → a.vx",
    ],
    [
      "indirect",
      {
        "main.vx": 'importar "./a"',
        "a.vx": 'importar "./b"',
        "b.vx": 'importar "./c"',
        "c.vx": 'importar "./a"',
      },
      ["circular_import@c.vx:1:10"],
      "Dependência circular: a.vx → b.vx → c.vx → a.vx",
    ],
    [
      "self import",
      { "main.vx": 'importar "./a"', "a.vx": 'importar "./a" como si' },
      ["circular_import@a.vx:1:10"],
      "Dependência circular: a.vx → a.vx",
    ],
    [
      "through the entry",
      { "main.vx": 'importar "./a"', "a.vx": 'importar "./main" como m' },
      ["circular_import@a.vx:1:10"],
      "Dependência circular: main.vx → a.vx → main.vx",
    ],
  ] as const)("detects a %s cycle and shows the chain", async (_name, files, codes, message) => {
    const ran = await project(files);
    expect(summary(ran.errors)).toEqual(codes);
    expect(ran.errors[0]?.message).toBe(message);
    expect(ran.errors[0]?.hint).toContain("terceiro módulo");
    expect(ran.output).toBe("");
  });

  it("writes the cycle in English too", async () => {
    const files = { "main.vx": 'import "./a"', "a.vx": 'import "./b"', "b.vx": 'import "./a"' };
    const { errors } = await project(files, { lang: "en" });
    expect(errors[0]?.message).toBe("Circular dependency: a.vx → b.vx → a.vx");
  });

  it("does not take a shared dependency for a cycle", async () => {
    const files = {
      "main.vx": 'importar "./a"\nimportar "./b"',
      "a.vx": 'importar "./d"',
      "b.vx": 'importar "./d"',
      "d.vx": "",
    };
    expect((await project(files)).errors).toEqual([]);
  });

  it("reports a name the module does not export, with a suggestion", async () => {
    const files = { ...UTIL, "main.vx": 'importar { dobrr } de "./util"' };
    const [error] = (await project(files)).errors;
    expect(error).toMatchObject({
      code: "unknown_export",
      line: 1,
      column: 12,
      kind: "ResolveError",
    });
    expect(error?.message).toBe("O módulo './util' não exporta 'dobrr'.");
    expect(error?.hint).toBe("Querias dizer 'dobro'?");
  });

  it("tells the user to add `exportar` when the name exists but is private", async () => {
    const files = { ...UTIL, "main.vx": 'importar { segredo } de "./util"' };
    const [error] = (await project(files)).errors;
    expect(error?.code).toBe("unknown_export");
    expect(error?.hint).toBe(
      "'segredo' existe nesse módulo, mas não está exportado: acrescenta 'exportar' à declaração.",
    );
    const english = (await project(files, { lang: "en" })).errors[0];
    expect(english?.hint).toBe(
      "'segredo' exists in that module but is not exported: add 'export' to its declaration.",
    );
  });

  it("judges every listed name and nothing else", async () => {
    const files = { ...UTIL, "main.vx": 'importar { dobro, x, nome, y } de "./util"' };
    expect(summary((await project(files)).errors)).toEqual([
      "unknown_export@main.vx:1:19",
      "unknown_export@main.vx:1:28",
    ]);
  });

  it("reports syntax errors of a dependency in its file, without judging its exports", async () => {
    const files = { "main.vx": 'importar { f } de "./util"', "util.vx": "variável = 3" };
    const { errors } = await project(files);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.every((e) => e.file === "util.vx" && e.kind === "ParseError")).toBe(true);
  });

  it("reports semantic errors of the entry first and then of each dependency", async () => {
    const files = {
      "main.vx": 'importar "./util"\nmostrar(x)',
      "util.vx": "mostrar(y)",
    };
    expect(summary((await project(files)).errors)).toEqual([
      "undeclared_variable@main.vx:2:9",
      "undeclared_variable@util.vx:1:9",
    ]);
  });

  it("never runs anything when some file has an error", async () => {
    const files = {
      "main.vx": 'mostrar("não deve sair")\nimportar "./util"',
      "util.vx": "mostrar(y)",
    };
    const ran = await project(files);
    expect(ran.ok).toBe(false);
    expect(ran.output).toBe("");
    expect(ran.steps).toBe(0);
  });

  it("writes errors of a dependency in the requested language", async () => {
    const files = { "main.vx": 'importar "./util"', "util.vx": "mostrar(y)" };
    const english = await project(files, { lang: "en" });
    const error = first(english.errors);
    expect(error.file).toBe("util.vx");
    expect(error.message).toContain("y");
    expect(formatError(error, english.sources, { lang: "en" })).toContain(
      "Semantic error in util.vx:1:9",
    );
  });

  it("derives the namespace name of a file import like for any import", async () => {
    const files = { "a-b.vx": "", "main.vx": 'importar "./a-b"' };
    expect(summary((await project(files)).errors)).toEqual(["invalid_namespace_name@main.vx:1:10"]);
  });

  it("lists every file that was read, the entry included, in `sources`", async () => {
    const files = { "main.vx": 'importar "./a" como a', "a.vx": "", "nao-usado.vx": "" };
    const ran = await project(files);
    expect([...ran.sources.keys()]).toEqual(["main.vx", "a.vx"]);
    expect(ran.sources.get("a.vx")).toBe("");
    const failed = await project({ "main.vx": "variável = 3" });
    expect([...failed.sources.keys()]).toEqual(["main.vx"]);
  });
});

describe("host failures of the resolver", () => {
  const options = (resolver: ModuleResolver): RunOptions => ({
    file: "main.vx",
    resolver,
    output: createBufferOutput(),
  });
  const source = 'importar "./m" como m';

  it("rejects with the error the resolver raised, not with a VortexError", async () => {
    const rejecting: ModuleResolver = { resolve: () => Promise.reject(new Error("disco falhou")) };
    await expect(run(source, options(rejecting))).rejects.toThrow("disco falhou");
    const throwing: ModuleResolver = {
      resolve: () => {
        throw new Error("lançou");
      },
    };
    await expect(run(source, options(throwing))).rejects.toThrow("lançou");
    await expect(checkModules(source, options(throwing))).rejects.toThrow("lançou");
  });

  it.each([
    ["a string", "texto"],
    ["a missing source", { path: "m.vx" }],
    ["an empty path", { path: "", source: "" }],
    ["a path that is not text", { path: 1, source: "" }],
  ])("rejects with a TypeError when the resolver returns %s", async (_name, value) => {
    const resolver: ModuleResolver = {
      resolve: () => Promise.resolve(value as unknown as ResolvedModule),
    };
    await expect(run(source, options(resolver))).rejects.toThrow(TypeError);
  });
});

describe("errors that happen in another file", () => {
  const DIVIDE: Files = {
    "util.vx": "exportar função dividir(a, b) { retornar a / b }",
    "main.vx": 'importar { dividir } de "./util"\nmostrar(dividir(1, 0))',
  };

  it("locates a runtime error in the module that failed", async () => {
    const error = await projectError(DIVIDE);
    expect(error).toMatchObject({
      kind: "RuntimeError",
      code: "division_by_zero",
      file: "util.vx",
      line: 1,
      column: 42,
      length: 5,
    });
  });

  it("names the file of a call-stack frame only when it is not the error's file", async () => {
    const error = await projectError(DIVIDE);
    expect(error.callStack).toEqual([{ fn: "dividir", line: 2, column: 9, file: "main.vx" }]);
  });

  it("renders the excerpt from the right file and the frames with their files", async () => {
    const ran = await project(DIVIDE);
    expect(formatErrors(ran.errors, ran.sources)).toBe(
      [
        "Erro de execução em util.vx:1:42",
        "  1 | exportar função dividir(a, b) { retornar a / b }",
        `${" ".repeat(47)}^^^^^`,
        "Divisão por zero.",
        "Pilha de chamadas:",
        "  em dividir (main.vx:2:9)",
      ].join("\n"),
    );
  });

  it("omits the file of frames that are in the same file as the error", async () => {
    const files = {
      "util.vx": ["função b() { retornar 1 / 0 }", "exportar função a() { retornar b() }"].join(
        "\n",
      ),
      "main.vx": 'importar { a } de "./util"\na()',
    };
    const error = await projectError(files);
    expect(error.callStack).toEqual([
      { fn: "b", line: 2, column: 32 },
      { fn: "a", line: 2, column: 1, file: "main.vx" },
    ]);
  });

  it("follows a function across files: a callback runs in the file that declared it", async () => {
    const files = {
      "util.vx": "exportar função aplicar(f, x) { retornar f(x) }",
      "main.vx": [
        'importar { aplicar } de "./util"',
        "aplicar(função(n) {",
        "  retornar n / 0",
        "}, 5)",
      ].join("\n"),
    };
    const error = await projectError(files);
    expect(error).toMatchObject({ file: "main.vx", line: 3, code: "division_by_zero" });
    expect(error.callStack?.map((frame) => `${frame.fn}@${frame.file ?? "-"}`)).toEqual([
      "<anónima>@util.vx",
      "aplicar@-",
    ]);
  });

  it("reports a runtime error of a module's top-level code in the module", async () => {
    const files = { "main.vx": 'importar "./m"', "m.vx": "mostrar(1)\nmostrar(1 / 0)" };
    const ran = await project(files);
    expect(summary(ran.errors)).toEqual(["division_by_zero@m.vx:2:9"]);
    expect(ran.errors[0]?.callStack).toBeUndefined();
    expect(ran.output).toBe("1\n");
  });

  it("keeps the call stack readable when the host stack overflows in a module's function", async () => {
    const files = {
      "util.vx": "exportar função f(n) { retornar f(n + 1) }",
      "main.vx": 'importar { f } de "./util"\nf(0)',
    };
    const error = await projectError(files, { limits: { maxCallDepth: 5 } });
    expect(error).toMatchObject({ code: "limit_call_depth", file: "util.vx" });
    expect(error.callStack).toHaveLength(5);
    expect(error.callStack?.at(-1)).toEqual({ fn: "f", line: 2, column: 1, file: "main.vx" });
  });
});

describe("one budget for the whole run", () => {
  const loop = (iterations: number): string =>
    `variável i = 0\nenquanto i < ${iterations} { i = i + 1 }`;

  it("shares the step limit between modules", async () => {
    const options = { limits: { maxSteps: 1000 } };
    expect((await project({ "main.vx": loop(300) }, options)).errors).toEqual([]);
    expect(
      (await project({ "main.vx": 'importar "./m"', "m.vx": loop(300) }, options)).errors,
    ).toEqual([]);
    const both = await project(
      { "main.vx": `${loop(300)}\nimportar "./m"`, "m.vx": loop(300) },
      options,
    );
    expect(summary(both.errors)).toHaveLength(1);
    expect(both.errors[0]).toMatchObject({ code: "limit_steps", file: "m.vx" });
  });

  it("stops an infinite loop inside a module", async () => {
    const ran = await project(
      { "main.vx": 'importar "./m"', "m.vx": "enquanto verdadeiro { }" },
      { limits: { maxSteps: 1000 } },
    );
    expect(ran.errors[0]).toMatchObject({ code: "limit_steps", file: "m.vx", line: 1 });
  });

  it("shares the output limit", async () => {
    const files = { "main.vx": 'mostrar("12345")\nimportar "./m"', "m.vx": 'mostrar("12345")' };
    const ran = await project(files, { limits: { maxOutputBytes: 10 } });
    expect(ran.errors[0]).toMatchObject({ code: "limit_output", file: "m.vx" });
    expect(ran.output).toBe("12345\n");
  });

  it("shares the call depth between functions of different files", async () => {
    const files = {
      "util.vx": "exportar função rec(n, f) { se n == 0 { retornar 0 }\n retornar f(n - 1) }",
      "main.vx": 'importar { rec } de "./util"\nfunção g(n) { retornar rec(n, g) }\ng(100)',
    };
    const error = await projectError(files, { limits: { maxCallDepth: 10 } });
    expect(error.code).toBe("limit_call_depth");
    expect(error.callStack).toHaveLength(10);
  });

  it("shares the same standard library namespace between modules", async () => {
    const files = {
      "m.vx": 'importar "matematica" como mm\nexportar constante mm2 = mm',
      "main.vx": 'importar "matematica" como m\nimportar "./m" como u\nmostrar(m == u.mm2)',
    };
    expect(await outputOfProject(files)).toBe("verdadeiro\n");
  });
});

describe("checkModules", () => {
  it("follows imports and reports errors of every file without running anything", async () => {
    const resolver = createMemoryResolver({ "a.vx": 'mostrar("a")\nmostrar(y)' });
    const result = await checkModules('mostrar("x")\nimportar "./a"\nmostrar(z)', {
      file: "main.vx",
      resolver,
    });
    expect(result.ok).toBe(false);
    expect(summary(result.errors)).toEqual([
      "undeclared_variable@main.vx:3:9",
      "undeclared_variable@a.vx:2:9",
    ]);
    expect([...result.sources.keys()]).toEqual(["main.vx", "a.vx"]);
  });

  it("is ok for a valid project and works without options", async () => {
    const resolver = createMemoryResolver({ "a.vx": "exportar constante x = 1" });
    expect((await checkModules('importar { x } de "./a"', { file: "main.vx", resolver })).ok).toBe(
      true,
    );
    expect((await checkModules("mostrar(1)")).ok).toBe(true);
    const none = await checkModules('importar "./a" como a');
    expect(summary(none.errors)).toEqual(["modules_unavailable@<input>:1:10"]);
  });

  it("is the only checker that follows files: `check` stays on one file", () => {
    expect(check('importar { qualquer } de "./a"').ok).toBe(true);
  });
});

describe("formatError with several files", () => {
  const files = {
    "main.vx": 'importar "./util"\nmostrar(x)',
    "util.vx": "mostrar(y)",
  };

  it("excerpts each error from its own file", async () => {
    const ran = await project(files);
    const text = formatErrors(ran.errors, ran.sources);
    expect(text).toContain("Erro semântico em main.vx:2:9\n  2 | mostrar(x)");
    expect(text).toContain("Erro semântico em util.vx:1:9\n  1 | mostrar(y)");
  });

  it("still takes a single text, which then applies to every error", async () => {
    const ran = await project(files);
    expect(formatError(first(ran.errors), files["main.vx"])).toContain("  2 | mostrar(x)");
  });

  it("renders a file that is missing from the map without an excerpt line", async () => {
    const ran = await project(files);
    const text = formatError(first(ran.errors), new Map());
    expect(text.split("\n")[0]).toBe("Erro semântico em main.vx:2:9");
    expect(text.split("\n")[1]).toBe("  2 |");
  });
});
