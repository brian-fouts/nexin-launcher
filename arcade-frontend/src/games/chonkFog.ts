// Chonk Sticks' fog of war (owner: obstacles make a fog of war; you can't see someone without line of sight). The
// server leaves out the enemies you can't see; this draws what the rocks hide from you: each rock casts a shadow away
// from your character, out to the edge of the arena.

export type Rect = [number, number, number, number]; // x, y, w, h
export type Pt = [number, number];

/** One quad per rock edge: the edge and its two ends pushed `far` away from the viewer (together: the rock's shadow). */
export function shadowQuads(eye: Pt, rocks: Rect[], far = 5000): Pt[][] {
  const out: Pt[][] = [];
  for (const [x, y, w, h] of rocks) {
    const c: Pt[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    for (let i = 0; i < 4; i++) {
      const p = c[i], q = c[(i + 1) % 4];
      const push = (v: Pt): Pt => {
        const dx = v[0] - eye[0], dy = v[1] - eye[1], d = Math.hypot(dx, dy) || 1;
        return [v[0] + (dx / d) * far, v[1] + (dy / d) * far];
      };
      const quad: Pt[] = [p, q, push(q), push(p)];
      out.push(area(quad) < 0 ? quad.reverse() : quad); // all wound one way: opposite windings cancel in a nonzero fill

    }
  }
  return out;
}

/** Signed area (positive = one winding, negative = the other). */
export function area(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** Is a point inside a convex quad (either winding)? */
export function inQuad(pt: Pt, quad: Pt[]): boolean {
  let sign = 0;
  for (let i = 0; i < quad.length; i++) {
    const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % quad.length];
    const cr = (bx - ax) * (pt[1] - ay) - (by - ay) * (pt[0] - ax);
    if (cr !== 0) {
      if (sign === 0) sign = Math.sign(cr);
      else if (Math.sign(cr) !== sign) return false;
    }
  }
  return true;
}

/** The fog's colour: a slight shadow (owner: not dark dramatic shapes) that still reads (art review 2: ~15-20% darker
 *  after the blur, not ~7%). */
export const FOG = "rgba(10,16,22,.36)";

/** The x range of the enemy's bank for a player of `team` (0 = left bank): the fog only ever lies there. */
export function enemyBank(team: number, river: [number, number], w: number): [number, number] {
  return team === 0 ? [river[1], w] : [0, river[0]];
}

/** Fill every shadow in one path (so overlaps don't get darker). */
export function drawFog(g2: CanvasRenderingContext2D, eye: Pt, rocks: Rect[], style = "rgba(6,10,14,.62)") {
  g2.beginPath();
  for (const q of shadowQuads(eye, rocks)) {
    g2.moveTo(q[0][0], q[0][1]);
    for (let i = 1; i < q.length; i++) g2.lineTo(q[i][0], q[i][1]);
    g2.closePath();
  }
  g2.fillStyle = style;
  g2.fill("nonzero");
}
