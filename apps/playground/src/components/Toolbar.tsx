import { useRef, type ChangeEvent, type ReactNode } from "react";
import { Download, FolderOpen, Monitor, Moon, Play, Share2, Square, Sun } from "lucide-react";
import type { Lang } from "@vortex-lang/core";
import type { Example } from "../lib/examples.js";
import { UI } from "../lib/strings.js";
import type { ThemePreference } from "../lib/theme.js";

interface ToolbarProps {
  readonly running: boolean;
  readonly runLabel: string;
  readonly onRun: () => void;
  readonly onCancel: () => void;
  readonly examples: readonly Example[];
  readonly onExample: (id: string) => void;
  readonly lang: Lang;
  readonly onLang: (lang: Lang) => void;
  readonly onShare: () => void;
  readonly activeFileName: string;
  readonly onDownload: () => void;
  readonly onOpenFiles: (files: readonly File[]) => void;
  readonly theme: ThemePreference;
  readonly onTheme: () => void;
}

const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded border border-line px-3 text-sm font-medium hover:bg-surface-strong lg:min-h-9 lg:min-w-9";
const FIELD = "min-h-11 rounded border border-line bg-bg px-2 text-sm lg:min-h-9";

const THEME_ICON: Record<ThemePreference, ReactNode> = {
  system: <Monitor aria-hidden="true" size={16} />,
  light: <Sun aria-hidden="true" size={16} />,
  dark: <Moon aria-hidden="true" size={16} />,
};

export function Toolbar(props: ToolbarProps): ReactNode {
  const picker = useRef<HTMLInputElement>(null);
  const onPick = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = event.target.files === null ? [] : [...event.target.files];
    // Clearing the value lets the user pick the same file again.
    event.target.value = "";
    if (chosen.length > 0) {
      props.onOpenFiles(chosen);
    }
  };
  return (
    <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
      {props.running ? (
        <button
          type="button"
          onClick={props.onCancel}
          title={UI.cancelTitle}
          className="inline-flex min-h-11 items-center gap-1.5 rounded bg-danger px-3 text-sm font-semibold text-bg lg:min-h-9"
        >
          <Square aria-hidden="true" size={16} />
          {UI.cancel}
        </button>
      ) : (
        <button
          type="button"
          onClick={props.onRun}
          title={UI.runWithShortcut}
          className="inline-flex min-h-11 items-center gap-1.5 rounded bg-accent px-3 text-sm font-semibold text-accent-fg lg:min-h-9"
        >
          <Play aria-hidden="true" size={16} />
          {props.runLabel}
        </button>
      )}
      <select
        aria-label={UI.examples}
        value=""
        onChange={(event) => {
          if (event.target.value !== "") {
            props.onExample(event.target.value);
          }
        }}
        className={`${FIELD} min-w-0 flex-1 lg:flex-none`}
      >
        <option value="">{UI.examplesPlaceholder}</option>
        {props.examples.map((example) => (
          <option key={example.id} value={example.id}>
            {example.title}
          </option>
        ))}
      </select>
      <select
        aria-label={UI.language}
        value={props.lang}
        onChange={(event) => {
          props.onLang(event.target.value === "en" ? "en" : "pt");
        }}
        className={FIELD}
      >
        <option value="pt">{UI.languageOption.pt}</option>
        <option value="en">{UI.languageOption.en}</option>
      </select>
      <button
        type="button"
        onClick={() => {
          picker.current?.click();
        }}
        title={UI.openTitle}
        className={BUTTON}
      >
        <FolderOpen aria-hidden="true" size={16} />
        <span className="max-sm:sr-only">{UI.open}</span>
      </button>
      <input
        ref={picker}
        type="file"
        accept=".vx,text/plain"
        multiple
        hidden
        aria-label={UI.openLabel}
        onChange={onPick}
      />
      <button
        type="button"
        onClick={props.onDownload}
        title={UI.downloadTitle(props.activeFileName)}
        className={BUTTON}
      >
        <Download aria-hidden="true" size={16} />
        <span className="max-sm:sr-only">{UI.download}</span>
      </button>
      <button type="button" onClick={props.onShare} title={UI.shareTitle} className={BUTTON}>
        <Share2 aria-hidden="true" size={16} />
        <span className="max-sm:sr-only">{UI.share}</span>
      </button>
      <button
        type="button"
        onClick={props.onTheme}
        aria-label={UI.theme(props.theme)}
        title={UI.theme(props.theme)}
        className={BUTTON}
      >
        {THEME_ICON[props.theme]}
      </button>
    </div>
  );
}
