// Bling My Grunt's HUD content (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud"):
// the clock goes in the goal plaque, the instruction line in the hint row, the selected grunts' card as an icon grid in
// the board slot, "Your Garage fell" in the status title. The canvas keeps only world labels and the minimap.
import type { UnitCell } from "./hudLogic";

/** m:ss left, never below 0:00. */
export function blingClock(left: number): string {
  const s = Math.max(0, Math.floor(left));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The hint row's standing instruction for what you are doing now. */
export function blingHint(camera: string, placing: string | null, selected: number): string {
  const cam = camera === "follow" ? "camera follows (C: manual)" : "arrows pan · C: follow";
  const doing = placing === "rally" ? "click where new grunts should rally"
    : placing === "move" ? `click where the ${selected} selected should go (shift adds stops, Esc cancels)`
    : placing ? "placing: click (R turns, Esc cancels)"
    : selected ? `${selected} selected: right-click sends them (or M, then click; shift queues) · S stop · G back to rally · Esc deselect · click a grunt below to pick it`
    : "drag/click to select grunts (F all) · click ground: rally";
  return `${doing} · ${cam} · wheel zoom · Space home`;
}

/** Selected units (rows [id, owner, x, y, hp, fight, ownOrders]) as the board slot's icon cells. */
export function blingUnitCells(sel: readonly any[]): UnitCell[] {
  return sel.map((u) => ({ id: u[0], icon: u[5] ? "⚔️" : "🪓", hp: u[4], gold: !!u[6] }));
}
