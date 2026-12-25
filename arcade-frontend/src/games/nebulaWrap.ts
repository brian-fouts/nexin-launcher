// The wrapping map of Nexin Nebula in the browser: the same functions as arcade/games/nebula_wrap.py, checked against
// the same answers (nebulaWrap.fixture.json; docs/tech/nexin-nebula.md P7). Positions live in [0, MAP), differences in
// [-MAP / 2, MAP / 2). nebula* files never subtract, blend or compare raw positions: nebulaWrap.test.ts scans for it.
export const MAP = 6000;
export const HALF = MAP / 2;

/** The same place inside [0, MAP). JavaScript's % keeps the sign, and adding MAP to a tiny negative gives MAP itself. */
export function norm(v: number): number {
  let r = v % MAP;
  if (r < 0) r += MAP;
  return r > 0 && r < MAP ? r : 0;
}

/** From a to b the shortest way round, in [-HALF, HALF). */
export const diff = (a: number, b: number) => norm(b - a + HALF) - HALF;

export const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(diff(ax, bx), diff(ay, by));

/** The place t (0..1) of the way from a to b, the shortest way round. */
export const blend = (a: number, b: number, t: number) => norm(a + diff(a, b) * t);

/** The copy of p nearest to the camera, unwrapped: draw at this coordinate (P8). */
export const near = (cam: number, p: number) => cam + diff(cam, p);

/** Is (x, y) inside the box of half size (hw, hh) around (cx, cy)? */
export const inView = (cx: number, cy: number, x: number, y: number, hw: number, hh: number) =>
  Math.abs(diff(cx, x)) <= hw && Math.abs(diff(cy, y)) <= hh;

/** How far along (0..1) a point first comes within r of the origin, moving from (rx, ry) by (dx, dy); null = never.
 *  (rx, ry) is already a difference: take it with diff(). */
export function hit(rx: number, ry: number, dx: number, dy: number, r: number): number | null {
  const c = rx * rx + ry * ry - r * r;
  if (c <= 0) return 0;
  const b = rx * dx + ry * dy;
  if (b >= 0) return null;
  const a = dx * dx + dy * dy, disc = b * b - a * c;
  if (disc < 0) return null;
  const t = (-b - Math.sqrt(disc)) / a;
  return t <= 1 ? t : null;
}

/** `hit` for map positions: a point at (x, y) moving by (dx, dy) against a circle at (cx, cy). */
export const segCircle = (x: number, y: number, dx: number, dy: number, cx: number, cy: number, r: number) =>
  hit(diff(cx, x), diff(cy, y), dx, dy, r);
