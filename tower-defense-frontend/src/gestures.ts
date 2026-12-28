/**
 * Browser gestures (feedback ec8f6c14; docs/browser-gestures.md). A page can't switch a browser's own gestures off.
 * It can only take the default action away from the right button, everywhere on the page, and know when it runs in
 * Opera, whose mouse gestures (hold the right button and drag; right + left click) go back, reload or close the tab.
 *
 * This file is identical in every frontend (scripts/tests/test_shared_art.sh diffs the copies): edit
 * arcade-frontend's, copy it to the others.
 */

/** The bits of `navigator` the check reads. */
export interface NavigatorLike {
  readonly userAgent?: string;
  readonly userAgentData?: { readonly brands?: readonly { readonly brand: string }[] };
}

/** Opera, Opera GX included: its brand, or "OPR/" in the user agent (http pages and older versions have no brands). */
export function isOpera(nav: NavigatorLike | undefined): boolean {
  return !!nav && (!!nav.userAgentData?.brands?.some((b) => /^Opera\b/.test(b.brand)) || /\bOPR\//.test(nav.userAgent ?? ""));
}

const NOT_TEXT = ["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"];
const TEXT_FIELD = `input${NOT_TEXT.map((t) => `:not([type="${t}"])`).join("")}, textarea, [contenteditable]:not([contenteditable="false"])`;

/** Text fields keep their own right-click menu (paste). */
export function isTextField(t: EventTarget | null): boolean {
  const el = t as Element | null;
  return !!el && typeof el.closest === "function" && !!el.closest(TEXT_FIELD);
}

/**
 * What the right button sends. `pointerdown` is left out on purpose: preventing it also stops every mousedown and mouseup
 * until all buttons are up, so a left click during a right press would be lost in the games that listen to those
 * (Checkers, Tower Defense), and a menu that closes on a mousedown outside it would stay open.
 */
export const RIGHT_BUTTON_EVENTS = ["mousedown", "pointerup", "mouseup", "auxclick", "contextmenu"] as const;

/** Takes the default action from a right-button event, and from any button's while the right one is held (Opera's
 *  right + left click). The event still reaches every listener. */
export function blockRightButton(e: Event): void {
  const m = e as MouseEvent;
  const right = e.type === "contextmenu" || m.button === 2 || ((m.buttons ?? 0) & 2) !== 0;
  if (right && !isTextField(e.target)) e.preventDefault();
}

type Listener = (e: Event) => void;
export interface EventSource {
  addEventListener(type: string, fn: Listener, options?: { capture: boolean }): void;
  removeEventListener(type: string, fn: Listener, options?: { capture: boolean }): void;
}

/** Blocks the right button's defaults on the whole page (window, capture phase) while `on()` says so. Returns the
 *  function that removes it. */
export function guardRightButton(win: EventSource, on: () => boolean = () => true): () => void {
  const fn: Listener = (e) => { if (on()) blockRightButton(e); };
  const capture = { capture: true };
  for (const t of RIGHT_BUTTON_EVENTS) win.addEventListener(t, fn, capture);
  return () => { for (const t of RIGHT_BUTTON_EVENTS) win.removeEventListener(t, fn, capture); };
}
