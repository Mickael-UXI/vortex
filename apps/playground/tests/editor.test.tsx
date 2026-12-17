// @vitest-environment jsdom
import { useRef, useState, type ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Editor, type EditorHandle } from "../src/components/Editor.js";
import { setupDom } from "./dom-setup.js";

setupDom();

function Harness({ initial, limit = Infinity }: { initial: string; limit?: number }): ReactNode {
  const [value, setValue] = useState(initial);
  const handle = useRef<EditorHandle>(null);
  return (
    <>
      <Editor
        ref={handle}
        value={value}
        onChange={(next) => {
          if (next.length > limit) {
            return false;
          }
          setValue(next);
          return true;
        }}
      />
      <button
        type="button"
        onClick={() => {
          handle.current?.select(8, 16);
        }}
      >
        selecionar
      </button>
    </>
  );
}

const area = (): HTMLTextAreaElement =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Código Vortex" });

function place(element: HTMLTextAreaElement, start: number, end = start): void {
  element.setSelectionRange(start, end);
}

describe("Editor", () => {
  it("shows line numbers, the cursor position and the highlighted code", () => {
    const { container } = render(<Harness initial={'a = 1\nmostrar("x")'} />);
    expect(container.textContent).toContain("1\n2");
    expect(screen.getByLabelText("Linha 1, coluna 1")).toBeTruthy();
    const colours = container.querySelector("code");
    expect(colours?.textContent).toBe('a = 1\nmostrar("x")');
    expect(colours?.querySelectorAll("span").length).toBeGreaterThan(3);
  });

  it("follows what is typed", () => {
    render(<Harness initial="" />);
    fireEvent.change(area(), { target: { value: "x = 2\ny" } });
    expect(area().value).toBe("x = 2\ny");
    place(area(), 7);
    fireEvent.select(area());
    expect(screen.getByLabelText("Linha 2, coluna 2")).toBeTruthy();
  });

  it("Tab indents at the cursor and keeps the cursor after the indent", () => {
    render(<Harness initial="ab" />);
    place(area(), 1);
    const notPrevented = fireEvent.keyDown(area(), { key: "Tab" });
    expect(notPrevented).toBe(false);
    expect(area().value).toBe("a  b");
    expect(area().selectionStart).toBe(3);
  });

  it("Shift+Tab outdents and Tab indents a selection", () => {
    render(<Harness initial={"  a\n  b"} />);
    place(area(), 0, 7);
    fireEvent.keyDown(area(), { key: "Tab", shiftKey: true });
    expect(area().value).toBe("a\nb");
    place(area(), 0, 3);
    fireEvent.keyDown(area(), { key: "Tab" });
    expect(area().value).toBe("  a\n  b");
  });

  it("Enter keeps the indentation and opens a block after a brace", () => {
    render(<Harness initial="  se x {" />);
    place(area(), 8);
    expect(fireEvent.keyDown(area(), { key: "Enter" })).toBe(false);
    expect(area().value).toBe("  se x {\n    ");
    expect(area().selectionStart).toBe(area().value.length);
  });

  it("does not trap the keyboard: Esc then Tab leaves the editor", () => {
    render(<Harness initial="ab" />);
    fireEvent.keyDown(area(), { key: "Escape" });
    expect(fireEvent.keyDown(area(), { key: "Tab" })).toBe(true);
    expect(area().value).toBe("ab");
    // Back to normal afterwards.
    expect(fireEvent.keyDown(area(), { key: "Tab" })).toBe(false);
  });

  it("typing after Esc restores the Tab behaviour", () => {
    render(<Harness initial="ab" />);
    fireEvent.keyDown(area(), { key: "Escape" });
    fireEvent.keyDown(area(), { key: "x" });
    expect(fireEvent.keyDown(area(), { key: "Tab" })).toBe(false);
  });

  it("leaves shortcuts with Ctrl, Alt or Meta alone, and ignores keys while composing", () => {
    render(<Harness initial="ab" />);
    expect(fireEvent.keyDown(area(), { key: "Tab", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(area(), { key: "Enter", ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(area(), { key: "Enter", shiftKey: true })).toBe(true);
    expect(fireEvent.keyDown(area(), { key: "Tab", isComposing: true })).toBe(true);
    expect(area().value).toBe("ab");
  });

  it("keeps the old text when the change is refused", () => {
    render(<Harness initial="ab" limit={3} />);
    place(area(), 1);
    fireEvent.keyDown(area(), { key: "Tab" });
    expect(area().value).toBe("ab");
    fireEvent.change(area(), { target: { value: "abcdef" } });
    expect(area().value).toBe("ab");
  });

  it("an edit that changes nothing only moves the cursor", () => {
    render(<Harness initial="ab" />);
    place(area(), 1);
    fireEvent.keyDown(area(), { key: "Tab", shiftKey: true });
    expect(area().value).toBe("ab");
  });

  it("select() focuses the editor and selects the range", () => {
    render(<Harness initial="mostrar(contadro)" />);
    fireEvent.click(screen.getByRole("button", { name: "selecionar" }));
    expect(document.activeElement).toBe(area());
    expect(area().value.slice(area().selectionStart, area().selectionEnd)).toBe("contadro");
    expect(screen.getByLabelText("Linha 1, coluna 9")).toBeTruthy();
  });

  it("keeps the colours and the line numbers scrolled with the text", () => {
    const { container } = render(<Harness initial={"x\n".repeat(50)} />);
    const element = area();
    element.scrollTop = 40;
    element.scrollLeft = 7;
    fireEvent.scroll(element);
    const [gutter, colours] = Array.from(container.querySelectorAll("pre"));
    expect(gutter?.scrollTop).toBe(element.scrollTop);
    expect(colours?.scrollLeft).toBe(element.scrollLeft);
  });
});
