// Chonk Sticks' spawn shield (owner 2026-12-11: "invincible for 5 seconds after spawning or until taking a non-shop
// action"). The server sends `sh` = seconds of shield left (0.1 s steps, 0 = none, tech C3).
// Step 8 (docs/art/chonk-sticks.md "A. The ward"): a pale silver-blue ward bubble round the orc's body, replacing the
// cyan countdown ring. Bright soft rim, almost clear inside, a slow shimmer (one turn every 1.5 s); the time left shows
// as fade (full for 3 s, easing to 40% at 1 s left, then 2-3 soft blinks), and an early break pops it (150-200 ms,
// growing ~15% as it vanishes). Pre-baked: per shielded orc per frame one drawImage with globalAlpha (the shimmer is
// one of SHIMMER_FRAMES baked frames picked by time); no paths, gradients or allocations per frame (tech C2/C4).

/** The server's SHIELD (chonk.py): a fresh shield's length in seconds. */
export const SHIELD_S = 5;
/** BLOCKED's colour (a hook bouncing off a shield: kept as built, art brief A). The ward itself is WARD_COLOR. */
export const SHIELD_COLOR = "#8fd3f4";
/** The ward's pale silver-blue (nearly white: never read as a team colour). */
export const WARD_COLOR = "#d6ecff";
export const SHIMMER_FRAMES = 12;
export const SHIMMER_PERIOD_MS = 1500;
export const POP_MS = 180;
export const POP_GROW = 0.15;
/** A shield gone with more than this left (s) broke early (pop); less is the natural end (no pop). */
export const POP_MIN_LEFT = 0.25;

/** How much of the shield is left, 0..1 (0 for a missing or non-number `sh`, e.g. an old server's boolean). */
export function shieldLeft(sh: unknown): number {
  return typeof sh === "number" && sh > 0 ? Math.min(1, sh / SHIELD_S) : 0;
}

/** The ward's alpha for `s` seconds left: 1 for the first 3 s, easing to 0.4 at 1 s left, then 2-3 soft blinks
 *  (a failing ward) down to nothing at 0. */
export function wardAlpha(s: number): number {
  if (s <= 0) return 0;
  if (s >= 2) return 1;
  if (s >= 1) { const t = s - 1; return 0.4 + 0.6 * t * t * (3 - 2 * t); }
  return 0.4 * (0.55 + 0.45 * Math.cos(2 * Math.PI * 2.5 * (1 - s))) * Math.min(1, s / 0.15);
}

/** The shimmer frame shown at time `now` (ms). */
export const shimmerFrame = (now: number) =>
  Math.floor((((now % SHIMMER_PERIOD_MS) + SHIMMER_PERIOD_MS) % SHIMMER_PERIOD_MS) / SHIMMER_PERIOD_MS * SHIMMER_FRAMES) % SHIMMER_FRAMES;

/** A baked ward image: (2a + 2m) x (2b + 2m) world units at `px` device pixels per unit, shimmer frame `frame`. */
export type WardBake = (a: number, b: number, m: number, px: number, frame: number) => CanvasImageSource;
export type WardCtx = Pick<CanvasRenderingContext2D, "drawImage" | "globalAlpha">;

type Live = { sh: number; t: number };
type Pop = { t0: number; a: number };

const MARGIN = 3; // world units of soft edge round the ellipse in the baked image

/** The wards of every chonk: fed each state (update), drawn each frame (draw). */
export class Wards {
  private live = new Map<string, Live>();
  private pops = new Map<string, Pop>();
  private cache = new Map<string, CanvasImageSource>();
  bakes = 0;
  constructor(private readonly bake: WardBake = bakeWard) {}

  /** Seconds of shield left for `id` at `now` (ms), counted down from the last state between snapshots. */
  left(id: string, now: number): number {
    const l = this.live.get(id);
    return l ? Math.max(0, l.sh - (now - l.t) / 1000) : 0;
  }

  /** A state's chonk rows (visible, alive): a row whose shield vanished with time left pops; rows that left the view
   *  (fog, death) just drop. */
  update(rows: { id: string; sh?: unknown }[], now: number) {
    for (const r of rows) {
      const sh = typeof r.sh === "number" && r.sh > 0 ? r.sh : 0;
      if (sh > 0) {
        const l = this.live.get(r.id);
        if (l) { l.sh = sh; l.t = now; } else this.live.set(r.id, { sh, t: now });
        this.pops.delete(r.id);
        continue;
      }
      if (!this.live.has(r.id)) continue;
      const left = this.left(r.id, now);
      this.live.delete(r.id);
      if (left > POP_MIN_LEFT) this.pops.set(r.id, { t0: now, a: wardAlpha(left) });
    }
    if (this.live.size > rows.length + 16) { // ids gone from the game (left, respawned under a new id)
      const seen = new Set(rows.map((r) => r.id));
      for (const k of this.live.keys()) if (!seen.has(k)) this.live.delete(k);
    }
  }

  /** Is a ward (or its pop) on `id` right now? */
  active(id: string, now: number): boolean {
    return this.left(id, now) > 0 || (this.pops.get(id)?.t0 ?? -1e9) + POP_MS > now;
  }

  /** One drawImage: the ward round a body from `top` to `bottom` (world y), `halfW` wide each side of `x`, at `px`
   *  device pixels per world unit. Nothing when `id` has no ward or pop. */
  draw(g2: WardCtx, id: string, x: number, top: number, bottom: number, halfW: number, px: number, now: number) {
    let alpha: number, grow = 1;
    const s = this.left(id, now);
    if (s > 0) alpha = wardAlpha(s);
    else {
      const p = this.pops.get(id);
      if (!p) return;
      const k = (now - p.t0) / POP_MS;
      if (k >= 1) { this.pops.delete(id); return; }
      if (k < 0) return;
      alpha = p.a * (1 - k);
      grow = 1 + POP_GROW * k;
    }
    if (alpha <= 0.003) return;
    const a = Math.round(halfW), b = Math.round((bottom - top) / 2), q = Math.max(0.25, Math.round(px * 4) / 4);
    const frame = shimmerFrame(now);
    const key = `${a}|${b}|${q}|${frame}`;
    let im = this.cache.get(key);
    if (!im) {
      if (this.cache.size > 400) this.cache.clear();
      im = this.bake(a, b, MARGIN, q, frame);
      this.cache.set(key, im);
      this.bakes++;
    }
    const w = (a + MARGIN) * grow, h = (b + MARGIN) * grow, cy = (top + bottom) / 2;
    g2.globalAlpha = alpha;
    g2.drawImage(im, x - w, cy - h, 2 * w, 2 * h);
    g2.globalAlpha = 1;
  }
}

/** Bakes one ward frame: an upright ellipse, nearly clear inside (alpha <= 0.12), a soft near-white rim fading inward
 *  over ~0.25 of the radius, and one faint brighter band on the rim at this frame's angle (the shimmer). */
export function bakeWard(a: number, b: number, m: number, px: number, frame: number): CanvasImageSource {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.ceil((2 * a + 2 * m) * px));
  c.height = Math.max(2, Math.ceil((2 * b + 2 * m) * px));
  const g = c.getContext("2d")!;
  g.translate(c.width / 2, c.height / 2);
  g.scale(a * px, b * px); // unit circle = the ellipse
  const body = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (const [k, col] of WARD_STOPS) body.addColorStop(k, col);
  g.fillStyle = body;
  g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill();
  // the shimmer: a soft brighter band sliding round the rim (and a fainter one opposite), one turn per period
  const th = (frame / SHIMMER_FRAMES) * Math.PI * 2 - Math.PI / 2;
  const unit = 1 / Math.min(a, b) / px; // ~1 device px in unit-circle space
  for (const [off, k] of [[0, 1], [Math.PI, 0.45]] as const) {
    for (let i = 0; i < 4; i++) {
      g.strokeStyle = `rgba(255,255,255,${(0.16 - i * 0.035) * k})`;
      g.lineWidth = unit * (2 + i * 2.2);
      g.beginPath(); g.arc(0, 0, 0.95, th + off - 0.38 + i * 0.05, th + off + 0.38 - i * 0.05); g.stroke();
    }
  }
  return c;
}

/** The bubble's radial stops: almost clear inside (<= 0.12), the rim near white over the outer ~0.25. */
export const WARD_STOPS: [number, string][] = [
  [0, "rgba(214,236,255,0.05)"], [0.75, "rgba(214,236,255,0.1)"], [0.9, "rgba(226,242,255,0.32)"],
  [0.975, "rgba(246,251,255,0.9)"], [1, "rgba(255,255,255,0)"],
];
