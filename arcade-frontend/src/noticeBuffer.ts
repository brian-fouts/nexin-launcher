// Notices sent before the game's client exists (a server error during "Starting...") wait here, at most a few, and go
// to the game's HUD message line (GameClient.notice) once it is up. No overlay to fall back to (owner 2026-12-13:
// nothing over the play area).
import type { NoticeOpts } from "./games/types";

type NoticeTaker = { notice?(text: string, opts?: NoticeOpts): boolean } | null | undefined;

/** Most notices held before the game is up (the HUD queue keeps at most 8 waiting too). */
export const NOTICE_HOLD = 8;

export class NoticeBuffer {
  private held: [string, NoticeOpts | undefined][] = [];

  /** Sends to the client's HUD line, or holds it until flush() when there is no client yet. */
  post(client: NoticeTaker, text: string, opts?: NoticeOpts) {
    if (client?.notice) { client.notice(text, opts); return; }
    this.held.push([text, opts]);
    if (this.held.length > NOTICE_HOLD) this.held.shift();
  }

  /** The client is up: its HUD line gets what was held. */
  flush(client: NoticeTaker) {
    if (!client?.notice) return;
    for (const [t, o] of this.held.splice(0)) client.notice(t, o);
  }

  get size() { return this.held.length; }
}
