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
