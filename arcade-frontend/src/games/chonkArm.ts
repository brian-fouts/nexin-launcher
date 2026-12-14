// Giant's Arm (inventory plan step 7 D, docs/art/chonk-sticks.md): the thrown chonk's flight drawn as a lob. The server
// sends only `th` (flight time left, 0.1 s steps) on the thrown chonk's row while it flies, and its x, y slide from the
// grab to the landing spot. The client adds the height: from the thrower's hand up over an arc and down onto the target,
// tumbling one full turn head over heels, then a hit (the landing) when `th` is gone. The thrower plays a slow heave.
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
export function armHeight(u: number, peak: number): number {
  const k = Math.min(1, Math.max(0, u));
  return ARM_HAND * (1 - k) + 4 * peak * k * (1 - k);
}

/** The tumble at fraction u: one full head-over-heels turn, slow out of the hand, fast over the top, slowing for the
 *  landing (radians, 0 and 2 pi both upright). */
export function armSpin(u: number): number {
  const k = Math.min(1, Math.max(0, u));
  return 2 * Math.PI * k * k * (3 - 2 * k);
}

type Flight = { t0: number; x0: number; y0: number; peak: number; seen: number };

/** Tracks every flight from the rows' `th`. Per frame: `update(rows, now)`; then `z(id)`, `spin(id)` for the drawn row
 *  and `landed` (the ids that came down this frame: they play the hit clip). */
export class ArmFlights {
  private flights = new Map<string, Flight>();
  landed: string[] = [];
  private frame = 0;

  update(rows: readonly { id: string; x: number; y: number; th?: number }[], now: number) {
    const f = ++this.frame;
    this.landed.length = 0;
    for (const r of rows) {
      if (r.th === undefined || r.th === null) continue;
      let fl = this.flights.get(r.id);
      if (!fl) { // first seen in flight: it left the hand (ARM_FLIGHT - th) ago
        fl = { t0: now - Math.max(0, ARM_FLIGHT - r.th) * 1000, x0: r.x, y0: r.y, peak: armPeak(0), seen: f };
        this.flights.set(r.id, fl);
      }
      fl.seen = f;
      // the peak grows with how far it has gone so far over the share of the flight that took (the landing spot isn't
      // sent): it settles over the first third and stays put after (only ever raised there, while the change is small)
      const u = this.u(fl, now);
      if (u > 0.05 && u < 0.35) fl.peak = Math.max(fl.peak, armPeak(Math.hypot(r.x - fl.x0, r.y - fl.y0) / Math.min(1, u * 1.05)));
    }
    for (const [id, fl] of this.flights) if (fl.seen !== f) { this.flights.delete(id); this.landed.push(id); }
  }

  private u(fl: Flight, now: number) { return (now - fl.t0) / 1000 / ARM_FLIGHT; }

  /** Height above the ground (0 when not flying). */
  z(id: string, now: number): number {
    const fl = this.flights.get(id);
    return fl ? armHeight(this.u(fl, now), fl.peak) : 0;
  }

  /** Head-over-heels turn (0 when not flying). */
  spin(id: string, now: number): number {
    const fl = this.flights.get(id);
    return fl ? armSpin(this.u(fl, now)) : 0;
  }

  flying(id: string) { return this.flights.has(id); }
}
