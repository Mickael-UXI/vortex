import type { Lang } from "../lang.js";
import type { VortexError } from "../errors/vortex-error.js";
import { createError, type ErrorSite } from "../errors/locate.js";
import { describeResolveProblem, type ResolveProblem } from "../errors/resolve-messages.js";
import { suggest } from "../errors/suggest.js";
import type { Span } from "../lexer/tokens.js";
import type { ImportStatement, Program } from "../parser/ast.js";
import { parse } from "../parser/parser.js";
import { resolveProgram } from "../analysis/resolver.js";
import { isFileSpecifier } from "../stdlib/modules.js";
import type { ModuleResolver, ResolvedModule } from "./resolver.js";

/**
 * Module loader contract (docs/spec.md §6, D-45)
 * ----------------------------------------------
 * Responsibility: turn the entry program and everything it imports (`./x`, `../x`, `/x`) into a
 *   {@link ModuleGraph} BEFORE anything runs. This is where the asynchronous `ModuleResolver`
 *   meets the synchronous interpreter: all I/O happens here, execution never waits.
 * Input/output: the entry source, its path (`file`) and an optional `ModuleResolver`; out come the
 *   graph (only when there are no errors), every error found, and the source text of every file
 *   that was read (to render errors that happened in another file).
 * Errors (`ResolveError`, always located in the file that contains the `importar`):
 *   `module_not_found`, `circular_import` (with the chain of files), `modules_unavailable` (no
 *   resolver), `unknown_export` (a named import of something the module does not export, with a
 *   suggestion). Lexical, syntax and semantic errors of any loaded file are reported too, with
 *   that file's name. A host failure (the resolver throws, or returns something that is not
 *   `null` or `{ path, source }`) is NOT a `VortexError`: it rejects.
 * Dependencies: lexer/parser/resolver of the core, the `ModuleResolver` contract. No DOM, no Node.
 * Invariants: every module is read, parsed and analysed once (cache by canonical path); the
 *   graph has no cycles; a module with syntax errors is reported but never descended into and its
 *   exports are not judged (no cascading noise); errors come out in discovery order (entry first,
 *   then each dependency in the order of its first `importar`), sorted by position inside a file.
 */

/** A parsed, analysed module ready to run. */
export interface LoadedModule {
  /** Canonical path (the entry program uses the `file` option). */
  readonly path: string;
  readonly source: string;
  readonly program: Program;
  /** Names declared with `exportar` at the top level, in source order. */
  readonly exports: readonly string[];
  /** Specifier text of each file import of this module → canonical path of the target. */
  readonly imports: ReadonlyMap<string, string>;
}

/** The entry module plus every module it reaches, keyed by canonical path. */
export interface ModuleGraph {
  /** Path of the entry module (a key of `modules`). */
  readonly entry: string;
  readonly modules: ReadonlyMap<string, LoadedModule>;
}

/** Options of {@link loadModuleGraph}. */
export interface LoadOptions {
  /** Path of the entry program; also the name used in its diagnostics. */
  readonly file: string;
  readonly lang: Lang;
  /** Without a resolver every file import is a `modules_unavailable` error. */
  readonly resolver?: ModuleResolver | undefined;
}

/** What {@link loadModuleGraph} found. */
export interface LoadResult {
  /** Present only when `errors` is empty. */
  readonly graph: ModuleGraph | undefined;
  readonly errors: readonly VortexError[];
  /** Source text of every file that was read, entry included (key: canonical path). */
  readonly sources: ReadonlyMap<string, string>;
}

/** What the loader remembers about a module once it has been processed. */
interface Processed {
  /** `undefined` when the module could not be parsed: its exports are unknown. */
  readonly module: LoadedModule | undefined;
  /** Names declared at the top level, exported or not. */
  readonly declared: ReadonlySet<string>;
}

function compareErrors(a: VortexError, b: VortexError): number {
  return a.line - b.line || a.column - b.column || a.code.localeCompare(b.code);
}

/** Names declared by the top-level `variável`/`constante`/`função` and which of them are exported. */
function topLevelNames(program: Program): { exported: string[]; declared: Set<string> } {
  const exported: string[] = [];
  const declared = new Set<string>();
  for (const statement of program.body) {
    const declaration = statement.kind === "ExportDeclaration" ? statement.declaration : statement;
    switch (declaration.kind) {
      case "VarDeclaration":
      case "ConstDeclaration":
      case "FunctionDeclaration":
        declared.add(declaration.name.name);
        if (statement.kind === "ExportDeclaration") {
          exported.push(declaration.name.name);
        }
        break;
      case "Block":
      case "Break":
      case "Continue":
      case "ExpressionStatement":
      case "For":
      case "If":
      case "Import":
      case "Return":
      case "While":
        break;
    }
  }
  return { exported, declared };
}

function isResolvedModule(value: unknown): value is ResolvedModule {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate["path"] === "string" &&
    candidate["path"] !== "" &&
    typeof candidate["source"] === "string"
  );
}

class Loader {
  private readonly processed = new Map<string, Processed>();
  private readonly modules = new Map<string, LoadedModule>();
  /** Errors per file, created in discovery order so the final report is deterministic. */
  private readonly errors = new Map<string, VortexError[]>();
  private readonly sources = new Map<string, string>();
  /** Modules being loaded right now, outermost first (for cycle detection). */
  private readonly stack: string[] = [];

  constructor(private readonly options: LoadOptions) {}

  async run(source: string): Promise<LoadResult> {
    const { file } = this.options;
    await this.load(file, source);
    const errors = [...this.errors.values()].flat();
    const entry = this.modules.get(file);
    return {
      graph:
        errors.length === 0 && entry !== undefined
          ? { entry: file, modules: this.modules }
          : undefined,
      errors,
      sources: this.sources,
    };
  }

  private site(path: string, source: string): ErrorSite {
    return { file: path, source, lang: this.options.lang };
  }

  private describe(site: ErrorSite, problem: ResolveProblem, span: Span): VortexError {
    return createError(
      site,
      "ResolveError",
      problem.code,
      describeResolveProblem(problem, site.lang),
      span,
    );
  }

  /** Reads, parses and analyses one module and, recursively, everything it imports. */
  private async load(path: string, source: string): Promise<void> {
    const found: VortexError[] = [];
    this.errors.set(path, found);
    this.sources.set(path, source);

    const parsed = parse(source, { file: path, lang: this.options.lang });
    if (parsed.errors.length > 0) {
      found.push(...parsed.errors);
      this.processed.set(path, { module: undefined, declared: new Set() });
      return;
    }
    const { program } = parsed;
    found.push(...resolveProgram(program, source, { file: path, lang: this.options.lang }));

    const { exported, declared } = topLevelNames(program);
    const imports = new Map<string, string>();
    const site = this.site(path, source);
    this.stack.push(path);
    try {
      for (const statement of program.body) {
        if (statement.kind === "Import" && isFileSpecifier(statement.specifier)) {
          await this.loadImport(statement, path, site, imports, found);
        }
      }
    } finally {
      this.stack.pop();
    }
    found.sort(compareErrors);

    const module: LoadedModule = { path, source, program, exports: exported, imports };
    this.modules.set(path, module);
    this.processed.set(path, { module, declared });
  }

  private async loadImport(
    statement: ImportStatement,
    importer: string,
    site: ErrorSite,
    imports: Map<string, string>,
    found: VortexError[],
  ): Promise<void> {
    const { specifier, specifierSpan } = statement;
    let target = imports.get(specifier);
    if (target === undefined) {
      const { resolver } = this.options;
      if (resolver === undefined) {
        found.push(this.describe(site, { code: "modules_unavailable" }, specifierSpan));
        return;
      }
      const resolved: unknown = await resolver.resolve(specifier, importer);
      if (resolved === null) {
        found.push(this.describe(site, { code: "module_not_found", specifier }, specifierSpan));
        return;
      }
      if (!isResolvedModule(resolved)) {
        throw new TypeError(
          "ModuleResolver.resolve must resolve with null or with { path: string; source: string }",
        );
      }
      target = resolved.path;
      imports.set(specifier, target);
      if (!this.processed.has(target) && !this.stack.includes(target)) {
        await this.load(target, resolved.source);
      }
    }

    const cycleStart = this.stack.indexOf(target);
    if (cycleStart !== -1) {
      const chain = [...this.stack.slice(cycleStart), target];
      found.push(this.describe(site, { code: "circular_import", chain }, specifierSpan));
      return;
    }
    this.checkNamedImport(statement, target, site, found);
  }

  /** A named import must list names the target exports (suggesting the closest, or `exportar`). */
  private checkNamedImport(
    statement: ImportStatement,
    target: string,
    site: ErrorSite,
    found: VortexError[],
  ): void {
    const { binding, specifier } = statement;
    const processed = this.processed.get(target);
    if (binding.kind !== "named" || processed?.module === undefined) {
      return;
    }
    const { exports } = processed.module;
    for (const name of binding.names) {
      if (!exports.includes(name.name)) {
        found.push(
          this.describe(
            site,
            {
              code: "unknown_export",
              module: specifier,
              name: name.name,
              suggestion: suggest(name.name, exports),
              notExported: processed.declared.has(name.name),
            },
            name.span,
          ),
        );
      }
    }
  }
}

/**
 * Loads `source` and every user module it imports. Never throws for problems in Vortex programs;
 * rejects only for failures of the host's `ModuleResolver` (see the module contract above).
 */
export function loadModuleGraph(source: string, options: LoadOptions): Promise<LoadResult> {
  return new Loader(options).run(source);
}
