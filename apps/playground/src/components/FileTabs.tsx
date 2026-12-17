import { useState, type ReactNode, type SyntheticEvent } from "react";
import { Plus, X } from "lucide-react";
import { MAX_FILES } from "../lib/config.js";
import { checkNewName, type ProjectFile } from "../lib/project.js";
import { UI } from "../lib/strings.js";
import { TabList } from "./TabList.js";

interface FileTabsProps {
  readonly files: readonly ProjectFile[];
  readonly active: number;
  readonly onSelect: (index: number) => void;
  readonly onAdd: (name: string) => void;
  readonly onRemove: (index: number) => void;
}

/** The tabs of the project's files, with a button to add one and a button to close each. */
export function FileTabs({ files, active, onSelect, onAdd, onRemove }: FileTabsProps): ReactNode {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const names = files.map((file) => file.name);
  const activeName = files[active]?.name ?? names[0] ?? "";

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    const checked = checkNewName(names, name);
    if (!checked.ok) {
      setProblem(UI.fileErrors[checked.reason]);
      return;
    }
    onAdd(checked.name);
    setAdding(false);
    setName("");
    setProblem(null);
  };

  return (
    <div className="shrink-0 border-b border-line bg-surface">
      <div className="flex items-stretch">
        <TabList
          idPrefix="file"
          label={UI.files}
          items={names.map((fileName) => ({ id: fileName, label: fileName }))}
          selected={activeName}
          onSelect={(id) => {
            onSelect(names.indexOf(id));
          }}
          after={(item) =>
            files.length > 1 ? (
              <button
                type="button"
                aria-label={UI.closeFile(item.label)}
                onClick={() => {
                  onRemove(names.indexOf(item.id));
                }}
                className="flex min-h-11 min-w-8 items-center justify-center text-muted hover:text-fg lg:min-h-9"
              >
                <X aria-hidden="true" size={14} />
              </button>
            ) : null
          }
          className="min-w-0 flex-1"
        />
        {files.length < MAX_FILES && (
          <button
            type="button"
            aria-label={UI.addFile}
            title={UI.addFile}
            onClick={() => {
              setAdding((value) => !value);
              setProblem(null);
            }}
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center text-muted hover:text-fg lg:min-h-9 lg:min-w-9"
          >
            <Plus aria-hidden="true" size={16} />
          </button>
        )}
      </div>
      {adding && (
        <form
          onSubmit={submit}
          className="flex flex-wrap items-start gap-2 border-t border-line p-2"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <input
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setProblem(null);
              }}
              aria-label={UI.newFileName}
              aria-invalid={problem !== null}
              aria-describedby={problem === null ? undefined : "new-file-problem"}
              placeholder="util.vx"
              autoFocus
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
              className="min-h-11 w-full rounded border border-line bg-bg px-2 font-mono text-sm lg:min-h-9"
            />
            {problem !== null && (
              <p id="new-file-problem" role="alert" className="text-xs text-danger">
                {problem}
              </p>
            )}
          </div>
          <button
            type="submit"
            className="min-h-11 rounded bg-accent px-3 text-sm font-medium text-accent-fg lg:min-h-9"
          >
            {UI.newFileConfirm}
          </button>
          <button
            type="button"
            onClick={() => {
              setAdding(false);
              setProblem(null);
            }}
            className="min-h-11 rounded border border-line px-3 text-sm lg:min-h-9"
          >
            {UI.newFileCancel}
          </button>
        </form>
      )}
    </div>
  );
}
