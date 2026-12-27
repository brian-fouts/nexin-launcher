// Of Fire and Fang, repairs and sabotage on the client (docs/arcade/of-fire-and-fang.md "Numbers (RP)", step 13). Pure
// logic, no DOM and no three.js: which building is hurt (from this side's remembered rows only), the Repair count, the
// lines and tips (all for the HUD's hint slot and status box, never over the play view), the vampire's sabotage tile
// and its channel, and where a mending or tearing body is drawn so that its blow or grip meets the building.
import { FORGE_STAND, facingOf, type BuildingRow, type Kind } from "./fangVillage";
import { compass } from "./fangTeach";
import { STATE, chopEase } from "./fangLogic";

interface Pt { x: number; y: number }
type Rect = Pick<BuildingRow, "x0" | "y0" | "x1" | "y1">;
/** Metres from a point to a footprint (0 inside). */
export const rectDist = (r: Rect, x: number, y: number) =>
  Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1));
const standing = (r: BuildingRow) => r.stage >= 3 && r.hp > 0;
/** A finished building a repairer can be pointed at (the server's `_row_hurt`): under 100% or sabotaged. */
export const isHurt = (r: BuildingRow) => r.stage >= 3 && (!!r.sab || r.hp < 100) && r.hp > 0;
/** The hurt building under a map point (0.5 m slack), or null: V over it sends the villagers there first. */
export function hurtAt(rows: readonly BuildingRow[], x: number, y: number): number | null {
  for (const r of rows) if (isHurt(r) && rectDist(r, x, y) <= 0.5) return r.bid;
  return null;
}
const mid = (r: Rect): Pt => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
const NAME: Record<Kind, string> = { wall: "wall", gate: "gate", tower: "watchtower", torch: "torch", brazier: "brazier", bell: "alarm bell", storehouse: "storehouse", forge: "forge" };
/** "north gate" (walls and gates by their side of the village, as the server's lines), else the building's name. */
export function placeName(r: BuildingRow, village: Pt): string {
  const c = mid(r);
  return r.kind === "wall" || r.kind === "gate" ? `${compass(village.x, village.y, c.x, c.y)} ${NAME[r.kind]}` : NAME[r.kind];
}
export const brokenBars = (rows: readonly BuildingRow[]) => rows.filter((r) => r.kind === "gate" && r.sab && standing(r));

// ------------------------------------------------------------------------------------------------- the humans' lines
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The dusk warning while a bar is broken, instead of the plain one (item 7, `n` = seconds to nightfall), or null. */
export function barDuskLine(n: number, rows: readonly BuildingRow[], village: Pt): string | null {
  const at = [...new Set(brokenBars(rows).map((r) => compass(village.x, village.y, mid(r).x, mid(r).y)))];
  if (!at.length) return null;
  const which = at.length === 1 ? `${at[0]} gate is` : `${at.slice(0, -1).join(", ")} and ${at[at.length - 1]} gates are`;
  return `Night in ${n} s. ${capital(which)} broken: Repair (V)!`;
}
/** The Repair tile: its count ("" at 0), dimmed with nothing to do, and whether it stands out (a bar is broken). */
export const repairTile = (n: number, rows: readonly BuildingRow[]) => ({ cost: n > 0 ? `${n}` : "", dim: n <= 0, alert: n > 0 && brokenBars(rows).length > 0 });
export const REPAIR_FIRST = "Pick a villager first, then Repair (V).";
/** V with nothing on the list: the order stands all the same (they mend what gets damaged later). */
export const standBy = (n: number) => `Nothing to repair now. ${n === 1 ? "1 villager stands" : `${n} villagers stand`} by.`;
/** What the picked villagers are mending (status box), from the building the first one at work stands at. */
export function mendingLine(r: BuildingRow | null, village: Pt): string | null {
  if (!r) return null;
  if (r.sab) return r.kind === "gate" ? `Mending the ${placeName(r, village)}'s bar` : "Setting the brazier up again";
  return `Mending the ${placeName(r, village)}: ${r.hp}%`;
}

// ------------------------------------------------------------------------------------------- one-time tips (item 7)
/** Seconds as shown: 3, 4.5, 1.8 (Normal, Slow, Fast). */
const secs = (s: number) => Math.round(s * 10) / 10;
export const TIP = {
  hurt: "Damage! Pick a villager, then Repair (V).",
  bar: "The gate can't shut: vampires can walk in. Repair it (V).",
  sabotage: (s: number) => `Break the gate (B): stand still ${secs(s)} s. A hit stops you.`,
} as const;
/** How long a tip must have been on screen before it is done (ms): one hidden by a sighting comes back after it. */
export const TIP_SEEN_MS = 8000;
/** Lines each shown once a match, one at a time, until each has been on screen TIP_SEEN_MS. */
export class OnceTips {
  private said = new Set<string>();
  private queue: string[] = [];
  private seen = 0;
  /** Queues `text` once a match under `key`; `first`: ahead of those waiting. Returns whether it is new. */
  add(key: string, text: string, first = false): boolean {
    if (this.said.has(key)) return false;
    this.said.add(key);
    if (first) { this.queue.unshift(text); this.seen = 0; } else this.queue.push(text);
    return true;
  }
  /** `key`'s line is no longer needed (another line has said it): never shown, or gone at once. */
  skip(key: string, text: string) {
    this.said.add(key);
    const i = this.queue.indexOf(text);
    if (i >= 0) this.queue.splice(i, 1);
    if (i === 0) this.seen = 0;
  }
  /** `key`'s line has lost its moment: gone, and unless it was read already it may be added again. */
  drop(key: string, text: string) {
    const i = this.queue.indexOf(text);
    if (i < 0) return;
    if (i > 0 || !this.seen) this.said.delete(key);
    this.queue.splice(i, 1);
    if (i === 0) this.seen = 0;
  }
  get line(): string | null { return this.queue[0] ?? null; }
  /** Once a frame: `shown` = the text the hint slot shows now, `ms` since the last frame. */
  step(shown: string | null, ms: number) {
    if (!this.queue.length || shown !== this.queue[0]) return;
    this.seen += ms;
    if (this.seen >= TIP_SEEN_MS) { this.queue.shift(); this.seen = 0; }
  }
}

// ------------------------------------------------------------------------------------------ the vampire's sabotage
/** fang_sabotage SABOTAGE_S (x the time factor) and its reach from the footprint (MELEE_R); the tip's distance. */
export const SABOTAGE_S = 3, SABOTAGE_R = 2, SABOTAGE_TIP_R = 10;
/** The nearest finished gate or brazier this side remembers within `r` m (whole ones first), or null. */
export function sabotageTarget(rows: readonly BuildingRow[], x: number, y: number, r = SABOTAGE_TIP_R): BuildingRow | null {
  let best: BuildingRow | null = null, bd = Infinity;
  for (const b of rows) {
    if ((b.kind !== "gate" && b.kind !== "brazier") || !standing(b)) continue;
    const d = rectDist(b, x, y);
    if (d > r) continue;
    const rank = d + (b.sab ? 100 : 0);
    if (rank < bd) { bd = rank; best = b; }
  }
  return best;
}
export interface SabTile { icon: "breakbar" | "spill"; label: string; why: string | null; bid: number | null }
/** The tile's details, `s` = the channel at this match's speed. */
export const sabDesc = (s: number) => `night: at a gate, break its bar so it can't be shut; at a brazier, tear it down. Stand still ${secs(s)} s: a hit or a step stops it`;
/** The one sabotage tile: Break bar by a gate, Tear down by a brazier; `why` it can't act now (the server's words); `bid`
 *  null: nothing to ask the server for (nothing there, or already broken). */
export function sabotageTile(rows: readonly BuildingRow[], self: Pt | null, night: boolean): SabTile {
  const t = self ? sabotageTarget(rows, self.x, self.y) : null, brazier = t?.kind === "brazier";
  const why = !night ? "Only at night" : !t ? "Stand at a gate or a brazier" : t.sab ? (brazier ? "It is down already" : "Its bar is broken already")
    : self && rectDist(t, self.x, self.y) > SABOTAGE_R ? "Get closer to break it" : null;
  return { icon: brazier ? "spill" : "breakbar", label: brazier ? "Tear down" : "Break bar", why, bid: t && !t.sab ? t.bid : null };
}
/** Your own work is done: the gate stands open. */
export const WAY_IN = "The way in is open.";
/** The channel as the own vampire's view shows it (act "sabotage"): the client times it from the first view on. */
export class Channel {
  private at = -1;
  private hp = 0;
  private hit = false;
  kind: Kind = "gate";
  /** Per view: `on` while the act runs, `kind` of the building it stands at, `now` (s), `hp` its blood. Returns
   *  whether a channel ended with this view. */
  set(on: boolean, kind: Kind | undefined, now: number, hp = 0): boolean {
    const ran = this.at >= 0;
    this.hit = ran && hp < this.hp;
    this.hp = hp;
    if (!on) this.at = -1;
    else if (!ran) { this.at = now; this.kind = kind ?? "gate"; }
    return ran && !on;
  }
  /** Why it ended, when the building didn't give way: a blow (blood lost in the same view) or a step. */
  get stopped(): string { return this.hit ? "A hit stopped you. Start again (B)." : "You moved: it stopped. Start again (B)."; }
  /** 0..1 of the channel (`len` = SABOTAGE_S x the time factor), or null when none runs. */
  frac(now: number, len: number): number | null { return this.at < 0 ? null : Math.max(0, Math.min(1, (now - this.at) / len)); }
  /** The status box's line, whole seconds: "Breaking the bar: 2 s. Stand still, one hit stops you." */
  line(now: number, len: number): string | null {
    if (this.at < 0) return null;
    const s = Math.max(1, Math.ceil(len - (now - this.at)));
    return `${this.kind === "brazier" ? "Tearing the brazier down" : "Breaking the bar"}: ${s} s. Stand still, one hit stops you.`;
  }
}

// ------------------------------------------------------------------------------- where the body is drawn at its work
/** Contact points of the clips (docs/art/of-fire-and-fang-repairs.md, step 13): the mallet meets the work `ahead` m in
 *  front and `side` m to the right; the vampire's hands close on it straight ahead. `up`: that height. */
export const WORK_REACH: Record<string, { ahead: number; side: number; up: number }> = {
  "fang-worker": { ahead: 0.65, side: 0.13, up: 1.18 }, "fang-worker-girl": { ahead: 0.66, side: 0.12, up: 1.12 },
  "fang-vampire": { ahead: 0.73, side: 0, up: 1.24 }, "fang-vampire-s3": { ahead: 0.73, side: 0, up: 1.24 },
};
/** A torn-down brazier is only its stand, 0.86 m high: the repair blow (1.15 m) would pass over it. It is mended with the
 *  `build` clip, whose mallet comes down lower; its contact points. */
export const LOW_REACH: typeof WORK_REACH = { "fang-worker": { ahead: 0.6, side: 0.13, up: 0.7 }, "fang-worker-girl": { ahead: 0.64, side: 0.14, up: 0.46 } };
const isLow = (b: BuildingRow | null | undefined) => b?.kind === "brazier" && !!b.sab;
/** The clip a body mends `b` with. */
export const mendClip = (b: BuildingRow | null | undefined) => (isLow(b) ? "build" : "repair");
/** The mending clips' blows (s, clip time) and their night rate (fang_repair MEND_NIGHT: the work goes half as fast). */
export const REPAIR_BLOWS = [0.5, 1.2333] as const, LOW_BLOWS = [0.4667, 1.3667] as const, REPAIR_NIGHT = 0.5;
/** VS: the smith's clip (1.8 s) meets the anvil at these. */
export const SMITH_BLOWS = [0.5, 1.0] as const;
const HAMMER: Record<string, readonly number[] | undefined> = { repair: REPAIR_BLOWS, build: LOW_BLOWS, smith: SMITH_BLOWS };
/** Whether the clip's time passed a blow between two frames (`was` > `t`: it looped). */
export function blowIn(was: number, t: number, at: readonly number[] = REPAIR_BLOWS): boolean {
  for (let i = 0; i < at.length; i++) {
    const b = at[i];
    if (t >= was ? was < b && b <= t : was < b || b <= t) return true;
  }
  return false;
}
/** One frame of a body's hammering: `have` the clip playing, `t` its time. The blows are timed from the start of the
 *  hammering loop alone (`repair`, `build` at a torn-down brazier, `smith` at the anvil), never from when the unit's state changed: any way
 *  in (a walk-up, a lead-in clip) is silent. */
export function blowStep(w: { clipT: number; on?: string }, have: string, t: number): boolean {
  const at = HAMMER[have], loop = at ? have : "";
  if (loop !== (w.on ?? "")) { w.on = loop; w.clipT = 0; } // from one hammering to another
  const now = at ? t : 0, hit = !!at && blowIn(w.clipT, now, at);
  w.clipT = now;
  return hit;
}
/** A body is drawn at most this far from its server spot (m), walking the last step in at its own pace; farther off
 *  (a ring piece with no cell beside it) it stays on its spot, turned to the work. */
export const WORK_DRAW_MAX = 2.7;
/** Closer to its stand than this (m) the body stops walking and works. */
export const WORK_AT = 0.12;

/** The solid parts of a building at mallet height in the model's own frame, [centre x, centre z, half x, half z]
 *  (measured on the models, fangRepair.test.ts). `inside`: the worker stands on the leaves' side (+z) of a gate. */
const S = (x: number, z: number, hx: number, hz: number): readonly number[] => [x, z, hx, hz];
const SOLID = {
  wall: [S(0, -0.12, 1.87, 0.14)], wallWrecked: [S(-1.385, -0.12, 0.485, 0.14), S(0.785, -0.12, 1.085, 0.14)], /* two logs knocked out */ wallStone: [S(0, 0, 1.9, 0.3)],
  gate: [S(-1.85, 0, 0.12, 0.2), S(1.85, 0, 0.12, 0.2)], gateStone: [S(-1.65, 0, 0.3, 0.3), S(1.65, 0, 0.3, 0.3)],
  gateShut: [S(0, 0, 1.3, 0.04)], gateShutStone: [S(0, 0, 0.95, 0.04)],
  tower: [S(-1.32, -1.32, 0.12, 0.17), S(1.32, -1.32, 0.12, 0.17), S(1.32, 1.32, 0.12, 0.17), S(-1.32, 1.32, 0.12, 0.17)], towerStone: [S(0, 0, 1.45, 1.5)],
  torch: [S(0, 0, 0.06, 0.06)], brazier: [S(0, 0, 0.24, 0.24)], brazierDown: [S(0, 0, 0.22, 0.22)],
  bell: [S(-0.72, 0, 0.1, 0.1), S(0.72, 0, 0.1, 0.1)], storehouse: [S(-0.5, 0, 2.6, 1.8)],
  forge: [S(-1.6, -0.68, 0.14, 0.97), S(1.6, -0.22, 0.14, 1.42), S(0, -1.65, 1.65, 0.08), S(-1.6, 1.5, 0.1, 0.1)], /* side walls (the left one as far as it stays whole), back wall, the front post */
} as const;
function solidsOf(b: BuildingRow, tearing: boolean): readonly (readonly number[])[] {
  switch (b.kind) {
    case "wall": return b.stone ? SOLID.wallStone : b.hp < 50 ? SOLID.wallWrecked : SOLID.wall;
    case "gate": return tearing ? (b.stone ? SOLID.gateShutStone : SOLID.gateShut) : b.stone ? SOLID.gateStone : SOLID.gate; // it stands open for a villager: the posts
    case "tower": return b.stone ? SOLID.towerStone : SOLID.tower;
    case "brazier": return b.sab ? SOLID.brazierDown : SOLID.brazier;
    default: return SOLID[b.kind];
  }
}
/** Where the bowl of a torn-down brazier lies (radians from the model's +z toward +x; art/fangBuildings bowlSide, kept
 *  equal by a test), and how far round from it a body has to stand clear of the bowl and its coals. */
const bowlAt = (f: number, wreck: boolean) => ((f % 2 !== 0) === wreck ? 1 : -1) * (40 * Math.PI) / 180 - (f * Math.PI) / 2;
export const BOWL_CLEAR = (62 * Math.PI) / 180;
/** A brazier is round, so it is struck on a circle, `r` m from its middle: the torn-down stand, or the bowl by its tilt
 *  (measured at mallet height): the raised side of the rim, and the low one the mallet comes in over. */
function brazierR(b: BuildingRow, nx: number, nz: number): number {
  if (b.sab) return 0.24;
  if (b.hp >= 100) return 0.4;
  const high = (nx - nz) * Math.SQRT1_2 > 0.13, wreck = b.hp < 50;
  return high ? (wreck ? 0.3 : 0.36) : wreck ? 0.27 : 0.19; // (VS step 20: 3 and 13 cm further out, his free hand off the coals)
}
/** workStand's results: no reach known for the model, too far (its own spot, facing the work), at the work. */
export const WORK_NONE = 0, WORK_FACE = 1, WORK_CONTACT = 2;
/** Where a body of `model` at server spot (x, y) is drawn so that its blow (or grip) meets building `b`: into `out`,
 *  `a` degrees (ccw from east). No allocation. */
export function workStand(x: number, y: number, model: string, b: BuildingRow, tearing: boolean, out: { x: number; y: number; a: number }): number {
  const reach = (!tearing && isLow(b) ? LOW_REACH : WORK_REACH)[model];
  if (!reach) return WORK_NONE;
  // into the model's frame: yaw f x 90 deg (map x = east, y = north; the model's +z faces south at f 0)
  const f = facingOf(b), c = f === 0 ? 1 : f === 2 ? -1 : 0, s = f === 1 ? 1 : f === 3 ? -1 : 0;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, wx = x - cx, wz = -(y - cy);
  const lx = wx * c - wz * s, lz = wx * s + wz * c;
  const list = solidsOf(b, tearing);
  let best = Infinity, tx = 0, tz = 0, nx = 0, nz = 1;
  for (let i = 0; i < list.length; i++) {
    const r = list[i];
    if (b.kind === "gate" && b.sab && !tearing && lz > 0 && r[0] > 0) continue; // the torn right leaf hangs before that post
    const px = Math.max(r[0] - r[2], Math.min(r[0] + r[2], lx)), pz = Math.max(r[1] - r[3], Math.min(r[1] + r[3], lz));
    const dx = lx - px, dz = lz - pz, d = Math.hypot(dx, dz);
    if (d >= best) continue;
    best = d; tx = px; tz = pz;
    if (d > 1e-6) { nx = dx / d; nz = dz / d; }
  }
  if (b.kind === "brazier" && !tearing) {
    const d = Math.hypot(lx, lz) || 1;
    nx = lx / d; nz = lz / d;
    if (b.sab) { // on the bowl's side: beside it, not in it
      const at = bowlAt(f, b.hp < 50), off = Math.atan2(nx, nz) - at, q = Math.atan2(Math.sin(off), Math.cos(off));
      if (Math.abs(q) < BOWL_CLEAR) { const to = at + (q < 0 ? -BOWL_CLEAR : BOWL_CLEAR); nx = Math.sin(to); nz = Math.cos(to); }
    }
    const r = brazierR(b, nx, nz);
    tx = nx * r; tz = nz * r;
  }
  const ox = nx * c + nz * s, oz = -nx * s + nz * c; // outward from the work, back in map axes: (ox, -oz)
  const hx = -ox, hy = oz; // the heading, toward the work
  const mx = cx + tx * c + tz * s, my = cy - (-tx * s + tz * c); // the point struck
  out.a = (Math.atan2(hy, hx) * 180) / Math.PI;
  const sx = mx - hx * reach.ahead - hy * reach.side, sy = my - hy * reach.ahead + hx * reach.side; // his right is (hy, -hx)
  if (Math.hypot(sx - x, sy - y) > WORK_DRAW_MAX) { out.x = x; out.y = y; return WORK_FACE; }
  out.x = sx; out.y = sy;
  return WORK_CONTACT;
}
/** VS: where the smith at server spot (x, y) stands, exactly before the anvil (forgeStand), into `out`; false: no finished
 *  forge known there. No allocation. */
export function smithStand(rows: readonly BuildingRow[], x: number, y: number, out: { x: number; y: number; a: number }): boolean {
  for (let i = 0; i < rows.length; i++) {
    const b = rows[i];
    if (b.kind !== "forge" || b.stage < 3 || b.hp <= 0) continue;
    const s = FORGE_STAND[facingOf(b)], sx = (b.x0 + b.x1) / 2 + s[0], sy = (b.y0 + b.y1) / 2 + s[1];
    if (Math.hypot(sx - x, sy - y) > 1) continue;
    out.x = sx; out.y = sy; out.a = s[2];
    return true;
  }
  return false;
}
/** What a body carries over from its work: its server spot at the last frame, its server heading as it worked, how far its
 *  drawn heading is off that (degrees), and whether it has moved or turned since. */
export interface Rest { on: boolean; x: number; y: number; a: number; off: number; free: boolean }
export const newRest = (): Rest => ({ on: false, x: 0, y: 0, a: 0, off: 0, free: false });
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
/** The drawn heading comes round to the server's at this rate (degrees a second) once the body moves or turns. */
export const REST_TURN = 540;
/** workPose's answer: the drawn heading, and whether the body is on its last steps in. */
export const POSE = { a: 0, run: false };
/** One frame of a body at its work (`work`: workStand put its stand in `at`), or after it: work done, it stays where it
 *  worked, facing it, whatever its state (idle, hit, dead), while its server spot stays put. Once that moves, the offset
 *  goes with half of each step, so the body never slides on the spot or back. Moves `o`, sets POSE; no allocation. */
export function workPose(o: { ox: number; oy: number }, r: Rest, x: number, y: number, a: number, work: number, at: { x: number; y: number; a: number }, dt: number): void {
  if (work) {
    const tx = at.x - x, ty = at.y - y, dx = tx - o.ox, dy = ty - o.oy;
    POSE.run = Math.hypot(dx, dy) > WORK_AT;
    POSE.a = POSE.run ? (Math.atan2(dy, dx) * 180) / Math.PI : at.a;
    chopEase(o, tx, ty, dt);
    r.on = true; r.free = false; r.a = a; r.off = wrap(POSE.a - a);
  } else {
    const m = Math.hypot(x - r.x, y - r.y), len = Math.hypot(o.ox, o.oy), k = len <= m / 2 ? 0 : 1 - m / 2 / len;
    o.ox *= k; o.oy *= k;
    if (m > 1e-3 || Math.abs(wrap(a - r.a)) > 1) r.free = true;
    if (r.free) { const t = REST_TURN * dt; r.off = Math.abs(r.off) <= t ? 0 : r.off - Math.sign(r.off) * t; }
    POSE.run = false; POSE.a = a + r.off;
    if (!k && !r.off) r.on = false;
  }
  r.x = x; r.y = y;
}
/** Where a body is drawn this frame, off its server spot: one way in for every kind of work. Mending, tearing or at the
 *  anvil (`work`, its stand in `at`), or resting after it: workPose, true (POSE holds the heading and the last steps in); a
 *  chopper eases to its trunk (`chop`), everybody else back to the server's spot: false. */
export function placeStep(o: { ox: number; oy: number }, rest: Rest | undefined, u: { x: number; y: number; a: number; state: number }, work: number,
  at: { x: number; y: number; a: number }, chop: { x: number; y: number } | null, dt: number): boolean {
  if (chop || !rest || !(work || rest.on)) {
    if (rest) rest.on = false;
    chopEase(o, chop ? chop.x - u.x : 0, chop ? chop.y - u.y : 0, dt);
    return false;
  }
  workPose(o, rest, u.x, u.y, u.a, work, at, dt);
  if (work && u.state === STATE.forging) { POSE.run = false; POSE.a = at.a; } // VS: the server put him there: the last few cm without a step
  return true;
}
/** The building a mending or tearing unit works on: the server turns it to the building's centre, so among those near
 *  enough the one its heading `a` points at (ties: the nearer). `tearing`: whole gates and braziers only. */
export function workBuilding(rows: readonly BuildingRow[], x: number, y: number, a: number, tearing: boolean): BuildingRow | null {
  let best: BuildingRow | null = null, bs = 40;
  for (let i = 0; i < rows.length; i++) {
    const b = rows[i];
    if (b.stage < 3 || b.hp <= 0) continue;
    if (tearing ? b.kind !== "gate" && b.kind !== "brazier" : false) continue;
    const d = rectDist(b, x, y);
    if (d > (tearing ? SABOTAGE_R + 0.6 : 4)) continue;
    let da = Math.abs((Math.atan2((b.y0 + b.y1) / 2 - y, (b.x0 + b.x1) / 2 - x) * 180) / Math.PI - a) % 360;
    if (da > 180) da = 360 - da;
    const score = da + 3 * d + (!tearing && !isHurt(b) ? 10 : 0);
    if (score < bs) { bs = score; best = b; }
  }
  return best;
}
