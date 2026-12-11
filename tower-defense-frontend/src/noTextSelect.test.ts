import { describe, expect, it } from "vitest";

// Selectable text breaks hotkeys (a drag/double-click selection grabs the keyboard), so the global
// stylesheet must turn selection off everywhere and back on only for typing fields.
async function stylesheet(): Promise<string> {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  const { readFileSync } = await import("node:fs");
  return (readFileSync(new URL("./index.css", import.meta.url), "utf8") as string).replace(/\s+/g, " ");
}

describe("no selectable text", () => {
  it("disables selection on every element, with the Safari prefix", async () => {
    expect(await stylesheet()).toContain("html, body, *, *::before, *::after { -webkit-user-select: none; user-select: none;");
  });
  it("keeps typing fields selectable", async () => {
    expect(await stylesheet()).toContain('input, textarea, select, [contenteditable="true"] { -webkit-user-select: text; user-select: text; }');
  });
});
