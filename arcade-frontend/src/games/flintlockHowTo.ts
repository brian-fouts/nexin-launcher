// Capture the Flag's first instructions (owner feedback 3e65ed4f "opening instructions vanish too fast"; plan
// flintlock-flags.md 2026-12-28 step 3 f): one line at a time in the HUD's hint row, never over the play view. A line
// stays at least MIN_S and until you have done what it says, at most MAX_S; the clock stops while you are dead. Shown in
// your first MATCHES matches on this computer. DOM-free; flintlock.ts puts `line` in the row.
import type { Store } from "../storage";

export type HowToStep = "fire" | "move" | "jump" | "flag" | "supplies" | "armory";
export const HOWTO: readonly { key: HowToStep; text: string }[] = [
  { key: "fire", text: "Hold the left mouse button to fire at the cursor" },
  { key: "move", text: "Move with W A S D, or hold the right mouse button" },
  { key: "jump", text: "Space jumps: off a ledge or across a gap" },
  { key: "flag", text: "Steal the enemy flag and bring it to yours. Your own flag must be home to score" },
  { key: "supplies", text: "At your base or while you wait to respawn: B opens Supplies, gadgets for coins" },
  { key: "armory", text: "At your base or while you wait to respawn: C opens the Armory, pick another gun for free" },
];
export const MIN_S = 8, MAX_S = 30, MATCHES = 3;
export const HOWTO_KEY = "flintlock.howto.v1"; // how many matches showed it

export class HowTo {
  private at: number;
  private shown = 0; // s the current line has been up (not while dead)
  private last: number | null = null;
  private done = new Set<HowToStep>();
  private counted = false;
  private readonly seen: number;

  constructor(private readonly store: Store) {
    const n = Number(store.getItem(HOWTO_KEY));
    this.seen = Number.isInteger(n) && n > 0 ? n : 0;
    this.at = this.seen >= MATCHES ? HOWTO.length : 0;
  }

  /** The line to show, or null once the walk-through is over (or was seen in enough matches). */
  get line(): string | null { return HOWTO[this.at]?.text ?? null; }

  /** You did it (also before its line came up: that line then stays only MIN_S). */
  did(step: HowToStep) { this.done.add(step); }

  /** Once per view: `now` in ms, `paused` while you are dead or the arena still loads. */
  tick(now: number, paused: boolean) {
    const dt = this.last === null ? 0 : Math.min(1, Math.max(0, (now - this.last) / 1000)); // a stalled tab eats no line
    this.last = now;
    const s = HOWTO[this.at];
    if (!s || paused) return;
    if (!this.counted) { this.counted = true; this.store.setItem(HOWTO_KEY, String(this.seen + 1)); }
    this.shown += dt;
    if (this.shown >= MAX_S || (this.shown >= MIN_S && this.done.has(s.key))) { this.at++; this.shown = 0; }
  }
}
