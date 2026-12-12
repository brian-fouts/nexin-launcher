// Castle Squabble's units as monsters from the art package (owner: "castle fight needs real towers and real
// monsters"). Which character each unit is, and the small sums for the 3D layer (castleUnits.ts), kept free of WebGL.
import type { RosterEntry } from "../td/render/horde";
import { WAGON_FILE, WAGON_HEIGHT } from "./catapultWagonLogic";

/** The troll's "attack" (Smash) clip, seconds (its game LOD). */
export const TROLL_SMASH_S = 2.67;

/** Unit key (the game's) -> character. Heights are in game units (a build cell is 60; drawn big enough
 *  to read on a 2000-unit-wide field). */
export const CASTLE_ROSTER: Record<string, RosterEntry> = {
  footman: { model: "warrok", name: "Orc Grunt", gait: "walk", height: 80, weapon: { kind: "axe", metres: 2 } },
  archer: { model: "centaur", name: "Centaur", gait: "run", height: 88 }, // melee: gallops in and kicks
  knight: { model: "minotaur", name: "Minotaur", gait: "run", height: 92 },
  // the shaman is the Menagerie's Nightshade with his skull staff (owner: the tinted goblins "are pink")
  wizard: { model: "nightshade", name: "Dark Shaman", gait: "walk", height: 84, attack: "attack" },
  // the archers behind the front line (brief "Roster", owner 2026-12-10): the Menagerie's Erika the archer (Mixamo; her
  // game LOD has walk, shoot, hit and die clips); a head shorter than an orc grunt
  bowman: { model: "archer", name: "Archer", gait: "walk", height: 72, attack: "shoot" },
  // the Catapult Wagon (owner 2026-12-10): a vehicle, the Kenney Castle Kit siege-catapult moved in code (catapultWagon.ts)
  catapult: { model: WAGON_FILE, name: "Catapult Wagon", gait: "walk", height: WAGON_HEIGHT },
  // the Troll returns (brief "The Troll returns", owner 2026-12-10: "the troll looks really good"): the Menagerie's troll
  // (game LOD: walk, attack "Smash", hit, die), the biggest on the ground. One smash per hit: the 2.67 s clip plays at
  // the club's 1.6 s cooldown (castle.py), and the sweep through the crowd is drawn as an arc on the ground (castle.ts)
  troll: { model: "troll", name: "Troll", gait: "walk", height: 100, attackRate: TROLL_SMASH_S / 1.6 },
  raider: { model: "goblin", name: "Goblin Raider", gait: "run", height: 62, weapon: { kind: "dagger", metres: 1.3 } },
  // the fliers (Menagerie dragons): fly above the field, wings beating at a steady rate. Owner 2026-12-09: "the dragons
  // are quite big compared to everything else" (were 95 / 85: the wings made them read twice a grunt's size)
  drake: { model: "fire-dragon", name: "Fire Dragon", gait: "fly", height: 60, attack: "fly", rate: 1, altitude: 70 },
  // the Harpy (owner 2026-12-10: "harpy would be my preference"; replaced the Gargoyle that replaced the Frost Dragon):
  // caffeinepainter's Weekly 37 Harpy (CC-BY) rigged on Mixamo: hovers ("fly"), talon rake ("attack", made over the hover), hit, falls dead.
  // Body untinted, the wing feathers take the owner's colour; a little shorter than an orc grunt. One talon rake per
  // attack: the clip (airborne.ts) is the 1.2 s cooldown (castle.py wyrm cd), contact at 0.45 s; castle.py hits as the
  // fight starts and every cd after, so the clip starts 0.3 s in (the strike): contact lands as the 0.15 s fade-in ends
  wyrm: { model: "harpy", name: "Harpy", gait: "fly", height: 76, attack: "attack", rate: 1, altitude: 80, paint: "^paint", attackStart: 0.3 },
};

/** The Troll's club sweep (castle.py emits "swing" with the target x2/y2 and the splash r): an arc round the target, a
 *  half circle on the far side of it swept from one side to the other in the first half of the effect's life `p` (0..1).
 *  Angles in the field's x/y (canvas arc), radius `r` = the splash: everything inside it took the hit. */
export function sweepArc(x: number, y: number, x2: number, y2: number, r: number, p: number): { cx: number; cy: number; r: number; a0: number; a1: number } {
  const dir = Math.hypot(x2 - x, y2 - y) < 1e-6 ? 0 : Math.atan2(y2 - y, x2 - x);
  const a0 = dir - Math.PI / 2;
  return { cx: x2, cy: y2, r, a0, a1: a0 + Math.PI * Math.min(1, Math.max(0, p) * 2) };
}

/** How long a sweep's dust lasts (ms): short, a beat after the club lands. */
export const SWEEP_LIFE = 380;
/** The sweep's one stroke at life `p` (0..1): dark packed-earth dust, thick, so it reads over the grey road in a crowd
 *  (verifier 2026-12-10: the pale tan arc vanished there). One stroke per sweep, no second pass. */
export function sweepStyle(p: number): { color: string; width: number } {
  const q = Math.min(1, Math.max(0, p));
  return { color: `rgba(74,52,30,${(0.95 * (1 - q)).toFixed(3)})`, width: 14 - 4 * q };
}

/** March speeds, u/s (castle.py MARCH; plan "Feedback 2026-12-12: a map five screens long", step 1, brief "Step 1 brief:
 *  march numbers"): a unit with no goal near moves at this, not its unit speed. The server sends its table in `static`
 *  (setGait), so this copy is only the stand-in until it arrives and the stride tests' table. */
export const MARCH: Record<string, number> = {
  raider: 1650, wyrm: 1450, knight: 1400, archer: 1350, drake: 1300, footman: 1250, troll: 1250, bowman: 1200, wizard: 1150, catapult: 800,
};
/** Game units one gait cycle (a left + a right step, or one gallop) covers at march, per walking kind (brief table 2,
 *  "cycle length at march"; bipeds 4 heights a cycle). Flagged fixes: the Raider runs bounding (3 h a step, 372), the
 *  Centaur gallops with long suspension (art step 3: its body measured 53 u, 300 = 5.7 body lengths at 4.5 c/s). Each
 *  kind's `march` clip is built to this stride (marchClips.ts, centaurClips.ts GALLOP). Fliers and the wagon have none. */
export const MARCH_STRIDE: Record<string, number> = {
  raider: 372, knight: 368, archer: 300, footman: 320, troll: 400, bowman: 288, wizard: 336,
};
/** The most gait cycles a second that still read as feet planting (art convention; comfortable <= 4.5). */
export const MAX_CADENCE = 5;
/** Unit (fight) speeds, u/s (castle.py UNITS speed): the stand-in until the server's static arrives (setGait). */
export const UNIT_SPEED: Record<string, number> = {
  footman: 62, raider: 115, knight: 92, archer: 85, bowman: 60, wizard: 58, catapult: 45, drake: 70, wyrm: 95, troll: 62,
};

/** The speeds the gait reads: the server's tables once `static` came (castle.py `march`, units' `speed`). */
const GAIT = { march: { ...MARCH } as Record<string, number>, speed: { ...UNIT_SPEED } as Record<string, number> };
export function setGait(stat: { march?: Record<string, number>; units?: Record<string, { speed?: number }> } | null | undefined) {
  if (!stat) return;
  if (stat.march) Object.assign(GAIT.march, stat.march);
  for (const [k, u] of Object.entries(stat.units ?? {})) if (typeof u?.speed === "number") GAIT.speed[k] = u.speed;
}
/** A kind's march speed (u/s), read straight from the table (no object per call: per frame per unit, CTO M8). */
export const marchSpeed = (kind: string) => GAIT.march[kind] ?? 0;
/** A kind's unit (fight) speed (u/s). */
export const unitSpeed = (kind: string) => GAIT.speed[kind] ?? 0;

/** The march clip shows above MARCH_ON x march speed, the fight gait below MARCH_OFF x march speed (between: as before),
 *  on the blended speed (art step 3 rule 4, M8). */
export const MARCH_ON = 0.45, MARCH_OFF = 0.3;
/** Does a walking unit moving at `speed` (blended) show its march clip? `was`: it showed it last frame (hysteresis).
 *  Kinds without a march stride (fliers, the wagon) never do. */
export function marching(kind: string, speed: number, was: boolean): boolean {
  const m = GAIT.march[kind], st = MARCH_STRIDE[kind];
  if (!m || st == null) return false;
  // and never a slow run: the march clip only while it cycles >= MARCH_CADENCE_OFF a second (review r1: below ~2.5 its
  // wide mid-stride reads as a held pose)
  return was ? speed >= Math.max(MARCH_OFF * m, MARCH_CADENCE_OFF * st) : speed > Math.max(MARCH_ON * m, MARCH_CADENCE_ON * st);
}
/** Cycles a second (at the base stride) the march clip needs to start (ON) and to keep playing (OFF). */
export const MARCH_CADENCE_ON = 2.8, MARCH_CADENCE_OFF = 2.5;

/** The stride (u a cycle) the gait shows: a gait clip has one stride (its planted feet's, measured), so this is that
 *  clip's: the march clip's (MARCH_STRIDE, built to it) when marching, else the fight gait clip's own `clipStride`. A
 *  levelled unit is drawn bigger (`scale`): its stride with it. */
export function strideAt(kind: string, march: boolean, clipStride: number, scale = 1): number {
  const far = MARCH_STRIDE[kind];
  return march && far != null ? far * scale : clipStride;
}

/** Gait cycles a second at `speed` on a clip that covers `stride` a cycle: speed / stride (feet keep pace with the
 *  ground), never above MAX_CADENCE. */
export function cadenceAt(speed: number, stride: number): number {
  return stride > 0 ? Math.min(MAX_CADENCE, Math.max(0, speed) / stride) : 0;
}

/** A gait clip's playback rate for a walking castle unit (castleVat.ts): cadence x the clip's length (s), frozen 0, at
 *  least 0.25 (a standing unit idles slowly, as td/render/horde.ts gaitRate). `stride` = what the clip covers a cycle
 *  at the unit's drawn size (game units), `clipS` = the clip's length. */
export function castleGaitRate(speed: number, stride: number, clipS: number, frozen: boolean): number {
  if (frozen || stride <= 0 || clipS <= 0) return 0;
  return Math.max(0.25, cadenceAt(speed, stride) * clipS);
}

/** A flier's wingbeat follows its speed (art step 3, README "Fast travel gaits"): its fly clip's rate 1 at unit speed and
 *  below, rising linearly to FLIER_MARCH_BEATS beats a second at march. `beats1` = the fly clip's beats a second at rate
 *  1 (FLIER_BEATS). Frozen 0. */
export const FLIER_MARCH_BEATS = 4.75;
/** The fly clips' wingbeats a second at rate 1, measured on the game LODs (tools/march-review/analyze.ts): the Harpy's
 *  code-made beat (airborne.ts: 6 beats in 2.63 s), the Fire Dragon's fly clip (4 beats in 3.29 s). */
export const FLIER_BEATS: Record<string, number> = { wyrm: 6 / 2.63, drake: 4 / 3.29 };
/** Wingbeats in one loop of each flier's fly clip (the bottom of a downstroke at every whole beat from clip time 0). */
export const FLIER_BEATS_PER_CLIP: Record<string, number> = { wyrm: 6, drake: 4 };
/** A flier's extra rise with each downstroke at march (heights): top at the bottom of the stroke, never below its
 *  hover height (brief: the body bobs >= 0.03 h at march). */
export const FLIER_BOB = 0.03;
/** The bob (heights, >= 0) at fly-clip phase `clipP` (0..1 through the loop) and march share `k`. */
export function flierBob(kind: string, clipP: number, k: number): number {
  const n = FLIER_BEATS_PER_CLIP[kind];
  if (!n) return 0;
  return FLIER_BOB * k * 0.5 * (1 + Math.cos(2 * Math.PI * n * clipP));
}
/** How far toward march a speed is (0 at or below unit speed, 1 at or above march). */
export function marchShare(kind: string, speed: number): number {
  const walk = GAIT.speed[kind] ?? 0, m = GAIT.march[kind] ?? 0;
  return m > walk ? Math.min(1, Math.max(0, (speed - walk) / (m - walk))) : 0;
}
export function flierRate(kind: string, speed: number, frozen: boolean, base = 1): number {
  if (frozen) return 0;
  const b1 = FLIER_BEATS[kind];
  if (!b1) return base;
  return base + (FLIER_MARCH_BEATS / b1 - base) * marchShare(kind, speed);
}
/** A flier's nose-down pitch at march (radians: Harpy 20 deg, Dragon 15 deg), 0 at unit speed. */
export const FLIER_PITCH: Record<string, number> = { wyrm: (20 * Math.PI) / 180, drake: (15 * Math.PI) / 180 };
/** Seconds the pitch eases in and out over (brief: 0.3 s). */
export const PITCH_EASE_S = 0.3;
/** The pitch a flier eases toward at `speed`. */
export const flierPitchTarget = (kind: string, speed: number) =>
  (FLIER_CRUISE[kind] ?? 0) * Math.min(1, Math.max(0, speed) / Math.max(1, GAIT.speed[kind] ?? 1)) + (FLIER_PITCH[kind] ?? 0) * marchShare(kind, speed);
/** A flier whose fly clip is an upright hover (the Fire Dragon: spine ~53 deg above level, head over its hips) leans
 *  this far forward whenever it travels (radians, full at its unit speed), so its head points where it flies (review
 *  r1: seen from above an upright dragon's head points up the screen); FLIER_PITCH adds the march pitch on top. Still
 *  or fighting it hovers upright (its breath). */
export const FLIER_CRUISE: Record<string, number> = { drake: (45 * Math.PI) / 180 };
/** One frame of the ease: `cur` moves toward `target` at the full range per PITCH_EASE_S. */
export function easePitch(kind: string, cur: number, target: number, dt: number): number {
  const step = (((FLIER_PITCH[kind] ?? 0) + (FLIER_CRUISE[kind] ?? 0)) / PITCH_EASE_S) * Math.max(0, dt);
  return target > cur ? Math.min(target, cur + step) : Math.max(target, cur - step);
}

/** Units that are vehicles (rigid kit models animated in code, not Horde characters). */
export const VEHICLES = new Set(["catapult"]);

/** Game units drawn around the field (a monster at the top edge stands up out of it). */
export const PAD = 80;
/** Units per team the server allows (castle.py UNIT_CAP): a kind's instance cap is twice it (both teams). */
export const UNIT_CAP = 200;
/** How far outside the rendered rect a unit still counts as on screen (its height and flight stand up out of it). */
export const CULL_PAD = PAD * 3;
/** The tilted camera's distance from the field's centre: well past its half-depth. */
export const CAMERA_DIST = 4000;

/** Forward only, also in the look (plan "Feedback 2026-12-12" step 1, CTO L1): a unit's heading stays within CONE of
 *  its march direction and turns at most TURN radians a second. */
export const CONE = Math.PI / 3;
export const TURN = 2 * Math.PI;

/** An angle into (-PI, PI]. */
function wrap(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}

/** `rel` (radians from forward) clamped into the cone: off it, the nearest cone edge (straight behind: the side `cur` is on). */
function intoCone(rel: number, cur: number): number {
  if (rel >= -CONE && rel <= CONE) return rel;
  if (Math.abs(Math.abs(rel) - Math.PI) < 1e-9) return cur < 0 ? -CONE : CONE;
  return rel < 0 ? -CONE : CONE;
}

/** Where a unit faces (radians, 0 = +x, in the field's x/y). A new unit faces the enemy castle (team 0 marches east,
 *  +x). A moving unit faces the way it moved since last frame and a fighting one its target (tx, ty) when known,
 *  either clamped into the cone (a y-only step or a target off to the side: the nearest cone edge); standing still it
 *  keeps its heading. The turn there is eased at TURN x dt, so neither a cone edge nor a target switch snaps.
 *  O(1), no allocation; never NaN. */
export function headingFrom(prev: { x: number; y: number; heading: number } | undefined, x: number, y: number, team: number,
  dt = 0, tx = NaN, ty = NaN): number {
  const fwd = team === 0 ? 0 : Math.PI;
  if (!prev) return fwd;
  let cur = wrap(prev.heading - fwd);
  if (!(cur === cur)) cur = 0;
  cur = intoCone(cur, 0);
  let want = cur;
  let ax = x - prev.x, ay = y - prev.y;
  if (tx === tx && ty === ty) { ax = tx - x; ay = ty - y; }
  if (Math.hypot(ax, ay) >= 0.05) want = intoCone(wrap(Math.atan2(ay, ax) - fwd), cur);
  const step = dt > 0 ? TURN * dt : 0;
  const d = want - cur; // both in the cone: no wrap
  return fwd + cur + (d > step ? step : d < -step ? -step : d);
}

/** Who each fighting unit is hitting, from what the client already gets (no new snapshot fields, CTO L6): a shot or a
 *  splash swing carries its attacker's spot (x, y) and its target's (x2, y2), and a fighting unit stands still, so the
 *  fighting unit on that spot is the attacker; a plain melee swing has no x2, so a fighting unit with no such event faces
 *  the nearest enemy unit within AIM_NEAR (its target: melee reach is ~40). A shot's target holds while the unit
 *  keeps fighting, until its next shot. Per snapshot (10 Hz), objects kept per id. */
export const AIM_NEAR = 80;
type Row = readonly [number, string, number, number, number, number, number, ...unknown[]];
type Ev = { k: string; x?: number; y?: number; x2?: number; y2?: number };
export class Aims {
  private aims = new Map<number, { x: number; y: number; seen: number; ev: boolean }>();
  private at = new Map<number, number>();
  private order: number[] = [];
  private n = 0;

  update(rows: readonly Row[], events: readonly Ev[]) {
    const n = ++this.n;
    this.at.clear();
    for (const r of rows) if (r[6]) this.at.set(Math.round(r[3]) * 8192 + Math.round(r[4]), r[0]);
    for (const e of events) {
      if ((e.k !== "shot" && e.k !== "swing") || e.x2 == null || e.y2 == null || e.x == null || e.y == null) continue;
      const id = this.at.get(Math.round(e.x) * 8192 + Math.round(e.y));
      if (id != null) this.put(id, e.x2, e.y2, n, true);
    }
    const o = this.order;
    o.length = 0;
    for (let i = 0; i < rows.length; i++) o.push(i);
    o.sort((a, b) => rows[a][3] - rows[b][3]);
    for (let k = 0; k < o.length; k++) {
      const r = rows[o[k]];
      if (!r[6]) continue;
      const had = this.aims.get(r[0]);
      if (had && (had.seen === n || had.ev)) { had.seen = n; continue; } // a shot's target holds until its next shot
      let best = AIM_NEAR * AIM_NEAR, bx = NaN, by = NaN;
      for (let dir = -1; dir <= 1; dir += 2) {
        for (let j = k + dir; j >= 0 && j < o.length; j += dir) {
          const v = rows[o[j]];
          const dx = v[3] - r[3];
          if (dx * dx > best) break;
          if (v[2] === r[2]) continue;
          const d = dx * dx + (v[4] - r[4]) ** 2;
          if (d < best) { best = d; bx = v[3]; by = v[4]; }
        }
      }
      if (bx === bx) this.put(r[0], bx, by, n, false);
    }
    for (const [id, a] of this.aims) if (a.seen !== n) this.aims.delete(id);
  }

  private put(id: number, x: number, y: number, n: number, ev: boolean) {
    const a = this.aims.get(id);
    if (a) { a.x = x; a.y = y; a.seen = n; a.ev = ev; } else this.aims.set(id, { x, y, seen: n, ev });
  }

  /** The fighting unit's target this snapshot, or undefined (not fighting, or nobody found). */
  get(id: number): { x: number; y: number } | undefined { return this.aims.get(id); }
}
