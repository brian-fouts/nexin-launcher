// The Chonk moves preview's made-up match (/chonk-sticks?preview=items&set=moves, chonkItemsPreview.ts): inventory plan
// step 7 pass 2 (docs/art/chonk-sticks.md): Giant's Arm lobbing an ally onto an enemy, then an enemy onto an ally; a
// grapple biting a Wall and pulling its caster in, one biting the fountain's rim, one missing and dragged back; a
// Backhook owner's hook thrown out and back (its reverse barb on the shank). Pure, so it can be tested. Team 0's view.
import { ARM_FLIGHT } from "./chonkArm";

type P = { x: number; y: number };
export const MOVES_SPOTS = {
  thrower: { x: 250, y: 150 }, ally: { x: 300, y: 172 }, foe: { x: 690, y: 130 }, foe2: { x: 300, y: 228 }, big: { x: 520, y: 260 },
  wall: { x: 470, y: 470 }, g1: { x: 250, y: 470 }, g2: { x: 600, y: 330 }, g3: { x: 230, y: 575 }, miss: { x: 640, y: 590 },
  bk: { x: 170, y: 360 }, bkTo: { x: 620, y: 380 }, fountain: { x: 814, y: 306 },
};
/** One loop (s). */
export const MOVES_PERIOD = 11;
export const MT = { arm1: 0.8, arm2: 3.2, g1: 5.0, g2: 6.6, g3: 1.2, bk: 8.4 };
const FLY = 0.55, PULL = 0.7, BK = 0.5; // grapple flight to its bite, the pull; Backhook out (and back)
const WALL_FACE = MOVES_SPOTS.wall.x - 12, RIM = MOVES_SPOTS.fountain.x - 45; // the Wall's near face; the rim's left
const loopT = (t: number) => ((t % MOVES_PERIOD) + MOVES_PERIOD) % MOVES_PERIOD;
const lerp = (a: P, b: P, u: number): P => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
const k01 = (e: number, a: number, d: number) => Math.min(1, Math.max(0, (e - a) / d));

/** Where a thrown chonk is (x, y and the server's `th`) for a throw starting at `t0` from `from` onto `to`. */
function flight(e: number, t0: number, from: P, to: P): (P & { th?: number }) | null {
  if (e < t0 || e >= t0 + ARM_FLIGHT) return null;
  const u = (e - t0) / ARM_FLIGHT;
  return { ...lerp(from, to, u), th: Math.round(10 * (ARM_FLIGHT - (e - t0))) / 10 };
}

/** The chonk rows at scene time t: {id, tm, x, y, a, th?}. */
export function moveChonks(t: number): { id: string; tm: number; x: number; y: number; a: number; th?: number }[] {
  const e = loopT(t), S = MOVES_SPOTS, out: { id: string; tm: number; x: number; y: number; a: number; th?: number }[] = [];
  const at = (id: string, tm: number, p: P & { th?: number }, a = 0) => out.push({ id, tm, x: Math.round(p.x), y: Math.round(p.y), a, ...(p.th !== undefined ? { th: p.th } : {}) });
  // the thrower, facing what it grabs then where it throws
  at("me", 0, S.thrower, e > MT.arm2 - 0.4 && e < MT.arm2 + 1 ? Math.atan2(S.big.y - S.thrower.y, S.big.x - S.thrower.x) : Math.atan2(S.foe.y - S.thrower.y, S.foe.x - S.thrower.x));
  const allyTo = { x: S.foe.x - 46, y: S.foe.y + 4 }, foe2To = { x: S.big.x - 50, y: S.big.y - 8 };
  const f1 = flight(e, MT.arm1, S.ally, allyTo);
  at("a1", 0, f1 ?? (e >= MT.arm1 + ARM_FLIGHT && e < MOVES_PERIOD - 0.5 ? allyTo : S.ally), 0);
  at("foe", 1, S.foe, Math.PI);
  const f2 = flight(e, MT.arm2, S.foe2, foe2To);
  at("f2", 1, f2 ?? (e >= MT.arm2 + ARM_FLIGHT && e < MOVES_PERIOD - 0.5 ? foe2To : S.foe2), Math.PI);
  at("big", 0, S.big, Math.PI);
  // grapple casters: pulled in along the rope after the bite (to the Wall's face; to the rim's water)
  const pull = (p: P, face: number, t0: number) => ({ x: p.x + (face - 24 - p.x) * k01(e, t0 + FLY, PULL), y: p.y });
  at("g1", 0, e < MT.g1 + FLY + PULL + 1.5 ? pull(S.g1, WALL_FACE, MT.g1) : S.g1);
  at("g2", 0, e < MT.g2 + FLY + PULL + 1.5 ? pull(S.g2, RIM, MT.g2) : S.g2);
  at("g3", 0, S.g3, Math.atan2(S.miss.y - S.g3.y, S.miss.x - S.g3.x));
  at("bk", 0, S.bk, Math.atan2(S.bkTo.y - S.bk.y, S.bkTo.x - S.bk.x));
  return out;
}

/** The state's grapples rows [pid, x, y, "f" | "p" | "b"] at scene time t. */
export function moveGrapples(t: number): any[][] {
  const e = loopT(t), S = MOVES_SPOTS, out: any[][] = [];
  const bite = (id: string, from: P, face: number, t0: number) => {
    if (e < t0 || e >= t0 + FLY + PULL) return;
    const hit = { x: face, y: from.y };
    const p = e < t0 + FLY ? lerp(from, hit, (e - t0) / FLY) : hit;
    out.push([id, Math.round(p.x), Math.round(p.y), e < t0 + FLY ? "f" : "p"]);
  };
  bite("g1", S.g1, WALL_FACE, MT.g1);
  bite("g2", S.g2, RIM, MT.g2);
  if (e >= MT.g3 && e < MT.g3 + 2 * FLY + 0.4) { // a miss: out to its range, then reeled back slack
    const out1 = MT.g3 + FLY + 0.15, back = e < out1;
    const p = back ? lerp(S.g3, S.miss, Math.min(1, (e - MT.g3) / FLY)) : lerp(S.miss, S.g3, (e - out1) / (FLY + 0.25));
    out.push(["g3", Math.round(p.x), Math.round(p.y), back ? "f" : "b"]);
  }
  return out;
}

/** The hook rows: the Backhook owner's, flagged bh (its reverse barb). */
export function moveHooks(t: number): { o: string; x: number; y: number; r: number; bh: number }[] {
  const e = loopT(t), S = MOVES_SPOTS;
  if (e < MT.bk || e >= MT.bk + 2 * BK) return [];
  const p = e < MT.bk + BK ? lerp(S.bk, S.bkTo, (e - MT.bk) / BK) : lerp(S.bkTo, S.bk, (e - MT.bk - BK) / BK);
  return [{ o: "bk", x: Math.round(p.x), y: Math.round(p.y), r: 13, bh: 1 }];
}

/** The standing Wall the first grapple bites: fx_on ["wall", team, x, y, hits, tenths]. */
export function moveRows(_t: number): any[][] {
  return [["wall", 0, MOVES_SPOTS.wall.x, MOVES_SPOTS.wall.y, 0, 450]];
}

/** The events in (t0, t1]: arm (names), throw (the Backhook), grapple (Wall bite), bite (fountain rim). */
export function moveEvents(t0: number, t1: number): any[] {
  const out: any[] = [];
  if (t1 <= t0) return out;
  const base = Math.floor(t0 / MOVES_PERIOD) * MOVES_PERIOD, S = MOVES_SPOTS;
  const at = (e: number, ev: any) => { for (const k of [base, base + MOVES_PERIOD]) if (k + e > t0 && k + e <= t1) out.push(ev); };
  at(MT.arm1, { k: "arm", x: S.ally.x, y: S.ally.y, by: "You", v: "Ally" });
  at(MT.arm2, { k: "arm", x: S.foe2.x, y: S.foe2.y, by: "You", v: "Brute" });
  at(MT.arm1 + ARM_FLIGHT, { k: "land", x: S.foe.x - 46, y: S.foe.y + 4 });
  at(MT.arm2 + ARM_FLIGHT, { k: "land", x: S.big.x - 50, y: S.big.y - 8 });
  at(MT.g1 + FLY, { k: "grapple", x: WALL_FACE, y: S.g1.y });
  at(MT.g2 + FLY, { k: "bite", x: RIM, y: S.g2.y, r: 13, s: PULL + 0.25, o: "g2" });
  at(MT.bk, { k: "throw", x: S.bk.x, y: S.bk.y });
  return out;
}
