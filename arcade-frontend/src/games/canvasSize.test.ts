// CTO D7: frames read the canvas size from one ResizeObserver's cache, never clientWidth/clientHeight (a forced layout
// right after hud.fit() writes styles).
import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
import { canvasSize, watchCanvasSize } from "./types";

const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8") as string;
afterEach(() => { vi.unstubAllGlobals(); });

describe("cached canvas size", () => {
  it("watched: reads the observer's size, no clientWidth read per call", () => {
    let cb: (e: any[]) => void = () => {};
    vi.stubGlobal("ResizeObserver", class { constructor(f: any) { cb = f; } observe() {} disconnect() {} });
    let reads = 0;
    const el: any = { get clientWidth() { reads++; return 800; }, get clientHeight() { reads++; return 600; } };
    const stop = watchCanvasSize(el);
    const start = reads;
    for (let i = 0; i < 100; i++) canvasSize(el);
    expect(reads).toBe(start);
    expect(canvasSize(el)).toEqual([800, 600]);
    cb([{ target: el, contentRect: { width: 1024.4, height: 500.6 } }]);
    expect(canvasSize(el)).toEqual([1024, 501]);
    expect(canvasSize(el)).toBe(canvasSize(el)); // the same tuple: no allocation per frame
    stop();
    expect(canvasSize(el)).toEqual([800, 600]); // unwatched: falls back to reading
  });

  it("main.ts watches the game canvas; per-frame paths use the cache", () => {
    expect(src("../main.ts")).toMatch(/watchCanvasSize\(canvas\)/);
    const castle = src("./castle.ts");
    const frame = castle.slice(castle.indexOf("    frame(now) {"), castle.indexOf("sizeCanvas(c.canvas, c.g2)"));
    expect(frame).not.toMatch(/clientWidth|clientHeight/);
    const fl = src("./flintlock.ts");
    const fit = fl.slice(fl.indexOf("const fitShops"), fl.indexOf("const toggleShop"));
    expect(fit).toContain("canvasSize(c.canvas)");
    expect(fit).not.toMatch(/clientWidth|clientHeight/);
    expect(src("./types.ts")).toMatch(/export function sizeCanvas[^}]*canvasSize\(c\)/);
  });
});
