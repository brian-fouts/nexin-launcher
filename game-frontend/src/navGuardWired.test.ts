import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";

// feedback ec8f6c14 (navGuard.ts): Checkers wires the guard to its board, the HUD status line and the match state
const src = readFileSync(new URL("./pages/Checkers.tsx", import.meta.url), "utf8") as string;

describe("Checkers: no gesture kicks (feedback ec8f6c14)", () => {
  it("installs the guard once per page and disposes it on unmount", () => {
    expect(src.match(/installNavGuard\(/g)?.length).toBe(1);
    expect(src).toMatch(/g\.dispose\(\)/);
  });
  it("in Opera the hint names the link that leaves", () => {
    expect(src).toMatch(/exit: 'Back to games' \}\)/);
  });
  it("the board canvas is the play view", () => {
    expect(src).toMatch(/setPlayView\(onBoard \? canvasRef\.current : null\)/);
  });
  it("the Back hint is text in the status line above the board (the HUD slot), never over the board", () => {
    const status = src.slice(src.indexOf('className="hud-status"'), src.indexOf("</p>", src.indexOf('className="hud-status"')));
    expect(status).toMatch(/data-testid="nav-hint">\{navHint\}</);
    expect(src.match(/\{navHint\}/g)?.length).toBe(1);
  });
  it("in a match = a connected player with no result; a redirect and Back to games don't prompt", () => {
    expect(src).toMatch(/const inMatch = !!state && state\.role === 'player' && !state\.result && status === 'connected'/);
    expect(src).toMatch(/guardRef\.current\?\.leave\(\)\n\s+window\.location\.assign\(msg\.url\)/);
    expect(src).toMatch(/onClick=\{\(\) => guardRef\.current\?\.leave\(\)\}>← Back to games/);
  });
});
