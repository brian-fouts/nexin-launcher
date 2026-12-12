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

/** Bare packed earth showing through the grass: the mud's earth tile (no stones), a ragged soft edge, a few grass
 *  tufts left standing in it. `k` = canvas px per unit (for the blur). */
function scuff(g2: CanvasRenderingContext2D, d: Dress, k: number) {
  const dirt = dirtFill(g2, false);
  if (typeof dirt !== "string") { const sc = (2.5 * MU) / 256; dirt.setTransform(new DOMMatrix([sc, 0, 0, sc, 0, 0])); }
  g2.save();
  g2.filter = `blur(${Math.max(1, 0.12 * MU * k)}px)`; // the soft ragged edge
  g2.globalAlpha = 0.5;
  blob(g2, d.x, d.y, d.size * 1.15, d.size * 0.85, d.a, d.seed, 14, 0.4); g2.fillStyle = dirt; g2.fill();
  g2.globalAlpha = 0.45;
  blob(g2, d.x + d.size * 0.1, d.y - d.size * 0.05, d.size * 0.75, d.size * 0.55, d.a + 0.5, d.seed + 9, 12, 0.5); g2.fill();
  g2.restore();
  g2.save(); // grass blades left standing in it
  g2.strokeStyle = "rgba(70,105,35,.55)"; g2.lineWidth = 0.6;
  for (let i = 0; i < Math.round(d.size / 6); i++) {
    const r = d.size * 0.9 * Math.sqrt(hash(i, d.seed + 11)), t = hash(i, d.seed + 12) * Math.PI * 2;
    const x = d.x + Math.cos(t) * r, y = d.y + Math.sin(t) * r * 0.75;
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
    seg(gw * 1.9, "rgba(120,96,52,.16)"); // the torn, yellowed turf either side
    seg(gw * 0.9, "rgba(62,44,24,.34)"); // wet earth in the groove
  }
  g2.restore();
}

const BONE = "rgb(196,178,132)", BONE_DARK = "rgb(150,130,90)";
/** Old, pale-ochre bones half sunk in the grass with a tiny contact shadow: a long bone (n 0), a rib (1), a jaw (2). */
function bone(g2: CanvasRenderingContext2D, d: Dress) {
  const L = d.size;
  g2.save();
  g2.translate(d.x, d.y); g2.rotate(d.a);
  g2.lineCap = "round";
  const shape = (dx: number, dy: number) => {
    g2.beginPath();
    if (d.n === 0) { g2.moveTo(-L / 2 + dx, dy); g2.lineTo(L / 2 + dx, dy); }
    else if (d.n === 1) g2.arc(dx, L * 0.45 + dy, L * 0.55, -Math.PI * 0.8, -Math.PI * 0.2);
    else { g2.moveTo(-L / 2 + dx, -L * 0.22 + dy); g2.quadraticCurveTo(L * 0.5 + dx, dy, -L / 2 + dx, L * 0.22 + dy); }
  };
  const w = d.n === 0 ? 0.11 * L + 1 : 0.07 * L + 0.9;
  g2.strokeStyle = "rgba(20,25,5,.45)"; g2.lineWidth = w * 1.4; shape(0.7, 0.9); g2.stroke(); // contact shadow
  g2.strokeStyle = BONE_DARK; g2.lineWidth = w; shape(0, 0); g2.stroke();
  g2.strokeStyle = BONE; g2.lineWidth = w * 0.6; shape(-0.25, -0.3); g2.stroke();
  if (d.n === 0) for (const e of [-1, 1]) { // the knobbed ends
    g2.fillStyle = BONE_DARK; g2.beginPath(); g2.arc((e * L) / 2, -w * 0.35, w * 0.55, 0, Math.PI * 2); g2.arc((e * L) / 2, w * 0.35, w * 0.55, 0, Math.PI * 2); g2.fill();
  }
  g2.strokeStyle = "rgba(60,100,30,.8)"; g2.lineWidth = 0.7; // grass over it: half sunk
  for (let i = 0; i < 4; i++) { const u = (hash(i, d.seed + 8) - 0.5) * L; g2.beginPath(); g2.moveTo(u, w); g2.lineTo(u + 1.2, -w * 1.2); g2.stroke(); }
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
  for (const d of items) if (d.kind === "bone") bone(g2, d);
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
    gr.addColorStop(0, `rgba(${FLARE_WARM_RGB},1)`); gr.addColorStop(0.7, `rgba(${FLARE_WARM_RGB},.7)`); gr.addColorStop(1, `rgba(${FLARE_WARM_RGB},0)`);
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
