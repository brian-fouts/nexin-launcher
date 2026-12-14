// Shroom World's ground keeps the damage (owner 2026-12-08: "the ground should look like it's been hit before. if its
// by an archer, there might be a few arrows and some holes in the ground. If it's a grenade then it should look blown
// up"; brief docs/art/shroom-world.md step 10). The WebGL- and canvas-free part: a fixed pool of marks (holes, stuck
// arrows, craters) with lifetimes, a hard cap (tech D4: 150 per client, the oldest fade out first, nothing allocated
// per spawn once the pool is built), where a volley's shots land, how a stuck arrow stands, and the arrows on the string
// or in the air (Flights, step 8: they land as a hole and maybe a stuck arrow).
import { FLIGHT_CAP, flightPose, nockedPose, planArc, settleTime, SHOOT, type FlightPath, type Pose } from "./arrowFlightLogic";
import { DRAGON_JET_FZ, dragonJetReach } from "./breathFxLogic";

export const KIND = { hole: 0, arrow: 1, crater: 2 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];

/** How long each mark lies there (ms), then how long it fades out; the cap on live marks (D4). */
export const LIFE: Record<Kind, number> = { 0: 45_000, 1: 45_000, 2: 60_000 };
export const FADE = 2_000;
export const CAP = 150;
/** A crater's centre glows and smokes this long (ms), then it has cooled to char. */
export const FRESH = 3_000;
/** Live marks above CAP - HEADROOM start fading the oldest, so a full pool recycles faded marks, not visible ones. */
export const HEADROOM = 8;
/** Share of an archer's shots that leave the arrow standing (the rest leave only a hole): a few arrows, more holes. */
export const STICK = 0.4;

export type Mark = {
  live: boolean; kind: Kind; seq: number;
  x: number; y: number; // world units (a tile is 32)
  born: number; die: number; // ms: when it appeared, when it's gone (fades over the last FADE)
  rot: number; // sprite turn (radians)
  size: number; // world units: hole diameter, crater (scorch) radius, arrow length
  v: number; // sprite variant
  ang: number; // arrows: the direction it flew (radians, 2D world, 0 = +x)
  tilt: number; // arrows: elevation of the shaft above the ground (radians)
  bury: number; // arrows: share of the length in the ground
};

const blank = (): Mark => ({ live: false, kind: 0, seq: 0, x: 0, y: 0, born: 0, die: 0, rot: 0, size: 0, v: 0, ang: 0, tilt: 0, bury: 0 });

export class MarkPool {
  readonly marks: Mark[];
  /** Arrows on the string or in the air (step 8): they become marks when they land. */
  readonly flights = new Flights();
  private seq = 0;
  constructor(readonly cap = CAP, private readonly rng: () => number = Math.random) {
    this.marks = Array.from({ length: cap }, blank);
  }

  /** Live marks (fading ones too). */
  count(): number { let n = 0; for (const m of this.marks) if (m.live) n++; return n; }

  /** A new mark: a free slot, else the oldest one is recycled. Returns the slot (filled in by the caller). */
  spawn(kind: Kind, x: number, y: number, now: number): Mark {
    let m: Mark | null = null, oldest: Mark | null = null;
    for (const s of this.marks) {
      if (!s.live) { m = s; break; }
      if (!oldest || s.seq < oldest.seq) oldest = s;
    }
    m ??= oldest!;
    m.live = true; m.kind = kind; m.seq = ++this.seq; m.x = x; m.y = y; m.born = now; m.die = now + LIFE[kind] + FADE;
    m.rot = this.rng() * Math.PI * 2; m.v = Math.floor(this.rng() * 4); m.size = 0; m.ang = 0; m.tilt = 0; m.bury = 0;
    this.trim(now);
    return m;
  }

  /** Over CAP - HEADROOM live and not fading: the oldest of them start to fade now (oldest fade first). */
  private trim(now: number) {
    let solid = 0;
    for (const s of this.marks) if (s.live && s.die - FADE > now) solid++;
    let over = solid - (this.cap - HEADROOM);
    while (over > 0) {
      let oldest: Mark | null = null;
      for (const s of this.marks) if (s.live && s.die - FADE > now && (!oldest || s.seq < oldest.seq)) oldest = s;
      if (!oldest) return;
      oldest.die = now + FADE;
      over--;
    }
  }

  /** Expired marks free their slots; arrows that landed leave their marks. */
  update(now: number) {
    for (const m of this.marks) if (m.live && now >= m.die) m.live = false;
    this.flights.land(this, now);
  }

  clear() { for (const m of this.marks) m.live = false; this.flights.clear(); }
}

/** How visible a mark is at `now` (1, fading to 0 over its last FADE ms). */
export function markAlpha(m: Mark, now: number): number {
  if (!m.live) return 0;
  return Math.max(0, Math.min(1, (m.die - now) / FADE));
}

/** How hot a crater still is (1 when it lands, 0 once cooled after FRESH ms). */
export function heat(m: Mark, now: number): number {
  return m.kind === KIND.crater ? Math.max(0, 1 - (now - m.born) / FRESH) : 0;
}

/** A point inside the blast circle (radius `r`, kept a little inside its edge) that `ok` accepts (on the path, off the
 *  checkpoint bands), or null after a few tries. */
export function scatter(rng: () => number, cx: number, cy: number, r: number, ok: (x: number, y: number) => boolean): [number, number] | null {
  for (let k = 0; k < 6; k++) {
    const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * r * 0.85;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    if (ok(x, y)) return [x, y];
  }
  return null;
}

/** One archer shot (an arrow from the post `sx, sy` onto the spot `hx, hy`, blast radius `r`, tile `T`): a small
 *  hole somewhere in the circle and, for STICK of the shots, the arrow standing in it, leaning back toward the archer.
 *  Returns the hole (where it hit), or null if no spot in the circle is on the path. */
export function archerShot(pool: MarkPool, rng: () => number, now: number, sx: number, sy: number, hx: number, hy: number,
  r: number, T: number, ok: (x: number, y: number) => boolean): Mark | null {
  const p = scatter(rng, hx, hy, r, ok);
  if (!p) return null;
  const hole = pool.spawn(KIND.hole, p[0], p[1], now);
  hole.size = T * (0.08 + 0.04 * rng());
  if (rng() >= STICK) return hole;
  const a = pool.spawn(KIND.arrow, p[0], p[1], now);
  a.ang = Math.atan2(p[1] - sy, p[0] - sx) + (rng() - 0.5) * 0.5;
  // steep and mostly buried (docs/art/shroom-world.md step 8): ~0.2 T of shaft shows, so a short stick with a tuft,
  // not a pole with a pennant
  a.tilt = (TILT[0] + (TILT[1] - TILT[0]) * rng()) * Math.PI / 180;
  a.bury = 1 - (SHOWN[0] + (SHOWN[1] - SHOWN[0]) * rng()) / ARROW_LEN;
  a.size = ARROW_LEN * T;
  return hole;
}

const POSE: Pose = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 }, ARC = { H: 0, land: 0 };

/** Looses the arrow nocked in slot `i` at `now` (aimed at the spot `hx`, `hy`, blast radius `r`, tile `T`) to land `dur` ms later: one arrow per shot, onto a point in the circle that `ok`
 *  accepts (it leaves a hole there and, for STICK of the shots, stands in it, steep and leaning back toward the
 *  archer); with no such point it flies to the spot's centre and drives fully in, leaving nothing. */
export function archerLoose(pool: MarkPool, i: number, rng: () => number, now: number, dur: number, hx: number, hy: number, r: number, T: number, ok: (x: number, y: number) => boolean) {
  const fl = pool.flights, f = fl.slots[i];
  f.clip = SHOOT.release;
  fl.pose(i, now, POSE);
  const p = scatter(rng, hx, hy, r, ok);
  f.ex = p ? p[0] : hx; f.ez = p ? p[1] : hy;
  f.hole = p ? T * (0.08 + 0.04 * rng()) : 0;
  f.stick = !!p && rng() < STICK;
  f.size = ARROW_LEN * T;
  f.bury = 1 - (SHOWN[0] + (SHOWN[1] - SHOWN[0]) * rng()) / ARROW_LEN;
  f.dur = dur;
  fl.loose(i, now, POSE);
  // the arc: aimed to land at a random stuck angle, steep (planArc), then stuck at that landing angle (within TILT)
  const D = Math.hypot(f.ex - f.sx, f.ez - f.sz);
  planArc(D, f.sy, (TILT[0] + (TILT[1] - TILT[0]) * rng()) * Math.PI / 180, ARC);
  f.H = ARC.H;
  f.tilt = Math.min(TILT[1], Math.max(TILT[0], ARC.land * 180 / Math.PI)) * Math.PI / 180;
  f.ang = Math.atan2(f.ez - f.sz, f.ex - f.sx);
  const c = Math.cos(f.tilt);
  f.sdx = Math.cos(f.ang) * c; f.sdz = Math.sin(f.ang) * c; f.sdy = -Math.sin(f.tilt);
}

/** One dragon blast on the spot (radius `r`): a crater, its scorch out to 1.2 r. */
export function dragonBlast(pool: MarkPool, rng: () => number, now: number, hx: number, hy: number, r: number) {
  const m = pool.spawn(KIND.crater, hx + (rng() - 0.5) * r * 0.2, hy + (rng() - 0.5) * r * 0.2, now);
  m.size = r * 1.2;
}

/** An arrow's whole length in tiles, the same in flight and stuck. */
export const ARROW_LEN = 0.7;
/** A stuck arrow's shaft above the path (tiles) and its angle from the ground (degrees), leaning back toward the
 *  archer (brief step 8: about 0.2 T showing, 60-75 deg). */
export const SHOWN = [0.17, 0.23] as const;
export const TILT = [60, 75] as const;

/** Where a stuck arrow is in the 3D layer (x, z = world x, y; up = +y): its nock and the unit vector to its head;
 *  while it fades it sinks into the ground. Writes into `out` (no allocation). */
export function arrowPose(m: Mark, now: number, out: { x: number; y: number; z: number; dx: number; dy: number; dz: number }) {
  const c = Math.cos(m.tilt), s = Math.sin(m.tilt);
  out.dx = Math.cos(m.ang) * c; out.dz = Math.sin(m.ang) * c; out.dy = -s; // head forward along the flight, down
  const bury = m.bury + (1 - m.bury) * (1 - markAlpha(m, now));
  const above = m.size * (1 - bury); // nock this far back up the shaft from where it enters the ground
  out.x = m.x - out.dx * above; out.y = -out.dy * above; out.z = m.y - out.dz * above;
  return out;
}

/** Ground tells before impact, from a hazard's fuse (fz 0..1) and blast flag: the archer's falling shadow grows over
 *  the last part of the fuse; the dragon's heat glow spreads from the centre to the blast radius over the whole fuse
 *  (its hot core only once the dragon breathes). */
export function shadowTell(fz: number, blasting: boolean): number {
  if (blasting) return 0;
  return Math.max(0, Math.min(1, (fz - 0.65) / 0.35));
}
export function heatTell(fz: number, blasting: boolean): number {
  if (blasting) return 1;
  // a soft glow (no hot core: k <= 0.4) until the dragon's jet gets to the spot; the core heats up as the flame lands
  // (its last fifth of the way), so no flash shows on the ground before the fire does (art-director, L5)
  if (fz < DRAGON_JET_FZ) return Math.max(0, 0.4 * fz / DRAGON_JET_FZ);
  return 0.4 + 0.6 * Math.max(0, Math.min(1, (dragonJetReach(fz, false) - 0.8) / 0.2));
}

/** The path's area (every non-void tile) as horizontal runs [row, first col, length], for clipping the marks to it
 *  (built once per level). */
export function pathRuns(map: string[]): [number, number, number][] {
  const out: [number, number, number][] = []; // row, first col, length
  map.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      if (row[c] === "#") { c++; continue; }
      const c0 = c;
      while (c < row.length && row[c] !== "#") c++;
      out.push([r, c0, c - c0]);
    }
  });
  return out;
}

// ---------------------------------------------------------------- arrows on the string and in the air (step 8)
export const FLIGHT_STATE = { free: 0, nocked: 1, flying: 2 } as const;

/** One arrow slot: nocked in an archer's hands (her post `ax`, `az`, facing `hd`, her shoot clip at `clip`), then
 *  flying (FlightPath) until it lands: a hole at the spot (`hole` > 0: its size) when it arrives, and once it has
 *  settled a stuck arrow (`stick`: its `ang`, `tilt`, `bury`) or nothing more (driven fully in). */
export type Flight = FlightPath & { state: number; ax: number; az: number; hd: number; clip: number; hole: number; holed: boolean;
  ang: number; tilt: number };

const blankFlight = (): Flight => ({ state: 0, ax: 0, az: 0, hd: 0, clip: 0, hole: 0, holed: false, ang: 0, tilt: 0, sx: 0, sy: 0, sz: 0,
  d0x: 0, d0y: 0, d0z: 1, ex: 0, ez: 0, H: 0, t0: 0, dur: 1, size: 1, stick: false, bury: 0, sdx: 0, sdy: -1, sdz: 0 });

/** At most FLIGHT_CAP arrows on strings and in the air, all made up front (no allocation per shot or frame). */
export class Flights {
  readonly slots: Flight[] = Array.from({ length: FLIGHT_CAP }, blankFlight);

  /** A free slot for an arrow `size` long put on the string, or -1 if all FLIGHT_CAP are in use (that shot draws no
   *  arrow). */
  nock(ax: number, az: number, hd: number, clip: number, size: number): number {
    let i = 0;
    while (i < this.slots.length && this.slots[i].state !== FLIGHT_STATE.free) i++;
    if (i === this.slots.length) return -1;
    const f = this.slots[i];
    f.state = FLIGHT_STATE.nocked; f.ax = ax; f.az = az; f.hd = hd; f.clip = clip; f.size = size;
    return i;
  }

  /** Arrows in use (nocked or flying). */
  count(): number { let n = 0; for (const f of this.slots) if (f.state !== FLIGHT_STATE.free) n++; return n; }

  free(i: number) { if (i >= 0) this.slots[i].state = FLIGHT_STATE.free; }

  /** Slot `i` (nocked) is loosed at `now` from its nocked pose at the release frame, at the spot `ex`, `ez`: the caller
   *  has filled in the rest of its FlightPath (arc, timing, what it leaves). */
  loose(i: number, now: number, pose: Pose) {
    const f = this.slots[i];
    f.state = FLIGHT_STATE.flying; f.holed = false; f.t0 = now;
    f.d0x = pose.dx; f.d0y = pose.dy; f.d0z = pose.dz;
    f.sx = pose.x + pose.dx * f.size; f.sy = pose.y + pose.dy * f.size; f.sz = pose.z + pose.dz * f.size; // its head
  }

  /** Arrows that arrived leave their hole; once settled, their stuck arrow (and free the slot). */
  land(pool: MarkPool, now: number) {
    for (const f of this.slots) {
      if (f.state !== FLIGHT_STATE.flying || now < f.t0 + f.dur) continue;
      if (!f.holed) {
        f.holed = true;
        if (f.hole > 0) pool.spawn(KIND.hole, f.ex, f.ez, now).size = f.hole;
      }
      if (now < f.t0 + f.dur + settleTime(f)) continue;
      f.state = FLIGHT_STATE.free;
      if (!f.stick) continue;
      const a = pool.spawn(KIND.arrow, f.ex, f.ez, now);
      a.ang = f.ang; a.tilt = f.tilt; a.bury = f.bury; a.size = f.size;
    }
  }

  /** The pose of slot `i` at `now` (nocked in the hands or flying), into `out`. */
  pose(i: number, now: number, out: Pose): Pose {
    const f = this.slots[i];
    return f.state === FLIGHT_STATE.nocked ? nockedPose(f.ax, f.az, f.hd, f.clip, out) : flightPose(f, now, out);
  }

  clear() { for (const f of this.slots) f.state = FLIGHT_STATE.free; }
}
