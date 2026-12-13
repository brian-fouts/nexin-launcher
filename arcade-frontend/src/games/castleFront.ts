// Castle Squabble's own-front edge marker (plan "Feedback 2026-12-12: a map five screens long" step 4, G5; numbers
// from the step 1 brief item 8; look from docs/art/arcade-hud.md "Own-front edge marker"). Client-side from your own
// team's units only (not a minimap): the front = your team's frontmost ground unit. While it is off screen an iron
// pennant plaque on that edge points to it, its emblem tinted by whether the front is advancing, holding or falling
// back (x over the last 3 s, +-150 u, a state holds >= 1.5 s). Pure logic + one draw function; nothing allocated per
// frame (M9): the history is a fixed typed-array ring, placement writes into a caller-owned object.

export type FrontState = "advancing" | "holding" | "falling";

/** Seconds of history the state reads; how far (units) the front must move in that time; the shortest state hold. */
export const FRONT_WINDOW = 3;
export const FRONT_MOVE = 150;
export const FRONT_HOLD = 1.5;
/** Fade in/out of the marker (s) and the tint cross-fade on a state change (s). */
export const FRONT_FADE = 0.15;
export const TINT_FADE = 0.3;
/** History sample spacing (s) and ring size (covers FRONT_WINDOW with room). */
export const SAMPLE_DT = 0.1;
const RING = 40;

/** The plaque (px, fixed at every window size): 30 x 36, tip 12 px in from the canvas edge, 12 px clear of the top
 *  bar and the bottom panel, 56 px below the castle-alert arrow when that sits on the same edge. */
export const MARKER_W = 30;
export const MARKER_H = 36;
export const MARKER_INSET = 12;
export const MARKER_MARGIN = 12;
export const ALERT_GAP = 56;

/** Emblem tints (brief: muted enamel, not neon, not a team colour). */
export const FRONT_TINT: Readonly<Record<FrontState, string>> = { advancing: "#6f8a4a", holding: "#b8913f", falling: "#a8443a" };

/** Your team's front x: the frontmost own ground unit (team 0 marches toward +x), or NaN with no ground unit.
 *  rows: [id, kind, team, x, y, hp, ...]. */
export function frontX(rows: ArrayLike<ArrayLike<any>>, tm: number, flies: (kind: string) => boolean): number {
  let best = NaN;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r[2] !== tm || !(r[5] > 0) || flies(r[1])) continue; // (hp 0: a fallen unit)
    const x = r[3] as number;
    if (best !== best || (tm === 0 ? x > best : x < best)) best = x;
  }
  return best;
}

export class FrontTracker {
  private xs = new Float64Array(RING);
  private ts = new Float64Array(RING);
  private n = 0;
  private head = 0; // next write slot
  private lastSample = -Infinity;
  state: FrontState = "holding";
  prev: FrontState = "holding";
  /** When the state last changed (s); -Infinity: never (no cross-fade running). */
  changedAt = -Infinity;
  /** The marker's opacity 0..1 (fades by FRONT_FADE). */
  alpha = 0;
  /** The last front x seen (the marker keeps its place while it fades out after the front is gone). */
  x = NaN;

  constructor(private readonly fwd: number) {}

  /** One frame: now (s), the front x (NaN: no ground unit), whether it is off screen, dt (s). */
  update(now: number, x: number, offScreen: boolean, dt: number) {
    const has = x === x;
    if (!has) { this.n = 0; this.head = 0; this.lastSample = -Infinity; }
    else {
      this.x = x;
      if (now - this.lastSample >= SAMPLE_DT) {
        this.xs[this.head] = x; this.ts[this.head] = now;
        this.head = (this.head + 1) % RING; this.n = Math.min(RING, this.n + 1); this.lastSample = now;
      }
      const raw = this.rawState(now, x);
      if (raw !== this.state && now - this.changedAt >= FRONT_HOLD) {
        this.prev = this.state; this.state = raw; this.changedAt = now;
      }
    }
    const want = has && offScreen ? 1 : 0, step = dt / FRONT_FADE;
    this.alpha = want > this.alpha ? Math.min(1, this.alpha + step) : Math.max(0, this.alpha - step);
  }

  /** Review screenshots only (castle.ts opts.hooks): show `st` now, no cross-fade. */
  force(st: FrontState) { this.state = st; this.prev = st; this.changedAt = -Infinity; }

  /** The state the last FRONT_WINDOW s say, before the hold rule. */
  rawState(now: number, x: number): FrontState {
    let old = NaN;
    for (let i = 0; i < this.n; i++) { // oldest first; the oldest sample at most FRONT_WINDOW s old
      const j = (this.head - this.n + i + RING) % RING;
      if (now - this.ts[j] <= FRONT_WINDOW + 1e-9) { old = this.xs[j]; break; }
    }
    if (old !== old) return "holding";
    const d = (x - old) * this.fwd;
    return d >= FRONT_MOVE ? "advancing" : d <= -FRONT_MOVE ? "falling" : "holding";
  }

  /** The tint cross-fade 0..1 (1 = the new state's tint in full) and the emblem shown (swaps at the midpoint). */
  mix(now: number): number { return Math.max(0, Math.min(1, (now - this.changedAt) / TINT_FADE)); }
  emblem(now: number): FrontState { return this.mix(now) < 0.5 ? this.prev : this.state; }
}

export interface MarkerPlace { x: number; y: number; side: number }
export const newPlace = (): MarkerPlace => ({ x: 0, y: 0, side: 1 });

/** Where the plaque's tip sits (canvas px) for a front at world x: on the left or right edge of the view (side -1/1),
 *  at the lane's screen y, clamped clear of the top bar and the bottom panel (the canvas is between them), and
 *  ALERT_GAP below the castle-alert arrow if that is on the same edge. Writes into `out`. */
export function placeMarker(out: MarkerPlace, worldX: number, laneY: number, f: { s: number; ox: number; oy: number },
  v: { left: number; top: number; w: number; h: number }, canvasH: number, alert: { x: number; y: number } | null): MarkerPlace {
  const sx = worldX * f.s + f.ox;
  out.side = sx < v.left + v.w / 2 ? -1 : 1;
  out.x = out.side < 0 ? v.left + MARKER_INSET : v.left + v.w - MARKER_INSET;
  let y = laneY * f.s + f.oy;
  if (alert && (alert.x < v.left + v.w / 2 ? -1 : 1) === out.side) y = alert.y + ALERT_GAP;
  const lo = MARKER_MARGIN + MARKER_H / 2, hi = canvasH - MARKER_MARGIN - MARKER_H / 2;
  out.y = Math.max(lo, Math.min(hi, y));
  return out;
}

type Ctx = Pick<CanvasRenderingContext2D, "save" | "restore" | "translate" | "scale" | "beginPath" | "moveTo" | "lineTo"
  | "closePath" | "fill" | "stroke" | "arc" | "fillRect"> & { globalAlpha: number; fillStyle: any; strokeStyle: any; lineWidth: number };

/** Draws the plaque at p (tip at p.x, pointing off the side) with tr's emblem; `enemyDir` is +1 when the enemy castle
 *  is toward +x (the chevrons point at it / back home). Path calls only: no gradients, no shadowBlur, no allocation. */
export function drawMarker(g: Ctx, p: MarkerPlace, tr: FrontTracker, now: number, enemyDir: number) {
  if (tr.alpha <= 0) return;
  const hw = MARKER_H / 2;
  g.save();
  g.translate(p.x, p.y);
  g.globalAlpha = tr.alpha;
  g.save();
  g.scale(p.side, 1); // drawn pointing right (+x); mirrored on the left edge
  const back = -MARKER_W, shoulder = -12;
  g.beginPath(); g.moveTo(back, -hw); g.lineTo(shoulder, -hw); g.lineTo(0, 0); g.lineTo(shoulder, hw); g.lineTo(back, hw); g.closePath();
  g.fillStyle = "#3d3f42"; g.fill();
  g.lineWidth = 1; g.strokeStyle = "#000"; g.stroke();
  g.lineWidth = 2; // bevel: lit from above
  g.strokeStyle = "#6b6e72"; g.beginPath(); g.moveTo(back + 2, -hw + 2); g.lineTo(shoulder, -hw + 2); g.lineTo(-2, 0); g.stroke();
  g.strokeStyle = "#0c0c0c"; g.beginPath(); g.moveTo(back + 2, hw - 2); g.lineTo(shoulder, hw - 2); g.lineTo(-2, 0); g.stroke();
  g.fillStyle = "#6b6e72"; // two rivets on the flat side
  g.beginPath(); g.arc(back + 5, -hw + 7, 1.5, 0, Math.PI * 2); g.arc(back + 5, hw - 7, 1.5, 0, Math.PI * 2); g.fill();
  g.restore();
  // the emblem, 14 x 14 in the plaque's middle: the old tint in full, the new one fading in over it
  const cx = p.side * -16, shape = tr.emblem(now), k = tr.mix(now);
  if (k < 1) { g.fillStyle = FRONT_TINT[tr.prev]; emblem(g, cx, shape, enemyDir); }
  g.globalAlpha = tr.alpha * k;
  g.fillStyle = FRONT_TINT[tr.state]; emblem(g, cx, shape, enemyDir);
  g.restore();
}

function emblem(g: Ctx, cx: number, s: FrontState, enemyDir: number) {
  if (s === "holding") { g.fillRect(cx - 6, -2, 12, 4); return; }
  const d = s === "advancing" ? enemyDir : -enemyDir; // the chevron's point: toward the enemy, or back home
  g.beginPath();
  g.moveTo(cx + 6 * d, 0); g.lineTo(cx - 1 * d, -7); g.lineTo(cx - 6 * d, -7); g.lineTo(cx + 1 * d, 0);
  g.lineTo(cx - 6 * d, 7); g.lineTo(cx - 1 * d, 7); g.closePath();
  g.fill();
}
