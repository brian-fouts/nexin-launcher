// The game page's state between frames: what the overlay shows per phase, the kept room block, the launcher's URL.
// No lobby in the game (owner 2026-12-13): seats, bots and inviting happen in the launcher lobby before launch; the
// game only shows "Starting..." until every rostered player has connected (at most ~10 s), then plays.

export type Overlay = "connecting" | "starting" | "none" | "ended";

/** The overlay for a server phase (room.py: starting | playing | ended). "Starting..." is a loading state: no buttons,
 *  no roster changes, static DOM (no render-loop work, CTO P2). */
export function overlayFor(phase: string): Overlay {
  if (phase === "starting") return "starting";
  if (phase === "ended") return "ended";
  if (phase === "playing") return "none";
  return "connecting";
}

export const STARTING_TEXT = "Starting...";
export const STARTING_NOTE = "Waiting for everyone in the lineup to load the game.";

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
