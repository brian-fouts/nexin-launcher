// Of Fire and Fang, buildings in the cutaway (VS step 20, docs/tech VS-R28 to R36): a wall, gate, tower, storehouse or forge
// between the camera and your own hero fades out above BUILD_KEEP_M, and comes back when it is out of the way. Decided here
// from your hero's drawn spot, the camera and the building rows this side holds (a remembered one like a live one), and for a
// tower who of the townspeople stands on it: nothing it shows was hidden from you. No three.js; the values go to VillageView.
import { CUT_HOLD_M, CUT_TOP_M, Fades } from "../art/fangCutaway";

/** What is lower than this above its ground stays. */
export const BUILD_KEEP_M = 1.4;
/** The body's half width, for the lines from it to the camera. */
export const BODY_HALF_M = 0.5;
export const CUT_EVERY_MS = 200, CUT_AGAIN_M = 0.75;

/** A building that may be cut, or one of its joins (the same `bid`, after it): its drawn box in scene coordinates, axis-aligned (facings are quarter turns). */
export interface CutBox { bid: number; x0: number; z0: number; x1: number; z1: number; y0: number; top: number; tower: boolean }
type P = { x: number; y: number; z: number };

/** Does the part of the box over BUILD_KEEP_M cross the lines from a body at `feet` (BODY_HALF_M each side, feet to head) to
 *  the camera? `grow`: the box this much larger every way. Along the way the lines' cross section narrows evenly to the
 *  camera's point, so each side of the box is one linear limit on how far along they meet it. */
export function inTheWay(b: CutBox, feet: P, cam: P, grow = 0): boolean {
  let lo = 0, hi = 1;
  const le = (a: number, s: number) => { // keep the k's with a + s k <= 0
    if (Math.abs(s) < 1e-9) { if (a > 0) hi = -1; } else if (s > 0) hi = Math.min(hi, -a / s); else lo = Math.max(lo, -a / s);
  };
  const dx = cam.x - feet.x, dz = cam.z - feet.z, d = Math.hypot(dx, dz) || 1, wx = (BODY_HALF_M * Math.abs(dz)) / d, wz = (BODY_HALF_M * Math.abs(dx)) / d;
  le(feet.x - wx - (b.x1 + grow), dx + wx); le(b.x0 - grow - feet.x - wx, wx - dx);
  le(feet.z - wz - (b.z1 + grow), dz + wz); le(b.z0 - grow - feet.z - wz, wz - dz);
  const head = feet.y + CUT_TOP_M;
  le(feet.y - (b.top + grow), cam.y - feet.y); le(b.y0 + BUILD_KEEP_M - grow - head, head - cam.y);
  return lo <= hi;
}

/** The buildings as they are cut now. `boxes` are read again only when `version` changes. */
export class BuildingCut {
  private fades = new Fades();
  private at = new Map<number, number>(); // bid -> its fade
  private free: number[] = [];
  private boxes: readonly CutBox[] = [];
  private bids: number[] = []; // fade -> bid
  private y0: number[] = [];
  private want: boolean[] = []; // fade -> is any of its boxes in the way (scratch)
  private version = -1;
  private next = 0;
  private fx = Infinity;
  private fz = Infinity;
  private on = false;

  /** One frame. `feet`: your own living hero as drawn, null when there is none the camera follows (all come back). `manned`:
   *  a townsperson is drawn on that tower. `write` gets every value that changes: (bid, keep 0..1, the height it fades above). */
  update(boxes: readonly CutBox[], version: number, feet: P | null, cam: P, now: number, dt: number, manned: (b: CutBox) => boolean, write: (bid: number, keep: number, y: number) => void) {
    if (version !== this.version) { this.version = version; this.boxes = boxes; this.sync(); this.next = 0; }
    const moved = !!feet && (feet.x - this.fx) ** 2 + (feet.z - this.fz) ** 2 > CUT_AGAIN_M * CUT_AGAIN_M;
    if (now >= this.next || moved || !!feet !== this.on) {
      this.next = now + CUT_EVERY_MS; this.on = !!feet;
      if (feet) { this.fx = feet.x; this.fz = feet.z; }
      for (const f of this.at.values()) this.want[f] = false;
      if (feet) for (let i = 0; i < this.boxes.length; i++) { // a building goes when any of its boxes (its own, its joins') is in the way
        const b = this.boxes[i], f = this.at.get(b.bid)!;
        if (!this.want[f]) this.want[f] = inTheWay(b, feet, cam, this.fades.hidden(f) ? CUT_HOLD_M : 0) && !(b.tower && manned(b));
      }
      for (const f of this.at.values()) this.fades.aim(f, this.want[f]);
    }
    if (this.fades.moving) this.fades.step(dt, (i, cut) => write(this.bids[i], 1 - cut, this.y0[i] + BUILD_KEEP_M));
  }

  /** The rows changed: a new building gets a fade (solid), one that is gone or can't be cut any more drops its own. */
  private sync() {
    const seen = new Set<number>();
    for (const b of this.boxes) {
      if (seen.has(b.bid)) continue; // a join: its owner's own box came first
      seen.add(b.bid);
      let f = this.at.get(b.bid);
      if (f === undefined) { f = this.free.pop() ?? this.fades.add(); this.fades.reset(f); this.at.set(b.bid, f); this.bids[f] = b.bid; }
      this.y0[f] = b.y0;
    }
    for (const [bid, f] of this.at) if (!seen.has(bid)) { this.fades.reset(f); this.at.delete(bid); this.free.push(f); }
  }

  /** How much of `bid` is kept now, 1 solid .. 0 gone (tests, harness). */
  keep(bid: number) { const f = this.at.get(bid); return f === undefined ? 1 : 1 - this.fades.cut[f]; }
  /** How many are gone or on their way out (harness). */
  get cut() { let n = 0; for (const f of this.at.values()) if (this.fades.hidden(f)) n++; return n; }
  get moving() { return this.fades.moving > 0; }
}
