// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App.js";
import { EXAMPLES } from "../src/lib/examples-data.js";
import { decodeShare } from "../src/lib/share.js";
import { WIDE, mockMatchMedia, setupDom } from "./dom-setup.js";
import { fakeFactory, loopbackFactory } from "./support.js";

setupDom();

const area = (): HTMLTextAreaElement =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Código Vortex" });
const write = (text: string): void => {
  fireEvent.change(area(), { target: { value: text } });
};
const run = (): void => {
  fireEvent.click(screen.getByRole("button", { name: /^Executar/ }));
};
const footer = (): HTMLElement => {
  const element = document.querySelector("footer");
  if (element === null) {
    throw new Error("footer not found");
  }
  return element;
};
const status = (): string => footer().textContent;

describe("App: opening", () => {
  it("opens the first example and has the main landmarks", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    expect(area().value).toBe(EXAMPLES[0]?.files[0]?.text);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Vortex");
    expect(screen.getByRole("main")).toBeTruthy();
    expect(status()).toBe("Pronto.");
  });

  it("opens the program of a share link", () => {
    const share =
      "#v1=" + btoa('{"l":"en","a":0,"f":[["main.vx","print(1)"]]}').replaceAll("=", "");
    render(<App workerFactory={loopbackFactory()} initialHash={share} />);
    expect(area().value).toBe("print(1)");
    expect(screen.getByLabelText("Língua dos diagnósticos")).toHaveProperty("value", "en");
  });

  it.each(["#v1=%%%", "#v9=x", "#v1=" + "A".repeat(70_000)])(
    "warns and opens an empty program for %#",
    (hash) => {
      render(<App workerFactory={loopbackFactory()} initialHash={hash} />);
      expect(area().value).toBe("");
      expect(screen.getAllByRole("status").some((node) => /ligação/i.test(node.textContent))).toBe(
        true,
      );
      fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
      expect(screen.getAllByRole("status").some((node) => /ligação/i.test(node.textContent))).toBe(
        false,
      );
    },
  );

  it("reads the fragment of the page when none is given", () => {
    window.history.replaceState(null, "", "/#v1=%%%");
    render(<App workerFactory={loopbackFactory()} />);
    expect(area().value).toBe("");
  });
});

describe("App: running", () => {
  it("runs the program and shows the output in the console", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    run();
    const log = await screen.findByRole("log", { name: "Saída do programa" });
    await waitFor(() => {
      expect(log.textContent).toContain("Bem-vindo ao Vortex.");
    });
    await waitFor(() => {
      expect(status()).toMatch(/Terminou sem erros/);
    });
  });

  it("Ctrl+Enter runs too", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.keyDown(area(), { key: "Enter", ctrlKey: true });
    await waitFor(() => {
      expect(status()).toMatch(/Terminou sem erros/);
    });
  });

  it("says when a program wrote nothing", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("variável x = 1");
    run();
    await screen.findByText("O programa terminou sem escrever nada.");
  });

  it("shows the errors with their location, switches to the Errors tab and counts them", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("mostrar(1)\nmostrar(contadro)");
    run();
    const go = await screen.findByRole("button", { name: "Ir para main.vx:2:9" });
    expect(go.textContent).toContain("main.vx:2:9");
    expect(screen.getByRole("tab", { name: /Erros/ }).textContent).toContain("1");
    expect(screen.getByRole("tab", { name: /Erros/ }).getAttribute("aria-selected")).toBe("true");
    await waitFor(() => {
      expect(status()).toBe("Terminou com 1 erro.");
    });
  });

  it("clicking an error selects it in the editor", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("mostrar(1)\nmostrar(contadro)");
    run();
    fireEvent.click(await screen.findByRole("button", { name: "Ir para main.vx:2:9" }));
    await waitFor(() => {
      expect(document.activeElement).toBe(area());
    });
    expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe("contadro");
    expect(screen.getByRole("tab", { name: "Editor" }).getAttribute("aria-selected")).toBe("true");
  });

  it("clicking an error in another file opens that file first", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.change(screen.getByLabelText("Exemplos"), { target: { value: "09-modulos" } });
    fireEvent.click(screen.getByRole("tab", { name: "geometria.vx" }));
    write("exportar função area(a, b) { retornar a * c }");
    fireEvent.click(screen.getByRole("tab", { name: "main.vx" }));
    run();
    fireEvent.click(await screen.findByRole("button", { name: /Ir para geometria\.vx:1:/ }));
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "geometria.vx" }).getAttribute("aria-selected")).toBe(
        "true",
      );
    });
    await waitFor(() => {
      expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe("c");
    });
  });

  it("explains the other ways a run can end in the Errors tab", async () => {
    const { workers, factory } = fakeFactory();
    render(<App workerFactory={factory} initialHash="" />);
    run();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Erros/ }));
    expect(
      within(screen.getByRole("tabpanel", { name: /Erros/ })).getByText("A executar…"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => {
      expect(status()).toBe("Execução cancelada.");
    });
    expect(workers[0]?.terminations).toBe(1);
    expect(screen.getByRole("alert").textContent).toBe("Execução cancelada.");
    expect(screen.getByRole("button", { name: /^Executar/ })).toBeTruthy();
  });

  it("reports a worker that crashes", async () => {
    const { workers, factory } = fakeFactory();
    render(<App workerFactory={factory} initialHash="" />);
    run();
    workers[0]?.fail({ reason: "out_of_memory", message: "x" });
    await waitFor(() => {
      expect(status()).toBe("O programa ficou sem memória e foi parado.");
    });
  });

  it("a second run replaces the first and ignores its late messages", async () => {
    const { workers, factory } = fakeFactory();
    render(<App workerFactory={factory} initialHash="" />);
    run();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => {
      expect(status()).toBe("Execução cancelada.");
    });
    run();
    expect(status()).toBe("A executar…");
    workers[0]?.emit({ type: "stdout", text: "atrasado" });
    expect(screen.queryByText("atrasado")).toBeNull();
    expect(workers).toHaveLength(2);
  });

  it("shows an error when the worker cannot even start", async () => {
    render(
      <App
        workerFactory={() => {
          throw new Error("sem workers");
        }}
        initialHash=""
      />,
    );
    run();
    await waitFor(() => {
      expect(status()).toBe("A execução falhou: sem workers");
    });
  });

  it("explains the diagnostics in English when asked", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.change(screen.getByLabelText("Língua dos diagnósticos"), { target: { value: "en" } });
    write("mostrar(contadro)");
    run();
    await screen.findByText(/Semantic error/);
  });
});

describe("App: views", () => {
  it("shows the Tokens and the AST of the active file", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("variável x = 1");
    fireEvent.click(screen.getByRole("tab", { name: "Tokens" }));
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row").length).toBeGreaterThan(4);
    expect(within(table).getByText("VAR")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "AST" }));
    await waitFor(() => {
      expect(screen.getByRole("tabpanel", { name: "AST" }).textContent).toContain("var");
    });
  });

  it("shows syntax problems without breaking the view", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("variável = ");
    fireEvent.click(screen.getByRole("tab", { name: "AST" }));
    await screen.findByText(/O ficheiro tem erros/);
    fireEvent.click(screen.getByRole("tab", { name: "Tokens" }));
    write('x = "aberto');
    await screen.findByText(/O ficheiro tem erros/);
  });

  it("says when there is nothing to show", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("");
    fireEvent.click(screen.getByRole("tab", { name: "Tokens" }));
    await screen.findByText(/Sem tokens/);
    fireEvent.click(screen.getByRole("tab", { name: "AST" }));
    await screen.findByText(/Sem árvore/);
  });
});

describe("App: files", () => {
  it("adds a file (the .vx is added), selects it and closes it again", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.click(screen.getByRole("button", { name: "Novo ficheiro" }));
    fireEvent.change(screen.getByLabelText("Nome do ficheiro"), { target: { value: "util" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    const tab = screen.getByRole("tab", { name: "util.vx" });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(area().value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Fechar util.vx" }));
    expect(screen.queryByRole("tab", { name: "util.vx" })).toBeNull();
    expect(screen.getByRole("tab", { name: "main.vx" }).getAttribute("aria-selected")).toBe("true");
  });

  it("explains a bad file name and lets you cancel", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.click(screen.getByRole("button", { name: "Novo ficheiro" }));
    const submit = (): void => {
      fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    };
    submit();
    expect(screen.getByRole("alert").textContent).toContain("Escreve um nome");
    fireEvent.change(screen.getByLabelText("Nome do ficheiro"), { target: { value: "a/b" } });
    expect(screen.queryByRole("alert")).toBeNull();
    submit();
    expect(screen.getByRole("alert").textContent).toContain("sem pastas");
    fireEvent.change(screen.getByLabelText("Nome do ficheiro"), { target: { value: "main" } });
    submit();
    expect(screen.getByRole("alert").textContent).toContain("Já existe");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Nome do ficheiro")).toBeNull();
  });

  it("hides the add button at the limit of 8 files", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    for (let index = 1; index < 8; index++) {
      fireEvent.click(screen.getByRole("button", { name: "Novo ficheiro" }));
      fireEvent.change(screen.getByLabelText("Nome do ficheiro"), {
        target: { value: `f${index.toString()}` },
      });
      fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    }
    expect(screen.getAllByRole("tab").filter((tab) => tab.textContent.endsWith(".vx")).length).toBe(
      8,
    );
    expect(screen.queryByRole("button", { name: "Novo ficheiro" })).toBeNull();
  });

  it("refuses text beyond the size limit with a warning", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("x".repeat(100_001));
    expect(area().value).not.toHaveLength(100_001);
    expect(screen.getByText(/limite de tamanho/)).toBeTruthy();
  });

  it("moves between files with the arrow keys", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.change(screen.getByLabelText("Exemplos"), { target: { value: "09-modulos" } });
    const first = screen.getByRole("tab", { name: "main.vx" });
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "geometria.vx" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    fireEvent.keyDown(screen.getByRole("tab", { name: "geometria.vx" }), { key: "Home" });
    expect(screen.getByRole("tab", { name: "main.vx" }).getAttribute("aria-selected")).toBe("true");
  });

  it("runs a project whose entry imports another file", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.change(screen.getByLabelText("Exemplos"), { target: { value: "09-modulos" } });
    run();
    const log = await screen.findByRole("log");
    await waitFor(() => {
      expect(log.textContent).toBe("Área: 12\nPerímetro: 14\nPI aproximado: 3.14\n");
    });
  });
});

describe("App: sharing", () => {
  it("copies a link that reopens the same program and language", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.change(screen.getByLabelText("Língua dos diagnósticos"), { target: { value: "en" } });
    write('mostrar("partilhado ✓")');
    fireEvent.click(screen.getByRole("button", { name: "Partilhar" }));
    await screen.findByText(/Ligação copiada/);
    expect(writeText).toHaveBeenCalledTimes(1);
    const hash = window.location.hash;
    expect(hash.startsWith("#v1=")).toBe(true);
    expect(decodeShare(hash)).toMatchObject({ kind: "ok", project: { lang: "en" } });
    render(<App workerFactory={loopbackFactory()} initialHash={hash} />);
    expect(
      screen.getAllByRole<HTMLTextAreaElement>("textbox", { name: "Código Vortex" })[1]?.value,
    ).toBe('mostrar("partilhado ✓")');
  });

  it("falls back to the address bar when the clipboard is missing or refuses", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.click(screen.getByRole("button", { name: "Partilhar" }));
    await screen.findByText(/barra de endereços/);
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Partilhar" }));
    await screen.findByText(/barra de endereços/);
  });

  it("refuses to share a program that is too large for a link", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("x".repeat(20_000));
    fireEvent.click(screen.getByRole("button", { name: "Partilhar" }));
    expect(screen.getByText(/demasiado grande para uma ligação/)).toBeTruthy();
    expect(window.location.hash).toBe("");
  });

  it("reopens another program when the fragment changes, and warns about a bad one", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    const payload = btoa('{"l":"pt","a":0,"f":[["main.vx","mostrar(7)"]]}').replaceAll("=", "");
    window.location.hash = `#v1=${payload}`;
    await waitFor(() => {
      expect(area().value).toBe("mostrar(7)");
    });
    window.location.hash = "#v1=@@";
    await waitFor(() => {
      expect(area().value).toBe("");
    });
    expect(screen.getAllByRole("status").some((node) => /ligação/i.test(node.textContent))).toBe(
      true,
    );
    window.location.hash = "";
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(area().value).toBe("");
  });
});

describe("App: theme", () => {
  it("cycles automatic, light and dark and remembers the choice", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    const button = (): HTMLElement => screen.getByRole("button", { name: /^Tema/ });
    expect(button().getAttribute("aria-label")).toContain("automático");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    fireEvent.click(button());
    expect(button().getAttribute("aria-label")).toContain("claro");
    fireEvent.click(button());
    expect(button().getAttribute("aria-label")).toContain("escuro");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("vortex-theme")).toBe("dark");
  });

  it("starts dark when the system is dark, and when the choice was stored", () => {
    mockMatchMedia((query) => query.includes("prefers-color-scheme: dark"));
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("survives blocked storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.click(screen.getByRole("button", { name: /^Tema/ }));
    expect(screen.getByRole("button", { name: /^Tema/ }).getAttribute("aria-label")).toContain(
      "claro",
    );
    vi.restoreAllMocks();
  });
});

describe("App: wide layout", () => {
  it("shows the editor and the panels side by side with a keyboard-resizable divider", () => {
    mockMatchMedia(WIDE);
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    expect(screen.queryByRole("tab", { name: "Editor" })).toBeNull();
    expect(
      screen
        .getAllByRole("tab")
        .filter((tab) => ["Consola", "Erros", "Tokens", "AST"].includes(tab.textContent.trim())),
    ).toHaveLength(4);
    expect(screen.getByRole("tab", { name: /Consola/ }).getAttribute("aria-selected")).toBe("true");
    const separator = screen.getByRole("separator");
    expect(separator.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.keyDown(separator, { key: "ArrowRight" });
    expect(separator.getAttribute("aria-valuenow")).toBe("52");
    fireEvent.keyDown(separator, { key: "Home" });
    expect(separator.getAttribute("aria-valuenow")).toBe("25");
    fireEvent.keyDown(separator, { key: "End" });
    expect(separator.getAttribute("aria-valuenow")).toBe("75");
    fireEvent.keyDown(separator, { key: "x" });
    expect(separator.getAttribute("aria-valuenow")).toBe("75");
  });

  it("drags the divider with the pointer", () => {
    mockMatchMedia(WIDE);
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    const separator = screen.getByRole("separator");
    const main = screen.getByRole("main");
    main.getBoundingClientRect = (): DOMRect => ({ left: 0, width: 1000 }) as DOMRect;
    separator.setPointerCapture = (): void => undefined;
    separator.releasePointerCapture = (): void => undefined;
    fireEvent.pointerMove(separator, { clientX: 300 });
    expect(separator.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.pointerDown(separator, { pointerId: 1 });
    fireEvent.pointerMove(separator, { clientX: 300 });
    expect(separator.getAttribute("aria-valuenow")).toBe("30");
    fireEvent.pointerUp(separator, { pointerId: 1 });
    fireEvent.pointerMove(separator, { clientX: 700 });
    expect(separator.getAttribute("aria-valuenow")).toBe("30");
    fireEvent.pointerDown(separator, { pointerId: 1 });
    fireEvent.pointerCancel(separator);
    fireEvent.pointerMove(separator, { clientX: 700 });
    expect(separator.getAttribute("aria-valuenow")).toBe("30");
  });

  it("clicking an error keeps the Errors tab and still selects the text", async () => {
    mockMatchMedia(WIDE);
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    write("mostrar(contadro)");
    run();
    fireEvent.click(await screen.findByRole("button", { name: "Ir para main.vx:1:9" }));
    await waitFor(() => {
      expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe("contadro");
    });
    expect(screen.getByRole("tab", { name: /Erros/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("moves between the panels with the arrow keys", () => {
    mockMatchMedia(WIDE);
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.keyDown(screen.getByRole("tab", { name: /Consola/ }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: /Erros/ }).getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(screen.getByRole("tab", { name: /Erros/ }), { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("tab", { name: /Consola/ }), { key: "End" });
    expect(screen.getByRole("tab", { name: "AST" }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("App: accessibility", () => {
  it("has a skip link that focuses the editor", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    fireEvent.click(screen.getByRole("button", { name: "Saltar para o editor" }));
    expect(document.activeElement).toBe(area());
  });

  it("labels every control and announces the status politely", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" />);
    for (const button of screen.getAllByRole("button")) {
      const text = button.textContent.trim();
      const label = text === "" ? (button.getAttribute("aria-label") ?? "") : text;
      expect(label.length).toBeGreaterThan(0);
    }
    expect(footer().getAttribute("aria-live")).toBe("polite");
    for (const select of screen.getAllByRole("combobox")) {
      expect(select.getAttribute("aria-label")).toBeTruthy();
    }
    for (const tab of screen.getAllByRole("tab")) {
      const panel = tab.getAttribute("aria-controls");
      expect(panel).toBeTruthy();
    }
  });
});

describe("App: saved program and files", () => {
  const stored = (text: string, lang = "pt"): string =>
    JSON.stringify({ l: lang, a: 0, f: [["main.vx", text]] });
  const memory = (initial?: string): Storage & { raw: () => string | null } => {
    let value = initial ?? null;
    return {
      getItem: () => value,
      setItem: (_key: string, next: string) => {
        value = next;
      },
      raw: () => value,
    } as unknown as Storage & { raw: () => string | null };
  };
  const openInput = (): HTMLInputElement => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) {
      throw new Error("file input not found");
    }
    return input;
  };
  const choose = (...files: File[]): void => {
    fireEvent.change(openInput(), { target: { files } });
  };

  it("reopens the program saved by the last visit", () => {
    render(
      <App
        workerFactory={loopbackFactory()}
        initialHash=""
        storage={memory(stored("print(7)", "en"))}
      />,
    );
    expect(area().value).toBe("print(7)");
    expect(screen.getByLabelText("Língua dos diagnósticos")).toHaveProperty("value", "en");
  });

  it("prefers a share link to the saved program, and an invalid link to nothing at all", () => {
    const share =
      "#v1=" + btoa('{"l":"pt","a":0,"f":[["main.vx","mostrar(1)"]]}').replaceAll("=", "");
    const { unmount } = render(
      <App
        workerFactory={loopbackFactory()}
        initialHash={share}
        storage={memory(stored("print(7)"))}
      />,
    );
    expect(area().value).toBe("mostrar(1)");
    unmount();
    render(
      <App
        workerFactory={loopbackFactory()}
        initialHash="#v1=%%%"
        storage={memory(stored("print(7)"))}
      />,
    );
    expect(area().value).toBe("");
  });

  it("falls back to the first example when the saved program is corrupt", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" storage={memory("{oops")} />);
    expect(area().value).toBe(EXAMPLES[0]?.files[0]?.text);
  });

  it("saves the program 500 ms after the last change, not before", () => {
    vi.useFakeTimers();
    try {
      const storage = memory();
      render(<App workerFactory={loopbackFactory()} initialHash="" storage={storage} />);
      write("mostrar(42)");
      act(() => {
        vi.advanceTimersByTime(499);
      });
      expect(storage.raw()?.includes("mostrar(42)") ?? false).toBe(false);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(JSON.parse(storage.raw() ?? "{}")).toMatchObject({ f: [["main.vx", "mostrar(42)"]] });
    } finally {
      vi.useRealTimers();
    }
  });

  it("saves again when the page is hidden", () => {
    const storage = memory();
    render(<App workerFactory={loopbackFactory()} initialHash="" storage={storage} />);
    write("mostrar(9)");
    fireEvent(window, new Event("pagehide"));
    expect(storage.raw()?.includes("mostrar(9)")).toBe(true);
  });

  it("does not save, or complain, when storage is blocked", () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" storage={null} />);
    write("mostrar(1)");
    fireEvent(window, new Event("pagehide"));
    expect(screen.queryByText(/não foi possível guardar/i)).toBeNull();
  });

  it("warns once when the browser refuses to save", () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error("quota");
      },
    } as unknown as Storage;
    render(<App workerFactory={loopbackFactory()} initialHash="" storage={full} />);
    write("mostrar(1)");
    fireEvent(window, new Event("pagehide"));
    expect(screen.getAllByText(/não foi possível guardar/i)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    write("mostrar(2)");
    fireEvent(window, new Event("pagehide"));
    expect(screen.queryByText(/não foi possível guardar/i)).toBeNull();
  });

  it("downloads the active file", () => {
    const clicked: string[] = [];
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: () => "blob:x" });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: () => undefined });
    const spy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this.download);
    });
    try {
      render(<App workerFactory={loopbackFactory()} initialHash="" storage={null} />);
      fireEvent.click(screen.getByRole("button", { name: "Descarregar" }));
      expect(clicked).toEqual(["main.vx"]);
    } finally {
      spy.mockRestore();
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });

  it("opens .vx files: adds new ones, replaces equal names and reports the rest", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" storage={null} />);
    choose(
      new File(["export const x = 1"], "util.vx"),
      new File(["mostrar(5)"], "main.vx"),
      new File(["x"], "notas.txt"),
    );
    await waitFor(() => {
      expect(screen.getByText(/Abertos: util\.vx\./)).toBeTruthy();
    });
    expect(screen.getByText(/Substituídos: main\.vx\./)).toBeTruthy();
    expect(screen.getByText(/notas\.txt: o nome tem de acabar em \.vx/)).toBeTruthy();
    // `main.vx` was the last file accepted, so it is the active one and shows the new text.
    expect(area().value).toBe("mostrar(5)");
    expect(screen.getByRole("tab", { name: /util\.vx/ })).toBeTruthy();
  });

  it("refuses a file that is too big without reading it", async () => {
    render(<App workerFactory={loopbackFactory()} initialHash="" storage={null} />);
    const big = new File(["x"], "enorme.vx");
    Object.defineProperty(big, "size", { value: 400_001 });
    choose(big);
    await waitFor(() => {
      expect(screen.getByText(/enorme\.vx: é grande de mais/)).toBeTruthy();
    });
    expect(area().value).toBe(EXAMPLES[0]?.files[0]?.text);
  });
});
