import { describe, expect, it, vi } from "vitest";
import { lazyGame } from "./lazyGame";
import type { GameCtx } from "./types";

const tick = () => new Promise((r) => setTimeout(r, 0));
const ctx = {} as GameCtx;

describe("a game whose code is a download of its own", () => {
  it("keeps the loading card up, then gets everything it missed in order", async () => {
    const got: unknown[] = []; let here: (m: any) => void = () => {};
    const c = lazyGame(() => new Promise((ok) => { here = ok; }))(ctx);
    expect(c.busy!()).toBe(true); expect(c.loadNote!()).toBe("");
    c.state({ u: 1 }, [], { map: "x" }, 1); c.state({ u: 2 }, [], undefined, 2); c.frame(1); expect(c.notice!("hello")).toBe(true);
    here({ default: () => ({ state: (g: any) => got.push(g.u), frame: () => got.push("frame"), destroy: () => got.push("end"), notice: (t: string) => { got.push(t); return true; } }) });
    await tick(); expect(got).toEqual([1, 2, "hello"]); expect(c.busy!()).toBe(false); expect(c.loadNote!()).toBeNull();
    c.state({ u: 3 }, [], undefined, 3); c.frame(2); c.destroy(); expect(got.slice(3)).toEqual([3, "frame", "end"]);
  });
  it("asks again when the download fails, and never starts a game that was left", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {}), made = vi.fn(() => ({ state() {}, frame() {}, destroy() {} })); let n = 0;
    lazyGame(() => (n++ ? Promise.resolve({ default: made }) : Promise.reject(new Error("no"))), (f) => f())(ctx);
    await tick(); expect(n).toBe(2); expect(made).toHaveBeenCalledTimes(1);
    const left = lazyGame(() => Promise.resolve({ default: made }))(ctx); left.destroy(); await tick(); expect(made).toHaveBeenCalledTimes(1); quiet.mockRestore();
  });
});
