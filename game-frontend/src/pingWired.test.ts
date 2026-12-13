import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";

describe("Checkers shows its ping next to the framerate (owner 2026-12-13)", () => {
  it("pings over the game socket with watchPing", () => {
    const src = readFileSync(new URL("./pages/Checkers.tsx", import.meta.url), "utf8") as string;
    expect(src).toMatch(/ws\.addEventListener\('close', watchPing\(ws\)\)/);
  });
});
