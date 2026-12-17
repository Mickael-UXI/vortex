import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { CircleAlert, Code, ListTree, Terminal, Binary } from "lucide-react";
import type { VortexError } from "@vortex-lang/core";
import type { WorkerFactory } from "@vortex-lang/sandbox";
import { Editor, type EditorHandle } from "./components/Editor.js";
import { FileTabs } from "./components/FileTabs.js";
import { AstPanel, ConsolePanel, ErrorsPanel, TokensPanel } from "./components/Panels.js";
import { Splitter } from "./components/Splitter.js";
import { TabList, TabPanel, panelDomId, tabDomId, type TabItem } from "./components/TabList.js";
import { Toolbar } from "./components/Toolbar.js";
import { useAutosave } from "./hooks/useAutosave.js";
import { useRunner } from "./hooks/useRunner.js";
import { useTheme } from "./hooks/useTheme.js";
import { useMediaQuery } from "./hooks/useMediaQuery.js";
import { cn } from "./lib/cn.js";
import { MAX_UPLOAD_BYTES } from "./lib/config.js";
import { saveTextFile } from "./lib/download.js";
import { EXAMPLES } from "./lib/examples-data.js";
import { projectFromExample } from "./lib/examples.js";
import { importFiles } from "./lib/import.js";
import { readStoredProject, type ProjectStorage } from "./lib/persistence.js";
import { errorSelection } from "./lib/positions.js";
import {
  MAIN_FILE,
  emptyProject,
  fitsAfterEdit,
  projectReducer,
  type Project,
  type ProjectFile,
} from "./lib/project.js";
import { decodeShare, encodeShare } from "./lib/share.js";
import { SPLIT_DEFAULT, clampSplit } from "./lib/split.js";
import { linkWarning, statusText, UI } from "./lib/strings.js";
import { browserWorkerFactory } from "./worker-host.js";

/**
 * The playground (docs/spec.md D-63 to D-71): one editor with file tabs, and the Console, Errors,
 * Tokens and AST panels. From 1024 px the panels sit beside the editor; below that everything,
 * the editor included, is a tab.
 */

type PanelId = "editor" | "console" | "errors" | "tokens" | "ast";
interface Notice {
  readonly kind: "info" | "warn";
  readonly text: string;
}

interface Jump {
  readonly index: number;
  readonly start: number;
  readonly end: number;
}

export interface AppProps {
  /** Starts the Worker of each run. Tests inject an in-memory one. Default: a Web Worker. */
  readonly workerFactory?: WorkerFactory;
  /** The URL fragment to open. Default: the page's own. */
  readonly initialHash?: string;
  /** Where the project is kept between visits (D-78). Default: `localStorage`, when allowed. */
  readonly storage?: ProjectStorage | null;
}

const PANEL_PREFIX = "panel";

/** The page's `localStorage`, or `undefined` when the browser blocks it. */
function browserStorage(): ProjectStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * What to open: a valid share link wins, then the project saved by the last visit, then the first
 * example. An invalid link opens an empty program with a warning (it never falls back silently).
 */
function openingProject(
  hash: string,
  storage: ProjectStorage | undefined,
): { project: Project; warning: string | undefined } {
  const decoded = decodeShare(hash);
  if (decoded.kind === "ok") {
    return { project: decoded.project, warning: undefined };
  }
  if (decoded.kind === "invalid") {
    return { project: emptyProject(), warning: linkWarning(decoded) };
  }
  const saved = readStoredProject(storage);
  if (saved !== undefined) {
    return { project: saved, warning: undefined };
  }
  const first = EXAMPLES[0];
  return {
    project: first === undefined ? emptyProject() : projectFromExample(first, "pt"),
    warning: undefined,
  };
}

function fileAt(project: Project): ProjectFile {
  return project.files[project.active] ?? project.files[0] ?? { name: MAIN_FILE, text: "" };
}

export function App({
  workerFactory = browserWorkerFactory,
  initialHash,
  storage: storageProp,
}: AppProps): ReactNode {
  const hash = initialHash ?? window.location.hash;
  // `useState` keeps the same storage for the whole life of the page.
  const [storage] = useState<ProjectStorage | undefined>(() =>
    storageProp === undefined ? browserStorage() : (storageProp ?? undefined),
  );
  const [project, dispatch] = useReducer(
    projectReducer,
    hash,
    (value) => openingProject(value, storage).project,
  );
  const [notice, setNotice] = useState<Notice | null>(() => {
    const text = openingProject(hash, storage).warning;
    return text === undefined ? null : { kind: "warn", text };
  });
  useAutosave(project, storage, () => {
    setNotice({ kind: "warn", text: UI.autosaveFailed });
  });
  const latestProject = useRef(project);
  useEffect(() => {
    latestProject.current = project;
  });
  const [panel, setPanel] = useState<PanelId>("editor");
  const [split, setSplit] = useState(SPLIT_DEFAULT);
  const [jump, setJump] = useState<Jump | null>(null);
  const wide = useMediaQuery("(min-width: 1024px)");
  const theme = useTheme();
  const { state: run, start, cancel } = useRunner(workerFactory);
  const editor = useRef<EditorHandle>(null);
  const layout = useRef<HTMLDivElement>(null);

  const file = fileAt(project);
  const running = run.phase === "running";
  const rightPanel: PanelId = wide && panel === "editor" ? "console" : panel;

  const execute = (): void => {
    start({ files: project.files, entry: file.name, lang: project.lang });
    setPanel((current) => (current === "editor" || current === "errors" ? "console" : current));
  };

  // A run that ends with errors moves the user to the Errors panel (once per run). Adjusting state
  // while rendering, guarded by the run id, avoids an extra render pass from an effect.
  const [announced, setAnnounced] = useState(0);
  if (run.phase === "done" && run.errors.length > 0 && announced !== run.runId) {
    setAnnounced(run.runId);
    setPanel("errors");
  }

  // Reopen a project when the fragment changes (the user pastes another share link).
  useEffect(() => {
    const onHashChange = (): void => {
      const decoded = decodeShare(window.location.hash);
      if (decoded.kind === "ok") {
        dispatch({ type: "load", project: decoded.project });
        setNotice(null);
      } else if (decoded.kind === "invalid") {
        dispatch({ type: "load", project: emptyProject() });
        const text = linkWarning(decoded);
        setNotice(text === undefined ? null : { kind: "warn", text });
      }
    };
    window.addEventListener("hashchange", onHashChange);
    return (): void => {
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  // Selecting an error in another file first switches to it; the selection waits for the editor.
  useEffect(() => {
    const handle = editor.current;
    if (handle !== null && jump?.index === project.active) {
      handle.select(jump.start, jump.end);
      setJump(null);
    }
  }, [jump, project.active, panel]);

  const goToError = (error: VortexError): void => {
    const index = project.files.findIndex((candidate) => candidate.name === error.file);
    const target = project.files[index];
    if (target === undefined) {
      return;
    }
    dispatch({ type: "select", index });
    if (!wide) {
      setPanel("editor");
    }
    setJump({ index, ...errorSelection(target.text, error.line, error.column, error.length) });
  };

  const share = (): void => {
    const encoded = encodeShare(project);
    if (!encoded.ok) {
      setNotice({ kind: "warn", text: UI.shareTooLarge(encoded.length) });
      return;
    }
    const url = new URL(window.location.href);
    url.hash = encoded.hash;
    window.history.replaceState(null, "", url);
    const clipboard = "clipboard" in navigator ? navigator.clipboard : undefined;
    if (clipboard === undefined) {
      setNotice({ kind: "info", text: UI.shareReady });
      return;
    }
    clipboard.writeText(url.toString()).then(
      () => {
        setNotice({ kind: "info", text: UI.shareCopied });
      },
      () => {
        setNotice({ kind: "info", text: UI.shareReady });
      },
    );
  };

  const download = (): void => {
    saveTextFile(file.name, file.text);
  };

  const openFiles = (chosen: readonly File[]): void => {
    const oversize = chosen.filter((candidate) => candidate.size > MAX_UPLOAD_BYTES);
    const readable = chosen.filter((candidate) => candidate.size <= MAX_UPLOAD_BYTES);
    void Promise.all(
      readable.map(async (candidate) => ({ name: candidate.name, text: await candidate.text() })),
    ).then(
      (incoming) => {
        const result = importFiles(latestProject.current, incoming);
        if (result.added.length + result.replaced.length > 0) {
          dispatch({ type: "load", project: result.project });
        }
        const problems = [
          ...oversize.map((candidate) => UI.importRejected(candidate.name, "too_large")),
          ...result.rejected.map((item) => UI.importRejected(item.name, item.reason)),
        ];
        if (problems.length > 0) {
          setNotice({
            kind: "warn",
            text: [...[UI.imported(result.added, result.replaced)], ...problems].join(" ").trim(),
          });
        } else {
          setNotice({ kind: "info", text: UI.imported(result.added, result.replaced) });
        }
      },
      () => {
        setNotice({ kind: "warn", text: UI.importRejected("", "invalid_name") });
      },
    );
  };

  const onEdit = (text: string): boolean => {
    if (!fitsAfterEdit(project, project.active, text)) {
      setNotice({ kind: "warn", text: UI.fileLimit });
      return false;
    }
    dispatch({ type: "edit", index: project.active, text });
    return true;
  };

  const loadExample = (id: string): void => {
    const example = EXAMPLES.find((candidate) => candidate.id === id);
    if (example !== undefined) {
      dispatch({ type: "load", project: projectFromExample(example, project.lang) });
      setNotice(null);
    }
  };

  const onShortcut = (event: KeyboardEvent<HTMLDivElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      execute();
    }
  };

  const tabs: TabItem[] = useMemo(() => {
    const items: TabItem[] = [
      { id: "console", label: UI.console, icon: <Terminal aria-hidden="true" size={15} /> },
      {
        id: "errors",
        label: UI.errors,
        icon: <CircleAlert aria-hidden="true" size={15} />,
        ...(run.phase === "done" && run.errors.length > 0
          ? { badge: run.errors.length.toString() }
          : {}),
      },
      { id: "tokens", label: UI.tokens, icon: <Binary aria-hidden="true" size={15} /> },
      { id: "ast", label: UI.ast, icon: <ListTree aria-hidden="true" size={15} /> },
    ];
    return wide
      ? items
      : [{ id: "editor", label: UI.editor, icon: <Code aria-hidden="true" size={15} /> }, ...items];
  }, [wide, run.phase, run.errors.length]);

  const status = statusText(run.phase, run.detail, run.errors.length, run.steps);
  const editorVisible = wide || panel === "editor";

  return (
    <div className="flex h-dvh flex-col bg-bg text-fg" onKeyDown={onShortcut}>
      <button
        type="button"
        onClick={() => {
          editor.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-accent-fg"
      >
        {UI.skipToEditor}
      </button>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line bg-surface px-3 py-2">
        <h1 className="m-0 flex items-baseline gap-2 text-lg font-bold">
          {UI.appName}
          <span className="text-sm font-normal text-muted">{UI.appTagline}</span>
        </h1>
        <Toolbar
          running={running}
          runLabel={UI.run}
          onRun={execute}
          onCancel={cancel}
          examples={EXAMPLES}
          onExample={loadExample}
          lang={project.lang}
          onLang={(lang) => {
            dispatch({ type: "setLang", lang });
          }}
          onShare={share}
          activeFileName={file.name}
          onDownload={download}
          onOpenFiles={openFiles}
          theme={theme.preference}
          onTheme={theme.cycle}
        />
      </header>
      {notice !== null && (
        <div
          role="status"
          className={cn(
            "flex shrink-0 items-center justify-between gap-3 border-b border-line px-3 py-2 text-sm",
            notice.kind === "warn" ? "bg-surface-strong text-danger" : "bg-surface text-ok",
          )}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => {
              setNotice(null);
            }}
            className="min-h-9 rounded border border-line px-2 text-fg"
          >
            {UI.dismiss}
          </button>
        </div>
      )}
      {!wide && (
        <TabList
          idPrefix={PANEL_PREFIX}
          label={UI.panels}
          items={tabs}
          selected={panel}
          onSelect={(id) => {
            setPanel(id as PanelId);
          }}
          className="shrink-0 border-b border-line bg-surface"
        />
      )}
      <main
        ref={layout}
        className="grid min-h-0 flex-1"
        style={{
          gridTemplateColumns: wide
            ? `${clampSplit(split).toString()}% 6px minmax(0, 1fr)`
            : "minmax(0, 1fr)",
        }}
      >
        <section
          aria-label={UI.editor}
          {...(wide
            ? {}
            : {
                role: "tabpanel",
                id: panelDomId(PANEL_PREFIX, "editor"),
                "aria-labelledby": tabDomId(PANEL_PREFIX, "editor"),
              })}
          className={cn("min-h-0 min-w-0 flex-col", editorVisible ? "flex" : "hidden")}
        >
          <FileTabs
            files={project.files}
            active={project.active}
            onSelect={(index) => {
              dispatch({ type: "select", index });
            }}
            onAdd={(name) => {
              dispatch({ type: "add", name });
            }}
            onRemove={(index) => {
              dispatch({ type: "remove", index });
            }}
          />
          <Editor ref={editor} value={file.text} onChange={onEdit} />
        </section>
        {wide && (
          <Splitter value={split} onChange={setSplit} container={layout} label={UI.panels} />
        )}
        <section
          aria-label={UI.panels}
          className={cn("min-h-0 min-w-0 flex-col", wide || panel !== "editor" ? "flex" : "hidden")}
        >
          {wide && (
            <TabList
              idPrefix={PANEL_PREFIX}
              label={UI.panels}
              items={tabs}
              selected={rightPanel}
              onSelect={(id) => {
                setPanel(id as PanelId);
              }}
              className="shrink-0 border-b border-line bg-surface"
            />
          )}
          <TabPanel idPrefix={PANEL_PREFIX} id="console" visible={rightPanel === "console"}>
            <ConsolePanel run={run} />
          </TabPanel>
          <TabPanel idPrefix={PANEL_PREFIX} id="errors" visible={rightPanel === "errors"}>
            <ErrorsPanel run={run} lang={project.lang} onGo={goToError} />
          </TabPanel>
          <TabPanel idPrefix={PANEL_PREFIX} id="tokens" visible={rightPanel === "tokens"}>
            {rightPanel === "tokens" && (
              <TokensPanel source={file.text} lang={project.lang} file={file.name} />
            )}
          </TabPanel>
          <TabPanel idPrefix={PANEL_PREFIX} id="ast" visible={rightPanel === "ast"}>
            {rightPanel === "ast" && (
              <AstPanel source={file.text} lang={project.lang} file={file.name} />
            )}
          </TabPanel>
        </section>
      </main>
      <footer
        role="status"
        aria-live="polite"
        className="shrink-0 border-t border-line bg-surface px-3 py-1.5 text-sm text-muted"
      >
        {status}
      </footer>
    </div>
  );
}
