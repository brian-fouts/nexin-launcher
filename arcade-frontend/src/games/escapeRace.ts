// Race standings for the escape games (owner: a race is won by finishing order, first player per team ranks the team,
// or by being the last team / person standing). Pure (tested); escape.ts draws the strings.

export type RaceView = {
  mode: string; rw?: string;
  /** one team here: the race isn't scored until a rival drops in (game-designer 6, escape.py waiting_rival) */
  wr?: boolean; wins?: Record<string, number>; pts?: Record<string, number>;
  out?: number[]; fin?: number[]; elim?: number[]; close?: number | null;
  pl: { tm: number; n: string; bn?: boolean }[];
};

export const WAITING_RIVAL = "Waiting for a rival: the race is scored once another team joins";

const ORD = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

/** One line: each team with its points (finish order) or whether it's still standing, plus this level's places. */
export function raceLine(g: RaceView, teamNames: string[]): string {
  if (g.wr) return WAITING_RIVAL;
  const ffa = g.mode === "free for all";
  const name = (t: number) => (ffa ? g.pl.find((p) => p.tm === t)?.n ?? "?" : teamNames[t % teamNames.length]);
  const teams = [...new Set(g.pl.map((p) => p.tm))].sort((a, b) => a - b);
  const fin = g.fin ?? [], elim = g.elim ?? [], out = g.out ?? [];
  const tag = (t: number) => {
    const at = fin.indexOf(t);
    if (at >= 0) return ` ✔${ORD[at]}`;
    if (elim.includes(t)) return " ✖ out of the race";
    if (out.includes(t)) return " (out this level)";
    return "";
  };
  if (g.rw === "last standing") {
    const left = teams.filter((t) => !elim.includes(t)).length;
    return `Last standing (${left} left): ` + teams.map((t) => `${name(t)}${tag(t)}`).join(" · ");
  }
  const order = teams.slice().sort((a, b) => (g.pts?.[b] ?? 0) - (g.pts?.[a] ?? 0) || a - b);
  return "Finish order: " + order.map((t) => `${name(t)} ${g.pts?.[t] ?? 0}pt${tag(t)}`).join(" · ");
}

/** The standings as board rows (owner 2026-12-13: nothing over the play area): each team (or player, free for all)
 *  in its colour with points / its place; none while waiting for a rival. */
export function raceRows(g: RaceView, teamNames: string[], teamColors: string[]): { name: string; color: string; score: string; out?: boolean }[] {
  if (g.wr) return [];
  const ffa = g.mode === "free for all";
  const teams = [...new Set(g.pl.map((p) => p.tm))].sort((a, b) => a - b);
  const fin = g.fin ?? [], elim = g.elim ?? [], out = g.out ?? [];
  const last = g.rw === "last standing";
  const order = last ? teams : teams.slice().sort((a, b) => (g.pts?.[b] ?? 0) - (g.pts?.[a] ?? 0) || a - b);
  return order.map((t) => {
    const at = fin.indexOf(t);
    const place = at >= 0 ? `✔${ORD[at]}` : elim.includes(t) ? "out" : out.includes(t) ? "down" : "";
    return { name: ffa ? g.pl.find((p) => p.tm === t)?.n ?? "?" : teamNames[t % teamNames.length], color: teamColors[t % teamColors.length],
      score: last ? place : `${g.pts?.[t] ?? 0}pt${place ? ` ${place}` : ""}`, out: elim.includes(t) };
  });
}

/** The goal plaque's race line: what wins, short. */
export function raceGoal(g: RaceView): [string, string] {
  if (g.wr) return ["waiting for a rival", "Race"];
  if (g.rw === "last standing") return [`${[...new Set(g.pl.map((p) => p.tm))].filter((t) => !(g.elim ?? []).includes(t)).length} left`, "Last standing"];
  return ["finish order", "Race"];
}

/** What a finished / knocked-out player sees, or "" while racing. */
export function raceTip(g: RaceView, me: { tm: number; bn?: boolean } | undefined): string {
  if (!me) return "";
  const fin = g.fin ?? [];
  const at = fin.indexOf(me.tm);
  if (at >= 0) return `Finished ${ORD[at]}! Waiting for the others${g.close != null ? ` (${Math.ceil(g.close)}s left)` : ""}`;
  if ((g.elim ?? []).includes(me.tm)) return "Out of the race: watching the survivors";
  if (fin.length && g.close != null) return `${Math.ceil(g.close)}s left to reach the exit!`;
  return "";
}

/** The toast when a team reaches a checkpoint: Shroom World's bands across the road read as race progress
 * ("Checkpoint 2/5"); other games' checkpoint pads keep "Checkpoint!". */
export function checkpointText(e: { who: string; band?: number; of?: number }): string {
  return e.band && e.of ? `Checkpoint ${e.band}/${e.of}! (${e.who})` : `Checkpoint! (${e.who})`;
}

/** The HUD message-line text when a player picks up skates (Ice Shenanigans) or boots (Polar Pickup). Owner 2026-12-13:
 *  the play area stays clear, so this goes to the top bar's message line (good news), never as floating text over the
 *  world. Your own pickup reads as before; someone else's names them. */
export function pickupText(k: "skates" | "boots", who: string, mine: boolean): string {
  const what = k === "skates" ? "Skates on (yours for good)" : "Boots on";
  return mine ? what : `${who}: ${what.charAt(0).toLowerCase()}${what.slice(1)}`;
}

/** The hint-row tip while a teammate is down and you're alive (owner 2026-12-13: the play area stays clear, so the
 *  downed marker carries only the name; how to bring them back reads here). "" in free for all, when you're down,
 *  or with nobody to save. */
export function reviveTip(
  g: { mode?: string; rules: { touch?: boolean; milestones?: boolean } },
  me: { id?: string; tm: number; al?: boolean } | undefined,
  pl: { id?: string; n: string; tm: number; al?: boolean }[],
): string {
  if (!me?.al || g.mode === "free for all") return "";
  const down = pl.filter((p) => !p.al && p.tm === me.tm && p.id !== me.id).map((p) => p.n);
  if (!down.length) return "";
  const who = down.join(", ");
  return g.rules.touch || g.rules.milestones ? `Touch ${who} to revive` : `Reach a checkpoint to bring ${who} back`;
}

/** Your own respawn countdown in the hint row (owner 2026-12-13: timers and messages only in the HUD, the canvas keeps
 *  only name tags): "Ready…" for the first half, then "GO!"; "" once you're free to move. */
export function readyText(rd: number | undefined): string {
  return !rd || rd <= 0 ? "" : rd > 0.5 ? "Ready…" : "GO!";
}

/** The level-clear toast. Polar Pickup scores the clear plus a time bonus under par (docs/arcade/polar-pickup.md
 * "Goal and score"): "Level clear +100, time +N (par Xs)"; races name the winner; other games give the time. */
export function levelClearText(e: { n: number; t: number; winner?: string | null; clear?: number; bonus?: number; par?: number }): string {
  if (e.winner) return `${e.winner} won level ${e.n} (${e.t}s)`;
  if (e.clear !== undefined && e.par) return `Level clear +${e.clear}, time +${e.bonus ?? 0} (par ${e.par}s) · ${e.t}s`;
  return `Level ${e.n} cleared in ${e.t}s`;
}

/** The clip for a player going down (owner 2026-12-13: a glass break for running into a snowbank made no sense and was
 *  too loud; owner 9826b80d: never the old thud). Polar: the quiet dying groan every other arcade game plays for a
 *  death; Shroom World keeps its splash. */
export function deathSound(sugar: boolean): { name: string; vol: number } {
  return sugar ? { name: "splash1", vol: 0.5 } : { name: "groan1|groan2", vol: 0.16 };
}

/** The escape games' boost cooldown (escape.py: 10 s recharge, 2 s burst). */
export const BOOST_CD = 10;

/** The Boost tile: lit while boosting, a cooldown sweep while recharging, off while down. */
export function boostLook(me: { al?: boolean; bo?: number; bc?: number }) {
  if (!me.al) return { ready: false, cool: 1, cost: "", disabled: true, on: false };
  const bc = me.bc ?? 0;
  if ((me.bo ?? 0) > 0) return { ready: true, cool: 0, cost: "", disabled: false, on: true };
  if (bc > 0) return { ready: false, cool: Math.min(1, bc / BOOST_CD), cost: `${Math.ceil(bc)}s`, disabled: false, on: false };
  return { ready: true, cool: 0, cost: "", disabled: false, on: false };
}

/** Ice Shenanigans' sounds (docs/art/arcade-sounds.md, plan step 18): wood and glass in C major pentatonic, Ice only
 *  (Polar Pickup and Shroom World keep theirs). Per event kind: the clip, vol [yours, other players'] (others -6 dB),
 *  and whether it is tonal (played exact: a random detune would move it off the scale). */
export const ICE_SFX: Record<string, { name: string; vol: readonly [number, number]; tonal: boolean }> = {
  die: { name: "ice_die", vol: [0.32, 0.16], tonal: false },
  revive: { name: "ice_revive", vol: [0.32, 0.16], tonal: true },
  checkpoint: { name: "ice_checkpoint", vol: [0.32, 0.32], tonal: true },
  milestone: { name: "ice_milestone", vol: [0.4, 0.4], tonal: true },
  teleport: { name: "ice_teleport", vol: [0.25, 0.13], tonal: true },
  boost: { name: "ice_boost", vol: [0.2, 0.1], tonal: false },
  skates: { name: "ice_pickup", vol: [0.32, 0.16], tonal: true },
  boots: { name: "ice_pickup", vol: [0.32, 0.16], tonal: true },
  finish: { name: "ice_finish", vol: [0.5, 0.5], tonal: true },
  level: { name: "ice_level", vol: [0.63, 0.63], tonal: true },
  team_out: { name: "ice_out", vol: [0.32, 0.32], tonal: true },
  eliminated: { name: "ice_out", vol: [0.32, 0.32], tonal: true },
  continue: { name: "ice_out", vol: [0.32, 0.32], tonal: true },
  gameover: { name: "ice_gameover", vol: [0.5, 0.5], tonal: true },
};

/** Ice's clip for an event (null: the kind has none); `own`: you (or, for a revive, your rescuer) are in it. */
export function iceSound(k: string, own: boolean): { name: string; opts: { vol: number; exact: boolean } } | null {
  const s = ICE_SFX[k];
  return s ? { name: s.name, opts: { vol: s.vol[own ? 0 : 1], exact: s.tonal } } : null;
}
