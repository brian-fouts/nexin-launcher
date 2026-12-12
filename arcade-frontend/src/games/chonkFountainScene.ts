// The Chonk fountain preview's made-up motion (chonkFountainPreview.ts), pure so it can be tested: a hook thrown off
// the left bank that bounces off the fountain (a spark at the touch), a grapple that bites the rim and pulls its
// thrower to it, and a chonk-0 and a chonk-6 orc wading round it. Map as arcade-backend chonk.py (W 1628, H 612,
// river 540..1088); the fountain at the river's middle.
import { FOUNTAIN_R, hitDistance, reflectOff } from "./chonkFountainLogic";

export const FX = 814, FY = 306;
/** arcade-backend chonk.py HOOK_SPEED, HOOK_RANGE, HOOK_R; the grapple's flight and pull (ITEMS grapple). */
export const HOOK = { from: [470, 228] as [number, number], aim: [814, 286] as [number, number], speed: 1230, range: 818, r: 13, rest: 0.9 };
export const GRAPPLE = { from: [690, 505] as [number, number], flight: 1600, pull: 600, walk: 150, rest: 1.1, r: 13, me: 22 };

/** The thrown hook's path: out to the touch, off the stone, to the end of its range, back to the hand. */
export function hookPlan() {
  const [x0, y0] = HOOK.from, l = Math.hypot(HOOK.aim[0] - x0, HOOK.aim[1] - y0), dx = (HOOK.aim[0] - x0) / l, dy = (HOOK.aim[1] - y0) / l;
  const d1 = hitDistance(x0, y0, dx, dy, FX, FY, HOOK.r), hx = x0 + dx * d1, hy = y0 + dy * d1;
  const [rx, ry] = reflectOff(dx, dy, hx, hy, FX, FY), d2 = HOOK.range - d1, ex = hx + rx * d2, ey = hy + ry * d2;
  const back = Math.hypot(ex - x0, ey - y0);
  const tHit = d1 / HOOK.speed, tEnd = HOOK.range / HOOK.speed, tBack = tEnd + back / HOOK.speed;
  return { hx, hy, rx, ry, ex, ey, tHit, tEnd, tBack, period: tBack + HOOK.rest };
}
const HP = hookPlan();

/** The hook at scene time t (s), or null while it rests in the hand; `hit` = this frame's loop time of the bounce. */
export function hookAt(t: number): [number, number] | null {
  const u = t % HP.period, [x0, y0] = HOOK.from;
  if (u < HP.tHit) { const f = u / HP.tHit; return [x0 + (HP.hx - x0) * f, y0 + (HP.hy - y0) * f]; }
  if (u < HP.tEnd) { const f = (u - HP.tHit) / (HP.tEnd - HP.tHit); return [HP.hx + (HP.ex - HP.hx) * f, HP.hy + (HP.ey - HP.hy) * f]; }
  if (u < HP.tBack) { const f = (u - HP.tEnd) / (HP.tBack - HP.tEnd); return [HP.ex + (x0 - HP.ex) * f, HP.ey + (y0 - HP.ey) * f]; }
  return null;
}

/** The grapple: flies at the fountain, bites, pulls the thrower to just outside the stone, lets go; the thrower walks
 *  back. Times (s) within its loop. */
export function grapplePlan() {
  const [x0, y0] = GRAPPLE.from, l = Math.hypot(FX - x0, FY - y0), dx = (FX - x0) / l, dy = (FY - y0) / l;
  const d1 = hitDistance(x0, y0, dx, dy, FX, FY, GRAPPLE.r), bx = x0 + dx * d1, by = y0 + dy * d1;
  const stop = l - (FOUNTAIN_R + GRAPPLE.me + 2), px = x0 + dx * stop, py = y0 + dy * stop; // the pull ends outside it
  const tBite = d1 / GRAPPLE.flight, tPulled = tBite + stop / GRAPPLE.pull, tHome = tPulled + 0.25 + stop / GRAPPLE.walk;
  return { bx, by, px, py, tBite, tPulled, tHome, period: tHome + GRAPPLE.rest };
}
const GP = grapplePlan();

/** The grappler's place, and its grapple hook in flight (null otherwise), at scene time t. */
export function grappleAt(t: number): { me: [number, number]; hook: [number, number] | null } {
  const u = t % GP.period, [x0, y0] = GRAPPLE.from;
  if (u < GP.tBite) { const f = u / GP.tBite; return { me: [x0, y0], hook: [x0 + (GP.bx - x0) * f, y0 + (GP.by - y0) * f] }; }
  if (u < GP.tPulled) { const f = (u - GP.tBite) / (GP.tPulled - GP.tBite); return { me: [x0 + (GP.px - x0) * f, y0 + (GP.py - y0) * f], hook: null }; }
  if (u < GP.tPulled + 0.25) return { me: [GP.px, GP.py], hook: null };
  if (u < GP.tHome) { const f = (u - GP.tPulled - 0.25) / (GP.tHome - GP.tPulled - 0.25); return { me: [GP.px + (x0 - GP.px) * f, GP.py + (y0 - GP.py) * f], hook: null }; }
  return { me: [x0, y0], hook: null };
}

/** The events between scene times a (excluded) and b (included): the bounce spark and the grapple bite. */
export function eventsBetween(a: number, b: number): any[] {
  const out: any[] = [];
  const cross = (at: number, period: number) => { if (b - a > period) return true; const ka = Math.floor((a - at) / period), kb = Math.floor((b - at) / period); return kb > ka; };
  if (cross(HP.tHit, HP.period)) out.push({ k: "spark", x: HP.hx, y: HP.hy, dx: HP.rx, dy: HP.ry });
  if (cross(GP.tBite, GP.period)) out.push({ k: "bite", x: GP.bx, y: GP.by, r: GRAPPLE.r, s: GP.tPulled - GP.tBite + 0.25, o: "grap" });
  return out;
}

/** The two waders: a chonk-0 and a chonk-6 orc walking slow loops round the fountain, opposite ways, in the water. */
export const WADERS = [
  { id: "c0", r: 22, rx: 165, ry: 205, period: 15, dir: 1, phase: 0 },
  { id: "c6", r: 40, rx: 215, ry: 236, period: 19, dir: -1, phase: 2.2 },
];
export function waderAt(w: (typeof WADERS)[number], t: number): [number, number, number] {
  const a = w.phase + w.dir * (t / w.period) * Math.PI * 2;
  return [FX + Math.cos(a) * w.rx, FY + Math.sin(a) * w.ry, a + w.dir * Math.PI / 2];
}
