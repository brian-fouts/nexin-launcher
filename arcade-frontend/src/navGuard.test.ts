// Identical in arcade-frontend, game-frontend, holdem-frontend and tower-defense-frontend (test_shared_art.sh).
// Runs without a DOM: a fake window (EventTarget + a history stack of documents) and fake elements.
import { describe, expect, it } from "vitest";
import { BACK_HINT, hintInto, installNavGuard, operaBackHint, type GuardWindow } from "./navGuard";

type Entry = { doc: string; url: string; state: unknown };

/** A browser tab: entries of documents; Back to another document = the page was left. */
class FakeWindow extends EventTarget {
  entries: Entry[] = [{ doc: "launcher", url: "https://matchmaker/", state: null }, { doc: "game", url: "https://game/play", state: null }];
  index = 1;
  left = false;
  pushes = 0;
  listeners = 0;
  navigator = { userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36" };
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
  addEventListener(type: string, fn: EventListenerOrEventListenerObject | null, o?: AddEventListenerOptions) { this.listeners++; super.addEventListener(type, fn, o); }
  removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null, o?: AddEventListenerOptions) { this.listeners--; super.removeEventListener(type, fn, o); }
  /** The user presses Back. */
  back() {
    if (this.left || this.index === 0) return;
    const from = this.entries[this.index];
    this.index--;
    if (this.entries[this.index].doc !== from.doc) { this.left = true; return; }
    this.dispatchEvent(new Event("popstate"));
  }
  /** The user presses Forward (nothing happens with nothing there). */
  forward() {
    if (this.left || this.index === this.entries.length - 1) return;
    const from = this.entries[this.index];
    this.index++;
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

class FakeView {
  style = { touchAction: "", overscrollBehavior: "" };
}

function mouse(type: string, button: number): Event {
  const e = new Event(type, { cancelable: true }) as Event & { button: number };
  e.button = button;
  return e;
}

const OPERA_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0";
const EXIT = "Launcher button";
function setup(opera = false, w = new FakeWindow()) {
  if (opera) w.navigator = { userAgent: OPERA_UA };
  const hints: string[] = [];
  const g = installNavGuard({ hint: (t) => hints.push(t), exit: EXIT, win: w as unknown as GuardWindow });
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
    const g = installNavGuard({ hint: () => {}, exit: EXIT, win: w as unknown as GuardWindow });
    g.setInMatch(true);
    expect(w.entries[2].state).toEqual({ key: "k1", idx: 0, nexinNavGuard: 1 });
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
    const before = w.listeners;
    for (let i = 0; i < 3; i++) { g.setInMatch(true); g.setInMatch(false); g.setPlayView(view); }
    expect(w.listeners).toBe(before);
    g.dispose();
    expect(w.listeners).toBe(0);
  });

  it("touch-action is off on the play view; the right button does nothing on the whole page, while playing or watching", () => {
    const { w, g } = setup();
    const stopped = (type: string, button: number) => { const e = mouse(type, button); w.dispatchEvent(e); return e.defaultPrevented; };
    expect(stopped("contextmenu", 2)).toBe(false); // no match on the page yet
    const view = new FakeView();
    g.setPlayView(view); // watching: a view, no match of yours
    expect(view.style.touchAction).toBe("none");
    for (const t of ["mousedown", "pointerup", "mouseup", "auxclick", "contextmenu"]) expect(stopped(t, 2), t).toBe(true);
    expect(stopped("mousedown", 0)).toBe(false);
    g.setPlayView(null);
    expect(stopped("mousedown", 2)).toBe(false);
    g.setInMatch(true); // a match counts before its view is up
    expect(stopped("mousedown", 2)).toBe(true);
    g.dispose();
    expect(stopped("mousedown", 2)).toBe(false);
  });

  it("the hint lands in the HUD element as text, not over the play view", () => {
    const hud = { textContent: "" as string | null };
    const view = new FakeView() as FakeView & { textContent?: string };
    const w = new FakeWindow();
    const g = installNavGuard({ hint: hintInto(hud), exit: EXIT, win: w as unknown as GuardWindow });
    g.setPlayView(view);
    g.setInMatch(true);
    w.back();
    expect(hud.textContent).toBe(BACK_HINT);
    expect(view.textContent).toBeUndefined();
  });
});

describe("navGuard in Opera: Back never leaves a match (owner: gestures kick players)", () => {
  it("every Back is swallowed with a hint naming the way out; the history doesn't grow", () => {
    const { w, g, hints } = setup(true);
    g.setInMatch(true);
    const length = w.entries.length;
    for (let i = 1; i <= 20; i++) {
      w.back();
      expect(w.left).toBe(false);
      expect(w.entries.length).toBe(length);
      expect(hints).toEqual(Array(i).fill(operaBackHint(EXIT)));
    }
    expect(operaBackHint(EXIT)).toBe("To leave: Launcher button");
    for (const h of [operaBackHint(EXIT), BACK_HINT]) expect(h.length).toBeLessThan(29); // uncut in the arcade top bar at 1280 px
  });

  it("Forward never leaves a match, before or after a Back", () => {
    const { w, g } = setup(true);
    w.entries.push({ doc: "launcher", url: "https://matchmaker/", state: null }); // you were there and came back
    g.setInMatch(true);
    w.forward(); w.back(); w.forward(); w.forward();
    expect(w.left).toBe(false);
  });

  it("nor when the page comes back on its own spare entry, with a page Forward of it", () => {
    const w = new FakeWindow();
    w.entries = [...w.entries, { doc: "game", url: "https://game/play", state: { nexinNavGuard: 1 } }, { doc: "launcher", url: "", state: null }];
    w.index = 2;
    const { g } = setup(true, w);
    g.setInMatch(true);
    w.forward(); w.back(); w.forward();
    expect(w.left).toBe(false);
    g.setInMatch(false);
    w.back(); // through both spare entries
    expect(w.left).toBe(true);
    expect(w.index).toBe(0);
  });

  it("Back, then Leave: no prompt, and one Back afterwards goes through the spare entry", () => {
    const { w, g, hints } = setup(true);
    g.setInMatch(true);
    w.back(); w.back();
    expect(w.unloadAsks()).toBe(true); // a reload or a close asks
    g.leave();
    expect(w.unloadAsks()).toBe(false);
    w.back();
    expect(w.left).toBe(true);
    expect(w.index).toBe(0);
    expect(hints.length).toBe(2);
  });

  it("Backs, then game over: one Back leaves, no prompt", () => {
    const { w, g } = setup(true);
    g.setInMatch(true);
    for (let i = 0; i < 5; i++) w.back();
    g.setInMatch(false);
    expect(w.unloadAsks()).toBe(false);
    w.back();
    expect(w.left).toBe(true);
    expect(w.index).toBe(0);
  });

  it("a rematch on the same page swallows again without another entry", () => {
    const { w, g } = setup(true);
    g.setInMatch(true); w.back(); g.setInMatch(false);
    const length = w.entries.length;
    g.setInMatch(true); w.back(); w.back();
    expect(w.left).toBe(false);
    expect(w.entries.length).toBe(length);
  });

  it("dispose: nothing is swallowed any more", () => {
    const { w, g, hints } = setup(true);
    g.setInMatch(true);
    w.back();
    g.dispose();
    w.back(); w.back();
    expect(w.left).toBe(true);
    expect(hints.length).toBe(1);
    expect(w.listeners).toBe(0);
  });

  it("watchers leave on the first Back, as everywhere", () => {
    const { w, g } = setup(true);
    g.setPlayView(new FakeView());
    w.back();
    expect(w.left).toBe(true);
  });
});
