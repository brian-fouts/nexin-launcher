// Shroom World's hazards on the 2D layer (brief docs/art/shroom-world.md step 10): every enemy is a Menagerie model
// (modelLayer.ts), so no red ellipses, reach rings, aim lines or post markers here. What's left in 2D: the troll's real
// flail chains and balls, and emoji stand-ins only until the models load. An archer's shot is a real arrow in the 3D
// layer (step 8: drawn, held, loosed on the shoot clip's release frame, arcing onto the spot: arrowFlightLogic.ts,
// groundMarks3d.ts); here it is only timed, and the marks a shot or blast leaves are spawned (groundMarksLogic).
import { FLIGHT, flightTime, shootClip, SHOOT } from "./arrowFlightLogic";
import { archerLoose, archerShot, ARROW_LEN, dragonBlast, type MarkPool } from "./groundMarksLogic";

/** Per hazard (reused: nothing allocated per shot): `t` when its blast started (IDLE between blasts); its fuse samples
 *  (`fzT`, `fz0`: the first of this fuse; `fz`, `fzAt`: the latest; `rate` per ms); its `last` blast and `period`;
 *  when it last `loosed` an arrow, whether it has this `cycle`, and the flight `slot` of the arrow on its string. */
export type Shot = { t: number; fzT: number; fz0: number; fz: number; fzAt: number; rate: number; last: number; period: number;
  loosed: number; cycle: boolean; slot: number };

export type HazardCtx = {
  now: number; T: number; key: string; marks: MarkPool; rng: () => number; atlas: CanvasImageSource;
  shots: Map<string, Shot>;
  /** Is this Menagerie kind drawn as a model (loaded)? */
  has: (kind: string) => boolean;
  /** May a mark lie at world x, y (on the path, off the checkpoint bands)? */
  ok: (x: number, y: number) => boolean;
  emoji: Record<string, string>;
};

const IDLE = -1e12;

/** The recorded clips Shroom World loads beyond the shared set (audio.ts FILES). */
export const SHROOM_CLIPS = ["ff_arrow_ground"] as const;
/** A blast's sound (owner feedback 7d016fc3: "archer arrows dont make explosion sounds"): the dragon's fire booms, an
 *  archer's volley is arrows thudding into the earth. [clip, volume] */
export const boomSfx = (by?: string): [string, number] => by === "fire-dragon" ? ["boom1|boom2|boom3", 0.45] : ["ff_arrow_ground", 0.6];

/** One hazard `e` (a snapshot entry) on the 2D layer; times an archer's arrow (writing her shoot clip's time into
 *  `e.ac` for shroomCast) and spawns the marks when a blast starts. */
export function shroomHazard2D(g2: CanvasRenderingContext2D, e: any, c: HazardCtx) {
  if (e.k === "boom") return boom(e, c);
  if (e.k === "spin") { // a troll swinging spiked iron balls on chains (real chains: they stay)
    g2.strokeStyle = "#495057"; g2.lineWidth = 3;
    for (const [x, y] of e.p) { g2.beginPath(); g2.moveTo(e.c[0], e.c[1]); g2.lineTo(x, y); g2.stroke(); }
    for (const [x, y] of e.p) {
      g2.fillStyle = "#343a40"; g2.beginPath(); g2.arc(x, y, 10, 0, Math.PI * 2); g2.fill();
      g2.strokeStyle = "#adb5bd"; g2.lineWidth = 2;
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + c.now / 200; g2.beginPath(); g2.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g2.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); g2.stroke(); }
    }
    return;
  }
  if (c.has(e.k === "chase" ? "nightshade" : "mutant")) return;
  g2.font = "22px system-ui"; g2.textAlign = "center";
  for (const [x, y] of e.p) g2.fillText(c.emoji[e.k] || "👾", x, y + 8); // until the model loads
}

function boom(e: any, c: HazardCtx) {
  let shot = c.shots.get(c.key);
  if (!shot) { shot = newShot(); c.shots.set(c.key, shot); }
  if (e.by === "fire-dragon") { // the dragon's flame jet is in the 3D layer (breathFx); its blast leaves a crater
    if (e.bl && shot.t === IDLE) { shot.t = c.now; dragonBlast(c.marks, c.rng, c.now, e.h[0], e.h[1], e.r); }
    if (!e.bl && shot.t !== IDLE && c.now - shot.t > 1200) shot.t = IDLE;
    return;
  }
  e.ac = aim(e, c, shot);
}

const newShot = (): Shot => ({ t: IDLE, fzT: IDLE, fz0: 0, fz: 0, fzAt: IDLE, rate: 0, last: IDLE, period: 0, loosed: IDLE, cycle: false, slot: -1 });

/** One archer's shot this frame (owner: "Archer shoots real arrows, not lasers"; brief step 8): when her blast is due
 *  (from how fast her fuse burns, else from her last blast and period), she draws and holds the arrow on the string
 *  and looses it on her shoot clip's release frame so it lands at blast time, where it leaves the hole (and maybe
 *  stands in it). Returns her shoot clip's time (s), -1 not shooting, undefined if her blast can't be told yet. */
function aim(e: any, c: HazardCtx, shot: Shot): number | undefined {
  const now = c.now, fz = e.bl ? 1 : e.fz ?? 0, fl = c.marks.flights;
  const [sx, sy] = e.s ?? [e.h[0], e.h[1] - 3 * c.T];
  // the fuse: anchored at its first sample, its rate once it has burnt a while (fz only changes with a snapshot)
  if (fz !== shot.fz) {
    if (e.bl || fz <= 0 || fz < shot.fz || shot.fzT === IDLE) { shot.fzT = e.bl || fz <= 0 ? IDLE : now; shot.fz0 = fz; shot.rate = 0; }
    else if (now - shot.fzT >= 250) shot.rate = (fz - shot.fz0) / (now - shot.fzT);
    shot.fz = fz; shot.fzAt = now;
  }
  if (e.bl && shot.t === IDLE) { // the blast starts
    shot.t = now;
    if (shot.last !== IDLE && now - shot.last > 1000 && now - shot.last < 10_000) shot.period = now - shot.last;
    shot.last = now;
    if (!shot.cycle) { // no arrow loosed in time (her blast couldn't be told yet): the hole, maybe the arrow, as it lands
      fl.free(shot.slot); shot.slot = -1;
      archerShot(c.marks, c.rng, now, sx, sy, e.h[0], e.h[1], e.r, c.T, c.ok);
    }
  }
  if (!e.bl && shot.t !== IDLE) { shot.t = IDLE; shot.cycle = false; }
  const dur = 1000 * flightTime(Math.hypot(e.h[0] - sx, e.h[1] - sy), c.T);
  let blastAt = IDLE;
  // a whole period measured between two blasts beats a fuse rate measured over a fraction of a second
  if (!e.bl && shot.period > 0 && shot.last !== IDLE && shot.last + shot.period > now) blastAt = shot.last + shot.period;
  else if (!e.bl && fz > 0 && shot.rate > 0) blastAt = shot.fzAt + (1 - fz) / shot.rate;
  // the follow-through after the last release plays on until the clip's end
  const follow = shot.loosed !== IDLE && now >= shot.loosed ? shootClip((shot.loosed - now) / 1000) : -1;
  if (shot.cycle) return follow;
  if (blastAt === IDLE) return follow >= 0 ? follow : undefined; // her next blast isn't known yet
  const u = (blastAt - dur - now) / 1000, clip = shootClip(u);
  if (clip < SHOOT.nocked && shot.slot >= 0) { fl.free(shot.slot); shot.slot = -1; } // (her blast moved later)
  if (clip < 0) return follow;
  const hd = Math.atan2(e.h[1] - sy, e.h[0] - sx);
  if (clip >= SHOOT.nocked && shot.slot < 0) shot.slot = fl.nock(sx, sy, hd, clip, ARROW_LEN * c.T);
  if (shot.slot >= 0) fl.slots[shot.slot].clip = Math.min(clip, SHOOT.release);
  if (u > 0) return clip;
  // the release frame: loose it now if it can still land near the blast (else the blast leaves its marks as it lands)
  const left = blastAt - now;
  if (left > 150) {
    if (shot.slot < 0) shot.slot = fl.nock(sx, sy, hd, SHOOT.release, ARROW_LEN * c.T);
    if (shot.slot >= 0) archerLoose(c.marks, shot.slot, c.rng, now, Math.min(1000 * FLIGHT[1], Math.max(1000 * FLIGHT[0], left)), e.h[0], e.h[1], e.r, c.T, c.ok);
    shot.slot = -1; shot.cycle = true; shot.loosed = now;
    return SHOOT.release;
  }
  return clip;
}
