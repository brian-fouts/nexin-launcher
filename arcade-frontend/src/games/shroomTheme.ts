// Shroom World's look (owner: "it's not about candy, it's about doing drugs. everything should be psychedelic"):
// the void around the paths is a slow rainbow vortex, the paths cycle through the colours, the whole world breathes,
// and the pickups are glowing mushrooms.

/** The world's hue shift (degrees) at `now` ms: one full trip round the colour wheel every 24 s. */
export const tripHue = (now: number) => ((now / 24000) * 360) % 360;

/** How much the world breathes at `now` ms (a scale around 1), deeper the higher you are (trip 0..100). */
export function breathe(now: number, trip = 0): number {
  return 1 + (0.006 + 0.018 * Math.min(1, Math.max(0, trip) / 100)) * Math.sin(now / 900);
}

/** The vortex's rainbow stops at `now` (hsl strings), shifted round the wheel. */
export function vortexStops(now: number, n = 7): string[] {
  const h0 = tripHue(now) * 2;
  return Array.from({ length: n }, (_, i) => `hsl(${Math.round((h0 + (i * 360) / (n - 1)) % 360)}, 85%, ${i % 2 ? 22 : 34}%)`);
}

/** Fills `rect` (world units) with the swirling void: a turning rainbow, pulsing rings from the middle of the view. */
export function drawVortex(g2: CanvasRenderingContext2D, rect: [number, number, number, number], now: number) {
  const [x0, y0, x1, y1] = rect;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.hypot(x1 - x0, y1 - y0) / 2;
  const turn = (now / 9000) % (Math.PI * 2);
  const cg = g2.createConicGradient(turn, cx, cy);
  vortexStops(now).forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
  g2.fillStyle = cg;
  g2.fillRect(x0, y0, x1 - x0, y1 - y0);
  // rings breathing outward
  const ring = R / 7, off = ((now / 60) % ring);
  g2.lineWidth = ring * 0.35;
  for (let r = off; r < R; r += ring) {
    g2.strokeStyle = `hsla(${Math.round((tripHue(now) * 3 + r) % 360)}, 90%, 60%, ${0.16 * (1 - r / R)})`;
    g2.beginPath(); g2.arc(cx, cy, r, 0, Math.PI * 2); g2.stroke();
  }
}

/** A glowing magic mushroom (pickup) at x, y; `golden` is the +1 continue one. */
export function drawShroom(g2: CanvasRenderingContext2D, x: number, y: number, now: number, seed: number, golden = false) {
  const bob = Math.sin(now / 400 + seed) * 1.5;
  const hue = golden ? 48 : (tripHue(now) * 4 + seed * 47) % 360;
  g2.save();
  g2.translate(x, y + bob);
  g2.shadowColor = `hsl(${hue}, 100%, 65%)`; g2.shadowBlur = 12;
  g2.fillStyle = "#f4ead8"; // stem
  g2.beginPath(); g2.moveTo(-3, 8); g2.quadraticCurveTo(-4, 1, -2.5, -1); g2.lineTo(2.5, -1); g2.quadraticCurveTo(4, 1, 3, 8); g2.closePath(); g2.fill();
  g2.fillStyle = `hsl(${hue}, 90%, ${golden ? 55 : 58}%)`; // cap
  g2.beginPath(); g2.ellipse(0, -2, 9, 7, 0, Math.PI, 0); g2.closePath(); g2.fill();
  g2.shadowBlur = 0;
  g2.fillStyle = "rgba(255,255,255,.85)"; // spots
  for (const [sx, sy, r] of [[-4.5, -4, 1.6], [1, -6.5, 1.4], [4.8, -3.2, 1.2]]) { g2.beginPath(); g2.arc(sx, sy, r, 0, Math.PI * 2); g2.fill(); }
  g2.restore();
}
