// Nexin Siege: the words of its HUD, DOM-free (tested alone; siegeHud.ts shows them).
import type { TeamCol } from "./hudLogic";

/** Your team's colour and everybody else's, as on the soldiers (src/art/siegeSoldier.ts). */
export const OWN = "#58b4f0", FOE = "#ff834e";

export interface Person { n: number; name: string; team: number; bot: boolean; kills: number; deaths: number }
/** x, y, the team that has it (-1: none), who carries it (0: it lies there) */
export type FlagRow = readonly [number, number, number, number];
export interface Match { flags: readonly FlagRow[]; holder: number; count: number; need: number }
export interface Base { name: string; x: number; y: number; w: number; h: number }
export type Line = { text: string; kind: "normal" | "warn" | "good" };

export const plain = (name: string): string => name.replace(/ \(bot\)$/, "");

/** m:ss left of the match. */
export function clock(s: number): string {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Where a place on the map is, in words. */
export function placeName(bases: readonly Base[], x: number, y: number): string {
  const b = bases.find((q) => x >= q.x - 1 && x <= q.x + q.w + 1 && y >= q.y - 1 && y <= q.y + q.h + 1);
  return b ? (b.name.startsWith("The ") ? `the ${b.name.slice(4)}` : b.name) : "the open";
}

/** What the top bar says about the flags, all match long. `ends`: who is ahead wins when the time is up. */
export function flagLine(m: Match, me: number, mine: number, teams: ReadonlyMap<number, string>, bases: readonly Base[], t: number, unlock: number): Line {
  const n = m.flags.length, what = n > 1 ? "The flags" : "The flag", ours = mine >= 0;
  if (t < unlock) return { text: `${what} can be taken in ${Math.ceil(unlock - t)} s`, kind: "normal" };
  const left = Math.max(0, Math.ceil(m.need - m.count)), lost = m.flags.find((f) => f[3] === 0);
  if (m.holder >= 0) {
    const we = ours && m.holder === mine, name = teams.get(m.holder) ?? "Somebody", who = name.length > 16 ? `${name.slice(0, 12)}...` : name; // the seconds must stay in sight
    if (lost) { // short: it has to fit the top bar at 1280; the team table says whose it is
      const at = placeName(bases, lost[0], lost[1]);
      return { text: `Flag down${at === "the open" ? "" : `: ${at}`}, ${left} s`, kind: we ? "good" : "warn" };
    }
    return we ? { text: `${m.flags.some((f) => f[3] === me) ? "You win" : "Your team wins"} in ${left} s`, kind: "good" } : { text: `${who} wins in ${left} s`, kind: "warn" };
  }
  if (n === 1) return { text: `Flag free: ${placeName(bases, m.flags[0][0], m.flags[0][1])}`, kind: "normal" };
  const held = ours ? m.flags.filter((f) => f[2] === mine && f[3]).length : 0;
  return { text: ours ? `You have ${held} of ${n} flags` : "Nobody has all the flags", kind: "normal" };
}

/** A kill as the log tells it. */
export function killLine(by: Person | undefined, who: Person | undefined, me: number, mine: number): Line | null {
  if (!who) return null;
  const a = by ? (by.n === me ? "You" : plain(by.name)) : "Somebody", b = who.n === me ? "you" : plain(who.name);
  return { text: `${a} shot ${b}`, kind: who.n === me || who.team === mine ? "warn" : by && (by.n === me || by.team === mine) ? "good" : "normal" };
}

/** The teams for the HUD: whoever holds most first, always with yours, `cap` of them. Each row: its name, flags and kills. */
export function ranking(people: readonly Person[], m: Match, teams: ReadonlyMap<number, string>, mine: number, cap: number): TeamCol {
  const rows = [...new Set(people.map((p) => p.team))].map((t) => ({ t, name: teams.get(t) ?? "?", flags: m.flags.filter((f) => f[2] === t && f[3]).length,
    kills: people.filter((p) => p.team === t).reduce((s, p) => s + p.kills, 0) }));
  rows.sort((a, b) => b.flags - a.flags || b.kills - a.kills || a.t - b.t);
  const top = rows.slice(0, cap), own = rows.find((r) => r.t === mine);
  if (own && !top.includes(own)) top[top.length - 1] = own;
  return { name: "Team", color: "", score: "Flags  Kills", rows: top.map((r) => ({ name: r.name, color: r.t === mine ? OWN : FOE, score: `${r.flags || "-"}  ${String(r.kills).padStart(3, "\u2007")}`, me: r.t === mine, flag: false })) };
}

/** Your own people, for the second column. */
export function squad(people: readonly Person[], mine: number, me: number): TeamCol {
  const of = people.filter((p) => p.team === mine).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.n - b.n);
  return { name: of.length > 1 ? "Your team" : "You", color: OWN, score: "Kills  Deaths", rows: of.map((p) => ({ name: plain(p.name), color: OWN, score: `${p.kills}  ${String(p.deaths).padStart(4, "\u2007")}`, me: p.n === me })) };
}

export interface Self { player: boolean; alive: boolean; back: number; pad: number; haven: boolean; carries: number; health: number; ammo: number; reload: number }
export const PADS = ["north west", "north east", "south west", "south east"];
/** The status box: what you are doing, and one line on what you can do. */
export function statusOf(s: Self, need: number, all = 1, have = 0): { title: string; text: string } {
  if (!s.player) return { title: "Watching", text: "" };
  if (!s.alive) return { title: `Back in ${Math.max(1, Math.ceil(s.back))} s`, text: `In the ${PADS[s.pad] ?? "nearest"} safe area. Keys 1 to 4 pick another` };
  if (s.carries) return { title: all === 1 ? "You have the flag" : `You carry ${s.carries === all ? "all" : `${s.carries} of`} ${all} flags`,
    text: have < all ? `Your team needs all ${all}. You can shoot, but not sprint` : "Stay alive. You can shoot, but not sprint" };
  if (s.haven) return { title: "Safe area", text: s.health < 100 ? "You heal here. Nobody can shoot in or out" : `Nobody can shoot in or out. Go and get the flag${all > 1 ? "s" : ""}` };
  if (s.reload > 0) return { title: "Reloading", text: "Strafe with A and D until it's done" };
  return { title: "Rifleman", text: `Hold ${all > 1 ? `all ${all} flags` : "the flag"} for ${need} s to win${all > 1 ? `. Your team has ${have}` : ""}` };
}
