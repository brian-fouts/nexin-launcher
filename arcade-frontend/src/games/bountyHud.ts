// Bounty Hunters' HUD content (owner 2026-12-13: "bounty hunters has a completely empty hud and tons of stuff over the
// map. there should be nothing on top of the map unless the hud is already full"): the timer goes on the top bar, the
// four verbs are bottom-panel tiles with cooldown sweeps, and the scoreboard + respawn countdown sit in the bottom
// panel's status. The canvas only draws the world.
import { color, fmtTime } from "../util";
import type { ScoreRow, Selection } from "./hudLogic";

/** Cooldown totals (arcade/games/bounty.py FIRE_CD, DASH_CD, CLOAK_CD, DECOY_CD). */
export const BOUNTY_CD: Record<string, number> = { fire: 0.5, dash: 4, cloak: 11, decoy: 8 };

export const BOUNTY_VERBS = [
  { key: "fire", hot: "LMB", label: "Dagger", icon: "🗡", desc: "Stab whoever is in front of you (left click aims; right click walks). Two hits kill." },
  { key: "dash", hot: "Space", label: "Dash", icon: "💨", desc: `Leap forward. Recharges in ${BOUNTY_CD.dash} s.` },
  { key: "cloak", hot: "Q", label: "Cloak", icon: "👻", desc: `Vanish for a few seconds (attacking breaks it). Recharges in ${BOUNTY_CD.cloak} s.` },
  { key: "decoy", hot: "E", label: "Decoy", icon: "🎭", desc: `Leave a fake of yourself running on and slip away. Recharges in ${BOUNTY_CD.decoy} s.` },
] as const;

export interface VerbLook { ready: boolean; cool: number; cost: string }

/** One verb's tile state: green when ready, a sweep (0..1 left) and seconds while recharging, greyed while down. */
export function bountyVerb(key: string, me: { alive: boolean; cd: Record<string, number> }): VerbLook {
  if (!me.alive) return { ready: false, cool: 1, cost: "" };
  const left = me.cd[key] ?? 0;
  if (left <= 0) return { ready: true, cool: 0, cost: "" };
  return { ready: false, cool: Math.min(1, left / (BOUNTY_CD[key] || left)), cost: `${left.toFixed(1)}s` };
}

/** The top bar's round counter: target score and time left. */
export function bountyTimer(g: { limit: number; tl: number; t: number }) {
  return { key: "time", icon: "⏱", value: fmtTime(g.tl - g.t), title: `first to ${g.limit} wins; time left` };
}

interface BoardRow { id: string; n: string; s: number; k: number; d: number; st: number; b?: boolean; c?: number }

/** The scoreboard for the bottom panel's board (owner 2026-12-13: never over the arena): "👑 name 🔥3" with
 *  "score (k/d)", best first, your row marked by the board itself (me). */
export function bountyBoard(board: BoardRow[], meId?: string): ScoreRow[] {
  return board.slice().sort((a, b) => b.s - a.s).map((r) => ({
    name: `${r.b ? "👑 " : ""}${r.n}${r.st >= 2 ? ` 🔥${r.st}` : ""}`,
    color: typeof r.c === "number" ? color(r.c) : "",
    score: `${r.s} (${r.k}/${r.d})`,
    me: r.id === meId,
  }));
}

/** The status box: you (or Watching), with the respawn countdown while you are down. */
export function bountyStatus(me: { alive: boolean; respawn: number } | null | undefined, row: BoardRow | undefined, hint?: string): Selection {
  if (!me || !row) return { title: "Watching", watching: true };
  const title = `${row.b ? "👑 " : ""}${row.n}`;
  return me.alive ? { title, hint } : { title, respawn: `${me.respawn.toFixed(1)} s`, hint };
}
