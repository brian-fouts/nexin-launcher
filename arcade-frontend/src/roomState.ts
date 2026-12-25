// The game page's state between frames: what the overlay shows per phase, the kept room block, the launcher's URL.
// No lobby in the game (owner 2026-12-13): seats, bots and inviting happen in the launcher lobby before launch; the
// game only shows "Starting..." until every rostered player has connected (at most ~10 s), then plays.

export type Overlay = "connecting" | "starting" | "loading" | "none" | "ended";

/** The overlay for a server phase (room.py: starting | loading | playing | ended). "Loading..." covers the game while
 *  every page loads it, clock frozen (owner 2026-12-20: "no one starts until everyone has finished loading"). "Starting..." is a loading state: no buttons,
 *  no roster changes, static DOM (no render-loop work, CTO P2). */
export function overlayFor(phase: string): Overlay {
  if (phase === "starting") return "starting";
  if (phase === "loading") return "loading";
  if (phase === "ended") return "ended";
  if (phase === "playing") return "none";
  return "connecting";
}

/** The same, for a page whose game may still be fetching its files while the match runs (GameClient.loadNote). */
export const overlayNow = (phase: string, loadNote: string | null | undefined): Overlay =>
  phase === "playing" && typeof loadNote === "string" ? "loading" : overlayFor(phase);

export const STARTING_TEXT = "Starting...";
export const STARTING_NOTE = "Waiting for everyone in the lineup to connect.";
export const LOADING_TEXT = "Loading...";

/** Who the game still waits for while loading (room.py room_view: players[].loading), "" once nobody. */
export function loadingNote(room: { players?: { id?: string; name: string; loading?: boolean }[] } | null, done: boolean, mine = ""): string {
  const left = (room?.players ?? []).filter((p) => p.loading && !(mine && p.id === mine)) // `mine`: the reader, never named to themselves
    .map((p) => p.name);
  if (!left.length) return done ? "Everyone has loaded. Starting..." : "";
  return (done ? "You're ready. " : "") + "Waiting for " + left.join(", ") + " to finish loading.";
}

/** The room block of a state message: the room leaves it out while playing when it didn't change (room.py room_sent,
 *  Chonk Sticks tech C3), so the last one stands. */
export function keptRoom(m: { room?: any }, last: any): any {
  return m.room ?? last;
}

/** arcade.example.com -> matchmaker.example.com (the launcher). */
export function launcherUrl(host: string): string {
  const h = host.replace(/^arcade\./, "matchmaker.");
  return h === host && !host.startsWith("matchmaker.") ? "https://matchmaker.loki-console.com/" : `https://${h}/`;
}
