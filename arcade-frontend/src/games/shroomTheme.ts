// Shroom World's look (owner: "it's not about candy, it's about doing drugs. everything should be psychedelic"; art
// direction from the owner's reference shots, ~/nexin-art-refs/shroom-world: a bright blurry rainbow patchwork all
// around, dark glittering purple paths with a raised glowing edge, giant spotted mushrooms, carnival jesters). Our own
// take: the patchwork drifts and turns through the colours, the world breathes, the pickups are glowing mushrooms.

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

/** Harlequin patchwork colours (the rainbow under everything). */
export const PATCH = ["#ff3b3b", "#ff9f1c", "#ffe14d", "#3ddc84", "#2f80ff", "#a64dff", "#ff4fb8"];

let patchCache: HTMLCanvasElement | null = null;
/** A seamless tile of blurred harlequin diamonds (built once). */
export function patchworkTile(size = 256): HTMLCanvasElement {
  if (patchCache) return patchCache;
  const raw = document.createElement("canvas");
  raw.width = raw.height = size * 3;
  const g = raw.getContext("2d")!;
  const d = size / 4; // diamonds per tile edge: 4
  for (let i = -1; i <= 13; i++) for (let j = -2; j <= 26; j++) { // covers the whole 3x3 sheet
    const cx = i * d + (j % 2 ? d / 2 : 0), cy = j * d / 2;
    const ii = ((i % 4) + 4) % 4, jj = ((j % 8) + 8) % 8; // the colours repeat with the tile: no seams
    g.fillStyle = PATCH[(ii * 3 + jj * 5) % PATCH.length];
    g.beginPath(); g.moveTo(cx, cy - d / 2); g.lineTo(cx + d / 2, cy); g.lineTo(cx, cy + d / 2); g.lineTo(cx - d / 2, cy); g.closePath(); g.fill();
  }
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const o = out.getContext("2d")!;
  o.filter = "blur(18px) saturate(1.3)"; // soft and dreamy, like it's seen through the trip
  o.drawImage(raw, -size, -size); // the middle of a 3x3 sheet: blurred edges wrap seamlessly
  patchCache = out;
  return out;
}

/** Fills `rect` (world units) with the drifting, colour-turning patchwork. */
export function drawPatchwork(g2: CanvasRenderingContext2D, rect: [number, number, number, number], now: number) {
  const [x0, y0, x1, y1] = rect;
  const pat = g2.createPattern(patchworkTile(), "repeat");
  if (!pat) return;
  const t = now / 1000;
  pat.setTransform(new DOMMatrix().translate(Math.sin(t / 7) * 40 + t * 6, Math.cos(t / 9) * 40).rotate(Math.sin(t / 13) * 4));
  g2.save();
  g2.filter = `hue-rotate(${tripHue(now)}deg)`;
  g2.fillStyle = pat;
  g2.fillRect(x0, y0, x1 - x0, y1 - y0);
  g2.restore();
}

/** Where giant mushrooms grow: void tiles (the map's, and a `margin` of tiles all round it) at least `gap` tiles from any
 *  path, thinned to about one in `every`. Columns/rows can be negative (in the margin). */
export function mushroomSpots(map: string[], gap = 2, every = 23, margin = 0): { col: number; row: number; big: number; teal: boolean }[] {
  const out: { col: number; row: number; big: number; teal: boolean }[] = [];
  const open = (c: number, r: number) => map[r]?.[c] !== undefined && map[r][c] !== "#";
  for (let r = -margin; r < map.length + margin; r++) for (let c = -margin; c < map[0].length + margin; c++) {
    if (open(c, r)) continue;
    const h = ((c * 73856093) ^ (r * 19349663)) >>> 0;
    if (h % every) continue;
    let near = false;
    for (let dr = -gap; dr <= gap && !near; dr++) for (let dc = -gap; dc <= gap && !near; dc++) near = open(c + dc, r + dr);
    if (!near) out.push({ col: c, row: r, big: 1.6 + (h % 7) / 4, teal: (h >> 3) % 3 !== 0 });
  }
  return out;
}

/** A giant spotted mushroom (scenery) standing at x, y (its foot), `size` x a tile. */
export function drawGiantShroom(g: CanvasRenderingContext2D, x: number, y: number, T: number, size: number, teal: boolean) {
  const w = T * size, capH = w * 0.55;
  g.save();
  g.fillStyle = "rgba(20,0,30,.35)"; // shadow
  g.beginPath(); g.ellipse(x + w * 0.12, y + 2, w * 0.45, w * 0.16, 0, 0, Math.PI * 2); g.fill();
  const stem = g.createLinearGradient(x - w * 0.12, 0, x + w * 0.12, 0);
  stem.addColorStop(0, "#c9c3b2"); stem.addColorStop(0.5, "#f2eee2"); stem.addColorStop(1, "#a9a291");
  g.fillStyle = stem;
  g.beginPath(); g.moveTo(x - w * 0.13, y); g.quadraticCurveTo(x - w * 0.08, y - capH * 0.6, x - w * 0.1, y - capH * 1.05);
  g.lineTo(x + w * 0.1, y - capH * 1.05); g.quadraticCurveTo(x + w * 0.08, y - capH * 0.6, x + w * 0.13, y); g.closePath(); g.fill();
  const cy = y - capH * 1.05;
  const cap = g.createRadialGradient(x - w * 0.12, cy - capH * 0.45, w * 0.05, x, cy - capH * 0.2, w * 0.55);
  if (teal) { cap.addColorStop(0, "#9ff6ff"); cap.addColorStop(0.55, "#2fb3c6"); cap.addColorStop(1, "#0d4f63"); }
  else { cap.addColorStop(0, "#ffc27a"); cap.addColorStop(0.55, "#d9622b"); cap.addColorStop(1, "#6b2410"); }
  g.fillStyle = cap;
  g.beginPath(); g.ellipse(x, cy, w * 0.5, capH * 0.75, 0, Math.PI, 0); g.quadraticCurveTo(x, cy + capH * 0.25, x - w * 0.5, cy); g.fill();
  g.fillStyle = teal ? "rgba(10,40,60,.45)" : "rgba(255,235,200,.75)"; // spots
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (0.12 + 0.76 * ((k * 0.37) % 1)), rr = 0.25 + 0.6 * ((k * 0.61) % 1);
    g.beginPath(); g.ellipse(x - Math.cos(a) * w * 0.42 * rr, cy - Math.sin(a) * capH * 0.62 * rr, w * 0.05, w * 0.035, 0, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/** A spore puffball's look (owner: "timing for explosions"): it swells and reddens as the fuse burns (fz 0..1), and
 *  the blast fills its whole ring. Returns the body radius, the filled share of the danger ring and its colour. */
export function puffball(fz: number, live: boolean, ring: number): { body: number; fill: number; color: string } {
  const f = Math.max(0, Math.min(1, fz));
  if (live) return { body: ring * 0.45, fill: 1, color: "rgba(255,170,60,.75)" };
  return { body: 9 + 7 * f, fill: f, color: `rgba(${Math.round(180 + 75 * f)},${Math.round(90 - 40 * f)},${Math.round(255 - 155 * f)},${(0.15 + 0.3 * f).toFixed(2)})` };
}

/** The trip's camera sway (owner: "the camera starts moving around. you can still see your character, but the ground
 *  starts moving from under your cursor. the more you trip, the more it moves and faster"): world-unit drift and a
 *  slight roll for `trip` shrooms eaten (0..5), never more than `cap` units so your character stays on screen. */
export function tripSway(now: number, trip: number, cap = 140): { dx: number; dy: number; rot: number } {
  const k = Math.max(0, Math.min(1, trip / 5));
  if (k === 0) return { dx: 0, dy: 0, rot: 0 };
  const amp = Math.min(cap, 22 + 150 * k * k), w = (0.35 + 1.4 * k) / 1000; // wider and faster with every shroom
  return {
    dx: amp * Math.sin(now * w * 1.3) * Math.cos(now * w * 0.37),
    dy: amp * 0.75 * Math.cos(now * w * 0.9),
    rot: 0.09 * k * Math.sin(now * w * 0.7),
  };
}
