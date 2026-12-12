// The Harpy's shriek on screen (plan "Feedback 2026-12-11" step 3a/6; art brief docs/art/castle-squabble.md "Step 6:
// shriek fx + slowed cue"): castle.py's `shriek` event -> a pooled pale ripple from the Harpy's head (two thin rings,
// 0.12 s apart, 10 units -> the shriek radius in 0.4 s, alpha 0.30 -> 0, flattened 1 : 0.6; a sound wave in the air,
// never a ground circle, bubble or glow), the Harpy's shriek clip (step 9; its attack clip for a model without one), and
// a small bone-grey "ringing" cue over every unit the snapshot marks slowed. All drawn in the 2D overlay pass.

/** At most this many ripples at once (U10): a new one past the cap replaces the oldest. */
export const RIPPLE_CAP = 32;
/** Ring timing (ms): the second ring starts RING_GAP after the first; each grows for RING_LIFE. */
export const RING_GAP = 120, RING_LIFE = 400;
export const RIPPLE_LIFE = RING_GAP + RING_LIFE;
/** Where a ring starts (world units) and its height over width (the camera's tilt). */
export const RING_R0 = 10, RING_FLAT = 0.6, RING_ALPHA = 0.3;
export const RING_COLOR = "225,220,205";
/** How far above its ground spot the Harpy's head shows (world units; it flies, like the dragon's MOUTH). */
export const HARPY_HEAD = 60;
/** How long a shrieking Harpy plays its shriek clip (ms): the clip's length (art brief step 9: 1.2 s, rear/scream/recover). */
export const SHRIEK_CLIP_MS = 1200;
/** The scream frame in that clip (ms): the ripple starts here (= airborne.ts SHRIEK_AT, checked in castleShriek.test.ts). */
export const SHRIEK_SCREAM_MS = 400;
/** The slowed cue: over the head (above the hp bar), 12 css px wide, alpha 0.4, wobbling +-1 css px at 6 Hz. */
export const CUE_Y = 92, CUE_W = 12, CUE_ALPHA = 0.4, CUE_HZ = 6;
export const CUE_COLOR = "rgba(200,196,186,0.4)";
/** UnitRow index of the slowed flag (castleSnap.ts). */
export const SLOWED = 8;

type Ripple = { x: number; y: number; r: number; t0: number; on: boolean };

/** The rings of a ripple `age` ms old with shriek radius `r`: [radius, alpha] each (0-2 rings). */
export function rings(age: number, r: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < 2; k++) {
    const p = (age - k * RING_GAP) / RING_LIFE;
    if (p >= 0 && p < 1) out.push([RING_R0 + (r - RING_R0) * p, RING_ALPHA * (1 - p)]);
  }
  return out;
}

/** The ripples, a fixed pool of RIPPLE_CAP objects (no per-shriek garbage). */
export class ShriekRipples {
  readonly pool: Ripple[] = [];

  /** A shriek at the Harpy's ground spot (x, y). */
  add(x: number, y: number, r: number, now: number) {
    let slot: Ripple | undefined;
    for (const q of this.pool) if (!q.on || now - q.t0 >= RIPPLE_LIFE) { slot = q; break; }
    if (!slot && this.pool.length < RIPPLE_CAP) this.pool.push((slot = { x: 0, y: 0, r: 0, t0: 0, on: false }));
    if (!slot) slot = this.pool.reduce((a, b) => (b.t0 < a.t0 ? b : a)); // full: the oldest goes
    slot.x = x; slot.y = y; slot.r = r; slot.t0 = now; slot.on = true;
  }

  /** Ripples still showing. */
  live(now: number): number {
    let n = 0;
    for (const q of this.pool) if (q.on && now - q.t0 < RIPPLE_LIFE) n++;
    return n;
  }

  /** Draw in world coordinates (scale s = css px per world unit): 1.5 css px strokes, no fill. */
  draw(g2: CanvasRenderingContext2D, now: number, s: number) {
    let started = false;
    for (const q of this.pool) {
      if (!q.on) continue;
      const age = now - q.t0;
      if (age >= RIPPLE_LIFE || age < 0) { if (age >= RIPPLE_LIFE) q.on = false; continue; }
      if (!started) { started = true; g2.save(); g2.lineWidth = 1.5 / s; }
      for (const [rad, a] of rings(age, q.r)) {
        g2.strokeStyle = `rgba(${RING_COLOR},${a.toFixed(3)})`;
        g2.beginPath(); g2.ellipse(q.x, q.y - HARPY_HEAD, rad, rad * RING_FLAT, 0, 0, Math.PI * 2); g2.stroke();
      }
    }
    if (started) g2.restore();
  }
}

/** Which Harpies are mid-shriek (their attack clip plays): id -> until (ms). */
export class ShriekClips {
  private until = new Map<number, number>();

  start(id: number, now: number) {
    if (this.until.size > 64) for (const [k, t] of this.until) if (t <= now) this.until.delete(k);
    this.until.set(id, now + SHRIEK_CLIP_MS);
  }

  active(id: number, now: number): boolean {
    const t = this.until.get(id);
    return t !== undefined && t > now;
  }

  get size() { return this.until.size; }
}

/** The rows the snapshot marks slowed, into `out` (reused): exactly the ones that get the cue. */
export function slowedRows(units: readonly any[][], out: any[][]): any[][] {
  out.length = 0;
  for (const r of units) if (r[SLOWED] === 1) out.push(r);
  return out;
}

/** The ringing cue over one unit's head: two short wavering arcs bracketing it (`size`: the unit's level scale, so it
 *  rides above a bigger unit's head as its hp bar does). */
export function drawSlowedCue(g2: CanvasRenderingContext2D, x: number, y: number, now: number, s: number, size = 1) {
  const half = CUE_W / 2 / s, wob = Math.sin((now / 1000) * CUE_HZ * Math.PI * 2) / s, cy = y - CUE_Y * size;
  g2.beginPath(); g2.arc(x - wob, cy, half, Math.PI * 0.7, Math.PI * 1.3);
  g2.moveTo(x + wob + half * Math.cos(-Math.PI * 0.3), cy + half * Math.sin(-Math.PI * 0.3));
  g2.arc(x + wob, cy, half, -Math.PI * 0.3, Math.PI * 0.3);
  g2.stroke();
}
