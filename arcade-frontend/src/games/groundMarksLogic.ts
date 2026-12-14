// Shroom World's ground keeps the damage (owner 2026-12-08: "the ground should look like it's been hit before. if its
// by an archer, there might be a few arrows and some holes in the ground. If it's a grenade then it should look blown
// up"; brief docs/art/shroom-world.md step 10). The WebGL- and canvas-free part: a fixed pool of marks (holes, stuck
// arrows, craters) with lifetimes, a hard cap (tech D4: 150 per client, the oldest fade out first, nothing allocated
// per spawn once the pool is built), where a volley's shots land, and how a stuck arrow stands.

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

  /** Expired marks free their slots. */
  update(now: number) { for (const m of this.marks) if (m.live && now >= m.die) m.live = false; }

  clear() { for (const m of this.marks) m.live = false; }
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
 *  the last part of the fuse; the dragon's heat glow spreads from the centre to the blast radius over the whole fuse. */
export function shadowTell(fz: number, blasting: boolean): number {
  if (blasting) return 0;
  return Math.max(0, Math.min(1, (fz - 0.65) / 0.35));
}
export function heatTell(fz: number, blasting: boolean): number {
  return blasting ? 1 : Math.max(0, Math.min(1, fz));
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
