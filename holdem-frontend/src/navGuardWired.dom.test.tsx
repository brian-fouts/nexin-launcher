// @vitest-environment jsdom
// Feedback ec8f6c14 (navGuard.ts): the table is the play view, the Back hint lands in the top bar's message line
// (the HUD), never over the table; a finished table doesn't ask before leaving.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react";
import { mountApp, type Mounted } from "./testkit/mountApp";
import { hello, state, table } from "./testkit/fixtures";
import { BACK_HINT } from "./navGuard";

let m: Mounted;
beforeEach(() => {
  localStorage.clear();
  m = mountApp();
  m.emit(hello(), state(1, table({ players: 4, toAct: 1 })));
});
afterEach(() => m.unmount());

const unloadAsks = () => {
  const e = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};

describe("Hold'em: no gesture kicks (feedback ec8f6c14)", () => {
  it("the table is the play view: touch-action off, the right button does nothing there", () => {
    const main = m.$("main.main")!;
    expect(main.style.touchAction).toBe("none");
    const e = new MouseEvent("mousedown", { button: 2, bubbles: true, cancelable: true });
    main.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    // and nowhere else on the page, but a text field (the chat) keeps its menu
    const bar = new MouseEvent("contextmenu", { button: 2, bubbles: true, cancelable: true });
    m.$("header.top")!.dispatchEvent(bar);
    expect(bar.defaultPrevented).toBe(true);
    const chat = new MouseEvent("contextmenu", { button: 2, bubbles: true, cancelable: true });
    m.$("input")!.dispatchEvent(chat);
    expect(chat.defaultPrevented).toBe(false);
  });

  it("a seated player is asked before leaving; the first Back shows the hint in the top bar, not over the table", async () => {
    expect(unloadAsks()).toBe(true);
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(m.$("header.top .msg-line")!.textContent).toBe(BACK_HINT);
    expect(m.$("main.main")!.textContent).not.toContain(BACK_HINT);
  });

  it("the brand link (Back to the launcher) leaves without a prompt", () => {
    m.$("header.top a.brand")!.addEventListener("click", (e) => e.preventDefault()); // jsdom: no navigation
    m.click("header.top a.brand");
    expect(unloadAsks()).toBe(false);
  });
});
