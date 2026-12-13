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

/** The level-clear toast. Polar Pickup scores the clear plus a time bonus under par (docs/arcade/polar-pickup.md
 * "Goal and score"): "Level clear +100, time +N (par Xs)"; races name the winner; other games give the time. */
export function levelClearText(e: { n: number; t: number; winner?: string | null; clear?: number; bonus?: number; par?: number }): string {
  if (e.winner) return `${e.winner} won level ${e.n} (${e.t}s)`;
  if (e.clear !== undefined && e.par) return `Level clear +${e.clear}, time +${e.bonus ?? 0} (par ${e.par}s) · ${e.t}s`;
  return `Level ${e.n} cleared in ${e.t}s`;
}

/** The clip for a player going down (owner 2026-12-13: a glass break for running into a snowbank made no sense and was
 *  too loud). Ice and polar: a soft, quiet thud (snow, monsters and arrows alike); Shroom World keeps its splash. */
export function deathSound(sugar: boolean): { name: string; vol: number } {
  return sugar ? { name: "splash1|splash2", vol: 0.5 } : { name: "thud1|thud2", vol: 0.25 };
}
