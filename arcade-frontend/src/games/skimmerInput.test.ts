// Feedback bb7292bd: a turn must always be honoured, whatever the browser does to the keys and the mouse.
import { describe, expect, it } from "vitest";
import { FireButtons, HeldKeys, SEND_BURST, SEND_RATE, SendBudget, keyName } from "./skimmerInput";

describe("HeldKeys", () => {
  it("lets go of W when Option was pressed meanwhile (keyup says ∑)", () => {
    const h = new HeldKeys();
    h.press({ key: "w", code: "KeyW" });
    expect(h.release({ key: "∑", code: "KeyW" })).toBe(true);
    expect(h.keys.size).toBe(0);
  });
  it("reads WASD by the physical key under Option, by its letter otherwise (AZERTY keeps its letters)", () => {
    expect(keyName({ key: "∂", code: "KeyD", altKey: true })).toBe("d");
    expect(keyName({ key: "z", code: "KeyW" })).toBe("z");
  });
  it("Cmd's release drops keys whose keyup macOS never sent", () => {
    const h = new HeldKeys();
    h.press({ key: "a", code: "KeyA" });
    expect(h.release({ key: "Meta", code: "MetaLeft" })).toBe(true);
    expect(h.keys.size).toBe(0);
  });
  it("a repeat is no news, nor is the release of a key that wasn't held", () => {
    const h = new HeldKeys();
    expect(h.press({ key: "d", code: "KeyD" })).toBe(true);
    expect(h.press({ key: "D", code: "KeyD" })).toBe(false);
    expect(h.release({ key: "x", code: "KeyX" })).toBe(false);
  });
});

describe("FireButtons", () => {
  const ev = (type: string, button: number, buttons: number) => ({ type, button, buttons });
  it("a right press while the laser is held comes as a pointermove, and still fires", () => {
    const f = new FireButtons();
    f.sync(ev("pointerdown", 0, 1), true);
    f.sync(ev("pointermove", 2, 3), true);
    expect([f.down, f.right]).toEqual([true, true]);
    f.sync(ev("pointermove", 0, 2), false); // the left goes first: the laser stops, the special stays
    expect([f.down, f.right]).toEqual([false, true]);
  });
  it("a release swallowed by a browser gesture is noticed on the next move, or at pointercancel", () => {
    const f = new FireButtons();
    f.sync(ev("pointerdown", 2, 2), true);
    expect(f.sync(ev("pointermove", -1, 0), false)).toBe(true);
    expect(f.right).toBe(false);
    f.sync(ev("pointerdown", 2, 2), true);
    f.sync(ev("pointercancel", -1, 2), false);
    expect(f.right).toBe(false);
  });
  it("a press on the HUD dragged onto the map never fires", () => {
    const f = new FireButtons();
    f.sync(ev("pointerdown", 0, 1), false);
    f.sync(ev("pointermove", -1, 1), true);
    expect(f.down).toBe(false);
  });
});

describe("SendBudget", () => {
  it("goes at once until the burst is spent, then waits for the next packet's turn", () => {
    const b = new SendBudget();
    for (let i = 0; i < SEND_BURST; i++) { expect(b.wait(0)).toBe(0); b.spend(0); }
    const w = b.wait(0);
    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThanOrEqual(Math.ceil(1000 / SEND_RATE));
    expect(b.wait(w)).toBe(0);
  });
});
