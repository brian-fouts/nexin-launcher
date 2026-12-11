import { describe, expect, it } from "vitest";
import { FADE_IN, FADE_OUT_AT, TOAST_MS, ToastClock, paintToast, toastLook } from "./toastClock";

describe("toast clock (Polar Pickup step 11: the level-clear toast was never seen)", () => {
  it("a toast survives a board rebuild: a 3.4 s frame and the loading screen don't use up its time", () => {
    const c = new ToastClock<string>();
    let t = 1000;
    c.tick(t);
    c.add("Level clear +100");
    t += 16; expect(c.tick(t)).toEqual([]);
    t += 3400; expect(c.tick(t)).toEqual([]); // the next level's board built in one long frame (old: a 3.3 s timer, gone)
    for (let i = 0; i < 30; i++) { t += 16; expect(c.tick(t, true)).toEqual([]); } // loading screen: held
    expect(c.size).toBe(1);
    // then it stays up for the rest of its life (all but the fade-in, done on the loading screen) on the new board
    let seen = 0;
    while (c.size) { t += 16; seen += 16; c.tick(t); }
    expect(seen).toBeGreaterThanOrEqual(TOAST_MS * (1 - FADE_IN) - 16);
    expect(seen).toBeLessThanOrEqual(TOAST_MS + 16);
  });

  it("ages toasts by real time at a normal frame rate, and returns each once", () => {
    const c = new ToastClock<number>();
    c.tick(0);
    c.add(1);
    c.add(2, 500);
    const gone: number[] = [];
    for (let t = 16; t <= 4000; t += 16) gone.push(...c.tick(t));
    expect(gone).toEqual([2, 1]);
    expect(c.size).toBe(0);
  });

  it("drops a toast removed early (pushed out by newer ones)", () => {
    const c = new ToastClock<string>();
    c.tick(0);
    c.add("a"); c.add("b");
    c.remove("a");
    expect(c.size).toBe(1);
    expect(c.tick(10_000)).toEqual([]); // one long frame: at most TOAST_STEP_MS
  });

  it("the look follows the clock: fully visible on the loading screen and for >= 2.3 s of the new board (live FAIL: CSS faded it 0.8 s in)", () => {
    const c = new ToastClock<string>();
    let t = 0;
    c.tick(t);
    c.add("Level clear +100");
    const op = () => c.looks()[0][1].opacity;
    expect(op()).toBe(0); // added: fades in from 0
    for (let i = 0; i < 5; i++) { t += 16; c.tick(t); } // the clear lands, then the loading screen comes up
    for (let i = 0; i < 600; i++) { t += 16; c.tick(t, true); } // 9.6 s loading screen
    expect(op()).toBe(1); // readable while loading, and the hold did not use its time
    let full = 0, fading = 0;
    while (c.size) {
      t += 16; c.tick(t);
      if (!c.size) break;
      if (op() === 1) full += 16; else { expect(op()).toBeLessThan(1); fading += 16; }
    }
    expect(full).toBeGreaterThanOrEqual(TOAST_MS * (FADE_OUT_AT - FADE_IN) - 32); // ~2.4 s at full opacity on the board
    expect(fading).toBeGreaterThanOrEqual(TOAST_MS * (1 - FADE_OUT_AT) - 32); // then a ~0.66 s fade out
  });

  it("toastLook matches the old keyframes: 0 -> 1 over the first 8 %, 1 until 80 %, then down to 0", () => {
    expect(toastLook(TOAST_MS)).toEqual({ opacity: 0, y: -6 });
    expect(toastLook(TOAST_MS * (1 - FADE_IN / 2)).opacity).toBeCloseTo(0.5);
    expect(toastLook(TOAST_MS / 2)).toEqual({ opacity: 1, y: 0 });
    expect(toastLook(TOAST_MS * 0.1).opacity).toBeCloseTo(0.5);
    expect(toastLook(0).opacity).toBe(0);
  });

  it("paintToast writes inline opacity/transform, and style.css has no wall-time toast animation", async () => {
    const el = { style: { opacity: "", transform: "x" } };
    paintToast(el, { opacity: 1, y: 0 });
    expect(el.style).toEqual({ opacity: "1.000", transform: "" });
    paintToast(el, toastLook(TOAST_MS));
    expect(el.style).toEqual({ opacity: "0.000", transform: "translateY(-6.00px)" });
    const fs: any = await import(/* @vite-ignore */ ["node", "fs"].join(":"));
    const css: string = fs.readFileSync(new URL("./style.css", import.meta.url), "utf8");
    const rule = css.match(/\.toast\s*\{[^}]*\}/)![0];
    expect(rule).not.toMatch(/animation|transition|opacity/);
  });
});
