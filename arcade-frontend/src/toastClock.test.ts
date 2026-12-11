import { describe, expect, it } from "vitest";
import { TOAST_MS, ToastClock } from "./toastClock";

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
    // then it stays up for TOAST_MS of frames the player sees
    let seen = 0;
    while (c.size) { t += 16; seen += 16; c.tick(t); }
    expect(seen).toBeGreaterThanOrEqual(TOAST_MS - 120);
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
});
