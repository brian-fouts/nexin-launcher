/** Flintlock input pacing (CTO ruling 2026-12-13). The arcade backend takes 30 messages a second per connection (burst
 *  60, arcade-backend/arcade/ratelimit.py) and drops what goes over, so the client used to lose inputs at ~21-29/s.
 *
 *  - The input state (move keys, aim, fire, right-click walk target) is sent when it changes, through a token bucket
 *    of RATE a second with a burst of BURST (≤ RATE + BURST in any second), plus a KEEPALIVE so the server's
 *    stale-input stop (INPUT_STALE 0.35 s) never trips while you hold still.
 *  - One-off actions (jump, use, buy, gun swap, stop) ride on the next state message, one per message, in order;
 *    none is ever dropped or merged.
 *  - A fire click or a right click let go before the next message is latched: the next message carries fire 1 / the walk target.
 *  The ping (fpsMeter, 1/s) is separate: RATE + BURST + ping 1 = 20 in any second at most. */
export const RATE = 15; // input messages a second, sustained
export const BURST = 4; // a click right after a quiet spell goes out at once
export const KEEPALIVE = 100; // ms: 10/s idle (+ the 1/s ping = 11/s), well inside INPUT_STALE 0.35 s

export type InputState = { mx: number; my: number; ax: number; ay: number; fire: 0 | 1; go?: [number, number] };
export type Action = Record<string, unknown> & { act: string };

export class InputPacer {
  private lastSent = -Infinity;
  private tokens = BURST;
  private filled = -Infinity;
  private lastKey = "";
  private actions: Action[] = [];
  private fireLatch = false;
  private goLatch: [number, number] | null = null;

  constructor(private readonly read: () => InputState, private readonly out: (msg: Record<string, unknown>) => void) {}

  /** A one-off action: sent with the next state message (at once if the gap allows). */
  action(a: Action, now: number) { this.actions.push(a); this.tick(now); }

  /** Left button went down: even if it is let go before the next message, that message fires. */
  firePressed(now: number) { this.fireLatch = true; this.tick(now); }

  /** A right-click walk target: a click let go before the next message still reaches the server with the next message. */
  walk(go: [number, number], now: number) { this.goLatch = go; this.tick(now); }

  /** Call often (input events and a timer of ≤ 1000 / RATE ms): sends if something changed, an action waits, or the
   *  keepalive is due, and the bucket has a token. */
  tick(now: number) {
    this.tokens = this.filled === -Infinity ? BURST : Math.min(BURST, this.tokens + ((now - this.filled) * RATE) / 1000);
    this.filled = now;
    if (this.tokens < 1) return;
    const gap = now - this.lastSent;
    const s = this.read();
    if (this.fireLatch) s.fire = 1;
    if (this.goLatch && !s.go) s.go = this.goLatch;
    const key = JSON.stringify(s);
    if (key === this.lastKey && !this.actions.length && gap < KEEPALIVE) return;
    const msg: Record<string, unknown> = { ...s, ...(this.actions.shift() ?? {}) };
    this.lastSent = now;
    this.tokens -= 1;
    this.lastKey = key;
    this.fireLatch = false;
    this.goLatch = null;
    this.out(msg);
  }

  get pending() { return this.actions.length; }
}
