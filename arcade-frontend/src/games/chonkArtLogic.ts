// Chonk Sticks art, the WebGL/canvas-free parts (owner: "chonk sticks needs better art ... the hook needs to be cool and
// scary looking ... a meat hook on a chain and when you hit someone with it, blood should erupt out of the target").

/** Chain links from (x0, y0) to (x1, y1): centre and angle of each link, alternating flat/edge-on (`edge`). */
export function chainLinks(x0: number, y0: number, x1: number, y1: number, pitch = 9): { x: number; y: number; a: number; edge: boolean }[] {
  const len = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
  const n = Math.max(0, Math.floor(len / pitch));
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) * pitch / len;
    out.push({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, a, edge: i % 2 === 1 });
  }
  return out;
}

export type Drop = { x: number; y: number; vx: number; vy: number; h: number; vh: number; r: number; landed: boolean };

/** A blood eruption at (x, y): `n` droplets thrown up and out, mostly away from where the hook came from (`dir`). */
export function bloodBurst(x: number, y: number, dir: number, n = 28, rand: () => number = Math.random): Drop[] {
  const out: Drop[] = [];
  for (let i = 0; i < n; i++) {
    const spread = (rand() - 0.5) * (i % 3 === 0 ? Math.PI * 2 : 1.6); // a third anywhere, the rest a spray ahead
    const a = dir + spread, sp = 60 + rand() * 220;
    out.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, h: 8, vh: 90 + rand() * 160, r: 1.5 + rand() * 3.5, landed: false });
  }
  return out;
}

/** Advances droplets by dt: they fly (height `h` under gravity) and land as splatter, which then stays put. */
export function stepDrops(drops: Drop[], dt: number, g = 900) {
  for (const d of drops) {
    if (d.landed) continue;
    d.x += d.vx * dt; d.y += d.vy * dt;
    d.vh -= g * dt; d.h += d.vh * dt;
    if (d.h <= 0) { d.h = 0; d.landed = true; d.r *= 1.6; }
  }
}

// ---- the meat hook's size (step 8, art brief B + game-designer 2026-12-12): the curve's outer diameter = the hitbox
// diameter 2r; the whole hook from eye to curve about 3r; the shank beyond the curve is drawn secondary (thinner,
// darker) and is never part of the hit test (the server's hook circle is the curve).
/** The curve's centre, centre-line radius and half-width at its widest, in hook-local units (drawMeatHook). */
export const HOOK_CURVE = { cx: 6, cy: 10, R: 10, w: 3.4 };
/** The curve's sweep from its top (angle -pi/2) round to the point. */
export const HOOK_SWEEP = Math.PI * 1.32;
/** The blade's half-width at t (0 = the top of the curve, 1 = the point): heavy through the bend (a meat hook, not a
 *  sickle), never wider than HOOK_CURVE.w (so the outer diameter stays 2r), tapering to nothing at the point. */
export const hookHalfWidth = (t: number) => HOOK_CURVE.w * Math.pow(1 - t, 0.75) * (1 + 0.2 * Math.sin(Math.PI * t));
/** The lit edge on the outside of the curve: radius, angle span (inside the blade's) and line width, hook-local units. */
export const HOOK_EDGE = { rr: HOOK_CURVE.R + 2.2, a0: -Math.PI * 0.45, a1: -Math.PI * 0.08, lw: 0.9 };
/** Where the eye ring is (hook-local x) and its radius: the far end of the shank. */
export const HOOK_EYE = { x: -16, r: 4.5 };
/** World units per hook-local unit for a hook of hitbox radius r: the curve's outer radius (R + w) becomes r. */
export const hookScale = (r: number) => r / (HOOK_CURVE.R + HOOK_CURVE.w);
/** The drawn curve's outer diameter for hitbox radius r (= 2r). */
export const hookCurveDiameter = (r: number) => 2 * (HOOK_CURVE.R + HOOK_CURVE.w) * hookScale(r);
/** The whole drawn hook, eye to the far side of the curve, for hitbox radius r (about 3r). */
export const hookLength = (r: number) =>
  (HOOK_CURVE.cx + HOOK_CURVE.R + HOOK_CURVE.w - (HOOK_EYE.x - HOOK_EYE.r)) * hookScale(r);

// ---- grass flowers (step 8, brief C): no white specks; yellow flowers in small loose clusters, baked into the tile.
/** The flowers on the 256 px grass tile: a few clusters of 3-5 yellow flowers, each within 12 px of its cluster's
 *  centre (tile-local px, wrapping). `h` is the tile's hash. */
export function flowerSpots(h: (i: number, k: number) => number, size = 256): { x: number; y: number; r: number; color: string }[] {
  const out: { x: number; y: number; r: number; color: string }[] = [];
  for (let c = 0; c < 4; c++) {
    const cx = h(c, 11) * size, cy = h(c, 12) * size, n = 3 + Math.floor(h(c, 13) * 3);
    for (let i = 0; i < n; i++) {
      const a = h(c * 7 + i, 14) * Math.PI * 2, d = 3 + h(c * 7 + i, 15) * 9;
      out.push({ x: (cx + Math.cos(a) * d + size) % size, y: (cy + Math.sin(a) * d + size) % size, r: 1.4 + h(c * 7 + i, 16) * 0.6,
        color: h(c * 7 + i, 17) < 0.5 ? "#ffe066" : "#f5c842" });
    }
  }
  return out;
}

/** The eye ring's world position for a hook at (x, y) flying at angle a with hitbox radius r (where the chain ends). */
export function hookEye(x: number, y: number, a: number, r: number): [number, number] {
  const s = hookScale(r), lx = (HOOK_EYE.x - HOOK_CURVE.cx) * s, ly = -HOOK_CURVE.cy * s;
  return [x + Math.cos(a) * lx - Math.sin(a) * ly, y + Math.sin(a) * lx + Math.cos(a) * ly];
}
