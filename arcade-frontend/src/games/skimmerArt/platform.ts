// Skimmer Skirmish's platform (docs/art/skimmer-skirmish.md "Platform"): a grey steel deck floating in space. Pure
// parts only (no DOM): the deck's plate layout (mixed 2-4 tile plates in offset rows, never on the 32 px grid), the
// grain/grime textures, and every piece as a per-pixel sprite at PS px per world px: rails by neighbour mask (rail,
// bounce wall, pen rail), the window lips by 8-neighbour mask, conveyor channels and belts, teleporter pads and
// vortices, pen grating, flag stands and tokens, switch beacons. atlas.ts turns them into canvases and bakes the
// arena chunks once (C1, V6); only the belts, vortices, tokens and lights are drawn per frame.
import { type Img, type RGB, clamp, cover as pxCover, fbm, glow, hash, hex, img, mix, mixc, norm, put, shade, smooth, vnoise } from "./px";
import { TEAMS, NEUTRAL } from "./ships";

/** Sprite px per world px: chunks bake at <= 4 px per world px (the zoomed-in view at DPR 2 asks for ~6). */
export const PS = 4;
export const TILE = 32;
const cover = (sd: number, aa = 1) => pxCover(sd * PS, aa);

/** Deck steel (brief palette): plate values #5f6268..#74777d, seams, bolt highlights, rails. */
export const DECK = { lo: "#5f6268", hi: "#74777d", seam: "#26282c", bolt: "#b0b4ba", rail: "#4a4d53", railTop: "#9aa0a8" };
export const EMISSIVE = { neutral: "#bff3ff", conveyor: "#ffb43a" };
/** Teleporter pair hues (pair 1 violet, pair 2 teal, then rose and lime), by PORTAL letter index (p q r w). */
export const PORTAL_HUES = ["#b07bff", "#4fe0d0", "#ff7bc8", "#b6ff5a"];
/** Conveyor carry speed (world px/s, owner rule 25: 56, PHYS.carry; the test keeps them equal): the belt scrolls exactly
 *  this fast, so a riding ship sits still on it. */
export const CARRY = 56;
/** Belt pattern period (world px): one chevron per tile, grate bars every 4 px. */
export const BELT_PERIOD = TILE;
/** How far (world px) the belt pattern has moved at time t: a riding ship moves the same distance. */
export const beltOffset = (t: number) => (((t * CARRY) % BELT_PERIOD) + BELT_PERIOD) % BELT_PERIOD;

/** A sprite in world units: its image (PS px per world px) and the world offset of its top-left from the tile origin. */
export interface Sprite { im: Img; ox: number; oy: number }
/** Renders a sprite covering world rect (ox, oy, w, h) relative to the tile origin; f gets world-local coords. */
function sprite(ox: number, oy: number, w: number, h: number, f: (x: number, y: number, out: number[]) => void): Sprite {
  const o = img(Math.ceil(w * PS), Math.ceil(h * PS)), out = [0, 0, 0, 0];
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    out[0] = out[1] = out[2] = out[3] = 0;
    f(ox + (px + 0.5) / PS, oy + (py + 0.5) / PS, out);
    if (out[3] > 0) put(o, px, py, out[0], out[1], out[2], out[3]);
  }
  return { im: o, ox, oy };
}

// ------------------------------------------------------------------------------------------------ the deck plates
/** A deck plate (world px). `v` 0..1 is its value variation, `k` a per-plate hash for its details. */
export interface Plate { x: number; y: number; w: number; h: number; v: number; k: number }
/** Row heights and plate widths: 2-4 tiles (64-128 px) in steps of 6 px, so seams drift off the 32 px grid. */
const rowH = (i: number) => 64 + Math.floor(hash(i, 0, 901) * 11) * 6;
const plateW = (row: number, j: number) => 64 + Math.floor(hash(row, j, 902) * 11) * 6;
/** Every plate touching world rect [x0, x1) x [y0, y1). Rows start at y = -128 (the chunk margin); each row starts
 *  at its own offset so no seam lines up across rows. Deterministic: the same plates for every chunk. */
export function platesIn(x0: number, y0: number, x1: number, y1: number): Plate[] {
  const out: Plate[] = [];
  let y = -128, row = 0;
  while (y < y1) {
    const h = rowH(row);
    if (y + h > y0) {
      let x = -128 - Math.floor(hash(row, 1, 903) * 90), j = 0;
      while (x < x1) {
        const w = plateW(row, j);
        if (x + w > x0) out.push({ x, y, w, h, v: hash(row, j, 904), k: hash(row, j, 905) });
        x += w; j++;
      }
    }
    y += h; row++;
  }
  return out;
}

/** Brushed grain (seamless, 128 world px a side at PS): fine directional streaks, near-neutral, drawn with low alpha. */
export function grainTexture(): Img {
  const W = 128 * PS, o = img(W, W), P = 128;
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
    const x = px / PS, y = py / PS;
    const streak = vnoise(x * 0.18, y * 3.2, 1, 0) * 0.6 + vnoise(x * 0.05, y * 1.1, 2, 0) * 0.4;
    // periodic: blend with the wrapped copy (a 128-px period on both axes)
    const s2 = vnoise((x - P) * 0.18, y * 3.2, 1, 0) * 0.6 + vnoise((x - P) * 0.05, y * 1.1, 2, 0) * 0.4;
    const s3 = vnoise(x * 0.18, (y - P) * 3.2, 1, 0) * 0.6 + vnoise(x * 0.05, (y - P) * 1.1, 2, 0) * 0.4;
    const s4 = vnoise((x - P) * 0.18, (y - P) * 3.2, 1, 0) * 0.6 + vnoise((x - P) * 0.05, (y - P) * 1.1, 2, 0) * 0.4;
    const wx = x / P, wy = y / P;
    const s = mix(mix(streak, s2, wx), mix(s3, s4, wx), wy);
    const speck = hash(px, py, 7) > 0.996 ? 1 : 0;
    const v = s > 0.5 ? 1 : 0;
    const a = Math.abs(s - 0.5) * 0.5 + speck * 0.25;
    const i = (py * W + px) * 4;
    o.d[i] = v; o.d[i + 1] = v; o.d[i + 2] = v; o.d[i + 3] = a;
  }
  return o;
}
/** Grime and scuffs (seamless, 384 world px a side at PS / 2): soft dark patches, light rub marks. */
export function grimeTexture(): Img {
  const P = 384, R = PS / 2, W = P * R, o = img(W, W);
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
    const x = px / R, y = py / R;
    const n = fbm(x / 48, y / 48, 5, 31, P / 48);
    const rub = fbm(x / 12, y / 90, 3, 37, 0);
    const dark = smooth(0.5, 0.78, n), light = smooth(0.62, 0.8, rub) * (1 - dark) * 0.6;
    const i = (py * W + px) * 4;
    if (dark > light) { o.d[i] = 0.08; o.d[i + 1] = 0.07; o.d[i + 2] = 0.06; o.d[i + 3] = dark * 0.32; }
    else { o.d[i] = 0.85; o.d[i + 1] = 0.86; o.d[i + 2] = 0.88; o.d[i + 3] = light * 0.08; }
  }
  return o;
}

/** Small deck details stamped on plates (world-sized sprites): bolt, hatch, vent grille, stencil chevrons, stencil
 *  bars, a scuff. */
export function deckDetails(): Record<string, Sprite> {
  const n = [0, 0, 1], c = [0, 0, 0], steel = hex("#6c7076"), dark = hex(DECK.seam), boltc = hex(DECK.bolt);
  const boltS = sprite(-2, -2, 4, 4, (x, y, o) => {
    const d = Math.hypot(x, y);
    const ao = smooth(1.0, 1.9, d);
    if (d < 1.1) { n[0] = x / 1.1 * 0.8; n[1] = y / 1.1 * 0.8; n[2] = 1; norm(n); shade(n, boltc, 1, 0.6, 30, 0.4, c); o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = cover(d - 1.1); }
    else { o[0] = 0; o[1] = 0; o[2] = 0; o[3] = (1 - ao) * 0.45; }
  });
  const hatch = sprite(-10, -8, 20, 16, (x, y, o) => {
    const b = Math.max(Math.abs(x) - 8.5, Math.abs(y) - 6.5);
    if (b > 1.2) return;
    const edge = cover(Math.abs(b) - 0.35), inner = cover(b);
    n[0] = 0; n[1] = 0; n[2] = 1;
    const hd = Math.hypot(Math.abs(x) - 7, Math.abs(y) - 5);
    if (hd < 0.8) { n[0] = (Math.abs(x) - 7) * Math.sign(x); n[1] = (Math.abs(y) - 5) * Math.sign(y); n[2] = 1; norm(n); }
    shade(n, hd < 0.8 ? boltc : mixc(steel, [0.5, 0.52, 0.56], 0.3 + 0.2 * vnoise(x * 0.4, y * 3, 4)), 1, 0.3, 20, 0, c);
    const handle = Math.abs(y) < 0.6 && Math.abs(x) < 3.5;
    if (handle) { c[0] *= 0.6; c[1] *= 0.6; c[2] *= 0.6; }
    o[0] = mix(c[0], dark[0], edge); o[1] = mix(c[1], dark[1], edge); o[2] = mix(c[2], dark[2], edge); o[3] = Math.max(edge, inner * 0.92);
  });
  const vent = sprite(-12, -5, 24, 10, (x, y, o) => {
    const b = Math.max(Math.abs(x) - 10.5, Math.abs(y) - 3.5);
    if (b > 0.8) return;
    const ph = ((x + 10.5) % 2 + 2) % 2, slat = smooth(0.2, 0.6, ph) * (1 - smooth(1.1, 1.6, ph));
    const col = mixc(hex("#141618"), hex("#5a5f66"), slat * 0.85);
    const edge = cover(Math.abs(b) - 0.35);
    o[0] = mix(col[0], 0.1, edge); o[1] = mix(col[1], 0.1, edge); o[2] = mix(col[2], 0.11, edge); o[3] = Math.max(cover(b), edge);
  });
  const stencil = sprite(-12, -6, 24, 12, (x, y, o) => { // faded paint chevrons
    const ch = Math.abs(((x + 12) % 8) - 4 - Math.abs(y) * 0.6) < 1.3 && Math.abs(y) < 4.5;
    if (!ch) return;
    const wear = smooth(0.35, 0.6, fbm(x * 0.5, y * 0.5, 3, 77));
    o[0] = 0.86; o[1] = 0.76; o[2] = 0.32; o[3] = 0.32 * wear;
  });
  const bars = sprite(-10, -4, 20, 8, (x, y, o) => { // faded white stencil bars
    const on = Math.abs(y) < 2.5 && ((x + 10) % 5) < 3;
    if (!on) return;
    const wear = smooth(0.35, 0.6, fbm(x * 0.6, y * 0.6, 3, 79));
    o[0] = 0.92; o[1] = 0.93; o[2] = 0.94; o[3] = 0.22 * wear;
  });
  const scuff = sprite(-16, -6, 32, 12, (x, y, o) => {
    const k = Math.exp(-((y - x * 0.12) ** 2) / 6) * smooth(16, 6, Math.abs(x)) * smooth(0.4, 0.7, vnoise(x * 0.8, y * 6, 81));
    o[0] = 0.85; o[1] = 0.86; o[2] = 0.88; o[3] = k * 0.12;
  });
  return { bolt: boltS, hatch, vent, stencil, bars, scuff };
}

// ------------------------------------------------------------------------------------------------ rails
/** Wall kinds: a plain rail, a bounce wall (chrome, cyan-white edge strips), a pen rail (team stripe on top). */
export type RailKind = "rail" | "bounce" | "gate" | "pen0" | "pen1" | "pen2" | "pen3";
/** Neighbour mask bits: N 1, E 2, S 4, W 8. */
export const N = 1, E = 2, S_ = 4, W = 8;
const HALF = 3.5; // owner rule 37: the rail is the 6 px wall bar (WALL_W) plus its 0.5 px antialiased edge, centred
const C = TILE / 2;

/** Diagonal bits of the wall mask: set when that diagonal is wall AND both its sides are (a thick wall). The fill
 *  joins the rails into one solid plate, so thick walls never show square holes between tile centres. */
export const NE = 16, SE = 32, SW = 64, NW = 128;
/** Signed distance (world px) to the rail body for this mask: one continuous shape (boxes run 10 px past the tile,
 *  so neighbouring sprites agree pixel for pixel and no per-tile end bevel shows), diagonal fills for thick walls, a
 *  rounded cap at a rail end and a hex post when alone. Returns [sd, housing 0/2]. */
function railSd(x: number, y: number, mask: number, o: number[]): number[] {
  const n = (mask & N) !== 0, e = (mask & E) !== 0, s = (mask & S_) !== 0, w = (mask & W) !== 0;
  const cnt = +n + +e + +s + +w;
  let d = 1e9;
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    const dx = Math.max(x0 - x, x - x1), dy = Math.max(y0 - y, y - y1);
    return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
  };
  // F: connected runs continue far past the tile, so the distance inside a run or a thick wall is measured to its real
  // outline only (a near fake end made concentric squares inside thick walls)
  const F = 1000, lo = C - HALF, hi = C + HALF;
  if (e) d = Math.min(d, box(C, lo, TILE + F, hi));
  if (w) d = Math.min(d, box(-F, lo, C, hi));
  if (n) d = Math.min(d, box(lo, -F, hi, C));
  if (s) d = Math.min(d, box(lo, C, hi, TILE + F));
  if (cnt >= 2) d = Math.min(d, box(lo, lo, hi, hi)); // square corners and junctions
  if (mask & NE) d = Math.min(d, box(lo, -F, TILE + F, hi));
  if (mask & SE) d = Math.min(d, box(lo, lo, TILE + F, TILE + F));
  if (mask & SW) d = Math.min(d, box(-F, lo, hi, TILE + F));
  if (mask & NW) d = Math.min(d, box(-F, -F, hi, hi));
  let housing = 0;
  if (cnt === 0) { // a lone post: a hex housing
    const hx = Math.abs(x - C), hy = Math.abs(y - C);
    d = Math.max(hx * 0.866 + hy * 0.5, hy) - 4.2; housing = 2;
  } else if (cnt === 1) d = Math.min(d, Math.hypot(x - C, y - C) - HALF); // a rounded end cap
  o[0] = d; o[1] = housing;
  return o;
}
const RS = [0, 0];
/** Rail height profile from the inside distance e (px from the body edge): steep dark side, bright bevel, top. */
const railH = (e: number) => (e <= 0 ? 0 : e < 1.1 ? e * 1.6 : 1.76 + Math.min(e - 1.1, 1.0) * 0.4);

/** The rail body for a mask, kind and variant: lit, with rivets every 16 px, bright bevel top, rim light. */
export function railBody(mask: number, kind: RailKind, v = 0): Sprite {
  const n = [0, 0, 1], c = [0, 0, 0], t = [0, 0, 0, 0];
  const bounce = kind === "bounce", gate = kind === "gate", pen = kind.startsWith("pen") ? TEAMS[+kind.slice(3)] : null;
  // a one-way wall: a red rail (the owner's "1-way-wall" reference: red-edged chevron rails)
  const side = hex(bounce ? "#8d959e" : gate ? "#7a2620" : DECK.rail), top = hex(bounce ? "#c4cbd3" : gate ? "#b23a2c" : "#6f747b");
  const bev = hex(bounce ? "#e6edf3" : gate ? "#ec7a5e" : DECK.railTop);
  const em = hex(EMISSIVE.neutral), stripe = pen ? hex(pen.body) : null;
  const horizontal = (mask & (E | W)) !== 0 && (mask & (N | S_)) === 0;
  return sprite(-3, -3, TILE + 6, TILE + 6, (x, y, o) => {
    railSd(x, y, mask, RS);
    const sd = RS[0], housing = RS[1];
    if (sd > 4) return;
    let a = cover(sd);
    // bounce wall: the emissive halo spills onto the footing
    if (bounce && sd > -0.5) {
      glow(Math.max(0, sd), 0.6, 1.8, em, t, 0.8);
      if (a <= 0) { o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; o[3] = t[3]; return; }
    }
    if (a <= 0) return;
    const e = -sd, h0 = railH(e), eps = 0.35;
    railSd(x + eps, y, mask, RS); const hx = railH(-RS[0]), gx = RS[0] - sd;
    railSd(x, y + eps, mask, RS); const hy = railH(-RS[0]), gy = RS[0] - sd;
    n[0] = -(hx - h0) / eps; n[1] = -(hy - h0) / eps; n[2] = 1; norm(n);
    // along the nearest edge (from the distance gradient): brushing, rivets and stripes follow the wall's outline
    const vert = Math.abs(gx) > Math.abs(gy) + 1e-4 || (Math.abs(gx) < 1e-4 && Math.abs(gy) < 1e-4 && !horizontal);
    const along = vert ? y : x;
    const across = e - HALF; // 0 on a thin rail's centre line; HALF in from a thick wall's edge
    void W;
    let alb = e < 1.1 ? side : e < 1.8 ? bev : top;
    // noise along the wall repeats every tile (period 4 cells at 1/8 px): neighbouring tiles meet without a seam
    // (the lengthwise grain fades out past a thin rail's width: on a thick wall's plate it would draw concentric squares)
    const brush = ((vnoise(x * 0.125, y * 0.125, 50, 4) - 0.5) * 0.5 + (vnoise(across * 2.2, 7, 51) - 0.5) * (1 - smooth(6, 8.5, e))) * 0.07;
    alb = [alb[0] + brush, alb[1] + brush, alb[2] + brush * 1.1];
    const wear = smooth(0.62, 0.72, fbm(along * 0.25, 1.3 + across * 0.12, 3, 55, 8)) * (e > 2 ? 1 : 0); void v;
    alb = mixc(alb, hex("#b4bac2"), wear * 0.35);
    let spec = bounce ? 0.9 : 0.4, gloss = bounce ? 60 : 24, ao = 1;
    // rivets (plain) / emitter studs (bounce) every 16 px on the top face, off the housings
    if (housing === 0 && e > 2.6) {
      const ph = ((along % 16) + 16) % 16 - 8, rd = Math.hypot(ph, across);
      if (rd < 0.8) { const a1 = ph / 0.8 * 0.8, a2 = across / 0.8 * 0.8; n[0] = vert ? a2 : a1; n[1] = vert ? a1 : a2; n[2] = 1; norm(n); alb = bounce ? [0.2, 0.25, 0.28] : hex(DECK.bolt); }
      else if (rd < 1.2) ao = 0.6;
    }
    // a lone post: a hex housing with its big hex bolt
    if (housing === 2) {
      const hx = Math.abs(x - C), hy = Math.abs(y - C), hd = Math.max(hx * 0.866 + hy * 0.5, hy);
      if (hd < 1.8) { // the hex bolt head: 6 facets
        const ang = Math.atan2(y - C, x - C), f = Math.round(ang / (Math.PI / 3)) * (Math.PI / 3);
        const fl = hd > 1.2 ? 0.7 : 0;
        n[0] = Math.cos(f) * fl; n[1] = Math.sin(f) * fl; n[2] = 1; norm(n); alb = hex(DECK.bolt);
      } else if (hd < 2.4) ao = 0.55;
    }
    shade(n, alb, ao, spec, gloss, 0.5, c);
    // bounce: emissive edge strips on both faces; pen rails: a team stripe on top
    if (bounce && e > 0.3 && e < 1.7 && housing === 0) { const k = 1 - Math.abs(e - 1.0) / 0.7; c[0] = mix(c[0], em[0] * 1.1, k); c[1] = mix(c[1], em[1] * 1.1, k); c[2] = mix(c[2], em[2] * 1.1, k); }
    if (stripe && housing === 0 && e > 1.8) {
      glow(Math.abs(across), 0.6, 1.6, stripe, t, 0.95);
      c[0] = mix(c[0], t[0], t[3]); c[1] = mix(c[1], t[1], t[3]); c[2] = mix(c[2], t[2], t[3]);
    }
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = a;
  });
}
/** The rail's soft shadow, 5 px down-right (baked; never on space: the window lips are drawn after it). */
export function railShadow(mask: number): Sprite {
  return sprite(0, 0, TILE + 9, TILE + 9, (x, y, o) => {
    // only into a neighbour that is not wall (a wall neighbour draws its own shadow: drawing both doubled it)
    if ((x >= TILE && mask & E) || (y >= TILE && mask & S_)) return;
    railSd(x - 5, y - 5, mask, RS);
    o[3] = 0.42 * (1 - smooth(-2.5, 3, RS[0]));
  });
}
/** The dark footing plate under a wall tile, out to the tile edge; open toward connected neighbours. */
export function railFooting(mask: number, v = 0): Sprite {
  const n = [0, 0, 1], c = [0, 0, 0], base = hex("#3d4046");
  const fs = [0, 0];
  return sprite(0, 0, TILE, TILE, (x, y, o) => {
    // owner rule 37: only a 3 px skirt round the thin rail, not a tile-sized plate (that read as a thick wall)
    railSd(x, y, mask, fs);
    const skirt = cover(fs[0] - 3);
    if (skirt <= 0) return;
    const dn = mask & N ? 99 : y, ds = mask & S_ ? 99 : TILE - y, dw = mask & W ? 99 : x, de = mask & E ? 99 : TILE - x;
    const d = Math.min(dn, ds, dw, de);
    n[0] = 0; n[1] = 0; n[2] = 1;
    if (d < 1.2) { // a small bevel on the open edges
      if (d === dn) n[1] = -0.7; else if (d === ds) n[1] = 0.7; else if (d === dw) n[0] = -0.7; else n[0] = 0.7;
      norm(n);
    }
    const g = (vnoise(x * 0.3 + v * 9, y * 0.3, 60 + v) - 0.5) * 0.06;
    shade(n, [base[0] + g, base[1] + g, base[2] + g], 1 - 0.25 * smooth(0, 2.5, -(Math.abs(x - C) - HALF - 3)) , 0.25, 16, 0.25, c);
    // two bolts in the footing either side of the rail (on open sides only)
    const bd = Math.min(Math.hypot(x - 4, y - 4), Math.hypot(x - TILE + 4, y - TILE + 4), Math.hypot(x - 4, y - TILE + 4), Math.hypot(x - TILE + 4, y - 4));
    if (bd < 1.0 && d < 6) { c[0] = 0.62; c[1] = 0.64; c[2] = 0.67; }
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = skirt;
  });
}

// ------------------------------------------------------------------------------------------------ windows (lips)
/** 8-neighbour config of a deck tile: for each of N NE E SE S SW W NW, 0 deck, 1 window (low wall), 2 space. */
export const NB8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;
export const lipKey = (cfg: number[]) => cfg.join("");
/** The bevelled steel lip round a hole, the dark under-edge inside it, bolts, and (space only) a faint halo. */
export function lipSprite(cfg: number[]): Sprite {
  const n = [0, 0, 1], c = [0, 0, 0], steel = hex("#80858d"), under = hex("#121418");
  const holes = NB8.map(([dx, dy], i) => ({ x0: dx * TILE, y0: dy * TILE, k: cfg[i] })).filter((h) => h.k > 0);
  const dist = (x: number, y: number) => { // distance to the nearest hole cell (<= 0 inside one) and its kind
    let best = 1e9, kind = 0;
    for (const h of holes) {
      const dx = Math.max(h.x0 - x, x - (h.x0 + TILE)), dy = Math.max(h.y0 - y, y - (h.y0 + TILE));
      const d = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
      if (d < best) { best = d; kind = h.k; }
    }
    return [best, kind];
  };
  // deck neighbours; a diagonal beside an edge hole doesn't count (bakeArena clears such diagonal holes to 0, so it may
  // really be space: counting it left unshaded wedges at tile joins along the platform edge)
  const decks = [{ x0: 0, y0: 0 }, ...NB8.map(([dx, dy], i) => ({ x0: dx * TILE, y0: dy * TILE, k: cfg[i], i }))
    .filter((h) => h.k === 0 && !(h.i & 1 && (cfg[h.i - 1] || cfg[(h.i + 1) % 8])))];
  const M = 10;
  return sprite(-M, -M, TILE + 2 * M, TILE + 2 * M, (x, y, o) => {
    const [d, kind] = dist(x, y);
    const heavy = kind === 2, lipW = heavy ? 4.5 : 3, ue = heavy ? 3 : 2;
    const inTile = x >= 0 && x < TILE && y >= 0 && y < TILE;
    if (d > 0) { // on the deck side: the lip
      if (!inTile || d > lipW + 3) return;
      if (d > lipW) { o[0] = 0; o[1] = 0; o[2] = 0; o[3] = 0.22 * (1 - smooth(lipW, lipW + 3, d)); return; } // AO behind the lip
      const e = 0.35;
      const gx = (dist(x + e, y)[0] - dist(x - e, y)[0]) / (2 * e), gy = (dist(x, y + e)[0] - dist(x, y - e)[0]) / (2 * e);
      const roll = d < 1.4 ? 1.4 : d > lipW - 1 ? -0.5 : 0.15; // rolled outer edge, a small step back to the deck
      n[0] = -gx * roll; n[1] = -gy * roll; n[2] = 1; norm(n);
      const g = (vnoise(x * 0.5, y * 0.5, 70) - 0.5) * 0.06;
      let alb: RGB = [steel[0] + g, steel[1] + g, steel[2] + g];
      // bolts along the lip, 16 px apart, at mid-lip
      const along = Math.abs(gx) > Math.abs(gy) ? y : x, ph = ((along % 16) + 16) % 16 - 8;
      const bd = Math.hypot(ph, d - lipW / 2 - 0.2);
      let ao = 1;
      if (bd < 0.9) { n[0] = ph / 0.9 * 0.7; n[1] = 0; n[2] = 1; norm(n); alb = hex(DECK.bolt); } else if (bd < 1.5) ao = 0.6;
      const wear = smooth(0.6, 0.7, fbm(x * 0.4, y * 0.4, 2, 71)) * (d < 1.6 ? 1 : 0);
      alb = mixc(alb, hex("#c3c8cf"), wear * 0.5);
      shade(n, alb, ao, 0.5, 26, 0.55, c);
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 1;
      return;
    }
    // inside the hole: the platform's dark under-edge, then (space edge) a faint halo. Measured from the deck (this
    // tile and its deck neighbours), not from each hole cell, so no seams show between hole cells inside a window.
    let di = 1e9, own = 1e9;
    for (let j = 0; j < decks.length; j++) {
      const dc = decks[j], dx = Math.max(dc.x0 - x, x - (dc.x0 + TILE)), dy = Math.max(dc.y0 - y, y - (dc.y0 + TILE));
      const dd = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy, 0);
      if (j === 0) own = dd;
      di = Math.min(di, dd);
    }
    // each hole pixel belongs to its nearest deck tile: neighbouring lip sprites overlap (margin M), and shading the
    // overlap twice drew dark bars at window edge midpoints and stair-step teeth along the platform edge
    if (own > di + 1e-6) return;
    if (di < ue) { const k = di / ue; o[0] = under[0] * (1 - k * 0.5); o[1] = under[1] * (1 - k * 0.5); o[2] = under[2] * (1 - k * 0.4); o[3] = 1; return; }
    if (heavy && di < ue + 6) { o[0] = 0; o[1] = 0; o[2] = 0.01; o[3] = 0.55 * (1 - smooth(ue, ue + 6, di)); return; }
    if (!heavy && di < ue + 3) { o[0] = 0; o[1] = 0; o[2] = 0; o[3] = 0.4 * (1 - smooth(ue, ue + 3, di)); }
  });
}

// ------------------------------------------------------------------------------------------------ conveyors
/** The static channel of a conveyor tile (carry +x; atlas turns it): recessed, hazard-striped sides, end walls where
 *  the run starts/ends (prev/next = the same conveyor continues behind/ahead). */
export function conveyorChannel(prev: boolean, next: boolean): Sprite {
  const n = [0, 0, 1], c = [0, 0, 0];
  return sprite(0, 0, TILE, TILE, (x, y, o) => {
    const across = Math.abs(y - C), inner = 11.5;
    const endD = Math.min(prev ? 99 : x, next ? 99 : TILE - x);
    if (across > inner + 3.5 || endD < 2.5) { // the lip: steel, rolled toward the channel
      const dd = Math.min(Math.abs(across - inner - 3.5), endD);
      n[0] = endD < 2.5 ? (x < C ? 0.5 : -0.5) : 0; n[1] = endD < 2.5 ? 0 : (y < C ? 0.5 : -0.5); n[2] = 1; norm(n);
      shade(n, hex("#6e737a"), 1, 0.4, 24, 0.4, c); void dd;
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = across > inner + 3.5 && across > C - 0.2 ? 1 : 1;
      return;
    }
    if (across > inner) { // hazard stripes (amber / near black), worn
      const st = (((x + y * (y < C ? 1 : -1)) % 6) + 6) % 6 < 3;
      const wear = smooth(0.55, 0.7, fbm(x * 0.5, y * 0.5, 3, 91));
      const col = st ? mixc(hex("#d79a1c"), hex("#7a6a4a"), wear * 0.6) : hex("#1d1c1a");
      n[0] = 0; n[1] = y < C ? 0.25 : -0.25; n[2] = 1; norm(n);
      shade(n, col, 0.9, 0.2, 16, 0.2, c);
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 1;
      return;
    }
    // the channel floor (under the moving grate): very dark, with an amber under-glow
    const glowK = 0.18 * (1 - across / inner);
    o[0] = 0.06 + glowK; o[1] = 0.055 + glowK * 0.6; o[2] = 0.05; o[3] = 1;
  });
}
/** The moving belt (carry +x), 2 periods long, the channel's inner width: grate bars every 4 px, amber chevrons
 *  every tile. Drawn per frame with a source offset of beltOffset(t). */
export const BELT = { len: BELT_PERIOD * 2, w: 23 };
export function conveyorBelt(): Img {
  const o = img(BELT.len * PS, BELT.w * PS), n = [0, 0, 1], c = [0, 0, 0], amber = hex(EMISSIVE.conveyor), t = [0, 0, 0, 0];
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = (px + 0.5) / PS, y = (py + 0.5) / PS - BELT.w / 2;
    const ph = x % 4, bar = ph > 0.6 && ph < 2.8;
    const rail = Math.abs(Math.abs(y) - 9.6) < 0.9;
    let col: RGB, a = 1;
    if (bar || rail) {
      const pr = bar ? (ph - 1.7) / 1.1 : 0;
      n[0] = bar ? pr * 0.8 : 0; n[1] = rail ? (Math.abs(y) - 9.6) * 0.8 * Math.sign(y) : 0; n[2] = 1; norm(n);
      shade(n, hex("#3c4047"), 1, 0.45, 26, 0.3, c);
      col = [c[0], c[1], c[2]];
    } else { col = [0, 0, 0]; a = 0; } // the gaps show the channel's glow
    // chevrons: amber, pointing +x, one per tile period
    const cx = ((x % BELT_PERIOD) + BELT_PERIOD) % BELT_PERIOD - 16;
    const chev = Math.abs(cx + Math.abs(y) * 0.75 - 2) - 2.2;
    if (Math.abs(y) < 8 && chev < 1.5) {
      glow(Math.max(0, chev), 0.8, 1.5, amber, t, 1);
      const k = t[3];
      col = mixc(col, [t[0], t[1], t[2]], k); a = Math.max(a, k);
    }
    if (a > 0) put(o, px, py, col[0], col[1], col[2], a);
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ teleporters
/** A teleporter pad: a round recessed bowl with 4 emitter arms (the 4-fold motif) in the pair's hue, a bolted rim. */
export function teleporterPad(hue: string): Sprite {
  const n = [0, 0, 1], c = [0, 0, 0], col = hex(hue), t = [0, 0, 0, 0];
  return sprite(0, 0, TILE, TILE, (x, y, o) => {
    const dx = x - C, dy = y - C, r = Math.hypot(dx, dy);
    if (r > 15.5) return;
    const a = cover(r - 15);
    let alb: RGB, ao = 1, spec = 0.4;
    if (r > 12.5) { // the rim
      const k = (r - 13.75) / 1.25; n[0] = dx / r * k; n[1] = dy / r * k; n[2] = 1; norm(n);
      alb = hex("#767b83");
      const ang = Math.atan2(dy, dx), bd = Math.hypot(r - 13.8, ((ang * 13.8 % 4.5) + 4.5) % 4.5 - 2.25);
      if (bd < 0.8) alb = hex(DECK.bolt);
    } else { // the bowl: dark, dished
      n[0] = -dx / 30; n[1] = -dy / 30; n[2] = 1; norm(n);
      alb = hex("#202328"); ao = 0.55 + 0.45 * smooth(12.5, 6, r);
      const rings = Math.abs(((r % 2.4) + 2.4) % 2.4 - 1.2) < 0.25 && r > 5;
      if (rings) alb = hex("#2d3138");
      // 4 emitter arms on the diagonals, from r 7 to 12
      const ax = Math.abs(dx), ay = Math.abs(dy), across = Math.abs(ax - ay) * Math.SQRT1_2, along = (ax + ay) * Math.SQRT1_2;
      if (along > 6.5 && along < 12.6 && across < 2.2) {
        const e = 2.2 - across; n[0] = 0; n[1] = 0; n[2] = 1;
        alb = hex("#5c6169"); ao = 1; spec = 0.6;
        if (e > 0 && e < 0.6) ao = 0.7;
      }
    }
    shade(n, alb, ao, spec, 30, 0.45, c);
    // the arms' emitter tips glow in the pair's hue
    const ax = Math.abs(dx), ay = Math.abs(dy), along = (ax + ay) * Math.SQRT1_2, across = Math.abs(ax - ay) * Math.SQRT1_2;
    glow(Math.hypot(Math.max(0, along - 7.5) * 0, across) + Math.abs(along - 8) * 0.8, 0.8, 2, col, t, 0.9);
    c[0] = mix(c[0], t[0], t[3]); c[1] = mix(c[1], t[1], t[3]); c[2] = mix(c[2], t[2], t[3]);
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = a;
  });
}
/** The swirling vortex (turned per frame): 3 spiral arms of the hue round a hot core. Square, centred. */
export function vortex(hue: string): Img {
  const s = 26 * PS, o = img(s, s), col = hex(hue);
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const x = (px + 0.5) / PS - 13, y = (py + 0.5) / PS - 13, r = Math.hypot(x, y);
    if (r > 12.5) continue;
    const th = Math.atan2(y, x), sp = Math.cos(3 * th + r * 0.55) * 0.5 + 0.5;
    const arms = Math.pow(sp, 3) * smooth(12, 3, r);
    const core = Math.exp(-(r * r) / 8);
    const a = clamp(arms * 0.85 + core * 0.9 + 0.12 * smooth(12, 4, r));
    const w = core;
    if (a > 0.004) put(o, px, py, mix(col[0], 1, w), mix(col[1], 1, w), mix(col[2], 1, w), a);
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ pens
/** Holding-pen floor: a recessed pit lit from below in the team colour, under a bevelled diagonal steel grate with
 *  heavier support beams; a raised frame with bolts and team hazard stripes on the sides that border non-pen deck
 *  (`edge` bits N=1 E=2 S=4 W=8). Tiles seamlessly between pen tiles. */
export function penGrating(team: number, v = 0, edge = 0): Sprite {
  const col = hex(TEAMS[team]?.body ?? NEUTRAL.body), n = [0, 0, 1], c = [0, 0, 0], steel = hex("#5d636b"), FR = 3.2;
  return sprite(0, 0, TILE, TILE, (x, y, o) => {
    // the frame on bordering sides
    const fd = Math.min(edge & 1 ? y : 99, edge & 2 ? TILE - x : 99, edge & 4 ? TILE - y : 99, edge & 8 ? x : 99);
    if (fd < FR) {
      const nx = edge & 8 && fd === x ? -1 : edge & 2 && fd === TILE - x ? 1 : 0;
      const ny = nx ? 0 : edge & 1 && fd === y ? -1 : edge & 4 && fd === TILE - y ? 1 : 0;
      const slope = fd > FR - 1 ? 0.9 : fd < 0.8 ? -0.5 : 0; // bevel down into the pit, rolled outer edge
      n[0] = nx * -slope; n[1] = ny * -slope; n[2] = 1; norm(n);
      const along = nx ? y : x;
      let alb: RGB = steel;
      const stripe = (((along + fd) % 8) + 8) % 8 < 4 && fd > 0.8 && fd < FR - 1;
      if (stripe) alb = mixc(col, [0.05, 0.05, 0.05], 0.25); else if (fd > 0.8 && fd < FR - 1) alb = hex("#1b1d21");
      const bd = Math.hypot((((along % 16) + 16) % 16) - 8, fd - FR / 2);
      if (bd < 0.8) { alb = hex(DECK.bolt); n[0] = 0.3; n[1] = -0.3; n[2] = 1; norm(n); }
      shade(n, alb, 1, 0.5, 26, 0.4, c);
      o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 1;
      return;
    }
    // the grate: bars along both diagonals (pitch 8 on x+y / x-y: tiles at 32), a heavy beam every 16 px
    const u = (((x + y) % 8) + 8) % 8 - 4, w = (((x - y) % 8) + 8) % 8 - 4;
    const beam = Math.min(Math.abs((((x % 16) + 16) % 16) - 8), Math.abs((((y % 16) + 16) % 16) - 8)) > 6.9;
    const bu = 4 - Math.abs(u), bw = 4 - Math.abs(w); // distance from a bar's centre line... (4 = on the line)
    const onU = bu > 3.1, onW = bw > 3.1;
    const pit = 0.55 + 0.45 * vnoise((x + v * 32) * 0.1, y * 0.1, 100 + team, 3.2); // glow from below, uneven
    const near = edge ? Math.max(0, 1 - Math.min(fd - FR, 12) / 12) : 0; // darker by the frame (it shades the pit)
    if (beam) {
      const bx = Math.abs((((x % 16) + 16) % 16) - 8) > 6.9, k = bx ? (((x % 16) + 16) % 16) - 8 : (((y % 16) + 16) % 16) - 8;
      n[0] = bx ? -Math.sign(k) * (Math.abs(k) - 6.9) * 0.9 : 0; n[1] = bx ? 0 : -Math.sign(k) * (Math.abs(k) - 6.9) * 0.9; n[2] = 1; norm(n);
      shade(n, hex("#4a5058"), 1, 0.5, 24, 0.4, c);
    } else if (onU || onW) {
      // rounded bars: the normal tips across each bar; where they cross the crossing is raised
      const tu = onU ? (u > 0 ? -1 : 1) * (1 - (bu - 3.1) / 0.9) : 0, tw = onW ? (w > 0 ? -1 : 1) * (1 - (bw - 3.1) / 0.9) : 0;
      n[0] = (tu + tw) * 0.55; n[1] = (tu - tw) * 0.55; n[2] = 1; norm(n);
      shade(n, onU && onW ? hex("#6a7078") : hex("#555b63"), 1, 0.55, 30, 0.35, c);
      c[0] += col[0] * 0.07 * pit; c[1] += col[1] * 0.07 * pit; c[2] += col[2] * 0.07 * pit; // under-glow on the bars
    } else { // the lit pit seen through the holes
      const k = (0.18 + 0.3 * pit) * (1 - near * 0.6);
      c[0] = 0.02 + col[0] * k; c[1] = 0.02 + col[1] * k; c[2] = 0.025 + col[2] * k;
    }
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 1;
  });
}

// ------------------------------------------------------------------------------------------------ flags
/** The flag stand: a round 4-quadrant pedestal (it echoes the ships) with a light ring and a socket. Centred. */
export const STAND_R = 15;
export function standPedestal(): Img {
  const s = (STAND_R * 2 + 8) * PS, o = img(s, s), n = [0, 0, 1], c = [0, 0, 0];
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const x = (px + 0.5) / PS - s / PS / 2, y = (py + 0.5) / PS - s / PS / 2, r = Math.hypot(x, y);
    if (r > STAND_R + 3.5) continue;
    if (r > STAND_R) { put(o, px, py, 0, 0, 0, 0.45 * (1 - smooth(STAND_R, STAND_R + 3.5, r))); continue; } // contact AO
    const a = cover(r - STAND_R + 0.3);
    const bevel = smooth(STAND_R - 2, STAND_R, r);
    n[0] = x / r * bevel * 1.2 || 0; n[1] = y / r * bevel * 1.2 || 0; n[2] = 1; norm(n);
    let alb = hex("#6a6f77"), ao = 1;
    const sd = Math.min(Math.abs(x), Math.abs(y));
    if (sd < 0.7 && r > 6) { alb = hex(DECK.seam); ao = 0.5; } else if (sd < 1.6 && r > 6) ao = 0.75;
    if (Math.abs(r - 11.6) < 1.3) { alb = hex("#1c1e22"); ao = 0.6; } // the light-ring groove (the light is a layer)
    if (r < 6.2 && r > 4.6) { alb = hex("#8f949b"); n[0] = -x / r * 0.6; n[1] = -y / r * 0.6; n[2] = 1; norm(n); }
    if (r <= 4.6) { alb = hex("#111316"); ao = 0.5; }
    const bx = Math.abs(x) - 5.6, by = Math.abs(y) - 5.6, bd = Math.hypot(bx, by);
    if (bd < 1) alb = hex(DECK.bolt); else if (bd < 1.6) ao *= 0.6;
    shade(n, alb, ao, 0.5, 28, 0.45, c);
    put(o, px, py, c[0], c[1], c[2], a);
  }
  return o;
}
/** The stand's light ring (alpha = home 1 / away dim) and the socket blink, in a colour. Centred, stand-sized. */
export function standRing(col: string): Img {
  const s = (STAND_R * 2 + 8) * PS, o = img(s, s), cc = hex(col), t = [0, 0, 0, 0];
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const x = (px + 0.5) / PS - s / PS / 2, y = (py + 0.5) / PS - s / PS / 2;
    glow(Math.abs(Math.hypot(x, y) - 11.6), 0.55, 1.6, cc, t, 1);
    if (t[3] > 0.004) put(o, px, py, t[0], t[1], t[2], t[3]);
  }
  return o;
}
/** The flag token: a floating faceted crystal (an octahedron seen from above, 4-fold), lit from the key light. Frame
 *  f of `frames` turns it through 90 degrees (a full turn of a 4-fold crystal). */
export const TOKEN_R = 7;
export function flagToken(col: string, f: number, frames: number): Img {
  const s = Math.ceil((TOKEN_R * 2 + 4) * PS), o = img(s, s), base = hex(col), n = [0, 0, 1], c = [0, 0, 0];
  const rot = (f / frames) * Math.PI / 2;
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const x = (px + 0.5) / PS - s / PS / 2, y = (py + 0.5) / PS - s / PS / 2;
    const ca = Math.cos(-rot), sa = Math.sin(-rot), lx = x * ca - y * sa, ly = x * sa + y * ca;
    const d = Math.abs(lx) + Math.abs(ly); // a square (diamond) outline
    const sd = (d - TOKEN_R) * Math.SQRT1_2;
    const a = cover(sd);
    if (a <= 0) continue;
    // 8 facets: the 4 upper faces of the octahedron split again by the inner bevel (a table facet)
    const sx = Math.sign(lx) || 1, sy = Math.sign(ly) || 1, inner = d < TOKEN_R * 0.42;
    const tilt = inner ? 0.25 : 0.95;
    const nx = sx * tilt * Math.SQRT1_2, ny = sy * tilt * Math.SQRT1_2;
    n[0] = nx * ca + ny * sa; n[1] = -nx * sa + ny * ca; n[2] = 1; norm(n);
    const edge = smooth(0.6, 0, Math.min(Math.abs(lx), Math.abs(ly))) * 0.5 + smooth(0.5, 0, Math.abs(d - TOKEN_R * 0.42)) * 0.4;
    shade(n, mixc(base, [1, 1, 1], 0.12), 1, 0.9, 40, 0.6, c);
    const inside = 0.35 * (1 - d / TOKEN_R);
    c[0] += base[0] * inside + edge * 0.5; c[1] += base[1] * inside + edge * 0.5; c[2] += base[2] * inside + edge * 0.5;
    put(o, px, py, clamp(c[0]), clamp(c[1]), clamp(c[2]), a * 0.96);
  }
  return o;
}
export function softGlow(col: string, r: number, k = 0.7): Img {
  const s = Math.ceil(r * 2.6 * PS), o = img(s, s), cc = hex(col), t = [0, 0, 0, 0];
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const x = (px + 0.5) / PS - s / PS / 2, y = (py + 0.5) / PS - s / PS / 2;
    glow(Math.hypot(x, y), r * 0.25, r * 0.5, cc, t, k);
    if (t[3] > 0.004) put(o, px, py, t[0], t[1], t[2], t[3]);
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ switches
/** A switch beacon's base: a hexagonal floor housing with a lens (the light is a softGlow layer in the claim colour). */
export function switchBase(): Img {
  const s = 28 * PS, o = img(s, s), n = [0, 0, 1], c = [0, 0, 0];
  for (let py = 0; py < s; py++) for (let px = 0; px < s; px++) {
    const x = (px + 0.5) / PS - 14, y = (py + 0.5) / PS - 14, ax = Math.abs(x), ay = Math.abs(y);
    const hd = Math.max(ax * 0.866 + ay * 0.5, ay);
    if (hd > 13) { if (hd < 15) put(o, px, py, 0, 0, 0, 0.35 * (1 - smooth(13, 15, hd))); continue; }
    const r = Math.hypot(x, y);
    const ang = Math.atan2(y, x), f = Math.round(ang / (Math.PI / 3)) * (Math.PI / 3);
    const bev = smooth(10.5, 12.5, hd);
    n[0] = Math.cos(f) * bev; n[1] = Math.sin(f) * bev; n[2] = 1; norm(n);
    let alb = hex("#5e636b"), ao = 1;
    if (r < 6) { alb = hex("#16191c"); n[0] = -x / 12; n[1] = -y / 12; n[2] = 1; norm(n); }
    else if (r < 7.2) ao = 0.55;
    const bd = Math.min(...[0, 1, 2, 3, 4, 5].map((i) => Math.hypot(x - Math.cos(i * Math.PI / 3 + Math.PI / 6) * 9.5, y - Math.sin(i * Math.PI / 3 + Math.PI / 6) * 9.5)));
    if (bd < 0.9) alb = hex(DECK.bolt);
    shade(n, alb, ao, r < 6 ? 0.9 : 0.45, r < 6 ? 60 : 26, 0.45, c);
    put(o, px, py, c[0], c[1], c[2], cover(hd - 12.8));
  }
  return o;
}

/** A power-up pad (docs/art/skimmer-skirmish.md "Power-ups" 1), 30 x 30 world px centred on (0, 0): a square cradle with
 *  cut corners, a dark tray sunk in a bevelled gunmetal frame, a clamp in the middle of each side with a steady 2 px
 *  light, four bolts. `post`: standing on a solid block (Spoke's hub post): its gunmetal sides, dark footing and a
 *  rail's shadow show round it. */
export const PAD = 30;
export function powerPad(post: boolean): Sprite {
  const n = [0, 0, 1], c = [0, 0, 0], H = PAD / 2, lamp = hex(EMISSIVE.neutral), tray = hex(DECK.seam), rail = hex(DECK.rail), top = hex(DECK.railTop);
  const sq = (x: number, y: number, h: number, cut: number) => Math.max(Math.abs(x) - h, Math.abs(y) - h, (Math.abs(x) + Math.abs(y) - 2 * h + cut) * Math.SQRT1_2);
  return sprite(-20, -20, 44, 44, (x, y, o) => {
    const over = (r: number, g: number, b: number, a: number) => { // straight-alpha over what this pixel has
      const oa = a + o[3] * (1 - a); if (oa <= 0) return;
      const k = a / oa; o[0] = mix(o[0], r, k); o[1] = mix(o[1], g, k); o[2] = mix(o[2], b, k); o[3] = oa;
    };
    const lit = (alb: RGB, nx: number, ny: number, ao: number, a: number, spec = 0.45) => { n[0] = nx; n[1] = ny; n[2] = 1; norm(n); shade(n, alb, ao, spec, 26, 0.45, c); over(c[0], c[1], c[2], a); };
    if (post) {
      over(0, 0, 0, 0.55 * (1 - smooth(-2.5, 3, sq(x - 5, y - 5, 16, 5)))); // a rail's shadow, 5 px down-right
      const f = sq(x, y, 16, 3); // the footing, out to the tile's edge
      if (f < 0.5) lit(hex("#2f3237"), 0, 0, 0.75, cover(f), 0.2);
      for (let i = 6; i >= 1; i--) { // the block's sides, seen under the raised top
        const d = sq(x - i * 0.42, y - i * 0.42, 14.2, 7);
        if (d < 0.5) { const seam = Math.abs((((x - y) + 60) % 7.5) - 3.75) < 0.35 ? 0.55 : 1; lit([rail[0] * 1.05 * seam, rail[1] * 1.05 * seam, rail[2] * 1.05 * seam], x > y ? 0.35 : 0.05, x > y ? 0.05 : 0.35, 1, cover(d), 0.2); }
      }
      if (sq(x, y, 14.2, 7) >= 0.6) return;
    } else over(0, 0, 0, 0.5 * (1 - smooth(-2.5, 2.4, sq(x - 1.6, y - 1.9, H - 1, 8))));
    const h = post ? 14.2 : H, d = sq(x, y, h, 7), a = cover(d), e = -d;
    if (a <= 0) return;
    const ax = Math.abs(x), ay = Math.abs(y), diag = (ax + ay - 2 * h + 7) * Math.SQRT1_2 > Math.max(ax, ay) - h;
    const fx = diag ? Math.sign(x) * 0.707 : ax > ay ? Math.sign(x) : 0, fy = diag ? Math.sign(y) * 0.707 : ax > ay ? 0 : Math.sign(y);
    const W2 = 4.1, brush = (vnoise(x * 0.5, y * 2.4, 91) - 0.5) * 0.08, wear = smooth(0.55, 0.7, fbm(x * 0.3 + 7, y * 0.3, 3, 92));
    if (e < W2) { // the frame: outer bevel, flat top, inner bevel down into the tray
      const out = 1 - smooth(0.7, 1.2, e), inn = smooth(W2 - 1.1, W2 - 0.6, e), k = out - inn;
      let alb = mixc(rail, top, 0.45 + 0.35 * out);
      alb = [alb[0] + brush, alb[1] + brush, alb[2] + brush];
      alb = mixc(alb, hex("#c2c8cf"), wear * 0.3);
      lit(alb, fx * k * 0.8, fy * k * 0.8, 1, a);
    } else { // the tray: dark, a fine grid, grime, the frame's shade along its top and left
      const g2 = Math.min(Math.abs((((x + 60) % 4) + 4) % 4 - 2), Math.abs((((y + 60) % 4) + 4) % 4 - 2));
      const line = g2 < 0.28 ? 0.6 : 1, sh = Math.min(1, 0.45 + 0.55 * smooth(0, 4, Math.min(x, y) + h - W2));
      lit([tray[0] * line + brush * 0.5, tray[1] * line + brush * 0.5, tray[2] * line + brush * 0.5], 0, 0, sh * (1 - 0.3 * wear), a, 0.3);
    }
    const lx = Math.max(ax, ay), ly = Math.min(ax, ay); // a side's own frame: out along it, across it
    const cl = Math.max(Math.abs(lx - (h - 3.6)) - 3, ly - 2.4), ux = ax > ay ? Math.sign(x) : 0, uy = ax > ay ? 0 : Math.sign(y);
    if (cl < 1.2 && cl > 0) { const k = 0.45 * (1 - smooth(0, 1.2, cl)); over(0, 0, 0, k); }
    if (cl < 0.4) { const b = 1 - smooth(0.4, 0.9, -cl), end = Math.abs(lx - (h - 3.6)) - 3 > ly - 2.4; lit(mixc(top, rail, 0.25), b * (end ? ux * Math.sign(lx - h + 3.6) : ax > ay ? 0 : Math.sign(x)) * 0.9, b * (end ? uy * Math.sign(lx - h + 3.6) : ax > ay ? Math.sign(y) : 0) * 0.9, 1, cover(cl)); }
    const li = Math.max(Math.abs(lx - (h - 5.4)) - 0.55, ly - 1); // its tip's light, 2 px across
    if (li < 1.6) { const k = cover(li), t = 0.45 * Math.exp(-Math.max(0, li) * 1.8); over(lamp[0], lamp[1], lamp[2], Math.max(k, t)); }
    const bd = Math.hypot(ax - (h - 4.6), ay - (h - 4.6)); // four bolts, on the cut corners
    if (bd < 1.8) { over(0, 0, 0, 0.45 * (1 - smooth(1.1, 1.8, bd))); if (bd < 1.4) lit(hex(DECK.bolt), (x - Math.sign(x) * (h - 4.6)) * 0.6, (y - Math.sign(y) * (h - 4.6)) * 0.6, 1, cover(bd - 1.1), 0.7); }
  });
}

/** Colour of every team and the neutral flag, by index (-1 / NEUTRAL index = neutral). */
export const flagColor = (team: number) => (TEAMS[team]?.body ?? NEUTRAL.body);

/** A one-way wall's chevrons (owner What's next 2026-12-13): three red arrowheads along the rail, pointing the way
 *  ships and shots may cross. Drawn at the tile's origin for way (dx, dy), in world px. */
export function gateChevrons(g: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number) {
  g.save();
  g.translate(x + TILE / 2, y + TILE / 2);
  g.rotate(Math.atan2(dy, dx));
  g.lineWidth = 2.2; g.lineJoin = "miter"; g.strokeStyle = "#ff5a3c"; g.shadowColor = "rgba(255,80,50,.8)"; g.shadowBlur = 3;
  for (const o of [-10, 0, 10]) { // across the rail (its length runs along local y)
    g.beginPath(); g.moveTo(-3, o - 4); g.lineTo(2, o); g.lineTo(-3, o + 4); g.stroke();
  }
  g.restore();
}
