// The Chonk wall preview's made-up match (chonkWallPreview.ts), pure so it can be tested: two left-team Walls planted at
// once, one on the left bank's grass and one in the river. A grapple bites the bank Wall and pulls an ally to it; then
// enemy hooks bounce off the bank Wall one hit at a time until it breaks; the river Wall is left to time out (its clock
// is run short so the loop stays short). Then a short gap, looping.
import { WALL_HITS } from "./chonkWallLogic";

/** The two Walls' centres. */
export const WALL_SPOTS = { bank: { x: 380, y: 250 }, river: { x: 700, y: 420 } };
/** One loop (s). */
export const WALL_PERIOD = 12.5;
/** The grapple: thrown at FLY0, bites at BITE, the pull ends at PULL1; the puller goes from (gx0, gy) to the face. */
export const GRAPPLE = { pid: "a1", FLY0: 0.9, BITE: 1.25, PULL1: 2.9, gx0: 610, gy: 240, hx: WALL_SPOTS.bank.x + 12, hy: 240 };
/** The enemy hits on the bank Wall: one every HIT_DT from HIT0; it breaks on the last. */
export const HIT0 = 3.6, HIT_DT = 0.65;
/** The river Wall's minute, run short: it times out at RIVER_END. */
export const RIVER_END = 8.6;

const loopT = (t: number) => ((t % WALL_PERIOD) + WALL_PERIOD) % WALL_PERIOD;
const hitAt = (i: number) => HIT0 + i * HIT_DT;
const hitY = (i: number) => WALL_SPOTS.bank.y - 40 + ((i * 37) % 80);

/** The bank Wall's hits left at scene time e. */
export function bankHits(e: number): number {
  let n = WALL_HITS;
  for (let i = 0; i < WALL_HITS; i++) if (e >= hitAt(i)) n--;
  return n;
}

/** The server's fx_on wall rows at scene time t: [kind, team, x, y, hits left, tenths left]. */
export function wallRows(t: number): any[][] {
  const e = loopT(t), out: any[][] = [], b = WALL_SPOTS.bank, r = WALL_SPOTS.river;
  const hits = bankHits(e);
  if (hits > 0) out.push(["wall", 0, b.x, b.y, hits, Math.ceil(600 - 10 * e)]);
  // the river Wall: a fresh minute at the plant (the stakes drive down), then its clock runs out at RIVER_END
  const tenths = e < 0.6 ? Math.ceil(600 - 10 * e) : Math.ceil(10 * (RIVER_END - e));
  if (tenths > 0) out.push(["wall", 0, r.x, r.y, WALL_HITS, tenths]);
  return out;
}

/** The grapple rows [pid, x, y, "f" | "p"] and where its puller stands, at scene time t. */
export function grappleAt(t: number): { rows: any[][]; px: number; py: number } {
  const e = loopT(t), G = GRAPPLE, stop = G.hx + 26; // the puller ends touching the face
  if (e < G.FLY0) return { rows: [], px: G.gx0, py: G.gy };
  if (e < G.BITE) {
    const u = (e - G.FLY0) / (G.BITE - G.FLY0);
    return { rows: [[G.pid, G.gx0 + (G.hx - G.gx0) * u, G.gy + (G.hy - G.gy) * u, "f"]], px: G.gx0, py: G.gy };
  }
  if (e < G.PULL1) {
    const u = (e - G.BITE) / (G.PULL1 - G.BITE);
    return { rows: [[G.pid, G.hx, G.hy, "p"]], px: G.gx0 + (stop - G.gx0) * u, py: G.gy };
  }
  return { rows: [], px: stop, py: G.gy };
}

/** The events (boing, grapple, wall_down) the server sends in the scene time (t0, t1]. */
export function wallEvents(t0: number, t1: number): any[] {
  const out: any[] = [];
  if (t1 <= t0) return out;
  const base = Math.floor(t0 / WALL_PERIOD) * WALL_PERIOD;
  const at = (e: number, ev: any) => { for (const k of [base, base + WALL_PERIOD]) if (k + e > t0 && k + e <= t1) out.push(ev); };
  at(GRAPPLE.BITE, { k: "grapple", x: GRAPPLE.hx, y: GRAPPLE.hy });
  for (let i = 0; i < WALL_HITS; i++) at(hitAt(i), { k: "boing", x: WALL_SPOTS.bank.x + 13, y: hitY(i) });
  at(hitAt(WALL_HITS - 1), { k: "wall_down", x: WALL_SPOTS.bank.x, y: WALL_SPOTS.bank.y });
  return out;
}
