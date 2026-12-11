import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Selectable text breaks hotkeys (a drag/double-click selection grabs the keyboard), so the global
// stylesheet must turn selection off everywhere and back on only for typing fields.
const css = readFileSync(fileURLToPath(new URL("./style.css", import.meta.url)), "utf8").replace(/\s+/g, " ");

describe("no selectable text", () => {
  it("disables selection on every element, with the Safari prefix", () => {
    expect(css).toContain("html, body, *, *::before, *::after { -webkit-user-select: none; user-select: none;");
  });
  it("keeps typing fields selectable", () => {
    expect(css).toContain('input, textarea, select, [contenteditable="true"] { -webkit-user-select: text; user-select: text; }');
  });
});
