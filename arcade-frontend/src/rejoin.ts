// Rejoin a fixed-roster game after a reload or a refused ticket (docs/matchmaker-spec.md §15 step 5, docs/tech/rejoin.md
// R3, R5, P5). The page drops `ticket` from its URL as soon as the server says hello (a ticket never sits in history or
// leaves in a Referer), keeps `session_id`, and a load without a ticket (or a refused one) hops once to the launcher's
// /rejoin/<session_id>, which mints a fresh ticket for the same seat. At most one hop per 30 s per session per tab;
// after that, and for an ended game, a notice in the HUD status slot (never over the play area) with a link: to that
// /rejoin page where the way back is still open, else to the launcher. Only a click follows it.
import type { Store } from "./storage";

/** The arcade games with a fixed roster (catalog.py roster_locked): a leaver keeps the seat and can rejoin it. The same list as
 *  there: scripts/tests/test_rejoin_games.sh fails when they differ.
 *  Left out on purpose: Bounty Hunters, Ice Shenanigans, Polar Pickup and Shroom World. Anyone may drop in there (owner Q1), so the
 *  matchmaker gives no way straight back in: a leaver presses Join in the launcher. */
export const ROSTER_LOCKED = new Set(["castle-squabble", "chonk-sticks", "capture-the-flag", "skimmer-skirmish", "bling-my-grunt", "of-fire-and-fang", "een"]);
/** Games a page without a ticket goes back into through the launcher's /rejoin: those, and Nexin Nebula, Nexin Tanks and
 *  Nexin Siege, whose roster is open: a leaver's seat frees in seconds, and the matchmaker gives them a new ticket while a seat is free. */
export const REJOINS = new Set([...ROSTER_LOCKED, "nexin-nebula", "nexin-tanks", "nexin-siege"]);
export const CLICK_HASH = "#click";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const HOP_GUARD_MS = 30_000;
export const ENDED_TEXT = "This game has ended.";
export const HOP_FAILED_TEXT = "Couldn't get you back into your game.";
export const REPLACED_TEXT = "You opened this game in another tab. It goes on there.";
export const LOST_TEXT = "Connection lost.";
export const LAUNCHER_LINK = "Open the launcher";
export const BACK_LINK = "Go back to your game";

/** The page URL without `ticket` (null when it has none); every other parameter and the path stay. */
export function stripTicket(href: string): string | null {
  const u = new URL(href);
  if (!u.searchParams.has("ticket")) return null;
  u.searchParams.delete("ticket");
  return u.pathname + (u.search === "?" ? "" : u.search) + u.hash;
}

/** history.replaceState to the URL without its ticket: call first thing on hello. */
export function dropTicket(loc: { href: string } = location, hist: Pick<History, "replaceState"> = history): boolean {
  const to = stripTicket(loc.href);
  if (to === null) return false;
  hist.replaceState(null, "", to);
  return true;
}

/** The launcher's rejoin page for this session: from the compile-time launcher origin, never from a query parameter;
 *  null for anything but a canonical UUID. */
export function hopUrl(launcher: string, sessionId: string): string | null {
  if (!UUID_RE.test(sessionId)) return null;
  return new URL(`/rejoin/${sessionId}`, launcher).toString();
}

/** The same page for a link a person clicks: the mark tells the launcher (matchmaker-frontend/src/v2/rejoin.ts, CLICK_HASH) that they
 *  asked for it, so its limit on automatic hops doesn't hold them back. Never for a move the page makes by itself. */
export function backUrl(launcher: string, slug: string, sessionId: string): string | undefined {
  const url = REJOINS.has(slug) ? hopUrl(launcher, sessionId) : null;
  return url ? url + CLICK_HASH : undefined;
}

/** Leaving the page by any way closes its line at once: Chrome keeps the socket of a page it may show again (the back
 *  button) open, and the server would wait for its timeout. A page shown again like that is dead, so it loads anew, which
 *  goes back in like a reload. */
export function freeSeatOnLeave(win: Pick<Window, "addEventListener">, close: () => void, reload: () => void) {
  win.addEventListener("pagehide", close);
  win.addEventListener("pageshow", (e) => { if (e.persisted) reload(); });
}

const key = (sessionId: string) => `rejoin:${sessionId}`;

export function hopAllowed(store: Store, sessionId: string, now: number): boolean {
  const last = Number(store.getItem(key(sessionId)));
  return !(Number.isFinite(last) && last > 0 && now - last < HOP_GUARD_MS);
}

export function recordHop(store: Store, sessionId: string, now: number): void {
  store.setItem(key(sessionId), String(now));
}

/** A server refusal that means the game is over (SDK "This session is over.", consumer "This game is gone."). */
export function isEnded(message: string): boolean {
  return /session is over|game is gone|has ended/i.test(message || "");
}

export type Next = { kind: "hop"; url: string } | { kind: "notice"; text: string; back?: string } | { kind: "none" };

/** What to do when this page can't use a ticket: loaded with `session_id` and no ticket (`refusal` = ""), or the
 *  server refused the ticket (`refusal` = its message). Records the hop it allows. */
export function afterNoTicket(slug: string, sessionId: string, refusal: string, launcher: string, store: Store,
  now: number): Next {
  if (refusal && isEnded(refusal)) return { kind: "notice", text: ENDED_TEXT };
  const url = REJOINS.has(slug) ? hopUrl(launcher, sessionId) : null;
  if (!url) return refusal ? { kind: "notice", text: refusal } : { kind: "none" };
  const stay: Next = { kind: "notice", text: HOP_FAILED_TEXT, back: backUrl(launcher, slug, sessionId) }; // `back`: for a click only
  if (!hopAllowed(store, sessionId, now)) return stay;
  recordHop(store, sessionId, now);
  if (hopAllowed(store, sessionId, now)) return stay; // storage blocked: nothing would end a loop of hops
  return { kind: "hop", url };
}

/** The notice in the top bar's status slot (the HUD), with a link: to `back` (your match's rejoin page) if there is one, else to
 *  the launcher. Text only (no HTML). */
export function statusNotice(status: HTMLElement, text: string, launcher: string, back?: string, doc: Pick<Document, "createElement"> = document) {
  const msg = doc.createElement("span");
  msg.textContent = text + " ";
  const a = doc.createElement("a");
  a.setAttribute("href", back ?? launcher);
  a.textContent = back ? BACK_LINK : LAUNCHER_LINK;
  status.replaceChildren(msg, a);
}
