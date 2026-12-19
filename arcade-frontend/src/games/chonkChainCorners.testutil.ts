// Step 18 fix round 1 (art director: loop cuts bulged out past their corners): a test helper shared by the chain
// tests (not a test file itself, never imported by the game).
import type { ChainPath } from "./chonkChainPath";

/** Step 18 fix round 1: the drawn points (index, x, y) of walk-bend corners that lie outside their corner's
 *  triangle (the two links either side of the bend): a curve bulging out past its bend. Each drawn point belongs to
 *  the bend nearest it along the chain. */
export function outsideCorners(p: ChainPath, tol = 0.01): number[][] {
  const P = p.pts, bad: number[][] = [];
  // signed distance (u) of (x, y) from the line a -> b (left positive)
  const side = (ax: number, ay: number, bx: number, by: number, x: number, y: number) => ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / (Math.hypot(bx - ax, by - ay) || 1);
  for (let k = 0; k < p.dn; k++) {
    const s = p.ds[k];
    let i = 1;
    for (let b = 2; b < p.n - 1; b++) if (Math.abs(p.cum[b] - s) < Math.abs(p.cum[i] - s)) i = b;
    if (p.n < 3 || p.bnc[i] || !p.subs[i]) continue;
    const x = p.dp[2 * k], y = p.dp[2 * k + 1], ax = P[2 * i - 2], ay = P[2 * i - 1], vx = P[2 * i], vy = P[2 * i + 1], bx = P[2 * i + 2], by = P[2 * i + 3];
    const o = Math.sign(side(ax, ay, vx, vy, bx, by)), L = (u: number) => u * o >= -tol; // (tol: the drawn points are Float32)
    // (the tip's corner may run on past the tip, where the chain is cut: only its two legs' sides are checked)
    if (s > p.len + 1e-9) continue;
    if (!(L(side(ax, ay, vx, vy, x, y)) && L(side(vx, vy, bx, by, x, y)) && (i === p.n - 2 || L(side(bx, by, ax, ay, x, y))))) bad.push([k, x, y]);
  }
  return bad;
}
