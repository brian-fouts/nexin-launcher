// Chonk Sticks' HUD content (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud"):
// the score header goes in the goal plaque, the two team lists on the bottom panel's board, your respawn countdown and
// the "U: shop" cue in the status box (visible with the shop open), the Hook's cooldown as a command tile. The canvas
// draws only the world and its world-anchored labels.
import type { ScoreRow, Selection } from "./hudLogic";

interface BoardRow { id: string; n: string; tm: number; k: number; d: number; lv?: number; b?: number }

/** The board: Left bank first, then Right bank, each row in its team colour with "k/d ★lv". */
export function chonkBoard(board: BoardRow[], meId: string | undefined, team: string[]): ScoreRow[] {
  return board.slice().sort((a, b) => a.tm - b.tm).map((r) => ({
    name: r.n, color: team[r.tm] ?? "", me: r.id === meId,
    score: `${r.k}/${r.d}${r.lv ? ` ★${r.lv}` : ""}`,
  }));
}

/** e35ee13e step 3: the countdown starts when the hook is home (server: me.cd holds while my hook is out). The sweep's
 *  full mark is the countdown seen first after the return, so each cooldown sweeps from full to empty. */
export function chonkHookMax(prev: number, cd: number, out: boolean): number {
  if (out || cd <= 0) return 0;
  return Math.max(prev, cd);
}

/** The Hook tile: ready, or a cooldown sweep (left / the longest seen) with the seconds as its cost line. */
export function chonkHook(me: { alive: boolean; cd: number }, max: number, out = false) {
  if (!me.alive) return { ready: false, cool: 1, cost: "", disabled: true };
  // hook length curve brief: a long hook is out up to 19 s; it can't be thrown again until it is home
  if (out) return { ready: false, cool: 1, cost: "out", disabled: false };
  if (me.cd <= 0) return { ready: true, cool: 0, cost: "", disabled: false };
  return { ready: false, cool: Math.min(1, me.cd / Math.max(max, me.cd)), cost: `${me.cd.toFixed(1)}s`, disabled: false };
}

/** The status box: you (or Watching); while down the respawn countdown and, in reach of the shop, the "U: shop" cue. */
export function chonkStatus(row: { n: string; tm: number; k: number; d: number } | undefined,
  me: { alive: boolean; respawn: number; cd: number } | null | undefined, near: boolean, hasShop: boolean, shield: number,
  cue: string, hint: string): Selection {
  if (!row || !me) return { title: "Watching", watching: true };
  const rows: [string, string][] = [["Bank", row.tm === 0 ? "Left" : "Right"], ["Kills / deaths", `${row.k}/${row.d}`],
    ["Shop", !near ? "walk to your stall" : me.alive ? "U or click the stall" : "U: shop while you're down"]];
  if (shield > 0) rows.push(["Shield", `${Math.ceil(shield)}s: moving or hooking ends it`]);
  if (me.alive) return { title: row.n, rows, hint };
  return { title: `${row.n} (down)`, respawn: `${me.respawn.toFixed(1)} s`, banner: hasShop && near ? cue : undefined, rows, hint };
}

/** The SAVED colour (the map's SAVED text and the HUD message line). */
export const SAVE_COLOR = "#69db7c";
/** Step 3d/3e: a Wall cut an enemy's chain and dropped its catch (server event `save` with cut: 1, v = the one saved,
 *  by = the Wall's owner). Shown in the HUD message line only (play area stays clear). */
export function wallSaveText(e: { v?: string; by?: string }): string {
  const who = e.v || "a chonk";
  return e.by ? `SAVED: ${e.by}'s Wall cut the chain on ${who}` : `SAVED: a Wall cut the chain on ${who}`;
}
