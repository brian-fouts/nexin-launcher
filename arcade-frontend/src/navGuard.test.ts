// Identical in arcade-frontend, game-frontend, holdem-frontend and tower-defense-frontend (test_shared_art.sh).
// Runs without a DOM: a fake window (EventTarget + a history stack of documents) and fake elements.
import { describe, expect, it } from "vitest";
import { BACK_HINT, hintInto, installNavGuard, type GuardWindow } from "./navGuard";

type Entry = { doc: string; url: string; state: unknown };

/** A browser tab: entries of documents; Back to another document = the page was left. */
class FakeWindow extends EventTarget {
  entries: Entry[] = [{ doc: "launcher", url: "https://matchmaker/", state: null }, { doc: "game", url: "https://game/play", state: null }];
  index = 1;
  left = false;
  pushes = 0;
  listeners = 0;
  document = { documentElement: { style: { overscrollBehavior: "" } }, body: { style: { overscrollBehavior: "" } } };
  location = { get href() { return "https://game/play"; } };
  history = {
    get state(): unknown { return win().entries[win().index].state; },
    pushState: (data: unknown, _u: string, url?: string | null) => {
      this.pushes++;
      this.entries = this.entries.slice(0, this.index + 1);
      this.entries.push({ doc: this.entries[this.index].doc, url: url ?? "", state: data });
      this.index++;
    },
    back: () => this.back(),
  };
  constructor() {
    super();
    current = this;
  }
  addEventListener(type: string, fn: EventListenerOrEventListenerObject | null) { this.listeners++; super.addEventListener(type, fn); }
  removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null) { this.listeners--; super.removeEventListener(type, fn); }
  /** The user presses Back. */
  back() {
    if (this.left || this.index === 0) return;
    const from = this.entries[this.index];
    this.index--;
    if (this.entries[this.index].doc !== from.doc) { this.left = true; return; }
    this.dispatchEvent(new Event("popstate"));
  }
  /** The user closes the tab / follows a link: true when the browser would ask "Leave site?". */
  unloadAsks(): boolean {
    const e = new Event("beforeunload", { cancelable: true });
    this.dispatchEvent(e);
    return e.defaultPrevented;
  }
}
let current: FakeWindow;
const win = () => current;

class FakeView extends EventTarget {
  style = { touchAction: "", overscrollBehavior: "" };
  listeners = 0;
  addEventListener(type: string, fn: EventListenerOrEventListenerObject | null) { this.listeners++; super.addEventListener(type, fn); }
  removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null) { this.listeners--; super.removeEventListener(type, fn); }
}

function mouse(type: string, button: number): Event {
  const e = new Event(type, { cancelable: true }) as Event & { button: number };
  e.button = button;
  return e;
}

function setup() {
  const w = new FakeWindow();
  const hints: string[] = [];
  const g = installNavGuard({ hint: (t) => hints.push(t), win: w as unknown as GuardWindow });
  return { w, g, hints };
}

describe("navGuard (feedback ec8f6c14, CTO L1-L2)", () => {
  it("switches overscroll off on the page", () => {
    const { w } = setup();
    expect(w.document.documentElement.style.overscrollBehavior).toBe("none");
    expect(w.document.body.style.overscrollBehavior).toBe("none");
  });

  it("asks before unload only while in a match", () => {
    const { w, g } = setup();
    expect(w.unloadAsks()).toBe(false);
    g.setInMatch(true);
    expect(w.unloadAsks()).toBe(true);
    g.setInMatch(false); // game over
    expect(w.unloadAsks()).toBe(false);
  });

  it("Leave and a redirect navigate without a prompt", () => {
    const { w, g } = setup();
    g.setInMatch(true);
    g.leave();
    expect(w.unloadAsks()).toBe(false);
  });

  it("5 Backs in a match: the first is swallowed with a hint, the page is left after the 2nd; one pushState", () => {
    const { w, g, hints } = setup();
    g.setInMatch(true);
    expect(w.pushes).toBe(1);
    w.back();
    expect(w.left).toBe(false);
    expect(hints).toEqual([BACK_HINT]);
    w.back();
    expect(w.left).toBe(true);
    w.back(); w.back(); w.back();
    expect(w.pushes).toBe(1);
    expect(hints).toEqual([BACK_HINT]);
  });

  it("keeps a router's own history state on the pushed entry", () => {
    const w = new FakeWindow();
    w.entries[1].state = { key: "k1", idx: 0 };
    const g = installNavGuard({ hint: () => {}, win: w as unknown as GuardWindow });
    g.setInMatch(true);
    expect(w.entries[2].state).toEqual({ key: "k1", idx: 0, nexinNavGuard: true });
  });

  it("at most one pushState per match: a rematch reuses the spare entry", () => {
    const { w, g } = setup();
    for (let i = 0; i < 3; i++) { g.setInMatch(true); g.setInMatch(false); }
    expect(w.pushes).toBe(1);
  });

  it("after game over one Back leaves (the spare entry is passed through)", () => {
    const { w, g, hints } = setup();
    g.setInMatch(true);
    g.setInMatch(false);
    w.back();
    expect(w.left).toBe(true);
    expect(hints).toEqual([]);
  });

  it("watchers (never in a match) leave on the first Back and get no prompt", () => {
    const { w } = setup();
    expect(w.unloadAsks()).toBe(false);
    w.back();
    expect(w.left).toBe(true);
    expect(w.pushes).toBe(0);
  });

  it("listener count unchanged after 3 match start/stop cycles; dispose removes everything", () => {
    const { w, g } = setup();
    const view = new FakeView();
    g.setPlayView(view);
    const before = [w.listeners, view.listeners];
    for (let i = 0; i < 3; i++) { g.setInMatch(true); g.setInMatch(false); g.setPlayView(view); }
    expect([w.listeners, view.listeners]).toEqual(before);
    g.dispose();
    expect([w.listeners, view.listeners]).toEqual([0, 0]);
  });

  it("the play view: touch-action off, the right button and the context menu do nothing; left clicks pass", () => {
    const { g } = setup();
    const view = new FakeView();
    g.setPlayView(view);
    expect(view.style.touchAction).toBe("none");
    const right = mouse("mousedown", 2);
    view.dispatchEvent(right);
    expect(right.defaultPrevented).toBe(true);
    const menu = mouse("contextmenu", 2);
    view.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    const left = mouse("mousedown", 0);
    view.dispatchEvent(left);
    expect(left.defaultPrevented).toBe(false);
    g.setPlayView(null); // unmounted: its listeners are gone
    expect(view.listeners).toBe(0);
  });

  it("the hint lands in the HUD element as text, not over the play view", () => {
    const hud = { textContent: "" as string | null };
    const view = new FakeView() as FakeView & { textContent?: string };
    const w = new FakeWindow();
    const g = installNavGuard({ hint: hintInto(hud), win: w as unknown as GuardWindow });
    g.setPlayView(view);
    g.setInMatch(true);
    w.back();
    expect(hud.textContent).toBe(BACK_HINT);
    expect(view.textContent).toBeUndefined();
  });
});
