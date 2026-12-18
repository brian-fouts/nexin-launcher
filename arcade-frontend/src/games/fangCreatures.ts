// Of Fire and Fang step 8: creatures, evidence, nest raids on the client (pure helpers; fang.ts wires them).
// The server decides everything (cto S2): these only pick what to send, dim tiles and word the HUD lines.
import { SECTOR_WORDS, type InfoLine } from "./fangKnow";
import type { UnitRow } from "./fangLogic";

/** A creature row's kind code is its species (fang_creatures.VIEW_KIND), never its owner (K2). */
export const SPECIES_KIND = { bear: 7, boar: 8, wolf: 9 } as const;
export type Species = keyof typeof SPECIES_KIND;
const BY_KIND: Record<number, Species> = { 7: "bear", 8: "boar", 9: "wolf" };
export const speciesOf = (kind: number): Species | null => BY_KIND[kind] ?? null;
export const isCreature = (kind: number) => speciesOf(kind) !== null;
/** N7: the ritual's blood, its reach (fang_creatures.RITUAL_R) and the level each species needs. */
export const RITUAL = { reach: 4, cost: { bear: 25, boar: 25, wolf: 20 }, tier: { bear: 1, boar: 1, wolf: 2 } } as const;

/** N7 base odds per species and the step per level above 3 (fang_creatures.SPECIES p, RITUAL_STEP, RITUAL_MAX). */
export const ODDS = { base: { bear: 0.9, boar: 0.85, wolf: 0.7 }, step: 0.04, max: 0.98 } as const;
/** N7: min(base + 0.04 (L - 3), 0.98), before any moving or hit spoils the channel. */
export const ritualOdds = (s: Species, level: number) => Math.min(ODDS.base[s] + ODDS.step * (level - 3), ODDS.max);

/** N5 beasts (fang_creatures.SPECIES hp, dps): a failed bear / boar ritual turns into this fight. */
export const BEAST = { hp: { bear: 200, boar: 120, wolf: 60 }, dps: { bear: 10, boar: 8, wolf: 7 } } as const;

/** Step 10 A2: what a failed ritual costs, before the press. The blood is spent either way, so with blood B the bear / boar
 *  (one strike a second, the first after 1 s) fells you in ceil((B - cost) / dps) s and you fell it (row hp is % of its
 *  max) in ceil(hp / ((10 + 3L) k_V)) s; k_V = max blood / (60 + 15L). "run" when you fall first or together (a vampire
 *  outruns both: 4.5 vs 3.3 / 4.2 m/s). A wolf runs off. Empty when the blood can't pay. */
export function ritualFailPart(s: Species, level: number, blood: number, maxBlood: number, hpPct: number): string {
  if (s === "wolf") return "; fails: it runs off";
  const left = blood - RITUAL.cost[s];
  if (left <= 0) return "";
  const kv = maxBlood > 0 ? maxBlood / (60 + 15 * level) : 1;
  const you = Math.ceil(left / BEAST.dps[s] - 1e-9);
  const it = Math.ceil((BEAST.hp[s] * hpPct) / 100 / ((10 + 3 * level) * kv) - 1e-9);
  return `; fails: it fights, you fall in ${you} s, it in ${it} s${you <= it ? ": run" : ""}`;
}

/** The vampire's info slot before and while it channels (N7): the odds for the nearest creature in reach, and (step 10,
 *  before the press, with the blood known) the failed fight. Null when no ritual is possible (day, no creature in
 *  reach) and it is not channelling. */
export function ritualOddsLine(self: UnitRow | undefined, level: number | undefined, act: string | undefined,
  units: readonly UnitRow[], en: ReadonlySet<number>, night: boolean, blood?: number, maxBlood?: number): string | null {
  if (!self || (!night && act !== "ritual")) return null;
  let best: UnitRow | null = null, bd = Infinity;
  for (const u of units) {
    if (!isCreature(u.kind) || en.has(u.uid) || u.hp <= 0) continue;
    const d = Math.hypot(u.x - self.x, u.y - self.y);
    if (d <= RITUAL.reach + (act === "ritual" ? 1 : 0) && d < bd) { best = u; bd = d; }
  }
  const s = best ? speciesOf(best.kind)! : null;
  if (!s) return null;
  const pct = Math.round(ritualOdds(s, level ?? 3) * 100);
  return act === "ritual"
    ? `Enchanting the ${s}: ${pct}% if you stand still and nobody hits you`
    : `E: enchant the ${s} for ${RITUAL.cost[s]} blood, ${pct}% if you stand still 3 s` +
      (blood === undefined ? "" : ritualFailPart(s, level ?? 3, blood, maxBlood ?? 0, best!.hp));
}

/** The ritual tile is live at night with a creature that is not enchanted within reach (the server still checks
 *  blood, level, cap and cooldown). `en` = the view's enchanted ids. */
export function ritualReady(self: UnitRow | undefined, units: readonly UnitRow[], en: ReadonlySet<number>, night: boolean): boolean {
  if (!self || !night) return false;
  return units.some((u) => isCreature(u.kind) && !en.has(u.uid) && u.hp > 0 && Math.hypot(u.x - self.x, u.y - self.y) <= RITUAL.reach);
}

/** C (day): the unit the player steers next: your vampire, then each of your creatures in turn, then back. Night or no
 *  creature: always the vampire (null). */
export function nextControl(cur: number | null, mine: readonly number[], night: boolean): number | null {
  if (night || mine.length === 0) return null;
  const i = cur === null ? -1 : mine.indexOf(cur);
  return i + 1 < mine.length ? mine[i + 1] : null;
}

/** The controlled creature this frame: dropped at nightfall or when it is no longer yours (died). */
export function keepControl(cur: number | null, mine: readonly number[] | undefined, night: boolean): number | null {
  return cur !== null && !night && (mine ?? []).includes(cur) ? cur : null;
}

/** A move for the vampire, or with `u` for the creature you steer (S2: the server checks it is yours, by day). */
export function moveMsg(ctl: number | null, dx: number, dy: number): Record<string, unknown> {
  return ctl === null ? { t: "move", dx, dy } : { t: "move", u: ctl, dx, dy };
}

/** The status line while you steer a creature. */
export function controlLine(kind: number | undefined): string | null {
  const s = kind === undefined ? null : speciesOf(kind);
  if (!s) return null;
  const verbs = s === "wolf" ? "X strikes; left alone it hunts villagers who walk alone" : "X strikes, or batters the wall or gate it touches";
  return `Your ${s}: WASD moves it, ${verbs}. C: next`;
}

/** fx "enchant" (the vampire's own): the ritual's end. */
export function enchantLine(e: { ok?: number; s?: string }): InfoLine {
  const s = e.s ?? "creature";
  return e.ok
    ? { text: `The ${s} is yours: by day press C to steer it`, look: { tone: "brass" } }
    : { text: `The ritual failed: the ${s} ${s === "wolf" ? "runs off" : "turns on you"}`, look: { tone: "danger" } };
}

/** fx "raid" (the vampire's own): it was struck asleep in its nest. */
export const raidLine = (burn = false): InfoLine => burn
  ? { text: "Your nest is burning: the sun is on you, get to shade", look: { tone: "danger" } }
  : { text: "Woken in your nest: humans are attacking it", look: { tone: "danger" } };

/** fx "nestburn" (step 9, N9): a nest burned out (its shade is gone until dusk). */
export const nestBurnLine = (human: boolean): InfoLine => human
  ? { text: "The nest burns: its shade is gone until dusk", look: { tone: "brass" } }
  : { text: "A nest burns: its shade is gone until dusk", look: { tone: "danger" } };

/** fx "evidence" (one human's own find, K2): what, where, and the way it points (N11, +-20 degrees). */
export function evidenceLine(e: { kd?: string; w?: string; p?: string }): InfoLine {
  const what = e.kd === "carcass" ? "a drained carcass" : "a body";
  return { text: `Evidence found: ${what} ${e.p ?? "nearby"}, the trail points ${e.w ?? "away"}`, look: { tone: "danger" } };
}

/** Day 2 hints (the HUD hint slot): humans learn what evidence is for, vampires what it costs them. `found` = evidence
 *  directions this player found ("north", ...), newest last. */
export function dayTwoHint(side: "humans" | "vampires", day: number, phase: string, found: readonly string[]): string | null {
  if (day !== 2 || (phase !== "day" && phase !== "dawn")) return null;
  if (side === "humans") {
    if (!found.length) return "Day 2: kills left in the open point toward the vampire's nest: look for bodies and carcasses outside";
    return `Day 2: the evidence points ${found[found.length - 1]}: raid the nest by day while the vampire sleeps, in pairs (it fights back there)`;
  }
  return "Day 2: kills you left in the open point the humans to your nest: hide them (H) or pick a new nest (N)";
}

/** The vampire's own first-match hints (night: the ritual; day: its creatures). */
export function vampireHint(day: number, phase: string, creatures: number): string | null {
  if (day > 2) return null;
  if (phase === "night") return creatures ? null : "Night: E by a bear or boar (a wolf from level 2) enchants it: blood and 3 s standing still";
  if (phase === "day" && creatures) return "Day: C steers your creatures while you sleep; bears and boars batter walls (X)";
  return null;
}

/** A direction in degrees (0 = east, 90 = north: the server's) in words. */
export function dirWord(deg: number): string {
  const a = (((90 - deg) % 360) + 360) % 360; // 0 = north, clockwise
  return SECTOR_WORDS[Math.round(a / 45) % 8];
}

/** The view's "ev" rows: [id, x x10, y x10, 0 body / 1 carcass, degrees toward the nest]. */
export interface Evidence { id: number; x: number; y: number; carcass: boolean; dir: number }
export function evidenceRows(ev: readonly (readonly number[])[] | undefined): Evidence[] {
  return (ev ?? []).filter((r) => r.length >= 5).map((r) => ({ id: r[0], x: r[1] / 10, y: r[2] / 10, carcass: r[3] === 1, dir: r[4] }));
}
