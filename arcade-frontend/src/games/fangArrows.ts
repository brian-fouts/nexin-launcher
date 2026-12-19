// Of Fire and Fang feedback 2026-12-19 step 14 (planner call 8, cto FE1-FE2): for human players, one arrow at the
// rim of the play view toward the village centre while it is off screen, and one per ally human hero (that ally's
// colour) while off screen. Drawn on the game's own 2D canvas (the play view between the top bar and the bottom
// panel, like the step 7 edge plaques), so never over the HUD; 1 + 5 pooled records, written in place each frame.
import { HUMANS, KIND } from "./fangLogic";

export const ALLY_MAX = 5;
/** Arrow size (px, art: 24-32) and its centre's distance from the play view's edge. */
export const ARROW_PX = 28, RIM_PX = 24;
/** Art 14: the dark iron rim, 2 px outside every arrow (a 4 px stroke under the fill). */
export const RIM_IRON = "#2a2622", RIM_W = 2;
/** Fang's player colours, one per human seat (art 14): madder, woad, ochre, moss, heather, rust. Bone is the home
 *  marker's own colour, never a player's. When the hero model lands, a hero's sash (art 1.6) must be this same
 *  colour as its arrow. */
export const ALLY_COLOURS = ["#b4573e", "#5a7f9c", "#c4a052", "#6b8f55", "#8d6492", "#8a5a3a"] as const;
export const HOME_BONE = "#c9c0a8";

export interface Arrow { on: boolean; x: number; y: number; a: number; colour: string }
const blank = (): Arrow => ({ on: false, x: 0, y: 0, a: 0, colour: ALLY_COLOURS[0] });

/** Where an arrow sits for a target projected at (sx, sy) on a w x h view (`behind`: the point is behind the
 *  camera, so its direction is mirrored): false (and out.on = false) while the target is on screen; else out holds
 *  the rim point on the ray from the view's centre, clamped RIM_PX inside every edge, and the angle to point. */
export function rimArrow(sx: number, sy: number, behind: boolean, w: number, h: number, out: Arrow): boolean {
  const cx = w / 2, cy = h / 2;
  if (!behind && sx >= 0 && sx <= w && sy >= 0 && sy <= h) { out.on = false; return false; }
  let dx = sx - cx, dy = sy - cy;
  if (behind) { dx = -dx; dy = -dy; }
  if (dx === 0 && dy === 0) dy = 1;
  const hx = Math.max(1, cx - RIM_PX), hy = Math.max(1, cy - RIM_PX);
  const t = Math.min(dx !== 0 ? hx / Math.abs(dx) : Infinity, dy !== 0 ? hy / Math.abs(dy) : Infinity);
  out.x = cx + dx * t; out.y = cy + dy * t; out.a = Math.atan2(dy, dx); out.on = true;
  return true;
}

/** An ally's colour: its seat among the human heroes in the static `players` list ([uid, name, side, kind]). */
export function allyColour(uid: number, players: readonly (readonly unknown[])[] | undefined): string {
  let i = 0;
  for (const p of players ?? []) {
    if (p[2] !== HUMANS || p[3] !== KIND.hero) continue;
    if (p[0] === uid) return ALLY_COLOURS[i % ALLY_COLOURS.length];
    i++;
  }
  return ALLY_COLOURS[uid % ALLY_COLOURS.length];
}

/** The step (m) from the camera focus toward an off-screen target whose screen direction the arrow takes. */
export const FOCUS_STEP = 3;

type Project = (x: number, y: number, w: number, h: number, out: Float64Array) => boolean;

/** The pool: arrows[0] home, arrows[1..5] allies. `update` writes them in place (no allocation a frame). */
export class EdgeArrows {
  readonly arrows: Arrow[] = Array.from({ length: 1 + ALLY_MAX }, blank);
  private readonly p = new Float64Array(2);
  private readonly q = new Float64Array(2);

  /** `human`: a human player (vampires and watchers get none). `allies`: the view's `al` rows [uid, x*10, y*10]. */
  update(human: boolean, home: { x: number; y: number }, allies: readonly (readonly number[])[], players: readonly (readonly unknown[])[] | undefined,
    project: Project, w: number, h: number, focus: { x: number; y: number } | null = null) {
    const a = this.arrows;
    if (!human) { for (const r of a) r.on = false; return; }
    this.focus = focus;
    this.one(a[0], home.x, home.y, project, w, h);
    a[0].colour = HOME_BONE;
    for (let i = 0; i < ALLY_MAX; i++) {
      const r = allies[i], out = a[i + 1];
      if (!r) { out.on = false; continue; }
      this.one(out, r[1] / 10, r[2] / 10, project, w, h);
      out.colour = allyColour(r[0], players);
    }
  }

  private focus: { x: number; y: number } | null = null;

  private one(out: Arrow, x: number, y: number, project: Project, w: number, h: number) {
    const on = project(x, y, w, h, this.p);
    if (on) { out.on = false; return; }
    const f = this.focus;
    if (f) { // live check 98b7ec50: a target behind the camera (home ~25 m+ south of you) projects mirrored, often off
      // the canvas too. So the direction comes from a short step from the camera's focus toward the target, which is
      // always in front of the camera: the screen direction of that step, from the view's centre.
      const d = Math.hypot(x - f.x, y - f.y);
      if (d > 1e-6) {
        const s = Math.min(d, FOCUS_STEP) / d;
        project(f.x, f.y, w, h, this.q);
        const x0 = this.q[0], y0 = this.q[1];
        project(f.x + (x - f.x) * s, f.y + (y - f.y) * s, w, h, this.q);
        const dx = this.q[0] - x0, dy = this.q[1] - y0, n = Math.hypot(dx, dy);
        if (n > 1e-6 && Number.isFinite(n)) {
          const big = 4 * (w + h) / n;
          rimArrow(w / 2 + dx * big, h / 2 + dy * big, false, w, h, out);
          return;
        }
      }
    }
    const sx = this.p[0], sy = this.p[1];
    // the projection says "not on screen" yet lands inside the canvas: the point is behind the camera (mirrored)
    rimArrow(sx, sy, sx >= 0 && sx <= w && sy >= 0 && sy <= h, w, h, out);
  }
}

/** Shapes in units of half the arrow's size, pointing +x. A chevron: the thick V of a "›" with its notch. */
export const CHEVRON = [1, 0, -0.1, -1, -0.75, -1, 0.25, 0, -0.75, 1, -0.1, 1] as const;
/** The home house: its gable is the tip. */
export const HOUSE = [1, 0, 0.2, -0.8, -1, -0.8, -1, 0.8, 0.2, 0.8] as const;

type Ctx = Pick<CanvasRenderingContext2D, "save" | "restore" | "translate" | "rotate" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "stroke"> & {
  fillStyle: unknown; strokeStyle: unknown; lineWidth: number; globalAlpha: number; lineJoin: CanvasLineJoin };

/** No text: the home arrow is a bone house with a pointed gable (its own shape); an ally's is a real chevron (a V
 *  with a notch) in that ally's colour; both inside a 2 px dark iron rim (art 14). */
export function drawArrow(g: Ctx, r: Arrow, home: boolean) {
  if (!r.on) return;
  const s = ARROW_PX / 2;
  g.save();
  g.translate(r.x, r.y);
  g.rotate(r.a);
  g.globalAlpha = 0.92;
  g.beginPath();
  const pts = home ? HOUSE : CHEVRON;
  g.moveTo(pts[0] * s, pts[1] * s);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i] * s, pts[i + 1] * s);
  g.closePath();
  g.lineJoin = "miter";
  g.lineWidth = 2 * RIM_W; // half of it lies outside the fill: the 2 px rim
  g.strokeStyle = RIM_IRON;
  g.stroke();
  g.fillStyle = r.colour;
  g.fill();
  g.restore();
}
