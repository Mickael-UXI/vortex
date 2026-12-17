// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveTextFile } from "../src/lib/download.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});

describe("saveTextFile", () => {
  it("clicks a link that downloads the text under the given name, then releases the URL", async () => {
    vi.useFakeTimers();
    const created: Blob[] = [];
    const revoked: string[] = [];
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: (blob: Blob): string => {
        created.push(blob);
        return "blob:test";
      },
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: (url: string): void => {
        revoked.push(url);
      },
    });
    const clicked: { href: string; download: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.href, download: this.download });
    });

    saveTextFile("olá.vx", "mostrar(1)\n");

    expect(clicked).toEqual([{ href: "blob:test", download: "olá.vx" }]);
    expect(await created[0]?.text()).toBe("mostrar(1)\n");
    expect(created[0]?.type).toContain("text/plain");
    expect(revoked).toEqual([]);
    vi.runAllTimers();
    expect(revoked).toEqual(["blob:test"]);
  });
});
