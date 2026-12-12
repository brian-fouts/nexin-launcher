// Chonk Sticks' rockless bank (flat dressing baked into the cached terrain) and the whole-bank fog (a cached base layer
// plus a reveal sprite per source each frame), inventory plan step 3 (docs/art/chonk-sticks.md). The numbers and
// placements are in chonkBankLogic.ts; this file only draws. All dressing is drawn in code over the bank's existing
// textures (no new assets): nothing raised, nothing bigger than a fist except the flat patches.
import { hash } from "./castleGround";
import { dirtFill, mudEdge } from "./chonkArt";
import { FLARE_WARM, FLARE_WARM_RGB, FOG_ADD, FOG_FEATHER, FOG_TINT, addAt, MU, edgeFog, flareSig, fogAt, revealStops, type Dress, type Reveal, type RevealSet } from "./chonkBankLogic";

// ---------------------------------------------------------------- dressing (baked once into the terrain cache)

/** A ragged blob outline round (x, y): `n` points, radius r, each pushed in or out by a smooth hash. */
function blob(g2: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a: number, seed: number, n = 14, rough = 0.32) {
  g2.beginPath();
  const pts: [number, number][] = [];
  for (let j = 0; j < n; j++) {
    const t = (j / n) * Math.PI * 2, f = 1 - rough / 2 + rough * (0.6 * hash(j, seed) + 0.4 * hash(j * 3 + 1, seed + 5));
    const px = Math.cos(t) * rx * f, py = Math.sin(t) * ry * f;
    pts.push([x + px * Math.cos(a) - py * Math.sin(a), y + px * Math.sin(a) + py * Math.cos(a)]);
  }
  pts.forEach(([px, py], j) => {
    const [nx, ny] = pts[(j + 1) % n], mx = (px + nx) / 2, my = (py + ny) / 2;
    if (j === 0) g2.moveTo((pts[n - 1][0] + px) / 2, (pts[n - 1][1] + py) / 2);
    g2.quadraticCurveTo(px, py, mx, my);
  });
  g2.closePath();
}

/** An offscreen canvas for one baked piece: `half` units either side of (x, y) at k px/unit, its context in world
 *  units (so patterns and paths use the same coordinates as the terrain). Bake time only. */
function piece(x: number, y: number, half: number, k: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const px = Math.max(2, Math.ceil(2 * half * k));
  const c = document.createElement("canvas"); c.width = c.height = px;
  const t = c.getContext("2d")!;
  t.setTransform(k, 0, 0, k, (half - x) * k, (half - y) * k);
  return [c, t];
}

/** Smooth value noise (0-1) at (x, y) on a unit lattice: bilinear between hashed corners, smoothstepped. */
function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const h = (i: number, j: number) => hash(i * 7919 + j * 104729, seed);
  const a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx, b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return a + (b - a) * sy;
}

/** Bare packed earth showing through the grass (art check r1: irregular broken outlines, varied shapes, a grain, no
 *  blur): a mask of 2-4 overlapping ragged lobes of varied size and stretch with grass holes, its edge
 *  cut by noise (a broken, grainy rim, not a soft halo or a pasted outline), the mud's earth tile (no stones) mottled
 *  in clumps a few cm to a metre across, dry cracks. `k` = canvas px per unit. */
function scuff(g2: CanvasRenderingContext2D, d: Dress, k: number) {
  const R = d.size, half = R * 1.6, [mc, m] = piece(d.x, d.y, half, k), px = mc.width;
  m.fillStyle = "#fff";
  const lobes = 2 + Math.floor(hash(1, d.seed + 40) * 3), stretch = 0.45 + 0.55 * hash(2, d.seed + 40);
  for (let i = 0; i < lobes; i++) { // the lobes: the first the body, the rest off its sides, smaller
    const t0 = hash(i, d.seed + 41) * Math.PI * 2, off = i ? R * (0.45 + 0.35 * hash(i, d.seed + 42)) : 0;
    const lx = d.x + Math.cos(d.a + t0) * off, ly = d.y + Math.sin(d.a + t0) * off * stretch;
    const lr = R * (i ? 0.35 + 0.3 * hash(i, d.seed + 43) : 0.8);
    blob(m, lx, ly, lr * 1.2, lr * (0.6 + 0.5 * stretch), d.a + hash(i, d.seed + 44), d.seed + i * 13, 18, 0.75); m.fill();
  }
  // the lobes' coverage smeared over ~0.3 R, then cut by fractal noise at 0.5: a broken outline with bites, islands
  // of earth past it and grass left standing inside (no soft halo, no pasted cutout)
  const bt = piece(d.x, d.y, half, k)[1];
  bt.setTransform(1, 0, 0, 1, 0, 0); bt.filter = `blur(${Math.max(1.5, 0.3 * R * k)}px)`; bt.drawImage(mc, 0, 0);
  const cover = bt.getImageData(0, 0, px, px).data;
  const [c, t] = piece(d.x, d.y, half, k); // the earth itself
  const dirt = dirtFill(t, false);
  if (typeof dirt !== "string") { const sc = (2.5 * MU) / 256; dirt.setTransform(new DOMMatrix([sc, 0, 0, sc, 0, 0])); }
  t.fillStyle = dirt; t.fillRect(d.x - half, d.y - half, 2 * half, 2 * half);
  t.strokeStyle = "rgba(45,30,15,.5)"; t.lineWidth = 0.45; t.lineCap = "round"; // dry cracks
  for (let i = 0; i < Math.round(R / 6); i++) {
    let x = d.x + (hash(i, d.seed + 90) - 0.5) * R * 1.3, y = d.y + (hash(i, d.seed + 91) - 0.5) * R * stretch * 1.3, a = hash(i, d.seed + 92) * 6.3;
    t.beginPath(); t.moveTo(x, y);
    for (let j = 0; j < 4; j++) { a += (hash(j, d.seed + 93 + i) - 0.5) * 1.4; x += Math.cos(a) * 2.2; y += Math.sin(a) * 2.2; t.lineTo(x, y); }
    t.stroke();
  }
  const im = t.getImageData(0, 0, px, px), p = im.data;
  for (let i = 0, q = 0; i < p.length; i += 4, q++) {
    const x = q % px, y = (q / px) | 0, wx = (x / k) / 3, wy = (y / k) / 3; // world units / 3: clumps ~3-10 units
    const clump = vnoise(wx, wy, d.seed) * 0.6 + vnoise(wx * 3.1, wy * 3.1, d.seed + 1) * 0.4, fine = hash(x * 7 + y * 131, d.seed + 2);
    const ux = x / k, uy = y / k, frac = 0.5 * vnoise(ux / (R / 3), uy / (R / 3), d.seed + 5) + 0.3 * vnoise(ux / 4, uy / 4, d.seed + 6) + 0.2 * vnoise(ux / 1.5, uy / 1.5, d.seed + 7);
    const cov = cover[i + 3] / 255, edge = Math.min(1, Math.max(0, (cov - 0.5 + 0.95 * (frac - 0.5)) / 0.07 + 0.5));
    const f = 1 + 0.32 * (clump - 0.5) + 0.12 * (fine - 0.5); // mottled packed earth, a grain at the pixel
    p[i] = Math.min(255, p[i] * f); p[i + 1] = Math.min(255, p[i + 1] * f); p[i + 2] = Math.min(255, p[i + 2] * f);
    p[i + 3] = Math.round(255 * edge);
  }
  t.putImageData(im, 0, 0);
  g2.save();
  g2.globalAlpha = 0.66;
  g2.drawImage(c, d.x - half, d.y - half, 2 * half, 2 * half);
  g2.restore();
  g2.save(); // grass blades left standing in it
  g2.strokeStyle = "rgba(70,105,35,.55)"; g2.lineWidth = 0.6;
  for (let i = 0; i < Math.round(d.size / 6); i++) {
    const r = d.size * 0.9 * Math.sqrt(hash(i, d.seed + 11)), t2 = hash(i, d.seed + 12) * Math.PI * 2;
    const x = d.x + Math.cos(t2) * r, y = d.y + Math.sin(t2) * r * 0.75;
    g2.beginPath(); g2.moveTo(x, y); g2.lineTo(x - 0.8, y - 2.5); g2.moveTo(x, y); g2.lineTo(x + 1, y - 2.2); g2.stroke();
  }
  g2.restore();
}

/** Grass flattened and a shade yellower, in a loose band with no hard outline: a soft streak and blades laid along it. */
function trample(g2: CanvasRenderingContext2D, d: Dress, k: number) {
  const L = d.size, W = 0.35 * L;
  g2.save();
  g2.translate(d.x, d.y); g2.rotate(d.a);
  g2.filter = `blur(${Math.max(1, 0.25 * MU * k)}px)`;
  g2.fillStyle = "rgba(196,184,92,.16)";
  blob(g2, 0, 0, L / 2, W / 2, 0, d.seed, 12, 0.45); g2.fill();
  g2.filter = "none";
  g2.strokeStyle = "rgba(205,195,110,.18)"; g2.lineWidth = 0.7; // blades pressed flat, all one way
  for (let i = 0; i < Math.round(L / 3); i++) {
    const u = (hash(i, d.seed + 3) - 0.5) * L * 0.85, v = (hash(i, d.seed + 4) - 0.5) * W * 0.8 * (1 - Math.abs(2 * u / L));
    g2.beginPath(); g2.moveTo(u, v); g2.lineTo(u + 3 + 2 * hash(i, d.seed + 5), v + 0.4); g2.stroke();
  }
  g2.restore();
}

/** Two or three parallel gouges toward the river: torn turf, darker wet earth in the grooves, soft ragged edges (no
 *  hard line: art check r1, crisp strokes read as sticks lying on the grass), widths that wander, tapered ends. */
function drag(g2: CanvasRenderingContext2D, d: Dress, k: number) {
  const L = d.size, gw = 0.12 * MU, sp = 0.22 * MU;
  g2.save();
  g2.translate(d.x, d.y); g2.rotate(d.a);
  g2.lineCap = "round";
  g2.filter = `blur(${Math.max(0.6, 0.025 * MU * k)}px)`;
  for (let gi = 0; gi < d.n; gi++) {
    const off = (gi - (d.n - 1) / 2) * sp + (hash(gi, d.seed) - 0.5) * 3;
    const l0 = -L / 2 + hash(gi, d.seed + 1) * L * 0.2, l1 = L / 2 - hash(gi, d.seed + 2) * L * 0.25;
    const S = 10, pts: [number, number][] = [];
    for (let s = 0; s <= S; s++) { const u = l0 + ((l1 - l0) * s) / S; pts.push([u, off + Math.sin(u / 19 + d.seed) * 1.6 + (hash(s, d.seed + gi) - 0.5) * 1.2]); }
    const seg = (w: number, style: string) => {
      g2.strokeStyle = style;
      for (let s = 0; s < S; s++) { // tapered at both ends, the width wandering along the groove
        const taper = Math.sin(((s + 0.5) / S) * Math.PI) ** 0.7, wob = 0.6 + 0.8 * hash(s, d.seed + 31 + gi);
        g2.lineWidth = w * taper * wob;
        g2.beginPath(); g2.moveTo(pts[s][0], pts[s][1]); g2.lineTo(pts[s + 1][0], pts[s + 1][1]); g2.stroke();
      }
    };
    seg(gw * 1.9, "rgba(120,96,52,.12)"); // the torn, yellowed turf either side
    seg(gw * 0.6, "rgba(62,44,24,.26)"); // wet earth in the groove (a narrow core: <= 0.08 greyscale, art check r1)
  }
  g2.restore();
}

const BONE = "rgb(196,178,132)", BONE_DARK = "rgb(150,130,90)";
/** One bone's outline in its own frame (along x, length L, centred): a long bone (n 0: a shaft, a ball head on a neck
 *  at one end with a knob below it, two unequal condyles at the other), a rib (1: a tapered curved band, a small head
 *  and neck at its spine end), a jaw lying on its side (2: the body with its chin, the ramus rising at the back to a
 *  pointed coronoid and a round condyle, a notch between). Nothing symmetric (art check r1: no dog-bone knobs). */
function boneShape(t: CanvasRenderingContext2D, n: number, L: number, j: (i: number) => number) {
  t.beginPath();
  if (n === 0) {
    const w = 0.085 * L;
    t.moveTo(-0.38 * L, -w * 0.62); // the shaft, a touch narrower in the middle and bowed
    t.quadraticCurveTo(0, -w * 0.38 + j(1) * 0.6, 0.38 * L, -w * 0.7);
    t.lineTo(0.38 * L, w * 0.75);
    t.quadraticCurveTo(0, w * 0.42 + j(2) * 0.6, -0.38 * L, w * 0.55);
    t.closePath();
    t.moveTo(-0.37 * L, -0.02 * L); t.lineTo(-0.45 * L, -0.07 * L); t.lineTo(-0.43 * L, -0.11 * L); t.lineTo(-0.33 * L, -0.03 * L); t.closePath(); // neck
    t.moveTo(-0.44 * L + 0.12 * L, -0.09 * L); t.arc(-0.44 * L, -0.09 * L, 0.12 * L, 0, Math.PI * 2); // the ball head
    t.moveTo(-0.34 * L + 0.06 * L, 0.06 * L); t.ellipse(-0.34 * L, 0.06 * L, 0.06 * L, 0.045 * L, 0.3, 0, Math.PI * 2); // the knob below it
    t.moveTo(0.36 * L, -0.08 * L); t.quadraticCurveTo(0.5 * L, -0.12 * L, 0.5 * L, -0.03 * L); // the two condyles, a notch between
    t.quadraticCurveTo(0.46 * L, 0, 0.49 * L, 0.03 * L); t.quadraticCurveTo(0.5 * L, 0.11 * L, 0.36 * L, 0.09 * L); t.closePath();
  } else if (n === 1) {
    const S = 12, pts: [number, number, number][] = [];
    for (let i = 0; i <= S; i++) { // a curved band, 0.11 L wide at the spine end tapering to 0.04 L
      const u = i / S, a = Math.PI * (1.15 + 0.6 * u), r = 0.62 * L * (1 + 0.06 * Math.sin(u * 5 + j(3)));
      pts.push([Math.cos(a) * r, 0.4 * L + Math.sin(a) * r, (0.11 - 0.07 * u ** 0.8) * L / 2]);
    }
    pts.forEach(([x, y, w], i) => { const [nx, ny] = pts[Math.min(S, i + 1)], [px, py] = pts[Math.max(0, i - 1)], dx = nx - px, dy = ny - py, l = Math.hypot(dx, dy);
      const ox = -dy / l * w, oy = dx / l * w; if (i) t.lineTo(x + ox, y + oy); else t.moveTo(x + ox, y + oy); });
    for (let i = S; i >= 0; i--) { const [x, y, w] = pts[i], [nx, ny] = pts[Math.min(S, i + 1)], [px, py] = pts[Math.max(0, i - 1)], dx = nx - px, dy = ny - py, l = Math.hypot(dx, dy);
      t.lineTo(x + dy / l * w, y - dx / l * w); }
    t.closePath();
    const [hx, hy] = pts[0]; // the head and neck at the spine end
    t.moveTo(hx - 0.02 * L + 0.06 * L, hy + 0.05 * L); t.ellipse(hx - 0.02 * L, hy + 0.05 * L, 0.06 * L, 0.05 * L, 0.4, 0, Math.PI * 2);
  } else {
    const h = 0.17 * L;
    t.moveTo(-0.5 * L, -h * 0.2); // the chin, rounded, then the lower edge back to the angle
    t.quadraticCurveTo(-0.52 * L, h * 0.65, -0.35 * L, h * 0.6);
    t.quadraticCurveTo(0.05 * L, h * 0.85, 0.28 * L, h * 0.75);
    t.quadraticCurveTo(0.42 * L, h * 0.7, 0.44 * L, h * 0.2); // the angle
    t.lineTo(0.4 * L, -0.42 * L); // the back of the ramus up to the condyle
    t.quadraticCurveTo(0.42 * L, -0.5 * L, 0.36 * L, -0.5 * L); t.quadraticCurveTo(0.31 * L, -0.48 * L, 0.33 * L, -0.38 * L);
    t.quadraticCurveTo(0.27 * L, -0.3 * L, 0.21 * L, -0.38 * L); // the notch
    t.lineTo(0.16 * L, -0.52 * L); // the pointed coronoid
    t.quadraticCurveTo(0.1 * L, -0.3 * L, 0.06 * L, -h * 0.45); // down its front to the tooth row
    for (let i = 0; i < 6; i++) { // the tooth row, back to front: worn cusps, one missing
      const x = 0.04 * L - i * 0.09 * L;
      if (i === 2 + Math.floor(j(4) + 0.5)) { t.lineTo(x - 0.09 * L, -h * 0.4); continue; }
      t.lineTo(x - 0.02 * L, -h * (0.62 + 0.08 * Math.sin(i * 2.1 + j(5)))); t.lineTo(x - 0.05 * L, -h * 0.66); t.lineTo(x - 0.09 * L, -h * 0.42);
    }
    t.closePath();
  }
}

/** Old, pale-ochre bones half sunk in the grass with a tiny contact shadow, lit from the top left: a long bone (n 0), a
 *  rib (1) or a jaw (2) (art check r1: real shapes, not clip-art). Drawn to its own canvas: shadow, fill, the sun's
 *  shading and weathering inside the outline, then one end sunk (faded into the grass), grass blades over it. */
function bone(g2: CanvasRenderingContext2D, d: Dress, k: number) {
  const L = d.size, half = L * 0.7, [c, t] = piece(0, 0, half, Math.max(k, 3)); // at least 3 px/unit: the shape holds up in 2x crops
  t.rotate(d.a);
  const j = (i: number) => hash(i, d.seed + 20) - 0.5;
  t.save(); t.translate(0.6, 0.8); boneShape(t, d.n, L, j); t.fillStyle = "rgba(20,25,5,.28)"; t.fill(); t.restore(); // contact shadow
  t.save(); boneShape(t, d.n, L, j); t.fillStyle = BONE_DARK; t.fill();
  t.clip(); t.rotate(-d.a); // inside the outline, in screen space: the sun from the top left
  const sh = t.createLinearGradient(-L * 0.25, -L * 0.25, L * 0.15, L * 0.15);
  sh.addColorStop(0, "rgba(212,196,152,1)"); sh.addColorStop(0.55, "rgba(196,178,132,.9)"); sh.addColorStop(1, "rgba(150,130,90,0)");
  t.fillStyle = sh; t.fillRect(-half, -half, 2 * half, 2 * half);
  t.fillStyle = "rgba(100,80,45,.45)"; // weathering: a few pits
  for (let i = 0; i < 3; i++) { t.beginPath(); t.arc((hash(i, d.seed + 32) - 0.5) * L * 0.7, (hash(i, d.seed + 33) - 0.5) * L * 0.25, 0.2 + 0.25 * hash(i, d.seed + 34), 0, 6.3); t.fill(); }
  t.restore();
  t.globalCompositeOperation = "destination-out"; // one end sunk into the grass and earth
  const e = hash(1, d.seed + 35) < 0.5 ? -1 : 1, sx = e * L * 0.5, gr = t.createLinearGradient(sx, 0, sx - e * L * 0.45, 0);
  gr.addColorStop(0, "rgba(0,0,0,.95)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  t.fillStyle = gr; t.fillRect(-half, -half, 2 * half, 2 * half);
  g2.drawImage(c, d.x - half, d.y - half, 2 * half, 2 * half);
  g2.save();
  g2.translate(d.x, d.y); g2.rotate(d.a);
  g2.strokeStyle = "rgba(70,110,35,.6)"; g2.lineWidth = 0.3; g2.lineCap = "round"; // fine grass blades over it
  for (let i = 0; i < 3; i++) { const u = (hash(i, d.seed + 8) - 0.5) * L * 0.8, v = (hash(i, d.seed + 9) - 0.5) * L * 0.1; // at the sunk end's side
    g2.beginPath(); g2.moveTo(u, v + 1.2); g2.lineTo(u + 0.6 + hash(i, d.seed + 10), v - 1.4); g2.stroke(); }
  g2.restore();
}

/** One small skull (~20 cm), half sunk: cranium, dark sockets, a shadow. */
function skull(g2: CanvasRenderingContext2D, d: Dress) {
  const r = d.size / 2;
  g2.save();
  g2.translate(d.x, d.y); g2.rotate(d.a);
  g2.fillStyle = "rgba(20,25,5,.45)"; g2.beginPath(); g2.ellipse(0.8, 1, r * 1.05, r * 0.85, 0, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = BONE_DARK; g2.beginPath(); g2.ellipse(0, 0, r, r * 0.8, 0, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = BONE; g2.beginPath(); g2.ellipse(-r * 0.2, -r * 0.2, r * 0.65, r * 0.5, 0, 0, Math.PI * 2); g2.fill();
  g2.fillStyle = "rgba(40,30,15,.85)";
  g2.beginPath(); g2.arc(r * 0.45, -r * 0.3, r * 0.22, 0, Math.PI * 2); g2.arc(r * 0.45, r * 0.3, r * 0.22, 0, Math.PI * 2); g2.fill();
  g2.strokeStyle = "rgba(60,100,30,.8)"; g2.lineWidth = 0.7;
  for (let i = 0; i < 3; i++) { const u = (hash(i, d.seed + 8) - 0.3) * r * 2; g2.beginPath(); g2.moveTo(u, r * 0.8); g2.lineTo(u + 1, -r * 0.2); g2.stroke(); }
  g2.restore();
}

/** A cluster of 3-7 pebbles, each at most a fist (10 cm), mixed sizes, contact shadows, lit from the top left. */
function pebbles(g2: CanvasRenderingContext2D, d: Dress) {
  for (let i = 0; i < d.n; i++) {
    const t = hash(i, d.seed + 1) * Math.PI * 2, rr = d.size * Math.sqrt(hash(i, d.seed + 2));
    const x = d.x + Math.cos(t) * rr, y = d.y + Math.sin(t) * rr * 0.8;
    const r = MU * (0.015 + 0.035 * hash(i, d.seed + 3) ** 1.5); // 3-10 cm across
    const ang = hash(i, d.seed + 4) * 3;
    g2.fillStyle = "rgba(25,25,10,.5)"; g2.beginPath(); g2.ellipse(x + r * 0.35, y + r * 0.45, r * 1.15, r * 0.9, ang, 0, Math.PI * 2); g2.fill();
    const v = 128 + Math.round(hash(i, d.seed + 5) * 40);
    g2.fillStyle = `rgb(${v},${v - 8},${v - 22})`; g2.beginPath(); g2.ellipse(x, y, r * 1.15, r * 0.9, ang, 0, Math.PI * 2); g2.fill();
    g2.fillStyle = "rgba(255,245,220,.22)"; g2.beginPath(); g2.ellipse(x - r * 0.3, y - r * 0.3, r * 0.5, r * 0.35, ang, 0, Math.PI * 2); g2.fill();
  }
}

/** A few large worn (earthier) and lush (deeper green) zones per bank, very soft: macro variation so the bare bank
 *  never reads as a flat field. */
function zones(g2: CanvasRenderingContext2D, w: number, h: number, river: [number, number]) {
  for (const team of [0, 1]) {
    const x0 = team === 0 ? 0 : river[1], x1 = team === 0 ? river[0] : w;
    for (let i = 0; i < 4; i++) {
      const s = team * 50 + i, x = x0 + (0.1 + 0.8 * hash(s, 71)) * (x1 - x0), y = (0.1 + 0.8 * hash(s, 72)) * h, r = MU * (3 + 2.5 * hash(s, 73));
      const worn = i % 2 === 0;
      const gr = g2.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, worn ? "rgba(120,95,50,.13)" : "rgba(15,45,5,.12)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g2.fillStyle = gr; g2.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  }
}

/** The whole dressing pass (terrain cache only): zones, then the flat things, small things last. */
export function drawDressing(g2: CanvasRenderingContext2D, m: { w: number; h: number; river: [number, number] }, items: Dress[], k: number) {
  zones(g2, m.w, m.h, m.river);
  for (const d of items) if (d.kind === "scuff") scuff(g2, d, k);
  for (const d of items) if (d.kind === "trample") trample(g2, d, k);
  for (const d of items) if (d.kind === "drag") drag(g2, d, k);
  for (const d of items) if (d.kind === "pebbles") pebbles(g2, d);
  for (const d of items) if (d.kind === "bone") bone(g2, d, k);
  for (const d of items) if (d.kind === "skull") skull(g2, d);
}

// ---------------------------------------------------------------- fog

const rgb = (c: [number, number, number]) => `rgb(${c[0]},${c[1]},${c[2]})`;

/** The enemy bank's fog for one viewer, two half-density layers: a multiply plane (white = clear, FOG_TINT = fogged)
 *  and an add plane (black = clear, FOG_ADD = fogged: lifts the darkened ground toward grey, the desaturation).
 *  Cached: the mud-line edge (rebuilt on size change) and the base with the Flares lit in (rebuilt when a Flare starts,
 *  ends or steps its fade: tech C41). Each frame: each base copied to its work canvas, one opaque reveal sprite per ally
 *  / hook tip drawn with "lighten" on the multiply plane and "darken" on the add plane (the clearest source wins: a
 *  true union, no seams, no extra-clear overlap), the planes composited over the ground, then each Flare's faint warm
 *  soft-light. No allocations on the steady path. */
export class BankFog {
  static readonly RES = 0.5;
  private edge: HTMLCanvasElement[] = [];
  private base: HTMLCanvasElement[] = []; private baseSig = NaN;
  private work: HTMLCanvasElement[] = [];
  private key = new Float64Array(10); private cur = new Float64Array(10); private keyed = false;
  private sprites = new Map<number, HTMLCanvasElement>(); // by plane, radius and density (numbers: no key strings per frame)
  private warm = new Map<number, HTMLCanvasElement>();
  private rect: [number, number, number, number] = [0, 0, 0, 0]; // world x0, y0, x1, y1 the layer covers
  /** The last draw()'s cost (ms), any instance: for the C41 check (tools/chonk-bank-review). */
  static lastMs = 0;

  /** A reveal sprite for radius R at k px/unit on plane p (0 multiply, 1 add): opaque, fogged at its corners, clear
   *  inside R - F/2. */
  private sprite(p: number, R: number, k: number): HTMLCanvasElement {
    const key = p * 1e9 + Math.round(R) * 1e5 + Math.round(k * 1000);
    let c = this.sprites.get(key);
    if (c) return c;
    const outer = R + FOG_FEATHER / 2, px = Math.ceil(2 * outer * k) + 2;
    c = document.createElement("canvas"); c.width = c.height = px;
    const t = c.getContext("2d")!;
    t.fillStyle = rgb(p ? FOG_ADD : FOG_TINT); t.fillRect(0, 0, px, px);
    const gr = t.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, outer * k);
    for (const [o, cl] of revealStops(R)) gr.addColorStop(Math.min(1, o), rgb(p ? addAt(cl) : fogAt(cl)));
    t.fillStyle = gr; t.fillRect(0, 0, px, px);
    this.sprites.set(key, c);
    return c;
  }

  /** A Flare's warm glow sprite (amber centre fading out at R). */
  private warmSprite(R: number, k: number): HTMLCanvasElement {
    const key = Math.round(R) * 1e5 + Math.round(k * 1000);
    let c = this.warm.get(key);
    if (c) return c;
    const px = Math.ceil(2 * R * k) + 2;
    c = document.createElement("canvas"); c.width = c.height = px;
    const t = c.getContext("2d")!;
    const gr = t.createRadialGradient(px / 2, px / 2, 0, px / 2, px / 2, R * k);
    gr.addColorStop(0, `rgba(${FLARE_WARM_RGB},1)`); gr.addColorStop(0.6, `rgba(${FLARE_WARM_RGB},.92)`); gr.addColorStop(1, `rgba(${FLARE_WARM_RGB},0)`);
    t.fillStyle = gr; t.fillRect(0, 0, px, px);
    this.warm.set(key, c);
    return c;
  }

  /** Draw the fog (world transform set on g2). `team` = the viewer's bank, `view` = the world rect on screen, `s` the
   *  world-to-CSS-px scale; `src`: the ally and hook-tip reveals (first nm) and the Flares (first nf). */
  draw(g2: CanvasRenderingContext2D, team: number, river: [number, number], w: number, h: number, view: [number, number, number, number],
    s: number, dpr: number, src: RevealSet) {
    const t0 = performance.now();
    const moving = src.moving, nm = src.nm, flares = src.flares, nf = src.nf;
    const k = s * dpr * BankFog.RES;
    const c = this.cur; // the edge's cache key: bank, map, density and the view (numbers: no allocation per frame)
    c[0] = team; c[1] = river[0]; c[2] = river[1]; c[3] = w; c[4] = h; c[5] = Math.round(k * 1000);
    for (let i = 0; i < 4; i++) c[6 + i] = Math.round(view[i]);
    let same = this.keyed;
    for (let i = 0; same && i < 10; i++) same = c[i] === this.key[i];
    if (!same || !this.edge.length) { this.key.set(c); this.keyed = true; this.buildEdge(team, river, w, view, k); this.baseSig = NaN; }
    const sig = flareSig(flares, nf);
    if (sig !== this.baseSig) { this.baseSig = sig; this.buildBase(flares, nf, k); }
    const r = this.rect;
    g2.save();
    for (let p = 0; p < 2; p++) {
      if (nm) { // (no moving source: the base as it is, no copy)
        const wg = this.work[p].getContext("2d")!;
        wg.globalCompositeOperation = "copy"; wg.drawImage(this.base[p], 0, 0);
        wg.globalCompositeOperation = p ? "darken" : "lighten";
        for (let i = 0; i < nm; i++) this.stamp(wg, p, moving[i], k, 1);
        wg.globalCompositeOperation = "source-over";
      }
      g2.globalCompositeOperation = p ? "lighter" : "multiply";
      g2.drawImage(nm ? this.work[p] : this.base[p], r[0], r[1], r[2] - r[0], r[3] - r[1]);
    }
    if (nf) { // a Flare's warm tint (temporary reveal), fading with it
      g2.globalCompositeOperation = "soft-light";
      for (let i = 0; i < nf; i++) {
        const f = flares[i], sp = this.warmSprite(f.r, k);
        g2.globalAlpha = FLARE_WARM * (f.w ?? 1);
        g2.drawImage(sp, f.x - f.r, f.y - f.r, 2 * f.r, 2 * f.r);
      }
    }
    g2.restore();
    BankFog.lastMs = performance.now() - t0;
  }

  private stamp(wg: CanvasRenderingContext2D, p: number, r: Reveal, k: number, a: number) {
    const sp = this.sprite(p, r.r, k), x0 = this.rect[0], y0 = this.rect[1];
    const sz = sp.width; // px; the sprite's centre on the source point (sub-pixel: smooth at 60 fps)
    wg.globalAlpha = a;
    wg.drawImage(sp, (r.x - x0) * k - sz / 2, (r.y - y0) * k - sz / 2);
    wg.globalAlpha = 1;
  }

  /** Both planes' fog with the feathered mud-line edge, over the enemy side of the view (scenery past the map too). */
  private buildEdge(team: number, river: [number, number], w: number, view: [number, number, number, number], k: number) {
    const [vx0, vy0, vx1, vy1] = view;
    const x0 = team === 0 ? river[1] - 0.6 * MU : Math.min(0, vx0), x1 = team === 0 ? Math.max(w, vx1) : river[0] + 0.6 * MU;
    this.rect = [x0, vy0, x1, vy1];
    const pw = Math.max(1, Math.ceil((x1 - x0) * k)), ph = Math.max(1, Math.ceil((vy1 - vy0) * k));
    const side = team === 0 ? 1 : 0;
    const fog = new Float32Array(pw * ph);
    for (let py = 0; py < ph; py++) {
      const y = vy0 + (py + 0.5) / k, e = mudEdge(river, side, y); // (chonkBankLogic baseFog, the edge once per row)
      for (let px = 0; px < pw; px++) { const x = x0 + (px + 0.5) / k; fog[py * pw + px] = edgeFog(side === 1 ? e - x : x - e); }
    }
    for (let p = 0; p < 2; p++) {
      const cv = this.edge[p] ?? document.createElement("canvas"); cv.width = pw; cv.height = ph;
      const t = cv.getContext("2d")!, im = t.createImageData(pw, ph);
      for (let i = 0; i < pw * ph; i++) {
        const f = fog[i], o = i * 4;
        for (let ch = 0; ch < 3; ch++) im.data[o + ch] = p ? FOG_ADD[ch] * f : 255 - (255 - FOG_TINT[ch]) * f;
        im.data[o + 3] = 255;
      }
      t.putImageData(im, 0, 0);
      this.edge[p] = cv;
      for (const arr of [this.base, this.work]) { const b = arr[p] ?? document.createElement("canvas"); b.width = pw; b.height = ph; arr[p] = b; }
    }
  }

  private buildBase(flares: readonly Reveal[], nf: number, k: number) {
    for (let p = 0; p < 2; p++) {
      const t = this.base[p].getContext("2d")!;
      t.globalCompositeOperation = "copy"; t.drawImage(this.edge[p], 0, 0);
      t.globalCompositeOperation = p ? "darken" : "lighten";
      for (let i = 0; i < nf; i++) this.stamp(t, p, flares[i], k, flares[i].a ?? 1);
      t.globalCompositeOperation = "source-over";
    }
  }
}
