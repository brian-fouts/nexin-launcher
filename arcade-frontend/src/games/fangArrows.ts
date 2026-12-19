// Of Fire and Fang feedback 2026-12-19 step 14 (planner call 8, cto FE1-FE2): for human players, one arrow at the
// rim of the play view toward the village centre while it is off screen, and one per ally human hero (that ally's
// colour) while off screen. Drawn on the game's own 2D canvas (the play view between the top bar and the bottom
// panel, like the step 7 edge plaques), so never over the HUD; 1 + 5 pooled records, written in place each frame.
import { HUMANS, KIND } from "./fangLogic";

export const ALLY_MAX = 5;
/** Arrow size (px, art: 24-32) and its centre's distance from the play view's edge. */
export const ARROW_PX = 26, RIM_PX = 24;
/** One muted colour per human seat (Fang palette: earth, iron, bone; no neon). Art-director may retune. */
export const ALLY_COLOURS = ["#b4573e", "#5a7f9c", "#c4a052", "#6b8f55", "#8d6492", "#c9c0a8"] as const;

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

type Project = (x: number, y: number, w: number, h: number, out: Float64Array) => boolean;

/** The pool: arrows[0] home, arrows[1..5] allies. `update` writes them in place (no allocation a frame). */
export class EdgeArrows {
  readonly arrows: Arrow[] = Array.from({ length: 1 + ALLY_MAX }, blank);
  private readonly p = new Float64Array(2);

  /** `human`: a human player (vampires and watchers get none). `allies`: the view's `al` rows [uid, x*10, y*10]. */
  update(human: boolean, home: { x: number; y: number }, allies: readonly (readonly number[])[], players: readonly (readonly unknown[])[] | undefined,
    project: Project, w: number, h: number) {
    const a = this.arrows;
    if (!human) { for (const r of a) r.on = false; return; }
    this.one(a[0], home.x, home.y, project, w, h);
    a[0].colour = "#d8cba8";
    for (let i = 0; i < ALLY_MAX; i++) {
      const r = allies[i], out = a[i + 1];
      if (!r) { out.on = false; continue; }
      this.one(out, r[1] / 10, r[2] / 10, project, w, h);
      out.colour = allyColour(r[0], players);
    }
  }

  private one(out: Arrow, x: number, y: number, project: Project, w: number, h: number) {
    const on = project(x, y, w, h, this.p);
    if (on) { out.on = false; return; }
    const sx = this.p[0], sy = this.p[1];
    // the projection says "not on screen" yet lands inside the canvas: the point is behind the camera (mirrored)
    rimArrow(sx, sy, sx >= 0 && sx <= w && sy >= 0 && sy <= h, w, h, out);
  }
}

type Ctx = Pick<CanvasRenderingContext2D, "save" | "restore" | "translate" | "rotate" | "beginPath" | "moveTo" | "lineTo" | "closePath" | "fill" | "stroke"> & {
  fillStyle: unknown; strokeStyle: unknown; lineWidth: number; globalAlpha: number };

/** Bone-on-iron, no text: the home arrow is a little house with a pointed gable (its own shape); an ally's is a
 *  chevron in that ally's colour, an iron rim round both. */
export function drawArrow(g: Ctx, r: Arrow, home: boolean) {
  if (!r.on) return;
  const s = ARROW_PX / 2;
  g.save();
  g.translate(r.x, r.y);
  g.rotate(r.a);
  g.globalAlpha = 0.92;
  g.beginPath();
  if (home) { // a house pointing out: the gable is the tip
    g.moveTo(s, 0); g.lineTo(s * 0.2, -s * 0.8); g.lineTo(-s, -s * 0.8); g.lineTo(-s, s * 0.8); g.lineTo(s * 0.2, s * 0.8);
  } else { // a chevron
    g.moveTo(s, 0); g.lineTo(-s, -s * 0.85); g.lineTo(-s * 0.45, 0); g.lineTo(-s, s * 0.85);
  }
  g.closePath();
  g.fillStyle = r.colour;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = "#2a2622"; // iron
  g.stroke();
  g.restore();
}
