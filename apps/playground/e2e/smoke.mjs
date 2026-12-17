// Browser smoke test of the built playground (docs/spec.md D-71). Not part of `npm run validate`
// (it needs a browser): run it with `npm run e2e --workspace @vortex-lang/playground` after
// `npm run build`. It needs Playwright with a Chromium (`require("playwright")` must resolve) and
// exits with code 1 when any check fails.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { preview } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const PORT = process.env.PORT ?? "4173";
const BASE = `http://localhost:${PORT}/`;
const results = [];
const out = (text) => process.stdout.write(`${text}\n`);

async function check(name, body) {
  try {
    await body();
    results.push({ name, ok: true });
    out(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    out(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

// Served in-process with Vite's own API, so there is no child process to leave behind.
const server = await preview({
  configFile: false,
  root: fileURLToPath(new URL("..", import.meta.url)),
  base: "./",
  preview: { port: Number(PORT), strictPort: true },
  logLevel: "silent",
});

const browser = await chromium.launch();

const problems = [];
async function open(viewport, hash = "") {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") {
      problems.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  await page.goto(BASE + hash);
  await page.waitForSelector("#editor-input");
  return { page, context };
}

const editorValue = (page) => page.inputValue("#editor-input");
async function setEditor(page, text) {
  await page.fill("#editor-input", text);
}

try {
  const desktop = { width: 1280, height: 800 };

  await check("loads the first example and runs it with streaming output", async () => {
    const { page, context } = await open(desktop);
    assert((await editorValue(page)).includes("Olá, mundo"), "the first example is not loaded");
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByText("Bem-vindo ao Vortex.").waitFor();
    await page.getByText(/Terminou sem erros/).waitFor();
    await context.close();
  });

  await check("a hostile loop ends with a clear error and the page keeps working", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, "enquanto verdadeiro { }");
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByText(/Terminou com 1 erro/).waitFor({ timeout: 15000 });
    await page.getByRole("tab", { name: /Erros/ }).waitFor();
    assert((await page.locator("li pre").first().innerText()).length > 0, "no diagnostic text");
    await setEditor(page, 'mostrar("ainda funciona")');
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByRole("log").getByText("ainda funciona").waitFor();
    await context.close();
  });

  await check("infinite recursion ends with a clear error", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, "função f() { retornar f() }\nf()");
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByText(/Terminou com 1 erro/).waitFor({ timeout: 15000 });
    assert((await page.locator("li pre").first().innerText()).includes("f"), "no call stack");
    await context.close();
  });

  await check("a program that prints forever can be cancelled", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, 'enquanto verdadeiro { mostrar("x") }');
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.locator("footer").getByText("Execução cancelada.").waitFor({ timeout: 10000 });
    await page.getByRole("button", { name: /^Executar/ }).waitFor();
    await context.close();
  });

  await check("clicking an error selects it in the editor", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, "mostrar(1)\nmostrar(contadro)");
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByRole("button", { name: /Ir para main\.vx:2:9/ }).click();
    const selection = await page.evaluate(() => {
      const element = document.getElementById("editor-input");
      return {
        text: element.value.slice(element.selectionStart, element.selectionEnd),
        focused: document.activeElement === element,
      };
    });
    assert(selection.text === "contadro", `selected "${selection.text}"`);
    assert(selection.focused, "the editor is not focused");
    await context.close();
  });

  await check("an error in another file switches to that file", async () => {
    const { page, context } = await open(desktop);
    await page
      .getByLabel("Exemplos")
      .selectOption({ label: "Módulos de utilizador (vários ficheiros)" });
    assert((await page.getByRole("tab", { name: "geometria.vx" }).count()) === 1, "no second tab");
    await page.getByRole("tab", { name: "geometria.vx" }).click();
    await setEditor(page, "exportar função area(a, b) { retornar a * c }");
    await page.getByRole("tab", { name: "main.vx" }).click();
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByRole("button", { name: /Ir para geometria\.vx:1:/ }).click();
    await page.waitForFunction(() => document.activeElement?.id === "editor-input");
    assert(
      (await page.getByRole("tab", { name: "geometria.vx" }).getAttribute("aria-selected")) ===
        "true",
      "tab not selected",
    );
    await context.close();
  });

  await check("Tokens and AST views follow the editor", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, "variável x = 1 + 2");
    await page.getByRole("tab", { name: "Tokens" }).click();
    await page.getByRole("cell", { name: "VAR", exact: true }).waitFor();
    await page.getByRole("tab", { name: "AST" }).click();
    await page.locator("pre", { hasText: "var" }).first().waitFor();
    await setEditor(page, "variável = ");
    await page.getByText(/O ficheiro tem erros/).waitFor();
    await context.close();
  });

  await check("language switch changes the diagnostics", async () => {
    const { page, context } = await open(desktop);
    await page.getByLabel("Língua dos diagnósticos").selectOption("en");
    await setEditor(page, "mostrar(contadro)");
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByText(/Semantic error/).waitFor();
    await context.close();
  });

  await check("share link reopens the same program, in the same language", async () => {
    const { page, context } = await open(desktop);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByLabel("Língua dos diagnósticos").selectOption("en");
    await setEditor(page, 'mostrar("partilhado ✓ ção")');
    await page.getByRole("button", { name: "Partilhar" }).click();
    await page.getByText(/Ligação copiada/).waitFor();
    const url = page.url();
    assert(url.includes("#v1="), "no share hash in the URL");
    const reopened = await open(desktop, url.slice(url.indexOf("#")));
    assert(
      (await editorValue(reopened.page)) === 'mostrar("partilhado ✓ ção")',
      "different program",
    );
    assert(
      (await reopened.page.getByLabel("Língua dos diagnósticos").inputValue()) === "en",
      "different language",
    );
    await reopened.context.close();
    await context.close();
  });

  await check("the program is kept between visits", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, 'mostrar("guardado ✓")');
    // The program is saved 500 ms after the last change.
    await page.waitForTimeout(900);
    await page.reload();
    await page.waitForSelector("#editor-input");
    assert((await editorValue(page)) === 'mostrar("guardado ✓")', "the program was not restored");
    await context.close();
  });

  await check("a file can be downloaded and opened again", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, 'mostrar("ficheiro")');
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Descarregar" }).click(),
    ]);
    assert(download.suggestedFilename() === "main.vx", `name: ${download.suggestedFilename()}`);
    const saved = await readFile(await download.path(), "utf8");
    assert(saved === 'mostrar("ficheiro")', `content: ${saved}`);
    await page.setInputFiles('input[type="file"]', [
      {
        name: "util.vx",
        mimeType: "text/plain",
        buffer: Buffer.from("exportar constante x = 1\n"),
      },
      { name: "notas.txt", mimeType: "text/plain", buffer: Buffer.from("x") },
    ]);
    await page.getByText(/Abertos: util\.vx\./).waitFor();
    await page.getByText(/notas\.txt: o nome tem de acabar em \.vx/).waitFor();
    assert((await editorValue(page)) === "exportar constante x = 1\n", "util.vx is not active");
    await context.close();
  });

  await check("an invalid or huge link opens an empty program with a warning", async () => {
    for (const hash of ["#v1=%%%", "#v1=" + "A".repeat(70000), "#zzz"]) {
      const { page, context } = await open(desktop, hash);
      await page
        .getByRole("status")
        .filter({ hasText: /ligação/i })
        .first()
        .waitFor();
      assert((await editorValue(page)) === "", `not empty for ${hash.slice(0, 12)}`);
      await context.close();
    }
  });

  await check("keyboard: Tab indents and Esc then Tab leaves the editor", async () => {
    const { page, context } = await open(desktop);
    await setEditor(page, "");
    await page.focus("#editor-input");
    await page.keyboard.type("se verdadeiro {");
    await page.keyboard.press("Enter");
    assert((await editorValue(page)).endsWith("{\n  "), "Enter did not indent");
    await page.keyboard.press("Tab");
    assert((await editorValue(page)).endsWith("{\n    "), "Tab did not indent");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    const stillInEditor = await page.evaluate(() => document.activeElement?.id === "editor-input");
    assert(!stillInEditor, "focus is trapped in the editor");
    await page.focus("#editor-input");
    await page.keyboard.press("Control+Enter");
    await page.getByText(/Terminou com 1 erro/).waitFor({ timeout: 10000 });
    await context.close();
  });

  await check("the divider moves with the keyboard", async () => {
    const { page, context } = await open(desktop);
    const separator = page.getByRole("separator");
    const before = Number(await separator.getAttribute("aria-valuenow"));
    await separator.focus();
    await page.keyboard.press("ArrowRight");
    const after = Number(await separator.getAttribute("aria-valuenow"));
    assert(after === before + 2, `divider ${before} -> ${after}`);
    await context.close();
  });

  await check("360 px: panels are tabs, nothing overflows, touch targets are large", async () => {
    const { page, context } = await open({ width: 360, height: 740 });
    const tabs = await page
      .getByRole("tablist", { name: "Painéis" })
      .getByRole("tab")
      .allInnerTexts();
    assert(tabs.length === 5 && tabs[0].includes("Editor"), `tabs: ${tabs.join("|")}`);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert(overflow <= 0, `page overflows by ${overflow}px`);
    const run = await page.getByRole("button", { name: /^Executar/ }).boundingBox();
    assert(run.height >= 44, `Run button is ${run.height}px high`);
    await page.getByRole("button", { name: /^Executar/ }).click();
    await page.getByText("Bem-vindo ao Vortex.").waitFor();
    await context.close();
  });

  await check("the dark theme follows the system and can be toggled", async () => {
    const context = await browser.newContext({ colorScheme: "dark" });
    const page = await context.newPage();
    await page.goto(BASE);
    await page.waitForSelector("#editor-input");
    assert(
      await page.evaluate(() => document.documentElement.classList.contains("dark")),
      "not dark",
    );
    await page.getByRole("button", { name: /^Tema/ }).click();
    assert(
      await page.evaluate(() => !document.documentElement.classList.contains("dark")),
      "still dark",
    );
    await context.close();
  });

  await check("no errors or warnings in the browser console", async () => {
    assert(problems.length === 0, problems.join(" || "));
  });
} finally {
  await browser.close();
  await server.close();
}

const failed = results.filter((result) => !result.ok);
out(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exitCode = failed.length === 0 ? 0 : 1;
