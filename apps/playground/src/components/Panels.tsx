import { useMemo, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import type { Lang, VortexError } from "@vortex-lang/core";
import { VIEW_DEBOUNCE_MS } from "../lib/config.js";
import { toDiagnostics } from "../lib/diagnostics.js";
import { cn } from "../lib/cn.js";
import type { RunState } from "../lib/run-state.js";
import { statusText, UI } from "../lib/strings.js";
import { describeAst, describeTokens } from "../lib/views.js";
import { useDebouncedValue } from "../hooks/useDebouncedValue.js";

/** The four panels next to the editor: Console, Errors, Tokens and AST (docs/spec.md D-66/D-67). */

function Spinner({ label }: { readonly label: string }): ReactNode {
  return (
    <p className="flex items-center gap-2 p-4 text-sm text-muted">
      <LoaderCircle aria-hidden="true" size={16} className="animate-spin" />
      {label}
    </p>
  );
}

function Empty({ children }: { readonly children: ReactNode }): ReactNode {
  return <p className="p-4 text-sm text-muted">{children}</p>;
}

export function ConsolePanel({ run }: { readonly run: RunState }): ReactNode {
  if (run.phase === "idle") {
    return <Empty>{UI.consoleEmpty}</Empty>;
  }
  return (
    <div className="flex min-h-full flex-col">
      {run.phase === "running" && run.output === "" && <Spinner label={UI.consoleRunning} />}
      <pre
        role="log"
        aria-label={UI.consoleLabel}
        tabIndex={0}
        className="m-0 flex-1 p-3 font-mono text-[13px] leading-6 whitespace-pre-wrap break-words"
      >
        {run.output}
      </pre>
      {run.phase === "done" && run.output === "" && <Empty>{UI.consoleNoOutput}</Empty>}
      {run.truncated && (
        <p className="border-t border-line p-3 text-sm text-danger">{UI.truncated}</p>
      )}
    </div>
  );
}

interface ErrorsPanelProps {
  readonly run: RunState;
  readonly lang: Lang;
  readonly onGo: (error: VortexError) => void;
}

export function ErrorsPanel({ run, lang, onGo }: ErrorsPanelProps): ReactNode {
  const diagnostics = useMemo(
    () => toDiagnostics(run.errors, run.sources, lang),
    [run.errors, run.sources, lang],
  );
  if (run.phase === "idle") {
    return <Empty>{UI.errorsIdle}</Empty>;
  }
  if (run.phase === "running") {
    return <Spinner label={UI.consoleRunning} />;
  }
  if (run.phase !== "done") {
    return (
      <p role="alert" className="p-4 text-sm text-danger">
        {statusText(run.phase, run.detail, 0, run.steps)}
      </p>
    );
  }
  if (diagnostics.length === 0) {
    return <Empty>{UI.errorsEmpty}</Empty>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-3">
      {diagnostics.map((diagnostic) => (
        <li key={diagnostic.key} className="rounded border border-line bg-surface">
          <button
            type="button"
            onClick={() => {
              onGo(diagnostic.error);
            }}
            aria-label={UI.goToError(diagnostic.location)}
            className="flex min-h-11 w-full items-center gap-2 border-b border-line px-3 text-left font-mono text-sm text-danger hover:bg-surface-strong lg:min-h-9"
          >
            <span className="font-semibold">{diagnostic.location}</span>
            <span className="rounded bg-surface-strong px-1.5 text-xs text-fg">
              {diagnostic.code}
            </span>
          </button>
          <pre className="m-0 overflow-x-auto p-3 font-mono text-[13px] leading-6 whitespace-pre">
            {diagnostic.text}
          </pre>
        </li>
      ))}
    </ul>
  );
}

function SyntaxProblems({ errors }: { readonly errors: readonly VortexError[] }): ReactNode {
  if (errors.length === 0) {
    return null;
  }
  return (
    <div role="status" className="border-b border-line bg-surface p-3 text-sm">
      <p className="m-0 mb-1 font-medium text-danger">{UI.syntaxErrors}</p>
      <ul className="m-0 list-none p-0 font-mono text-xs text-muted">
        {errors.map((error, index) => (
          <li
            key={`${index.toString()}:${error.code}:${error.line.toString()}:${error.column.toString()}`}
          >
            {error.line.toString()}:{error.column.toString()} {error.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface ViewProps {
  readonly source: string;
  readonly lang: Lang;
  readonly file: string;
}

/** The Tokens view: follows the editor after a short pause (D-67). */
export function TokensPanel({ source, lang, file }: ViewProps): ReactNode {
  const settled = useDebouncedValue(source, VIEW_DEBOUNCE_MS);
  const view = useMemo(() => describeTokens(settled, lang, file), [settled, lang, file]);
  const pending = settled !== source;
  if (view.rows.length <= 1 && view.errors.length === 0) {
    return <Empty>{UI.tokensEmpty}</Empty>;
  }
  return (
    <div className={cn(pending && "opacity-70")} aria-busy={pending}>
      <SyntaxProblems errors={view.errors} />
      {view.truncated && (
        <p className="p-3 text-sm text-muted">{UI.tokensTruncated(view.rows.length, view.total)}</p>
      )}
      <table className="w-full border-collapse text-left font-mono text-xs">
        <caption className="sr-only">{UI.tokensCaption}</caption>
        <thead className="sticky top-0 bg-surface text-muted">
          <tr>
            <th scope="col" className="px-3 py-1.5 font-medium">
              {UI.tokenColumns.index}
            </th>
            <th scope="col" className="px-3 py-1.5 font-medium">
              {UI.tokenColumns.type}
            </th>
            <th scope="col" className="px-3 py-1.5 font-medium">
              {UI.tokenColumns.lexeme}
            </th>
            <th scope="col" className="px-3 py-1.5 font-medium">
              {UI.tokenColumns.position}
            </th>
          </tr>
        </thead>
        <tbody>
          {view.rows.map((row, index) => (
            <tr key={index} className="border-t border-line">
              <td className="px-3 py-1 text-muted">{index + 1}</td>
              <td className="px-3 py-1 text-tok-keyword">{row.type}</td>
              <td className="px-3 py-1 whitespace-pre">{JSON.stringify(row.lexeme)}</td>
              <td className="px-3 py-1 text-muted">
                {row.line.toString()}:{row.column.toString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The AST view: the printed syntax tree of the active file (D-67). */
export function AstPanel({ source, lang, file }: ViewProps): ReactNode {
  const settled = useDebouncedValue(source, VIEW_DEBOUNCE_MS);
  const view = useMemo(() => describeAst(settled, lang, file), [settled, lang, file]);
  const pending = settled !== source;
  if (source.trim() === "" && view.errors.length === 0) {
    return <Empty>{UI.astEmpty}</Empty>;
  }
  return (
    <div className={cn(pending && "opacity-70")} aria-busy={pending}>
      <SyntaxProblems errors={view.errors} />
      {view.truncated && (
        <p className="p-3 text-sm text-muted">{UI.astTruncated(view.text.split("\n").length)}</p>
      )}
      <pre className="m-0 p-3 font-mono text-[13px] leading-6 whitespace-pre-wrap break-words">
        {view.text}
      </pre>
    </div>
  );
}
