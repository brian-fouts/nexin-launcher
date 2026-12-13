// Ping and stall meter for the game page (owner 2026-12-11: show ping/latency, and when the server goes quiet say so:
// never freeze and then snap a player somewhere new as if nothing happened).
// Ping: the client sends {type: "ping", t} every PING_EVERY ms; the server answers {type: "pong", t} at once (consumers.py).
// Stall: during play the server sends a view 10-30 times a second; no view for STALL_MS means trouble, LOST_MS a likely
// lost connection. Pure logic (no DOM) so it is unit-tested; main.ts paints what look() returns.

export const PING_EVERY = 1000;
export const STALL_MS = 500;
export const LOST_MS = 4000;
const EMA = 0.3; // weight of a new ping sample in the smoothed ping

export type NetLevel = "good" | "ok" | "bad" | "stalled" | "lost" | "unknown";

export interface NetLook {
  level: NetLevel;
  ping: number | null; // smoothed round trip, ms
  badge: string; // short text for the top bar
  banner: string | null; // text for the big banner over the game, null = none
}

export function pingLevel(ms: number): "good" | "ok" | "bad" {
  return ms < 80 ? "good" : ms < 160 ? "ok" : "bad";
}

export class NetMeter {
  ping: number | null = null;
  last: number | null = null; // newest raw sample
  private sent = new Map<number, number>(); // ping id -> performance.now() it went out
  private nextId = 1;
  lastState: number | null = null;
  /** The stall that the newest view ended, until takeRecovery reports it. */
  private recovered: number | null = null;

  /** A new ping to send; returns its id (the `t` field). */
  nextPing(now: number): number {
    const id = this.nextId++;
    this.sent.set(id, now);
    for (const [k, t] of this.sent) if (now - t > 30000) this.sent.delete(k); // never answered
    return id;
  }

  pong(id: unknown, now: number) {
    const t0 = typeof id === "number" ? this.sent.get(id) : undefined;
    if (t0 === undefined) return;
    this.sent.delete(id as number);
    const rtt = Math.max(0, now - t0);
    this.last = rtt;
    this.ping = this.ping === null ? rtt : this.ping + EMA * (rtt - this.ping);
  }

  /** A view arrived. Returns the length of the stall it ended (ms), or 0 when there was none. */
  state(now: number): number {
    let gap = 0;
    if (this.lastState !== null && now - this.lastState >= STALL_MS) gap = now - this.lastState;
    this.lastState = now;
    if (gap) this.recovered = gap;
    return gap;
  }

  /** The stall that just ended (ms), once; null when none. */
  takeRecovery(): number | null {
    const r = this.recovered;
    this.recovered = null;
    return r;
  }

  /** What to show. `playing`: the game phase, the only time views must keep coming. */
  look(now: number, playing: boolean): NetLook {
    const quiet = playing && this.lastState !== null ? now - this.lastState : 0;
    const ms = this.ping === null ? null : Math.round(this.ping);
    if (quiet >= LOST_MS) {
      return { level: "lost", ping: ms, badge: "no signal",
        banner: `Connection lost? No updates from the server for ${(quiet / 1000).toFixed(0)} s` };
    }
    if (quiet >= STALL_MS) {
      return { level: "stalled", ping: ms, badge: "lagging",
        banner: `Lag: no updates from the server for ${(quiet / 1000).toFixed(1)} s` };
    }
    if (ms === null) return { level: "unknown", ping: null, badge: "ping …", banner: null };
    return { level: pingLevel(ms), ping: ms, badge: `${ms} ms`, banner: null };
  }
}

/** A game client that may take arcade notices in its own HUD message line (types.ts GameClient.notice). */
type NoticeTaker = { notice?(text: string, opts?: { color?: string; key?: string }): boolean };
/** The lag and recovery notices share one keyed line: the counting-up banner never floods a message line. */
export const LAG_KEY = "lag";
const LAG_COLOR = "#ffd43b";

/** After a stall: tells the player everyone jumped. A game with no popups (Skimmer Skirmish) takes it in its own HUD
 *  message line (`notice` returns true); every other game gets the arcade toast. */
export function recoveryNotice(gap: number | null, client: NoticeTaker | null | undefined,
  toast: (text: string, color: string) => void) {
  if (gap === null) return;
  const text = `Back after ${(gap / 1000).toFixed(1)} s of lag: everyone jumped to where they are now`;
  if (!client?.notice?.(text, { color: LAG_COLOR, key: LAG_KEY })) toast(text, LAG_COLOR);
}

/** The lag banner ("Lag: no updates from the server for N s"). A game with no popups (Skimmer Skirmish, Bounty Hunters: `notice`)
 *  gets the text in its HUD message line and the banner element is taken off the stage; every other game shows the
 *  banner (put back on the stage by `attach` if a no-popup game took it off). */
export function lagBanner(banner: string | null | undefined, client: NoticeTaker | null | undefined,
  el: { textContent: string | null; parentNode: unknown; remove(): void; classList: { toggle(c: string, on?: boolean): unknown } },
  attach: () => void) {
  if (client?.notice) {
    if (el.parentNode) el.remove();
    client.notice(banner ?? "", { color: LAG_COLOR, key: LAG_KEY }); // empty: the lag line goes (keyed message lines)
    return;
  }
  if (!el.parentNode) attach();
  el.textContent = banner ?? "";
  el.classList.toggle("hidden", !banner);
}
