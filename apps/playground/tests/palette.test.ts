import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Colour contrast (WCAG 2.1 AA, 4.5:1 for text) of every colour token in `src/index.css`, in both
 * themes, against the backgrounds the text is drawn on (docs/spec.md D-68).
 */
const css = readFileSync(`${import.meta.dirname}/../src/index.css`, "utf8");

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("}", start));
  const found: Record<string, string> = {};
  for (const match of block.matchAll(/--([a-z-]+):\s*(#[0-9a-fA-F]{6});/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) {
      found[name] = value;
    }
  }
  return found;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((index) => {
    const value = parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

const themes: [string, Record<string, string>][] = [
  ["light", tokens(":root")],
  ["dark", tokens(".dark")],
];

describe("colour tokens", () => {
  it("defines the same tokens in both themes", () => {
    expect(Object.keys(themes[0]?.[1] ?? {}).sort()).toEqual(
      Object.keys(themes[1]?.[1] ?? {}).sort(),
    );
    expect(Object.keys(themes[0]?.[1] ?? {}).length).toBeGreaterThan(15);
  });

  it.each(themes)(
    "text colours reach 4.5:1 on the backgrounds they are drawn on (%s)",
    (_name, palette) => {
      const backgrounds = ["bg", "surface", "surface-strong"];
      const textColours = [
        "fg",
        "muted",
        "danger",
        "ok",
        "accent",
        "tok-keyword",
        "tok-literal",
        "tok-number",
        "tok-string",
        "tok-operator",
        "tok-punct",
        "tok-function",
        "tok-comment",
      ];
      for (const text of textColours) {
        for (const background of backgrounds) {
          const ratio = contrast(palette[text] ?? "#000000", palette[background] ?? "#ffffff");
          // Only `fg` and `muted` appear on `surface-strong` (badges and buttons); `accent` is a
          // link/focus colour used on bg/surface; highlight colours live on the editor (bg) and
          // its gutter/surface.
          const needed =
            background === "surface-strong" ? ["fg", "muted", "danger"].includes(text) : true;
          if (needed) {
            expect(ratio, `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    },
  );

  it.each(themes)("button text is readable on the accent background (%s)", (_name, palette) => {
    expect(
      contrast(palette["accent-fg"] ?? "#000000", palette["accent"] ?? "#ffffff"),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(palette["bg"] ?? "#000000", palette["danger"] ?? "#ffffff"),
    ).toBeGreaterThanOrEqual(4.5);
  });
});
