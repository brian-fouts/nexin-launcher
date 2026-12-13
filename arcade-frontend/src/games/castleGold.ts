// Kill gold feedback (owner 2026-12-11: "when you kill an enemy in castle fight, you should get gold. please create a
// feedback mechanism to show that's happening"). castle.py tags each paid `die` / `rubble` event with who was paid
// (`by`) and how much (`g`); this picks out the ones that paid *you*, for a floating "+g" over the kill.

export interface GoldEvent { k: string; x?: number; y?: number; by?: unknown; g?: unknown; gt?: unknown }
export interface GoldPop { x: number; y: number; text: string; big: boolean }

/** The floating gold labels for this tick's events that paid `me` (empty when watching: no `me`). A razed building
 *  (`rubble`) is a big pop. A castle-gun kill (balance fix round 1) pays the castle's team: `gt` is that team, `g`
 *  each player's share, so it pops for everyone on `myTeam`. */
export function goldPops(events: readonly GoldEvent[], me: unknown, myTeam?: unknown): GoldPop[] {
  if (me == null) return [];
  const out: GoldPop[] = [];
  for (const e of events) {
    const gun = e.k === "die" && e.by == null && e.gt != null && e.gt === myTeam;
    if ((e.k !== "die" && e.k !== "rubble") || (e.by !== me && !gun)) continue;
    const g = typeof e.g === "number" ? e.g : 0;
    if (g <= 0 || e.x == null || e.y == null) continue;
    out.push({ x: e.x, y: e.y, text: `+${g}`, big: e.k === "rubble" });
  }
  return out;
}
