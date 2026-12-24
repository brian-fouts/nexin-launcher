// Chonk Sticks step 4 client follow-up (docs/feedback-2026-12-17.md D2, D3, D8): what the server's new step-4 events
// and snapshot fields become on screen. Pure: chonk.ts calls these, the tests check them.

/** D2 [GD6]: the server's one-time "hooktip" event (private: `to` = the hooked player) -> a teach line for the HUD log
 *  (never over the play view). null when it isn't mine or has no text. */
export function hookTipLine(e: { to?: string; text?: string }, myId: string | undefined): string | null {
  if (!e.text || (e.to != null && e.to !== myId)) return null;
  return e.text;
}

/** D3: a team-kill (kill event with `tk`): one feed line for everyone, no level-up, no gold. A Backhook deny
 *  (fb 2026-12-19 b step 13, `how` "deny") reads "<by> denied <v>", so the enemy sees why no kill came. */
export function teamKillLine(e: { tk?: number; by: string; v: string; how?: string }): string | null {
  if (!e.tk) return null;
  return e.how === "deny" ? `${e.by} denied ${e.v}` : `${e.by} team-killed ${e.v}`;
}

/** Feedback c895240d: a deny (a Backhook deny, or a teammate's hook on a chonk an enemy drags) says "Denied!" in the
 *  HUD's top message line for everyone (never over the play view); null for any other kill. */
export function denyMessage(e: { k?: string; tk?: number; how?: string; by?: string; v?: string }): string | null {
  return e.k === "kill" && e.tk && e.how === "deny" ? `Denied! ${e.by} denied ${e.v}` : null;
}

/** The "Denied!" message colour (the HUD message line). */
export const DENY_COLOR = "#ff8787";

/** Step 13: the denied player's death tip (the server's `tip`), for the HUD log; null for anyone else or any other kill. */
export function denyTipLine(e: { tk?: number; how?: string; vid?: string; tip?: string }, myId: string | undefined): string | null {
  return e.tk && e.how === "deny" && e.tip && myId != null && e.vid === myId ? e.tip : null;
}

export type Snack = { x: number; y: number; k: string };

/** The server's snack rows (D8): `snacks` (2+ on the river) or the single `snack` (the oldest), or none. */
export function snacksOf(s: any): Snack[] {
  if (!s) return NONE;
  if (Array.isArray(s.snacks)) return s.snacks;
  return s.snack ? [s.snack] : NONE;
}
const NONE: Snack[] = [];

/** How far (u) a snack may drift between two snapshots and still be the same one (the current is far slower). */
export const SNACK_MATCH = 80;
const OUT: Snack[] = [{ x: 0, y: 0, k: "" }, { x: 0, y: 0, k: "" }, { x: 0, y: 0, k: "" }, { x: 0, y: 0, k: "" }];
const drawn: Snack[] = [];

/** D8: every river snack of snapshot b (up to SNACK_MAX), drifting smoothly downstream: each one blended from the same
 *  snack in snapshot a (same kind, nearest within SNACK_MATCH) at t; a new one is drawn where b has it. Reused objects:
 *  nothing allocated per frame. */
export function riverSnacks(a: any, b: any, t: number): readonly Snack[] {
  const sb = snacksOf(b), sa = snacksOf(a);
  drawn.length = 0;
  for (let i = 0; i < sb.length && i < OUT.length; i++) {
    const q = sb[i], o = OUT[i];
    let best: Snack | null = null, bd = SNACK_MATCH;
    for (const p of sa) {
      if (p.k !== q.k) continue;
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d <= bd) { bd = d; best = p; }
    }
    o.k = q.k;
    o.x = best ? best.x + (q.x - best.x) * t : q.x;
    o.y = best ? best.y + (q.y - best.y) * t : q.y;
    drawn.push(o);
  }
  return drawn;
}
