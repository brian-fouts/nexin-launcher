// Rejoin your Checkers game after a reload or a refused ticket (docs/matchmaker-spec.md §15 step 7, docs/tech/rejoin.md
// R3, R5, P5; same pattern as arcade-frontend/src/rejoin.ts). The page drops `ticket` from its URL as soon as the server
// accepts it (the first state: Checkers has no hello), keeps `session_id`, and a load without a ticket (or a refused one)
// hops once to the launcher's /rejoin/<session_id>, which mints a fresh ticket for the same colour. At most one hop per
// 30 s per session per tab; after that, and for an ended game, a notice in the status line above the board (never over
// it) with a launcher link. Checkers always has a fixed roster.

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const HOP_GUARD_MS = 30_000;
export const ENDED_TEXT = "This game has ended.";
export const HOP_FAILED_TEXT = "Couldn't get you back into your game.";
export const LOST_TEXT = "Connection lost.";
export const LAUNCHER_LINK = "Open the launcher";

/** The page URL without `ticket` (null when it has none); every other parameter and the path stay. */
export function stripTicket(href: string): string | null {
  const u = new URL(href);
  if (!u.searchParams.has("ticket")) return null;
  u.searchParams.delete("ticket");
  return u.pathname + (u.search === "?" ? "" : u.search) + u.hash;
}

/** history.replaceState to the URL without its ticket: call first thing on the first state (the server's hello). */
export function dropTicket(loc: { href: string } = location,
  hist: Pick<History, "replaceState" | "state"> = history): boolean {
  const to = stripTicket(loc.href);
  if (to === null) return false;
  hist.replaceState(hist.state, "", to); // react-router's own state (key, idx) stays
  return true;
}

/** The launcher's rejoin page for this session: from the compile-time launcher origin, never from a query parameter;
 *  null for anything but a canonical UUID. */
export function hopUrl(launcher: string, sessionId: string): string | null {
  if (!UUID_RE.test(sessionId)) return null;
  return new URL(`/rejoin/${sessionId}`, launcher).toString();
}

type Store = Pick<Storage, "getItem" | "setItem">;
const key = (sessionId: string) => `rejoin:${sessionId}`;

export function hopAllowed(store: Store, sessionId: string, now: number): boolean {
  const last = Number(store.getItem(key(sessionId)));
  return !(Number.isFinite(last) && last > 0 && now - last < HOP_GUARD_MS);
}

/** A server refusal that means the game is over (SDK "This session is over.", consumer "This game is gone."). */
export function isEnded(message: string): boolean {
  return /session is over|game is gone|has ended/i.test(message || "");
}

export type Next = { kind: "hop"; url: string } | { kind: "notice"; text: string } | { kind: "none" };

/** What to do when this page can't use a ticket: loaded with `session_id` and no ticket (`refusal` = ""), or the
 *  server refused the ticket (`refusal` = its message). Records the hop it allows. */
export function afterNoTicket(sessionId: string, refusal: string, launcher: string, store: Store, now: number): Next {
  if (refusal && isEnded(refusal)) return { kind: "notice", text: ENDED_TEXT };
  const url = hopUrl(launcher, sessionId);
  if (!url) return refusal ? { kind: "notice", text: refusal } : { kind: "none" };
  if (!hopAllowed(store, sessionId, now)) return { kind: "notice", text: HOP_FAILED_TEXT };
  store.setItem(key(sessionId), String(now));
  return { kind: "hop", url };
}

/** Page navigation, one place (tests replace it: jsdom can't navigate). */
export const nav = { replace: (url: string) => { window.location.replace(url); } };

/** Why a load didn't hop (main.tsx sets it before the first render; the page shows it in its status line). */
export const boot = { notice: "" };

/** At load (main.tsx, before the first render): a URL with `session_id` and no ticket (a reload after hello) hops once
 *  to the launcher's /rejoin/<id>; anything else renders the page. */
export function bootRejoin(search: string, launcher: string, store: Store, now: number): Next {
  const q = new URLSearchParams(search);
  const sessionId = q.get("session_id");
  if (q.get("ticket") || !sessionId) return { kind: "none" };
  return afterNoTicket(sessionId, "", launcher, store, now);
}
