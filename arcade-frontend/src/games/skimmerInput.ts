// Skimmer Skirmish's held input (feedback bb7292bd: "change in direction is not honored, just stuck going the same
// direction"). Browsers lose releases: macOS sends no keyup for a key let go while Cmd is down, a modifier changes
// `key` between press and release, and Opera's mouse gestures (which a page can't turn off) swallow the right button.

/** The special's second trigger: Opera's gestures take the right button, so it must never be the only way to fire. */
export const SPECIAL_KEY = "e";
const MOVE = /^(?:[wasd]|arrow(?:up|down|left|right))$/;
export const isMove = (k: string) => MOVE.test(k);

export interface KeyLike { key: string; code?: string; altKey?: boolean }
/** The key's name as the game knows it. Alt/Option turns letters into symbols ("∑" for W): then the physical key. */
export function keyName(e: KeyLike): string {
  const m = e.altKey && /^Key([A-Z])$/.exec(e.code ?? "");
  return (m ? m[1] : e.key).toLowerCase();
}

/** Held keys, released by the physical key that pressed them, whatever `key` says by then. */
export class HeldKeys {
  readonly keys = new Set<string>();
  private byCode = new Map<string, string>();
  /** True when the key wasn't held yet. */
  press(e: KeyLike): boolean {
    const k = keyName(e), had = this.keys.has(k);
    if (e.code) this.byCode.set(e.code, k);
    this.keys.add(k);
    return !had;
  }
  /** True when something held was let go. Letting go of Cmd drops every key: their own keyups may never have come
   *  (one still held comes back with its key repeat). */
  release(e: KeyLike): boolean {
    if (e.key === "Meta") return this.clear();
    const k = (e.code && this.byCode.get(e.code)) || keyName(e);
    if (e.code) this.byCode.delete(e.code);
    return this.keys.delete(k);
  }
  clear(): boolean {
    const had = this.keys.size > 0;
    this.keys.clear(); this.byCode.clear();
    return had;
  }
}

export interface PointerLike { type: string; button: number; buttons: number }
/** The two fire buttons, read from `buttons` on every pointer event: a second button pressed or let go while another
 *  is held comes as a pointermove, and a swallowed release shows on the next move. Only a press on the canvas fires. */
export class FireButtons {
  down = false; right = false;
  /** Presses of the special so far, right button and E alike (owner 8872185d: each one is a shot, however fast). Only
   *  grows: packets carry the count, so presses between two packets are not lost and a repeated packet adds none. */
  presses = 0;
  /** True when either changed. */
  sync(e: PointerLike, onCanvas: boolean): boolean {
    const l = this.down, r = this.right;
    const held = e.type === "pointercancel" ? 0 : e.buttons;
    if (onCanvas && e.button === 0 && held & 1) this.down = true;
    if (onCanvas && e.button === 2 && held & 2) { if (!this.right) this.presses++; this.right = true; }
    if (!(held & 1)) this.down = false;
    if (!(held & 2)) this.right = false;
    return l !== this.down || r !== this.right;
  }
  clear() { this.down = this.right = false; }
}

/** Packets a second and burst, under the server's 30 / 60 (ratelimit.py, which drops what is over: a dropped turn is
 *  a turn that never happened). A change goes at once while there is budget, else as soon as there is. */
export const SEND_RATE = 26, SEND_BURST = 15;
export class SendBudget {
  private tokens = SEND_BURST;
  private last = 0;
  private fill(now: number) {
    this.tokens = Math.min(SEND_BURST, this.tokens + (Math.max(0, now - this.last) / 1000) * SEND_RATE);
    this.last = now;
  }
  /** Counts a packet that is going out now. */
  spend(now: number) { this.fill(now); this.tokens -= 1; }
  /** ms until a packet may go (0 = now). */
  wait(now: number): number {
    this.fill(now);
    return this.tokens >= 1 ? 0 : Math.ceil(((1 - this.tokens) * 1000) / SEND_RATE);
  }
}
