// The Chonk wading preview's made-up motion (chonkWadePreview.ts), pure so it can be tested: a chonk-0 and a chonk-6
// orc walking in from a bank, across the ford, turning, idling mid-river and walking out (and back); a chonk dragged off
// its bank by a hook into the water (spray and a foam trail, a splash where the drag ends); a chonk thrown (Giant's Arm)
// in an arc that lands in the water (a splash). Map as arcade-backend chonk.py (W 1628, H 612, river 540..1088, the
// fountain at 814, 306): the paths keep clear of it.

/** A leg of a path: walk to `to` at `speed` units/s, or stand still `hold` s. */
export type Leg = { to: [number, number]; speed: number } | { hold: number };
export type Path = { from: [number, number]; legs: Leg[] };

/** A path's length in time (s). */
export function pathTime(p: Path): number {
  let at = p.from, T = 0;
  for (const l of p.legs) {
    if ("hold" in l) { T += l.hold; continue; }
    T += Math.hypot(l.to[0] - at[0], l.to[1] - at[1]) / l.speed; at = l.to;
  }
  return T;
}

/** Where a looping path is at time t: x, y, heading (radians; kept through a hold) and whether it is walking. */
export function pathAt(p: Path, t: number): [number, number, number, boolean] {
  const T = pathTime(p);
  let u = ((t % T) + T) % T, at = p.from, head = 0;
  for (const l of p.legs) {
    if ("hold" in l) { if (u < l.hold) return [at[0], at[1], head, false]; u -= l.hold; continue; }
    const d = Math.hypot(l.to[0] - at[0], l.to[1] - at[1]), dur = d / l.speed;
    head = Math.atan2(l.to[1] - at[1], l.to[0] - at[0]);
    if (u < dur) { const f = u / dur; return [at[0] + (l.to[0] - at[0]) * f, at[1] + (l.to[1] - at[1]) * f, head, true]; }
    u -= dur; at = l.to;
  }
  return [at[0], at[1], head, false];
}

/** The two waders: in from a bank, across, a turn, an idle mid-river, out the far side, then back the other way. */
export const WADERS: { id: string; tm: number; r: number; lv: number; path: Path }[] = [
  { id: "c0", tm: 0, r: 22, lv: 0, path: { from: [430, 150], legs: [
    { to: [720, 140], speed: 72 }, { to: [905, 165], speed: 72 }, { to: [930, 228], speed: 60 }, { hold: 3 },
    { to: [1190, 190], speed: 72 }, { hold: 1.2 }, { to: [940, 110], speed: 72 }, { to: [700, 105], speed: 72 }, { to: [430, 150], speed: 72 }, { hold: 1 },
  ] } },
  { id: "c6", tm: 1, r: 40, lv: 6, path: { from: [1250, 470], legs: [
    { to: [985, 485], speed: 110 }, { to: [770, 505], speed: 110 }, { to: [715, 440], speed: 90 }, { hold: 3 },
    { to: [420, 445], speed: 110 }, { hold: 1.2 }, { to: [700, 545], speed: 110 }, { to: [1000, 535], speed: 110 }, { to: [1250, 470], speed: 110 }, { hold: 1 },
  ] } },
];

/** The drag: a thrower standing in the water hooks a chonk on the left bank and drags it in (through the mud into the
 *  ford), the hook lets go, the chonk wades back out to its bank and waits. */
export const DRAG = { thrower: [745, 362] as [number, number], victim: [470, 385] as [number, number], stop: [690, 365] as [number, number],
  r: 26, fly: 1230, pull: 380, walk: 80, rest: 1.5 };
export function dragPlan() {
  const [tx, ty] = DRAG.thrower, [vx, vy] = DRAG.victim, [sx, sy] = DRAG.stop;
  const tHit = Math.hypot(vx - tx, vy - ty) / DRAG.fly, tIn = tHit + Math.hypot(sx - vx, sy - vy) / DRAG.pull;
  const tHome = tIn + 0.6 + Math.hypot(sx - vx, sy - vy) / DRAG.walk;
  return { tHit, tIn, tHome, period: tHome + DRAG.rest };
}
const DP = dragPlan();
/** The dragged chonk (x, y, heading, dragged?) and the hook (null when not out) at scene time t. */
export function dragAt(t: number): { me: [number, number, number, boolean]; hook: [number, number] | null } {
  const u = t % DP.period, [tx, ty] = DRAG.thrower, [vx, vy] = DRAG.victim, [sx, sy] = DRAG.stop;
  const face = Math.atan2(ty - vy, tx - vx);
  if (u < DP.tHit) { const f = u / DP.tHit; return { me: [vx, vy, face, false], hook: [tx + (vx - tx) * f, ty + (vy - ty) * f] }; }
  if (u < DP.tIn) { const f = (u - DP.tHit) / (DP.tIn - DP.tHit), x = vx + (sx - vx) * f, y = vy + (sy - vy) * f; return { me: [x, y, face, true], hook: [x, y] }; }
  if (u < DP.tIn + 0.6) return { me: [sx, sy, face, false], hook: null };
  if (u < DP.tHome) { const f = (u - DP.tIn - 0.6) / (DP.tHome - DP.tIn - 0.6); return { me: [sx + (vx - sx) * f, sy + (vy - sy) * f, face + Math.PI, false], hook: null }; }
  return { me: [vx, vy, face, false], hook: null };
}

/** The throw (Giant's Arm): a chonk flung off the right bank in an arc (z, units up) that lands in the ford, then wades
 *  back out and waits. */
export const THROW = { from: [1215, 345] as [number, number], to: [945, 395] as [number, number], r: 30, flight: 0.75, peak: 110, walk: 85, rest: 1.6 };
export function throwPlan() {
  const tLand = THROW.flight, tHome = tLand + 0.8 + Math.hypot(THROW.to[0] - THROW.from[0], THROW.to[1] - THROW.from[1]) / THROW.walk;
  return { tLand, tHome, period: tHome + THROW.rest };
}
const TP = throwPlan();
/** The thrown chonk at scene time t: x, y, height z, heading, and whether it is in the air. */
export function throwAt(t: number): { x: number; y: number; z: number; a: number; air: boolean } {
  const u = t % TP.period, [x0, y0] = THROW.from, [x1, y1] = THROW.to, out = Math.atan2(y1 - y0, x1 - x0);
  if (u < TP.tLand) { const f = u / TP.tLand; return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, z: 4 * THROW.peak * f * (1 - f), a: out, air: true }; }
  if (u < TP.tLand + 0.8) return { x: x1, y: y1, z: 0, a: out, air: false };
  if (u < TP.tHome) { const f = (u - TP.tLand - 0.8) / (TP.tHome - TP.tLand - 0.8); return { x: x1 + (x0 - x1) * f, y: y1 + (y0 - y1) * f, z: 0, a: out + Math.PI, air: false }; }
  return { x: x0, y: y0, z: 0, a: out + Math.PI, air: false };
}
