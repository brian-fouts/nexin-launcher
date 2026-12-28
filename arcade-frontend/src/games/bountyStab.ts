// Bounty Hunters daggers are melee (owner: "the weapons used in this game should be melee"; "you made the dagger into
// a gun. thats not how daggers work"). Owner f4e2a806: "make a better indicator. its unclear how directly i need to face
// someone to hit them": your own hunter has a faint wedge on the ground, the server's own hit rule (bounty.py `_reaches`),
// which brightens when a click would hit someone as drawn (look: docs/art/bounty-hunters.md). The numbers come from
// bounty.py through bountyRules.fixture.json; bountyStab.fixture.json checks both sides give the same answers.
import RULES from "./bountyRules.fixture.json";

export const STAB_REACH = RULES.STAB_REACH;
export const STAB_ARC = RULES.STAB_ARC;
const HIT = RULES.STAB_REACH + RULES.R;

export type Seg = [number, number, number, number];

/** The slash: `n` segments along a crescent at reach distance, spanning the stab arc around facing `a`. */
export function slashSegments(x: number, y: number, a: number, n = 6, reach = STAB_REACH, arc = STAB_ARC): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const a1 = a - arc + (2 * arc * i) / n;
    const a2 = a - arc + (2 * arc * (i + 1)) / n;
    // the crescent bulges at the centre: full reach in front, shorter at the edges
    const r1 = reach * (0.75 + 0.25 * Math.cos(a1 - a));
    const r2 = reach * (0.75 + 0.25 * Math.cos(a2 - a));
    out.push([x + Math.cos(a1) * r1, y + Math.sin(a1) * r1, x + Math.cos(a2) * r2, y + Math.sin(a2) * r2]);
  }
  return out;
}

/** bounty.py `_blocked`: is a wall between the two places? */
function blocked(x1: number, y1: number, x2: number, y2: number): boolean {
  const n = Math.max(1, Math.floor(Math.hypot(x1 - x2, y1 - y2) / 12)), W = RULES.WALLS;
  for (let i = 1; i <= n; i++) {
    const t = i / n, px = x1 + (x2 - x1) * t, py = y1 + (y2 - y1) * t;
    for (let k = 0; k < W.length; k++) {
      const w = W[k];
      if (px >= w[0] && px <= w[0] + w[2] && py >= w[1] && py <= w[1] + w[3]) return true;
    }
  }
  return false;
}

/** bounty.py `_reaches`: does a stab from (x, y) facing `a` hit a body at (tx, ty)? */
export function stabReaches(x: number, y: number, a: number, tx: number, ty: number): boolean {
  const d = Math.hypot(x - tx, y - ty);
  if (d > HIT) return false;
  if (d >= RULES.STAB_CLOSE) {
    let off = Math.abs(Math.atan2(ty - y, tx - x) - a) % (2 * Math.PI);
    if (off > Math.PI) off = 2 * Math.PI - off;
    if (off > STAB_ARC + Math.asin(Math.min(1, RULES.R / d))) return false;
  }
  return !blocked(x, y, tx, ty);
}

interface Drawn { id: string; x: number; y: number; c: number; cl?: boolean }

/** Would a click hit any of the others as drawn? Enemy decoys and shielded hunters count (a decoy must not show itself by
 *  leaving the wedge dark; a shield is hit and blocks); the cloaked and your own decoys (your colour) don't. */
export function stabWouldHit(me: Drawn, a: number, others: readonly Drawn[]): boolean {
  for (let i = 0; i < others.length; i++) {
    const o = others[i];
    if (o.id !== me.id && !o.cl && o.c !== me.c && stabReaches(me.x, me.y, a, o.x, o.y)) return true;
  }
  return false;
}

export type WedgeState = "ready" | "hit" | "rest";
/** Opacity at the feet and at the outer edge, and the colour (docs/art/bounty-hunters.md "Look"). */
export const WEDGE_LOOK: Record<WedgeState, readonly [number, number, number, number, number]> = {
  ready: [0.05, 0.24, 228, 218, 196],
  hit: [0.10, 0.46, 255, 226, 160],
  rest: [0.03, 0.10, 228, 218, 196],
};
export const WEDGE_BLEND_MS = 80;
const STEPS = 8; // shades between two states: few enough to keep every gradient ever made (at most 45)

/** Your reach mark. One filled path a frame; its gradients are made once per shade, so nothing is allocated per frame. */
export class StabWedge {
  private hit = 0;
  private rest = 0;
  private fresh = true;
  private readonly fills: (CanvasGradient | undefined)[] = [];

  /** Not drawn this frame (dead, watching): the next one starts in its own state, with no blend from the old. */
  hide() { this.fresh = true; }

  draw(g2: CanvasRenderingContext2D, x: number, y: number, a: number, state: WedgeState, dtMs: number) {
    const step = this.fresh ? 1 : dtMs / WEDGE_BLEND_MS;
    this.fresh = false;
    this.hit = toward(this.hit, state === "hit" ? 1 : 0, step);
    this.rest = Math.min(1 - this.hit, toward(this.rest, state === "rest" ? 1 : 0, step));
    g2.save();
    g2.translate(x, y);
    g2.rotate(a);
    g2.fillStyle = this.fill(g2, Math.round(this.hit * STEPS), Math.round(this.rest * STEPS));
    g2.beginPath();
    g2.moveTo(0, 0);
    g2.arc(0, 0, STAB_REACH, -STAB_ARC, STAB_ARC);
    g2.closePath();
    g2.fill();
    g2.restore();
  }

  private fill(g2: CanvasRenderingContext2D, h: number, r: number): CanvasGradient {
    const key = h * (STEPS + 1) + r, had = this.fills[key];
    if (had) return had;
    const wh = h / STEPS, wr = Math.min(1 - wh, r / STEPS), L = WEDGE_LOOK;
    const mix = (i: number) => L.ready[i] * (1 - wh - wr) + L.hit[i] * wh + L.rest[i] * wr;
    const rgb = `${Math.round(mix(2))},${Math.round(mix(3))},${Math.round(mix(4))}`;
    const g = g2.createRadialGradient(0, 0, 0, 0, 0, STAB_REACH), lo = mix(0), hi = mix(1);
    // strongest in the outer third, so the far edge shows the reach and the sides the angle
    g.addColorStop(0, `rgba(${rgb},${lo.toFixed(3)})`);
    g.addColorStop(0.67, `rgba(${rgb},${(lo + (hi - lo) * 0.7).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb},${hi.toFixed(3)})`);
    return (this.fills[key] = g);
  }
}

const toward = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
