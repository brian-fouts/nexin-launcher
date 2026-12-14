// Shroom World's inventory and timers (plan docs/feedback-2026-12-13.md step 5; tech SW10, art A9). Feedback f32e2493:
// a shroom you walk over goes to a 6-slot inventory in the bottom HUD and you eat it when you choose (keys 1-6, +10).
// dc3167f4: each eaten shroom lasts 60 s; three active at once is a bad trip (death). 3fa457e3: no health bars (the
// trip bar under the heroes is gone). Owner 2026-12-13: every text here lives in the HUD (the tiles and the status box
// in .hud-bottom, the hint row, the top bar's message line), never over the play view, and nothing is drawn on the
// canvas for it.
import type { Tile } from "./commandBar";

/** Matches arcade-backend escape.py INV_SLOTS, BAD_TRIP, SHROOM_TIME. */
export const INV_SLOTS = 6, BAD_TRIP = 3, SHROOM_TIME = 60;
/** The eat keys (1-6: never WASD). */
export const EAT_KEYS = ["1", "2", "3", "4", "5", "6"];

export const WARN_TEXT = "a 3rd shroom is a bad trip";
export const EAT_TEXT = "press 1 to eat";
export const BRANCH_TEXT = "a side path: a shroom";
export const BAD_TRIP_WHY = "bad trip: 3 shrooms active";

/** The inventory slot a key eats (0-5), or null. */
export function eatSlot(key: string): number | null {
  const i = EAT_KEYS.indexOf(key);
  return i < 0 ? null : i;
}

/** How strongly the world sways for `active` shrooms (tripFrame's 0..5 scale): 0, 2, 4 (the old trip at 2 and 4). */
export const tripStrength = (active: number) => 2 * Math.max(0, Math.min(BAD_TRIP - 1, active | 0));

/** The bad-trip death line's start: the cause first and the name last, so on the top bar's narrowest message line
 *  (200 px at a 1280 px window) the whole cause always shows and only a long name is cut (verifier 2026-12-14: "alice
 *  had a bad trip: 3 shroo..." was cut off). */
export const BAD_TRIP_LINE = "Bad trip (3 shrooms): ";

/** The death line for the top bar's message line. */
export function deathText(who: string, why: string): string {
  if (why === BAD_TRIP_WHY || why === "bad trip") return `${BAD_TRIP_LINE}${who}`;
  return `${who} ${why.includes(" ") && !why.startsWith("a ") ? why : "was caught by " + why}`;
}

/** The active shrooms' timers for the status box's banner ("" when none): whole seconds, soonest first. */
export function timersText(act: readonly number[] | undefined): string {
  if (!act?.length) return "";
  return `Tripping: ${[...act].sort((a, b) => a - b).map((s) => `${Math.max(0, Math.round(s))}s`).join(" · ")}`;
}

/** Slot k's look: empty, or holding a shroom (warn: eating it now is a bad trip). */
export type SlotLook = "empty" | "held" | "warn";
export function slotLook(k: number, inv: number, active: number): SlotLook {
  if (k >= inv) return "empty";
  return active >= BAD_TRIP - 1 ? "warn" : "held";
}

/** The game's own shroom (shroomTheme.ts drawShroom: cream stem, rounded cap, three white spots) as a small inline
 *  SVG for the tiles (A9: no emoji, no stock icons). The cap colour comes from CSS (.shroom-cap), so the empty, held
 *  and warning looks are class swaps, never a new picture. */
export const SHROOM_SVG = '<svg class="shroom-ic" viewBox="-11 -11 22 21" width="40" height="38" aria-hidden="true">' +
  '<path class="shroom-stem" d="M-3 8Q-4 1-2.5-1L2.5-1Q4 1 3 8Z"/>' +
  '<path class="shroom-cap" d="M-9-2A9 7 0 0 1 9-2Z"/>' +
  '<circle class="shroom-spot" cx="-4.5" cy="-4" r="1.6"/><circle class="shroom-spot" cx="1" cy="-6.5" r="1.4"/>' +
  '<circle class="shroom-spot" cx="4.8" cy="-3.2" r="1.2"/></svg>';

/** The six inventory tiles (keys 1-6). Always six, so the bar never re-lays out (the HUD never resizes). */
export function shroomTiles(eat: (slot: number) => void): Tile[] {
  return EAT_KEYS.map((hot, k) => ({ key: `shroom${k}`, hot, label: "Shroom", icon: SHROOM_SVG,
    desc: `Eat it (${hot}): +10, the world sways for a minute. ${BAD_TRIP} active at once is a bad trip.`, onClick: () => eat(k) }));
}

/** What the tiles need from the bar (commandBar.ts tileEl). */
interface TileHost { tileEl?(key: string): { classList: { toggle(c: string, on?: boolean): unknown } } | undefined }

/** Writes the tiles' looks: a class swap per slot, only when that slot's look changes (SW10: DOM written only on a
 *  change of count). */
export class ShroomSlots {
  private looks: (SlotLook | null)[] = Array(INV_SLOTS).fill(null);
  /** DOM writes so far (tests). */
  writes = 0;
  constructor(private readonly bar: TileHost) {}

  update(inv: number, active: number) {
    for (let k = 0; k < INV_SLOTS; k++) {
      const look = slotLook(k, inv, active);
      if (look === this.looks[k]) continue;
      const el = this.bar.tileEl?.(`shroom${k}`);
      if (!el) continue;
      this.looks[k] = look;
      el.classList.toggle("shroom-empty", look === "empty");
      el.classList.toggle("shroom-warn", look === "warn");
      this.writes++;
    }
  }

  /** New tiles were laid out: their looks must be written again. */
  reset() { this.looks.fill(null); }
}

// ------------------------------------------------------------------------------------------------ L1 teaching
/** The tips Shroom World teaches on its first level, one at a time in the hint row, in this order (G5): a side path
 *  (step 6 wires `branch`), eating, the two-active warning, then a one-way checkpoint (step 10 wires `checkpoint`). */
export type TeachId = "branch" | "eat" | "warn" | "checkpoint";
export const TEACH_ORDER: readonly TeachId[] = ["branch", "eat", "warn", "checkpoint"];

/** Which tips' moments have come this frame. `branch`: near a branch junction (nearBranch); `checkpoint` is filled
 *  in by step 10 (null until then), the text to show ("Checkpoint 1/n: no way back"). */
export interface TeachMoments { branch?: boolean; inv: number; eaten: boolean; active: number; checkpoint?: string | null }

/** How close (tiles, Chebyshev) to a branch junction the "a side path: a shroom" tip's moment comes (step 6). */
export const BRANCH_NEAR = 4;

/** The branch tip's moment: a player at (x, y) (world units, tile size t) within BRANCH_NEAR tiles of a branch's
 *  junction tile (the level's `br`: [col, row] per branch, from arcade-backend shroomgen). */
export function nearBranch(br: readonly (readonly [number, number])[] | undefined, x: number, y: number, t: number): boolean {
  if (!br?.length) return false;
  const c = Math.floor(x / t), r = Math.floor(y / t);
  return br.some(([bc, br_]) => Math.max(Math.abs(bc - c), Math.abs(br_ - r)) <= BRANCH_NEAR);
}

/** The L1 teaching sequence (pure). `next` gives the tip due now, or null; a tip whose moment came after a later
 *  one's is skipped (the order never goes back). `shown` marks a tip done (it stayed its full time). */
export class ShroomTeach {
  private at = 0; // the first tip not done yet (index into TEACH_ORDER)

  next(m: TeachMoments): { id: TeachId; text: string } | null {
    for (let i = this.at; i < TEACH_ORDER.length; i++) {
      const id = TEACH_ORDER[i], text = this.due(id, m);
      if (text) return { id, text };
    }
    return null;
  }

  shown(id: TeachId) { this.at = Math.max(this.at, TEACH_ORDER.indexOf(id) + 1); }

  get done() { return this.at >= TEACH_ORDER.length; }

  private due(id: TeachId, m: TeachMoments): string | null {
    if (id === "branch") return m.branch ? BRANCH_TEXT : null;
    if (id === "eat") return m.inv > 0 && !m.eaten ? EAT_TEXT : null;
    if (id === "warn") return m.active >= BAD_TRIP - 1 ? WARN_TEXT : null;
    return m.checkpoint || null;
  }
}
