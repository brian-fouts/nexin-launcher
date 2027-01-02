import { describe, expect, it } from "vitest";
import { idleText, watchHere } from "./here";

describe("an idle game says that it ends, and any click or key keeps it", () => {
  it("the text", () => {
    expect(idleText(null, true)).toBeNull();
    expect(idleText(undefined, true)).toBeNull();
    expect(idleText(5, true)).toBe("Nobody is playing: this game ends in 5 minutes. Click to keep it going.");
    expect(idleText(1, false)).toBe("Nobody is playing: this game ends in 1 minute.");
  });
  it("says so at most once a minute, at once while the warning shows, and stops", () => {
    const page = new EventTarget();
    let sent = 0, t = 0, warned = false;
    const stop = watchHere(() => { sent++; }, () => warned, page, () => t);
    page.dispatchEvent(new Event("pointerdown"));
    page.dispatchEvent(new Event("keydown"));
    expect(sent).toBe(1);
    t = 60_000;
    page.dispatchEvent(new Event("keydown"));
    expect(sent).toBe(2);
    warned = true;
    page.dispatchEvent(new Event("pointerdown"));
    expect(sent).toBe(3);
    stop();
    page.dispatchEvent(new Event("pointerdown"));
    expect(sent).toBe(3);
  });
});
