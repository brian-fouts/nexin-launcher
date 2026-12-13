// Regression (verifier 2026-12-13): a second setTiles() at the same width skipped the re-layout, so the grid kept the
// first call's columns (84px, one column) and most tiles fell below the screen (Bounty showed only Dagger and Dash).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { BAR_H, barLayout } from "./commandBarLogic";

let dom: MiniDom;
beforeEach(() => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  dom.canvas.parentElement = dom.stage;
});
afterEach(() => { vi.unstubAllGlobals(); });

const tiles = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `t${i}`, hot: String(i), label: `T${i}`, icon: "x",
  desc: "", onClick: () => {} }));

describe("CommandBar re-lays out on every setTiles (not per frame)", () => {
  it("setTiles twice at one width: the grid fits the new tile count and every tile is within the bar", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(1));
    bar.setTiles(tiles(9));
    const want = barLayout(9, dom.stage.clientWidth);
    const grid = (bar.el as any).all("cmdbar-grid")[0];
    expect(grid.style.gridTemplateColumns).toBe(`repeat(${want.cols}, var(--tile-w))`);
    expect((bar.el.style as any)["--tile-w"]).toBe(`${want.tileW}px`);
    const rows = Math.ceil(9 / want.cols);
    expect(rows * want.tileH).toBeLessThanOrEqual(BAR_H);
    expect(grid.children).toHaveLength(9);
  });

  it("fit() every frame reads no layout and writes nothing until a resize or new tiles", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(4));
    let reads = 0;
    Object.defineProperty(dom.stage, "clientWidth", { get: () => { reads++; return 1280; } });
    for (let i = 0; i < 60; i++) bar.fit();
    expect(reads).toBe(0);
    bar.setTiles(tiles(4));
    expect(reads).toBe(1);
  });
});

// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("./hud.css", import.meta.url), "utf8") as string;
const rule = (sel: string) => { const i = css.indexOf(`${sel} {`); expect(i, sel).toBeGreaterThanOrEqual(0); return css.slice(i, css.indexOf("}", i)); };

describe("top bar boxes are fixed: the resource row never runs under the message box (H2, Ice 'Race: waiting for a rival')", () => {
  it("the row clips and its slots shrink instead of spilling", () => {
    expect(rule(".hud-res")).toMatch(/overflow: hidden/);
    expect(rule(".hud-res")).toMatch(/min-width: 0/);
    expect(rule(".hud-res-slot")).toMatch(/min-width: 0;[^}]*overflow: hidden/);
    expect(rule(".hud-msg")).toMatch(/flex: 0 0 380px/);
    expect(rule(".hud-goal")).toMatch(/flex: 0 0 var\(--hud-goal-w\)/);
  });
});

describe("cooldown + charge strips cost no layout (CTO D7)", () => {
  it("sweeps are transforms of registered <number> properties, tiles and status are contained", () => {
    expect(css).toMatch(/@property --cool \{ syntax: "<number>"; inherits: false;/);
    expect(css).toMatch(/@property --fill \{ syntax: "<number>"; inherits: false;/);
    expect(rule(".cmdtile.cooling::after")).toMatch(/transform-origin: bottom;[^}]*scaleY\(var\(--cool/);
    expect(rule(".cmdtile.fill::before")).toMatch(/transform-origin: left;[^}]*scaleX\(var\(--fill/);
    expect(css).not.toMatch(/(height|width): var\(--(cool|fill)/);
    expect(rule(".cmdtile")).toMatch(/contain: strict/);
    expect(rule(".cmdbar-status")).toMatch(/contain: strict/);
  });
  it("update() writes --cool / --fill as plain numbers", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(2));
    bar.update("t0", { cool: 0.5 }, 0);
    bar.update("t1", { fill: 0.25 }, 0);
    const [a, b] = (bar.el as any).all("cmdtile");
    expect(a.style["--cool"]).toBe("0.5");
    expect(b.style["--fill"]).toBe("0.25");
  });
});
