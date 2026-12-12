// Chonk Sticks' look (owner: "all of the terrain is dev graphics. the grass should look good. the water should look
// good. the walls should look good. and the hook needs to be cool and scary looking ... a meat hook on a chain and when
// you hit someone with it, blood should erupt out of the target"). After the owner's Pudge Wars shots: sunlit grass,
// ragged mud banks, a deep violet-blue river, rocky outcrops. CC0 textures are the ice games' (public/art-textures/ice).
import { bloodBurst, chainLinks, stepDrops, type Drop } from "./chonkArtLogic";
import { hash } from "./castleGround";

const TEX = "/art-textures/ice/";
const imgs = new Map<string, HTMLImageElement>();
function img(name: string): HTMLImageElement | null {
  let im = imgs.get(name);
  if (!im) { im = new Image(); im.src = TEX + name; imgs.set(name, im); }
  return im.complete && im.naturalWidth ? im : null;
}

let grass: HTMLCanvasElement | null = null;
/** A 256 px grass tile: the CC0 grass, brightened toward the references' green, with tufts and little yellow flowers. */
function grassTile(): HTMLCanvasElement | null {
  if (grass) return grass;
  const base = img("grass_color.jpg");
  if (!base) return null;
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.drawImage(base, 0, 0, 256, 256);
  g.globalCompositeOperation = "overlay"; g.fillStyle = "rgba(70,160,40,.55)"; g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < 70; i++) { // tufts
    const x = hash(i, 1) * 256, y = hash(i, 2) * 256;
    g.strokeStyle = `rgba(${40 + hash(i, 3) * 40},${110 + hash(i, 4) * 60},30,.8)`; g.lineWidth = 1;
    for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + k * 2.5, y - 5 - hash(i, 5) * 3); g.stroke(); }
  }
  for (let i = 0; i < 14; i++) { // flowers
    const x = hash(i, 7) * 256, y = hash(i, 8) * 256;
    g.fillStyle = hash(i, 9) < 0.7 ? "#ffe066" : "#fff"; g.beginPath(); g.arc(x, y, 1.6, 0, Math.PI * 2); g.fill();
  }
  return (grass = c);
}

const dirts: (HTMLCanvasElement | null)[] = [null, null]; // [with stones, without]
/** Seamless value noise on a `period`-cell lattice, sampled at (x, y) in cells (wraps, so the tile repeats cleanly). */
function vnoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (a: number, b: number) => hash(((a % period) + period) % period + seed * 31, ((b % period) + period) % period + seed * 17);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx, bot = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return top + (bot - top) * sy;
}
/** A 256 px tile of trampled earth (owner: "the dirt looks really bad"): five octaves of seamless noise through a warm
 *  brown ramp (dark loam to dry, sun-bleached dust), fine grit, a few small stones with shadows. */
function dirtTile(stones = true): HTMLCanvasElement | null {
  const have = dirts[stones ? 0 : 1];
  if (have) return have;
  const S = 256, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!;
  const im = g.createImageData(S, S);
  const ramp = [[74, 52, 33], [104, 76, 48], [132, 101, 66], [158, 128, 90]];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let n = 0, amp = 0.55, tot = 0;
    for (let o = 0; o < 5; o++) { const p = 4 << o; n += vnoise((x / S) * p, (y / S) * p, p, o + 3) * amp; tot += amp; amp *= 0.5; }
    n = Math.min(0.999, Math.max(0, (n / tot - 0.5) * 1.6 + 0.5));
    const k = n * (ramp.length - 1), i = Math.floor(k), f = k - i, a = ramp[i], b = ramp[Math.min(ramp.length - 1, i + 1)];
    const grit = (hash(x * 3.1, y * 7.7) - 0.5) * 14;
    const o = (y * S + x) * 4;
    im.data[o] = a[0] + (b[0] - a[0]) * f + grit; im.data[o + 1] = a[1] + (b[1] - a[1]) * f + grit; im.data[o + 2] = a[2] + (b[2] - a[2]) * f + grit * 0.8; im.data[o + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  for (let i = 0; i < (stones ? 22 : 0); i++) { // small stones
    const x = hash(i, 21) * S, y = hash(i, 22) * S, r = 1.2 + hash(i, 23) * 2.6;
    g.fillStyle = "rgba(35,24,14,.5)"; g.beginPath(); g.ellipse(x + 1, y + 1.2, r * 1.2, r, 0, 0, Math.PI * 2); g.fill();
    const v = 150 + hash(i, 24) * 50;
    g.fillStyle = `rgb(${v},${v - 10},${v - 25})`; g.beginPath(); g.ellipse(x, y, r * 1.2, r, hash(i, 25) * 3, 0, Math.PI * 2); g.fill();
  }
  return (dirts[stones ? 0 : 1] = c);
}

/** Trampled earth as a fill. `stones` false: the bare ramp (Bling My Grunt step 6: its stones are clustered dressing,
 *  the tile's even pale specks read as snow). */
export function dirtFill(g2: CanvasRenderingContext2D, stones = true): CanvasPattern | string {
  const t = dirtTile(stones);
  return (t && g2.createPattern(t, "repeat")) || "#86603a";
}

/** True once the grass and earth textures have loaded (bake terrain after this). */
export const groundReady = () => !!grassTile() && !!dirtTile();


/** The grass as a fill (the pattern once its texture has loaded): Chonk Sticks' banks, Bling My Grunt's corridors. */
export function grassFill(g2: CanvasRenderingContext2D): CanvasPattern | string {
  const t = grassTile();
  return (t && g2.createPattern(t, "repeat")) || "#3d7a2a";
}

/** The two banks: textured grass, a touch darker toward the edges, each side its own shade. */
export function drawBanks(g2: CanvasRenderingContext2D, w: number, h: number, river: [number, number]) {
  const t = grassTile();
  const pat = t ? g2.createPattern(t, "repeat") : null;
  g2.fillStyle = pat ?? "#3d7a2a";
  g2.fillRect(0, 0, river[0], h);
  g2.fillRect(river[1], 0, w - river[1], h);
  g2.fillStyle = "rgba(0,30,0,.12)"; g2.fillRect(river[1], 0, w - river[1], h); // the far bank a shade darker
  const vg = g2.createLinearGradient(0, 0, 0, h);
  vg.addColorStop(0, "rgba(0,0,0,.18)"); vg.addColorStop(0.15, "rgba(0,0,0,0)"); vg.addColorStop(0.85, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,.18)");
  g2.fillStyle = vg; g2.fillRect(0, 0, w, h);
}

/** The river's ragged mud edge on `side` (0 left, 1 right) at height y: scales with the width (owner 2026-12-12: "the
 *  river should be wider"; art brief: ~0.2 x RIVER_W, no fixed cap). */
export function riverMud(rw: number) { return 0.2 * rw; }
function riverEdge(river: [number, number], side: number, k: number) {
  const [x0, x1] = river, mud = riverMud(x1 - x0), f = 900 / Math.max(300, x1 - x0); // bigger river, longer wiggles
  return side === 0 ? x0 + mud * (0.55 + 0.45 * Math.sin(k * 0.031 / f * 1.6) * Math.cos(k * 0.013 / f * 1.6))
    : x1 - mud * (0.55 + 0.45 * Math.cos(k * 0.027 / f * 1.6) * Math.sin(k * 0.017 / f * 1.6));
}
function waterPath(g2: CanvasRenderingContext2D, h: number, river: [number, number]) {
  g2.beginPath();
  g2.moveTo(riverEdge(river, 0, 0), 0);
  for (let y = 0; y <= h; y += 12) g2.lineTo(riverEdge(river, 0, y), y);
  for (let y = h; y >= 0; y -= 12) g2.lineTo(riverEdge(river, 1, y), y);
  g2.closePath();
}

/** The still part of the river (drawn once into the cached terrain): wet mud either side, then deep water, darkest
 *  down the middle (the channel), lighter and a little greener toward the mud, with a dark wet line at the edge. */
export function drawRiverBed(g2: CanvasRenderingContext2D, h: number, river: [number, number]) {
  const [x0, x1] = river, rw = x1 - x0;
  const dirt = img("packed_color.jpg");
  g2.fillStyle = "#6e4a26"; g2.fillRect(x0 - 10, 0, rw + 20, h); // wet brown mud, the packed texture for grain
  if (dirt) { g2.save(); g2.globalCompositeOperation = "multiply"; g2.fillStyle = g2.createPattern(dirt, "repeat")!; g2.fillRect(x0 - 10, 0, rw + 20, h); g2.restore(); }
  g2.save();
  waterPath(g2, h, river);
  g2.clip();
  const deep = g2.createLinearGradient(x0, 0, x1, 0);
  deep.addColorStop(0, "#3d4a72"); deep.addColorStop(0.16, "#373f78"); deep.addColorStop(0.5, "#1f2258");
  deep.addColorStop(0.84, "#373f78"); deep.addColorStop(1, "#3d4a72");
  g2.fillStyle = deep; g2.fillRect(x0, 0, rw, h);
  g2.restore();
  g2.save(); // the wet dark rim where water meets mud
  waterPath(g2, h, river);
  g2.strokeStyle = "rgba(30,18,8,.45)"; g2.lineWidth = Math.max(3, rw * 0.015); g2.stroke();
  g2.restore();
}

/** The moving part of the river, every frame over the cached bed: glints drifting downstream across the whole width
 *  (faster mid-channel, count scaled with the area; the slowest lane takes ~h/25 s to loop) and the foam line. */
export function drawRiverFlow(g2: CanvasRenderingContext2D, h: number, river: [number, number], now: number) {
  const [x0, x1] = river, rw = x1 - x0, mud = riverMud(rw);
  g2.save();
  waterPath(g2, h, river);
  g2.clip();
  const n = Math.round(26 * (rw * h) / (120 * 900)), span = rw - 1.2 * mud;
  g2.lineWidth = 1.5;
  for (let i = 0; i < n; i++) { // glints drifting downstream
    const u = hash(i, 2), x = x0 + 0.6 * mud + u * span;
    const lane = 1 - Math.abs(u - 0.5) * 2; // 0 at the mud, 1 mid-channel
    const sp = 25 + 40 * lane + 10 * hash(i, 5); // u/s
    const y = (((now / 1000) * sp + hash(i, 1) * h * 1.3) % (h + 60)) - 30;
    g2.strokeStyle = `rgba(190,200,255,${0.12 + hash(i, 3) * 0.18})`;
    g2.beginPath(); g2.moveTo(x, y); g2.quadraticCurveTo(x + 6, y + 9, x + 2, y + 20 + hash(i, 4) * 14); g2.stroke();
  }
  g2.restore();
  g2.strokeStyle = "rgba(230,235,255,.35)"; g2.lineWidth = 2; // foam where water meets mud, broken, moving a little
  g2.setLineDash([26, 9, 14, 7]);
  for (const side of [0, 1]) {
    g2.beginPath();
    for (let y = 0; y <= h; y += 12) { const x = riverEdge(river, side, y) + Math.sin(now / 400 + y * 0.05) * 1.5; if (y === 0) g2.moveTo(x, y); else g2.lineTo(x, y); }
    g2.stroke();
  }
  g2.setLineDash([]);
}

/** The river: bed and flow in one go (no cache). */
export function drawRiver(g2: CanvasRenderingContext2D, h: number, river: [number, number], now: number) {
  drawRiverBed(g2, h, river);
  drawRiverFlow(g2, h, river, now);
}

/** A rock's cast shadow offset, down-right like the stall's and the orcs' (sun top-left), scaled with the rock (art
 *  brief: not a fixed [7, 9]; a ~60 u rock casts about that). */
export function rockShadow(w: number, h: number): [number, number] {
  const k = 0.14 * Math.min(w, h);
  return [0.78 * k, k];
}

/** A rock wall: textured stone with a rounded top, lit from the top left, a dark base and a cast shadow offset by
 *  `shadow` (Chonk Sticks: down-right; Bling My Grunt passes the building bake sun's up-right). */
export function drawRock(g2: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, shadow: [number, number] = rockShadow(w, h)) {
  const rock = img("rock_color.jpg");
  const r = Math.min(12, w / 3, h / 3);
  g2.fillStyle = "rgba(0,0,0,.35)"; g2.beginPath(); g2.roundRect(x + shadow[0], y + shadow[1], w, h, r); g2.fill();
  g2.fillStyle = "#aaa294"; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.fill(); // weathered grey-brown stone
  if (rock) { g2.save(); g2.globalCompositeOperation = "overlay"; g2.fillStyle = g2.createPattern(rock, "repeat")!; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.fill(); g2.restore(); }
  const lit = g2.createLinearGradient(x, y, x + w * 0.4, y + h);
  lit.addColorStop(0, "rgba(255,255,255,.28)"); lit.addColorStop(0.5, "rgba(0,0,0,0)"); lit.addColorStop(1, "rgba(0,0,0,.4)");
  g2.fillStyle = lit; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.fill();
  g2.strokeStyle = "rgba(20,20,20,.6)"; g2.lineWidth = 2; g2.beginPath(); g2.roundRect(x, y, w, h, r); g2.stroke();
  g2.fillStyle = "rgba(60,110,40,.5)"; // moss on the top edge
  for (let k = 0; k < w / 10; k++) { g2.beginPath(); g2.arc(x + 6 + k * 10 + hash(k, x) * 4, y + 3, 2.5 + hash(k, y) * 2, 0, Math.PI * 2); g2.fill(); }
}

/** The chain from the thrower to the hook: iron links, alternating flat and edge-on. */
export function drawChain(g2: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  for (const l of chainLinks(x0, y0, x1, y1, 9)) {
    g2.save(); g2.translate(l.x, l.y); g2.rotate(l.a);
    g2.strokeStyle = "#1c1c1c"; g2.lineWidth = 3.5;
    if (l.edge) { g2.beginPath(); g2.moveTo(-6, 0); g2.lineTo(6, 0); g2.stroke(); g2.strokeStyle = "#8d8d8d"; g2.lineWidth = 1.5; g2.stroke(); }
    else { g2.beginPath(); g2.ellipse(0, 0, 6.5, 3.5, 0, 0, Math.PI * 2); g2.stroke(); g2.strokeStyle = "#9a9a9a"; g2.lineWidth = 1.5; g2.stroke(); }
    g2.restore();
  }
}

/** The blade of the hook as a closed outline (hook-local units, flying toward +x): a shank, then a curve that tapers to
 *  a needle point (owner: "they just look like a J. they arent sharp. they should be sharp, and stained with blood"). */
export function hookOutline(steps = 18): [number, number][] {
  const cx = 6, cy = 10, R = 10, sweep = Math.PI * 1.32;
  const outer: [number, number][] = [[-12, -3.4]], inner: [number, number][] = [[-12, 3.4]];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, th = -Math.PI / 2 + t * sweep, w = 3.4 * Math.pow(1 - t, 0.75); // full width, then to nothing
    outer.push([cx + Math.cos(th) * (R + w), cy + Math.sin(th) * (R + w)]);
    inner.push([cx + Math.cos(th) * (R - w), cy + Math.sin(th) * (R - w)]);
  }
  return [...outer, ...inner.reverse().slice(1)]; // the last outer point is the tip (width 0)
}

/** The meat hook: a heavy, needle-sharp barbed steel hook, its curve and point stained with blood, pointing the way it
 *  flies (`a`). */
export function drawMeatHook(g2: CanvasRenderingContext2D, x: number, y: number, a: number, size: number) {
  const s = size / 14;
  g2.save(); g2.translate(x, y); g2.rotate(a); g2.scale(s, s);
  g2.lineCap = "round"; g2.lineJoin = "miter";
  // eye where the chain attaches
  g2.strokeStyle = "#1b1b1b"; g2.lineWidth = 5; g2.beginPath(); g2.arc(-16, 0, 4.5, 0, Math.PI * 2); g2.stroke();
  g2.strokeStyle = "#8a8a8a"; g2.lineWidth = 2; g2.beginPath(); g2.arc(-16, 0, 4.5, -2.4, -0.6); g2.stroke();
  const pts = hookOutline();
  const blade = () => { g2.beginPath(); pts.forEach(([px, py], k) => (k ? g2.lineTo(px, py) : g2.moveTo(px, py))); g2.closePath(); };
  // polished steel along the shank, going to clotted red round the curve and on the point
  const steel = g2.createLinearGradient(-12, -6, 14, 18);
  steel.addColorStop(0, "#f1f3f5"); steel.addColorStop(0.3, "#9aa0a6"); steel.addColorStop(0.55, "#5a2420");
  steel.addColorStop(0.8, "#8c0d0d"); steel.addColorStop(1, "#4a0505");
  g2.fillStyle = steel; blade(); g2.fill();
  g2.strokeStyle = "#101010"; g2.lineWidth = 1.4; blade(); g2.stroke();
  // a bright cutting edge on the inside of the curve, up to the point
  g2.strokeStyle = "rgba(255,255,255,.75)"; g2.lineWidth = 0.9;
  g2.beginPath(); g2.arc(6, 10, 7.4, -Math.PI / 2 + 0.25, -Math.PI / 2 + Math.PI * 1.15); g2.stroke();
  // the barb: a second sharp spike just behind the point, raking backwards
  const tip = pts[Math.floor(pts.length / 2)];
  const th = -Math.PI / 2 + Math.PI * 1.05, bx = 6 + Math.cos(th) * 8, by = 10 + Math.sin(th) * 8;
  g2.fillStyle = "#7a0c0c"; g2.strokeStyle = "#101010"; g2.lineWidth = 1.2;
  g2.beginPath(); g2.moveTo(bx + 1.5, by - 1.5); g2.lineTo(bx - 6, by + 4.5); g2.lineTo(bx + 2.5, by + 1.5); g2.closePath(); g2.fill(); g2.stroke();
  // blood: wet drips running off the point and the curve
  g2.fillStyle = "rgba(150,8,8,.95)";
  for (const [dx, dy, r] of [[tip[0], tip[1] + 1.5, 1.6], [tip[0] + 0.6, tip[1] + 4.2, 1.1], [14.5, 13, 1.5], [12.8, 17.5, 1.2], [3, 20.5, 1.3]] as const) {
    g2.beginPath(); g2.arc(dx, dy, r, 0, Math.PI * 2); g2.fill();
  }
  g2.fillStyle = "rgba(255,255,255,.35)"; g2.beginPath(); g2.arc(14, 12.4, 0.5, 0, Math.PI * 2); g2.fill(); // a glint on the wet blood
  g2.restore();
}

/** Blood: eruptions that fly and land as splatter, which fades after a while. */
export class Blood {
  private bursts: { drops: Drop[]; t0: number }[] = [];
  private last = 0;
  erupt(x: number, y: number, dir: number, now: number, n = 28) { this.bursts.push({ drops: bloodBurst(x, y, dir, n), t0: now }); }
  draw(g2: CanvasRenderingContext2D, now: number) {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    this.bursts = this.bursts.filter((b) => now - b.t0 < 9000);
    for (const b of this.bursts) {
      stepDrops(b.drops, dt);
      const fade = Math.max(0, Math.min(1, (9000 - (now - b.t0)) / 3000));
      for (const d of b.drops) {
        g2.fillStyle = d.landed ? `rgba(110,8,8,${0.75 * fade})` : "rgba(185,12,12,.95)";
        g2.beginPath();
        if (d.landed) g2.ellipse(d.x, d.y, d.r * 1.3, d.r, Math.atan2(d.vy, d.vx), 0, Math.PI * 2);
        else g2.arc(d.x, d.y - d.h, d.r, 0, Math.PI * 2);
        g2.fill();
        if (!d.landed) { g2.fillStyle = "rgba(0,0,0,.25)"; g2.beginPath(); g2.arc(d.x, d.y, d.r * 0.8, 0, Math.PI * 2); g2.fill(); }
      }
    }
  }
}
