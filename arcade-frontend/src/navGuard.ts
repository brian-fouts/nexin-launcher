/**
 * No gesture kicks (feedback ec8f6c14, docs/browser-gestures.md). A browser's own gestures can't be switched off, so a
 * game page blocks what a page can:
 * - overscroll off on the page (no back/forward swipe or pull-to-refresh from scrolling past an edge), and
 *   `touch-action: none` on the play view only (menus, text inputs and chat keep their gestures);
 * - the right button's default actions are off on the whole page while you play or watch (gestures.ts; text fields keep
 *   their menu, and the game still gets every event);
 * - while you play a match, leaving the page asks first (`beforeunload`), never on game over, Leave or a redirect;
 * - the first Back in a match is swallowed (one history entry pushed per match) and a hint goes to the HUD hint slot;
 *   the second Back leaves;
 * - in Opera, whose right-button drag is a Back that players make by accident, every Back in a match is swallowed: the
 *   entry is pushed again after each one (which also drops any Forward), and the hint names the way out. After the match,
 *   or once you leave, there is still only that one spare entry, and Back passes straight through it.
 * Listeners are added once per page (install) and removed on dispose; nothing runs per frame.
 *
 * This file is identical in arcade-frontend, game-frontend, holdem-frontend and tower-defense-frontend
 * (scripts/tests/test_shared_art.sh diffs the copies): edit one, copy it to the other three.
 */
import { guardRightButton, isOpera, type NavigatorLike } from "./gestures";

export const BACK_HINT = "Press Back again to leave";
/** Opera: Back never leaves a match; `exit` is what to click instead ("Launcher button"). Both hints stay under 29 characters:
 *  the arcade top bar's message slot is that narrow at 1280 px. */
export const operaBackHint = (exit: string) => `To leave: ${exit}`;

type Listener = (e: Event) => void;

/** The bits of `window` the guard uses (a test passes a fake). */
export interface GuardWindow {
  addEventListener(type: string, fn: Listener, options?: { capture: boolean }): void;
  removeEventListener(type: string, fn: Listener, options?: { capture: boolean }): void;
  readonly navigator?: NavigatorLike;
  history: { readonly state: unknown; pushState(data: unknown, unused: string, url?: string | null): void; back(): void };
  location: { readonly href: string };
  document: { documentElement: { style: { overscrollBehavior: string } }; body: { style: { overscrollBehavior: string } } | null };
}

/** The play view: the canvas / board / table element the match is played on. */
export interface PlayView {
  style: { touchAction: string; overscrollBehavior: string };
}

export interface NavGuard {
  /** You are playing a match (true) or not (watching, starting screen gone, game over: false). */
  setInMatch(on: boolean): void;
  /** The element the match is played on (null when it unmounts). */
  setPlayView(el: PlayView | null): void;
  /** A deliberate leave (Leave / Back to the launcher / a server redirect): no prompt from here on. */
  leave(): void;
  /** Remove every listener (page teardown). */
  dispose(): void;
  readonly inMatch: boolean;
}

const MARK = "nexinNavGuard";

/** How many of our entries lie under this one, itself included (0: not ours). */
function depthOf(state: unknown): number {
  const n = state && typeof state === "object" ? (state as Record<string, unknown>)[MARK] : 0;
  return typeof n === "number" ? n : 0;
}

/** Writes the hint into a HUD element as text (never HTML). */
export function hintInto(el: { textContent: string | null }): (text: string) => void {
  return (text) => { el.textContent = text; };
}

export function installNavGuard(opts: { hint: (text: string) => void; exit: string; win?: GuardWindow }): NavGuard {
  const win: GuardWindow = opts.win ?? (window as unknown as GuardWindow);
  const opera = isOpera(win.navigator);
  let inMatch = false;
  let leaving = false;
  let armed = false; // the pushed entry is there to swallow one Back in this match
  let depth = depthOf(win.history.state);
  let pushed = false; // this page pushed the entry it is on, so nothing lies Forward of it
  let view: PlayView | null = null;

  win.document.documentElement.style.overscrollBehavior = "none";
  if (win.document.body) win.document.body.style.overscrollBehavior = "none";

  const onBeforeUnload: Listener = (e) => {
    if (!inMatch || leaving) return;
    e.preventDefault();
    (e as unknown as { returnValue: string }).returnValue = ""; // legacy browsers want a string here
  };
  const push = () => {
    // a router's own state (key, idx) is kept on the copy
    const prev = win.history.state;
    depth = depthOf(prev) + 1;
    win.history.pushState({ ...(prev && typeof prev === "object" ? prev : {}), [MARK]: depth }, "", win.location.href);
    pushed = true;
  };
  const onPopState: Listener = () => {
    const was = depth;
    depth = depthOf(win.history.state);
    if (depth >= was) return; // not a Back off our entry (e.g. Forward)
    pushed = false;
    if (!inMatch || leaving) {
      win.history.back(); // the match is over: our spare entry shouldn't cost an extra Back
    } else if (opera) {
      push(); // every Back is swallowed, one entry at a time
      opts.hint(operaBackHint(opts.exit));
    } else if (armed) {
      armed = false; // swallowed once; the next Back leaves (no re-push)
      opts.hint(BACK_HINT);
    }
  };
  win.addEventListener("beforeunload", onBeforeUnload);
  win.addEventListener("popstate", onPopState);
  const freeRightButton = guardRightButton(win, () => inMatch || view !== null);

  return {
    get inMatch() { return inMatch; },
    setInMatch(on: boolean) {
      if (on === inMatch) return;
      inMatch = on;
      if (!on) { armed = false; return; }
      leaving = false;
      // at most one per match; in Opera also over one from before a reload: pages could lie Forward of that
      if (!depth || (opera && !pushed)) push();
      armed = true;
    },
    setPlayView(el: PlayView | null) {
      if (el === view) return;
      view = el;
      if (!el) return;
      el.style.touchAction = "none";
      el.style.overscrollBehavior = "none";
    },
    leave() {
      leaving = true;
      armed = false;
    },
    dispose() {
      view = null;
      freeRightButton();
      win.removeEventListener("beforeunload", onBeforeUnload);
      win.removeEventListener("popstate", onPopState);
    },
  };
}
