// Of Fire and Fang, the first 10 minutes (docs/arcade/of-fire-and-fang.md, "First 10 minutes brief: vampire start and
// teaching"): why a vampire tile can't act (item 1), the vampire's day-1 goal chain (item 1), the night-1 cues
// (item 2) and the dusk warning (item 4). Pure logic, no three.js: every line goes to the HUD's hint slot, never over
// the play view, and reads only this player's own knowledge (K1).
import { HUMANS, KIND, STATE, bearing, dayFeedOk, type UnitRow } from "./fangLogic";
import { RITUAL } from "./fangCreatures";
import { DAY_S, NIGHT_S, factor } from "./fangSun";
import { KINDS, type Kind } from "./fangVillage";

/** N1 (fang_maps RADII vampire_speed): the vampire walks 4.5 m/s at Normal. */
export const VAMPIRE_SPEED = 4.5;
/** The eight compass words, map north = +y. */
const DIRS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
/** The compass word from (x, y) toward (tx, ty), map north = +y. */
export function compass(x: number, y: number, tx: number, ty: number): string {
  const a = (Math.atan2(tx - x, ty - y) * 180) / Math.PI; // 0 = north, clockwise
  return DIRS[Math.round(((a + 360) % 360) / 45) % 8];
}

export type VampireTile = "strike" | "feed" | "hide" | "nest" | "ritual" | "beasts";
interface Pt { x: number; y: number }
export interface TileMe { u?: number; act?: string; drag?: [number, number]; shade?: boolean | null; light?: number; hp?: number; max?: number; cr?: number[] }

/** Item 1, "no grey tile without a reason": for each vampire tile that can't act now (`on` false), why, in a few
 *  words (its tooltip, and the hint slot on a press); null for a tile that can act. `dens`: the map's dens (public). */
export function tileReasons(me: TileMe, on: Record<VampireTile, boolean>, units: readonly UnitRow[], night: boolean,
  spots: readonly Pt[], dens: readonly Pt[]): Record<VampireTile, string | null> {
  const self = units.find((u) => u.uid === me.u);
  const busy = me.act === "drag" || me.act === "cover";
  const near = (ps: readonly Pt[]) => (self ? ps.reduce<Pt | null>((b, p) => (!b || Math.hypot(p.x - self.x, p.y - self.y) < Math.hypot(b.x - self.x, b.y - self.y) ? p : b), null) : null);
  const feed = (): string => {
    if (busy) return "Drop the body first (V): F drops it and feeds";
    if (night) return "Needs a fresh body at your feet";
    if (me.shade === false) return "By day you feed only in shade: get out of the sun";
    if (!dayFeedOk({ ...me, shade: true })) return (me.light ?? 0) >= 0.4 ? "In the light: by day you feed only in shade" : "Not hungry";
    return "At night, or an animal in shade by day";
  };
  const hide = (): string => {
    if (me.act === "drag") return "Drag it further (3 m) before you cover it";
    if (!night) return "At night: needs a body at your feet";
    return "Needs a body at your feet";
  };
  const nest = (): string => {
    const p = near(spots);
    return p && self ? `Stand at a nest spot (${bearing(self.x, self.y, p.x, p.y)})` : "Stand at a nest spot";
  };
  const ritual = (): string => {
    if (busy) return "Drop the body first (V)";
    const d = near(dens);
    const den = d && self ? ` (a den is ${Math.max(1, Math.round(Math.hypot(d.x - self.x, d.y - self.y) / VAMPIRE_SPEED))} s ${compass(self.x, self.y, d.x, d.y)})` : "";
    return `At night, within ${RITUAL.reach} m of a wild beast${den}`;
  };
  const beasts = (): string => (night ? "At night your creatures follow you" : "Needs a creature you enchanted (Enchant at night)");
  const why: Record<VampireTile, () => string> = { strike: () => "Nothing in reach", feed, hide, nest, ritual, beasts };
  const out = {} as Record<VampireTile, string | null>;
  for (const k of Object.keys(why) as VampireTile[]) out[k] = on[k] ? null : why[k]();
  return out;
}

// ------------------------------------------------------------------------------------------ item 1: the day-1 goals
/** The vampire's day sight (fang_maps RADII vampire_day_see): what it "has seen" is what came this close. */
export const VAMPIRE_DAY_SEE = 20;
/** V3: prey is a villager at work at least this far past the village's lit radius, with no other human this close. */
export const PREY_OUT_M = 8, PREY_ALONE_M = 8;
/** N12 threat cap (fang_vampire THREAT_R, THREAT_S, THREAT_SHARE): dps near the prey x 6 s <= half the blood. */
export const THREAT = { r: 8, s: 6, share: 0.5 } as const;
const DPS: Record<number, number> = { [KIND.villager]: 3, [KIND.soldier]: 6, [KIND.hero]: 8 };
const WORKING = 20; // fangLogic WORKING: state 20 + k works node k (k 0-3)
const isHuman = (k: number) => k === KIND.villager || k === KIND.soldier || k === KIND.hero;

export interface GoalWorld {
  day: number; phase: string; nightIn: number; // seconds until nightfall (Infinity at night)
  me: { shade?: boolean | null; hp: number; max: number; u?: number };
  units: readonly UnitRow[]; // what this view holds (the vampire side's sight, K1)
  towers: readonly Pt[]; // tower buildings the vampire side remembers (its static, last seen)
  dens: readonly Pt[]; village: Pt; litR: number; // map data (public)
  /** Villagers' names and places the server told this player (fx "named", day 1): V4's "Remember <name> <place>". */
  names?: ReadonlyMap<number, { n: string; at: string }>;
}
/** V4 (game-designer review d1a7a8f6: no day strike taught; drag and cover are night-only). */
export function preyLine(name?: { n: string; at: string }): string {
  const who = name ? `${name.n} ${name.at}` : "this villager";
  return `Remember ${who}: at night strike when they are alone, drag them into the trees (H) and feed (F)`;
}

/** Item 1's day-1 goal chain, V1-V5, one line at a time, each until met or skipped. Every count is this player's own
 *  knowledge: where its own vampire has been (towers, dens within its day sight), the towers its side remembers, the
 *  humans its view holds now. Advance with `update` once a frame; it returns the line or null. */
export class VampireGoals {
  stage = 0; // 0 V1 .. 4 V5, 5 done
  private near = new Set<string>(); // towers (in its side's memory) the vampire came within day sight of
  private since = -1; // when V1 began (s)
  prey: number | null = null;
  /** Towers seen (V2's <k>): towers its side remembers that the vampire itself came within day sight of. The starter
   *  village is known to everyone from the start, so knowing a tower is not seeing it: the scouting is the walk. */
  towersSeen(w: GoalWorld): number {
    const self = w.units.find((u) => u.uid === w.me.u);
    if (self) for (const t of w.towers) if (Math.hypot(t.x - self.x, t.y - self.y) <= VAMPIRE_DAY_SEE) this.near.add(`${Math.round(t.x)},${Math.round(t.y)}`);
    return w.towers.filter((t) => this.near.has(`${Math.round(t.x)},${Math.round(t.y)}`)).length;
  }
  /** V3: a lone working villager in view, far enough out (its uid), or null. */
  lonePrey(w: GoalWorld): UnitRow | null {
    for (const u of w.units) {
      if (u.kind !== KIND.villager || u.state < WORKING || u.state >= WORKING + 10) continue;
      if (Math.hypot(u.x - w.village.x, u.y - w.village.y) < w.litR + PREY_OUT_M) continue;
      if (w.units.some((o) => o !== u && isHuman(o.kind) && !isBodyState(o.state) && Math.hypot(o.x - u.x, o.y - u.y) <= PREY_ALONE_M)) continue;
      return u;
    }
    return null;
  }
  /** V4's N12 threat cap for prey p: the dps of p and the humans within THREAT.r of it, x THREAT.s, <= share x blood. */
  affords(w: GoalWorld, p: UnitRow): boolean {
    const dps = w.units.filter((o) => isHuman(o.kind) && !isBodyState(o.state) && Math.hypot(o.x - p.x, o.y - p.y) <= THREAT.r)
      .reduce((a, o) => a + (DPS[o.kind] ?? 3), 0);
    return dps * THREAT.s <= THREAT.share * w.me.hp;
  }
  update(now: number, w: GoalWorld): string | null {
    const self = w.units.find((u) => u.uid === w.me.u);
    this.towersSeen(w); // the walk counts while other goals show
    if (w.day !== 1 || (w.phase !== "dawn" && w.phase !== "day" && w.phase !== "dusk") || this.stage >= 5) return null;
    if (this.since < 0) this.since = now;
    for (let guard = 0; guard < 6; guard++) {
      if (this.stage === 0) {
        if (w.me.shade === true && now - this.since >= 8) { this.stage = 1; continue; }
        return `You are the vampire. Sunlight burns: keep to the shade (status: In shade). Night in ${mmss(w.nightIn)}.`;
      }
      if (this.stage === 1) {
        const k = this.towersSeen(w);
        if (k >= 1) { this.stage = 2; continue; }
        return `Scout the village from the shade: see its towers (${k} seen)`;
      }
      if (this.stage === 2) {
        const p = this.lonePrey(w);
        if (p) { this.prey = p.uid; this.stage = 3; continue; }
        return "Find prey: a villager working alone outside the village (the quarry, the far woods)";
      }
      if (this.stage === 3) {
        const p = w.units.find((u) => u.uid === this.prey && !isBodyState(u.state));
        if (!p || !this.affords(w, p)) { this.stage = 4; continue; } // out of sight or over the threat cap: skipped
        return preyLine(w.names?.get(p.uid));
      }
      if (this.stage === 4) {
        if (self && w.dens.some((d) => Math.hypot(d.x - self.x, d.y - self.y) <= VAMPIRE_DAY_SEE)) { this.stage = 5; continue; }
        return "Find a den: at night, Enchant (E) a beast there";
      }
      return null;
    }
    return null;
  }
}
const isBodyState = (s: number) => s === STATE.dead || s === STATE.drained || s === STATE.sinking || s === STATE.sinkingDrained;
/** m:ss of a seconds count (rounded up). */
export function mmss(s: number): string {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}
/** The village's lit radius from the lights a view holds (fang_vampire.village_lit_r): the farthest lit pool edge
 *  within 2 x LIT_R_MAX of the centre, else LIT_R_MAX. Lights: [x, y, r, lit]. */
export const LIT_R_MAX = 25.2;
export function litRadius(lights: readonly (readonly number[])[], village: Pt): number {
  const far = lights.filter((l) => l[3]).map((l) => Math.hypot(l[0] - village.x, l[1] - village.y) + l[2]).filter((d) => d <= 2 * LIT_R_MAX);
  return far.length ? Math.max(...far) : LIT_R_MAX;
}
/** The first time the vampire covers a body (H): the tip says a covered body can't be fed on. */
export const COVER_TIP = "A covered body can't be fed on: feed first (F), then hide it";

// ------------------------------------------------------------------------------------------ item 2: night-1 cues
export const torchLine = (n: number) => `Torchlight ahead: ${n} tower${n === 1 ? "" : "s"} you saw cover${n === 1 ? "s" : ""} it. In the light, archers see you.`;
export const shotLine = (d: number, dir: string) => `Arrow from ${dir ? `the ${dir} tower` : "an archer"}: -${d}. Back into the dark`;
export const HIDDEN_AGAIN = "Hidden again";
export const NIGHT1_TIP = "Night: hunt lone villagers in the dark. The torch pools are where you are seen";
/** The night-1 tip shows for the first NIGHT1_TIP_S x f of night 1 (then the Enchant hint). */
export const NIGHT1_TIP_S = 30;
/** "Hidden again" once per exposure: on the step out of "Seen (in the light)" into hiding. */
export class SeenWatch {
  private was: string | null | undefined = null;
  step(seenBy: string | null | undefined, hidden: boolean | undefined): string | null {
    const out = this.was === "light" && seenBy !== "light" && hidden === true ? HIDDEN_AGAIN : null;
    if (seenBy === "light" || hidden) this.was = seenBy ?? null;
    return out;
  }
}

// ------------------------------------------------------------------------------------------ item 4: the dusk warning
/** fang_teach.DUSK_WARN_S: "Night in 60 s" (x f) before nightfall, every night, both sides. */
export const DUSK_WARN_S = 60;
/** Seconds until nightfall at match time t (null at night). */
export function toNightfall(t: number, speed: string): number | null {
  const f = factor(speed), cyc = (DAY_S + NIGHT_S) * f, p = t - Math.floor(t / cyc) * cyc;
  return p < DAY_S * f ? DAY_S * f - p : null; // dawn, day and dusk count down to the next nightfall
}
/** The dusk warning for the hint slot from nightfall - 60 s x f to nightfall, or null. Every night (it is the clock,
 *  not a tutorial). `bar`: the humans' line while a gate's bar is broken (fangRepair.barDuskLine), instead of it. */
export function duskLine(t: number, speed: string, side: number, me: { hp: number; max: number; shade?: boolean | null } | null,
  bar: (n: number) => string | null = () => null): string | null {
  const s = toNightfall(t, speed);
  const f = factor(speed);
  if (s === null || s <= 0 || s > DUSK_WARN_S * f) return null;
  const n = Math.ceil(s);
  // the workers leave 45 s x f before nightfall: "at 45 s" only while that is still ahead
  if (side === HUMANS) return bar(n) ?? `Night in ${n} s: your workers ${s > 45 * f ? `head for the light at ${Math.round(45 * f)} s` : "are heading for the light"}. Bring your hero and anyone you sent out.`;
  const blood = me ? ` Blood ${Math.round(me.hp)}/${me.max}.` : "";
  return `Night in ${n} s.${blood} Pick tonight's target${me?.shade === false ? ". Get to shade" : ""}`;
}

// ---------------------------------------------------------------- torch shadows (LS step 39; art brief "shadows" 4)
/** The two tips, each once a match: a person's after its first line below, a vampire's the first night it is hidden in a shadow its own page draws. */
export const SHADOW_TIP = "A torch within 7 m closes a shadow.", SHADE_TIP = "Torch shadows hide you, inside the town too.";
const SHADOW_OF: Partial<Record<Kind, string>> = { storehouse: "storehouse", forge: "forge", tower: "watchtower" };
export const SHADOW_NEWS_MS = 8000;
/** "Cora was killed in the shadow of the storehouse.": the server sends one a morning at most (fx "inshadow", LS-R15). It waits for the
 *  night's summary, a vote and anything more urgent, counts only while it is on screen, and is dropped at dusk. */
export class ShadowNews {
  private text: string | null = null;
  private seen = 0;
  /** The event: the name alone, and the building as an index of KINDS. */
  take(e: { n?: unknown; b?: unknown }) {
    const what = SHADOW_OF[KINDS[e.b as number]];
    if (typeof e.n !== "string" || !e.n || !what) return;
    this.text = `${e.n} was killed in the shadow of the ${what}.`; this.seen = 0;
  }
  get line(): string | null { return this.text; }
  /** Once a frame: `shown` = what the message column shows, `ms` since the last frame. True once: it has been read. */
  step(shown: string | null, ms: number): boolean {
    if (!this.text || shown !== this.text || (this.seen += ms) < SHADOW_NEWS_MS) return false;
    this.text = null;
    return true;
  }
  drop() { this.text = null; }
}
