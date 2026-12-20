/**
 * No gesture kicks (feedback ec8f6c14, docs/feedback-2026-12-19-b.md step 2, CTO L1-L2). A browser's own gestures
 * can't be switched off, so a game page blocks what a page can:
 * - overscroll off on the page (no back/forward swipe or pull-to-refresh from scrolling past an edge), and
 *   `touch-action: none` on the play view only (menus, text inputs and chat keep their gestures);
 * - the right button does nothing on the play view (its mousedown and the context menu are default-prevented): Opera's
 *   mouse gestures start with a right-button drag;
 * - while you play a match, leaving the page asks first (`beforeunload`), never on game over, Leave or a redirect;
 * - the first Back in a match is swallowed (one history entry pushed per match) and a hint goes to the HUD hint slot;
 *   the second Back leaves. Never a loop of re-pushes.
 * Listeners are added once per page (install) and removed on dispose; nothing runs per frame.
 *
 * This file is identical in arcade-frontend, game-frontend, holdem-frontend and tower-defense-frontend
 * (scripts/tests/test_shared_art.sh diffs the copies): edit one, copy it to the other three.
 */

export const BACK_HINT = "Press Back again to leave the game.";

type Listener = (e: Event) => void;

/** The bits of `window` the guard uses (a test passes a fake). */
export interface GuardWindow {
  addEventListener(type: string, fn: Listener): void;
  removeEventListener(type: string, fn: Listener): void;
  history: { readonly state: unknown; pushState(data: unknown, unused: string, url?: string | null): void; back(): void };
  location: { readonly href: string };
  document: { documentElement: { style: { overscrollBehavior: string } }; body: { style: { overscrollBehavior: string } } | null };
}

/** The play view: the canvas / board / table element the match is played on. */
export interface PlayView {
  addEventListener(type: string, fn: Listener): void;
  removeEventListener(type: string, fn: Listener): void;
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

function ours(state: unknown): boolean {
  return !!state && typeof state === "object" && (state as Record<string, unknown>)[MARK] === true;
}

/** Writes the hint into a HUD element as text (never HTML). */
export function hintInto(el: { textContent: string | null }): (text: string) => void {
  return (text) => { el.textContent = text; };
}

export function installNavGuard(opts: { hint: (text: string) => void; win?: GuardWindow }): NavGuard {
  const win: GuardWindow = opts.win ?? (window as unknown as GuardWindow);
  let inMatch = false;
  let leaving = false;
  let armed = false; // the pushed entry is there to swallow one Back in this match
  let onOurEntry = ours(win.history.state);
  let view: PlayView | null = null;

  win.document.documentElement.style.overscrollBehavior = "none";
  if (win.document.body) win.document.body.style.overscrollBehavior = "none";

  const onBeforeUnload: Listener = (e) => {
    if (!inMatch || leaving) return;
    e.preventDefault();
    (e as unknown as { returnValue: string }).returnValue = ""; // legacy browsers want a string here
  };
  const onPopState: Listener = () => {
    const wasOurs = onOurEntry;
    onOurEntry = ours(win.history.state);
    if (!wasOurs || onOurEntry) return; // not a Back off our entry (e.g. Forward)
    if (inMatch && !leaving && armed) {
      armed = false; // swallowed once; the next Back leaves (no re-push)
      opts.hint(BACK_HINT);
    } else if (!inMatch || leaving) {
      win.history.back(); // the match is over: our spare entry shouldn't cost an extra Back
    }
  };
  const onRightButton: Listener = (e) => {
    if (e.type === "contextmenu" || (e as MouseEvent).button === 2) e.preventDefault();
  };
  win.addEventListener("beforeunload", onBeforeUnload);
  win.addEventListener("popstate", onPopState);

  const detachView = () => {
    if (!view) return;
    view.removeEventListener("mousedown", onRightButton);
    view.removeEventListener("contextmenu", onRightButton);
    view = null;
  };

  return {
    get inMatch() { return inMatch; },
    setInMatch(on: boolean) {
      if (on === inMatch) return;
      inMatch = on;
      if (!on) { armed = false; return; }
      leaving = false;
      if (!onOurEntry) {
        // at most one per match; a router's own state (key, idx) is kept on the copy
        const prev = win.history.state;
        win.history.pushState({ ...(prev && typeof prev === "object" ? prev : {}), [MARK]: true }, "", win.location.href);
        onOurEntry = true;
      }
      armed = true;
    },
    setPlayView(el: PlayView | null) {
      if (el === view) return;
      detachView();
      if (!el) return;
      view = el;
      el.style.touchAction = "none";
      el.style.overscrollBehavior = "none";
      el.addEventListener("mousedown", onRightButton);
      el.addEventListener("contextmenu", onRightButton);
    },
    leave() {
      leaving = true;
      armed = false;
    },
    dispose() {
      detachView();
      win.removeEventListener("beforeunload", onBeforeUnload);
      win.removeEventListener("popstate", onPopState);
    },
  };
}
