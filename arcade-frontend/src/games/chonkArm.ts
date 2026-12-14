// Giant's Arm (inventory plan step 7 D, docs/art/chonk-sticks.md): the thrown chonk's flight drawn as a lob. The server
// sends only `th` (flight time left, 0.1 s steps) on the thrown chonk's row while it flies, and its x, y slide from the
// grab to the landing spot. The client adds the height: from the thrower's hand up over an arc and down onto the target,
// tumbling one full turn head over heels, then a hit (the landing) when `th` is gone. The thrower plays a slow heave,
// holding it up in its hand for the first ARM_HOLD of the flight (the drawn spot is the hand's, not the server's).
// No rings, trails or motes (the brief): the motion is the effect.

/** The server's Giant's Arm flight time (chonk.py ITEMS["arm"]["params"]["flight"]). */
export const ARM_FLIGHT = 0.6;
/** Where the held chonk leaves the hand (map units above the ground, at the flight's start). */
export const ARM_HAND = 40;
/** The lob's top above the straight line hand -> ground: a fixed part plus a share of the throw's length (a long throw
 *  goes higher), capped so it stays in the view's top band. */
export const armPeak = (dist: number) => Math.min(130, 60 + 0.15 * dist);

/** Height above the ground at flight fraction u (0 = leaving the hand, 1 = landed): a parabola from ARM_HAND down to 0
 *  with `peak` on top of it. */
export function armHeight(u: number, peak: number, h0 = ARM_HAND): number {
  const k = Math.min(1, Math.max(0, u));
  return h0 * (1 - k) + 4 * peak * k * (1 - k);
}

/** The grab (AD pass 2 round 1): the first ARM_HOLD of the flight the thrower holds it up in its hand (0.24 s), then
 *  the lob from the hand to the landing over the rest. */
export const ARM_HOLD = 0.4;
/** How high it is hoisted by the end of the hold (above ARM_HAND), and how far in front of the thrower (x its radius). */
export const ARM_HOIST = 26, ARM_REACH = 0.7;

/** The tumble at fraction u: one full head-over-heels turn, slow out of the hand, fast over the top, slowing for the
 *  landing (radians, 0 and 2 pi both upright). */
export function armSpin(u: number): number {
  const k = Math.min(1, Math.max(0, u));
  return 2 * Math.PI * k * k * (3 - 2 * k);
}

type Flight = { t0: number; x0: number; y0: number; peak: number; seen: number; by: string | null; hx: number; hy: number };
type Row = { id: string; x: number; y: number; a?: number; r?: number; th?: number };

/** Tracks every flight from the rows' `th`. Per frame: `update(rows, now)`; then `at(id, now)` for where it's drawn
 *  (x, y, z, spin) and `landed` (the ids that came down this frame: they play the hit clip). `grabbed(id, by)` (the arm
 *  event) names the thrower, whose hand holds it first. */
export class ArmFlights {
  private flights = new Map<string, Flight>();
  private by = new Map<string, string>();
  landed: string[] = [];
  private frame = 0;
  private out = { x: 0, y: 0, z: 0, spin: 0 };
  private rows = new Map<string, Row>();

  grabbed(id: string, by: string) { this.by.set(id, by); }

  update(rows: readonly Row[], now: number) {
    const f = ++this.frame;
    this.landed.length = 0;
    this.rows.clear();
    for (const r of rows) this.rows.set(r.id, r);
    for (const r of rows) {
      if (r.th === undefined || r.th === null) continue;
      let fl = this.flights.get(r.id);
      if (!fl) { // first seen in flight: it left the ground (ARM_FLIGHT - th) ago
        fl = { t0: now - Math.max(0, ARM_FLIGHT - r.th) * 1000, x0: r.x, y0: r.y, peak: armPeak(0), seen: f, by: this.by.get(r.id) ?? null, hx: r.x, hy: r.y };
        this.by.delete(r.id);
        this.flights.set(r.id, fl);
      }
      fl.seen = f;
      const u = this.u(fl, now), t = fl.by ? this.rows.get(fl.by) : undefined;
      if (u < ARM_HOLD && t) { // the hand: in front of the thrower, along its facing
        const rr = (t.r ?? 22) * ARM_REACH, a = t.a ?? 0;
        fl.hx = t.x + Math.cos(a) * rr; fl.hy = t.y + Math.sin(a) * rr;
      } else if (u < ARM_HOLD) { fl.hx = r.x; fl.hy = r.y; }
      if (u > ARM_HOLD && u < 0.6) fl.peak = Math.max(fl.peak, armPeak(Math.hypot(r.x - fl.hx, r.y - fl.hy)));
    }
    for (const [id, fl] of this.flights) if (fl.seen !== f) { this.flights.delete(id); this.landed.push(id); }
  }

  private u(fl: Flight, now: number) { return (now - fl.t0) / 1000 / ARM_FLIGHT; }

  /** Where it's drawn (reused object), or null when not flying: held up in the hand, then lobbed to where the server
   *  says it lands (its row's spot at u extrapolated to u = 1). */
  at(id: string, now: number): { x: number; y: number; z: number; spin: number } | null {
    const fl = this.flights.get(id), r = this.rows.get(id);
    if (!fl || !r) return null;
    const u = Math.min(1, this.u(fl, now)), o = this.out;
    if (u < ARM_HOLD) { // hoisted: up from the grab spot to the hand, rising
      const k = u / ARM_HOLD, e = k * k * (3 - 2 * k);
      o.x = fl.x0 + (fl.hx - fl.x0) * Math.min(1, e * 1.6); o.y = fl.y0 + (fl.hy - fl.y0) * Math.min(1, e * 1.6);
      o.z = ARM_HAND * Math.min(1, e * 1.6) + ARM_HOIST * e; o.spin = 0;
      return o;
    }
    const k = (u - ARM_HOLD) / (1 - ARM_HOLD);
    const tx = fl.x0 + (r.x - fl.x0) / Math.max(u, 1e-3), ty = fl.y0 + (r.y - fl.y0) / Math.max(u, 1e-3); // the landing
    o.x = fl.hx + (tx - fl.hx) * k; o.y = fl.hy + (ty - fl.hy) * k;
    o.z = armHeight(k, fl.peak, ARM_HAND + ARM_HOIST); o.spin = armSpin(k);
    return o;
  }

  /** Height above the ground (0 when not flying). */
  z(id: string, now: number): number { return this.at(id, now)?.z ?? 0; }

  /** Head-over-heels turn (0 when not flying). */
  spin(id: string, now: number): number { return this.at(id, now)?.spin ?? 0; }

  flying(id: string) { return this.flights.has(id); }
}
