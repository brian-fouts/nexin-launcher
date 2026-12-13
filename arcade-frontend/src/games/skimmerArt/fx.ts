// Skimmer Skirmish shots and effects (docs/art/skimmer-skirmish.md "Shots and effects"), the HUD's special icons and
// the own-screen crosshair cursor (owner 2026-12-13: "the queue is the mouse cursor, which should ideally be crosshairs
// that change color when hovering over an enemy"). Rendered per pixel once at load; atlas.ts packs them (FX atlas
// <= 1024^2, A1) and draws them with transforms only (C4, C5).
import { type Img, type RGB, clamp, cover, fbm, glow, hash, hex, img, mix, mixc, norm, paint, put, shade, smooth, vnoise } from "./px";
import { TEAMS, NEUTRAL } from "./ships";
import type { Layer } from "./ships";

const L = (im: Img, ax = im.w / 2, ay = im.h / 2, s = 4): FxLayer => ({ im, ax, ay, s });
/** A layer with its own resolution `s` (image px per world px; CSS px for the HUD icons and the cursor). */
export interface FxLayer extends Layer { s: number }

/** Laser streak (owner rule 17: a beam about 1.5-2x the ship's diameter: LASER_LEN world px), 1.5 px core, 4 px glow,
 *  the tail fading over its length, pointing +x; anchor = the head. */
export const LASER_LEN = 40;
export function laser(col: RGB): Img {
  const len = LASER_LEN * 4, o = img(len + 12, 20), t = [0, 0, 0, 0];
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = px + 0.5 - (len + 4), y = py + 0.5 - 10; // head at x = 0
    const along = clamp(-x / len), head = x > 0 ? Math.exp(-(x * x) / 6) : 1;
    const taper = (1 - along) ** 1.1 * head;
    glow(Math.abs(y) / (0.55 + 0.45 * (1 - along)), 1.5, 4.2, col, t, taper);
    if (t[3] > 0.004) put(o, px, py, t[0], t[1], t[2], t[3]);
  }
  return o;
}
/** A beam cross-section (the ricochet laser), stretched along each bounce segment; anchor = the centre line. */
export function beam(col: RGB): Img {
  const o = img(4, 28), t = [0, 0, 0, 0];
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    glow(Math.abs(py + 0.5 - 14), 1.6, 5, col, t, 1);
    put(o, px, py, t[0], t[1], t[2], t[3]);
  }
  return o;
}
/** A spark: a short hot streak along +x (drawn along its velocity). */
export function spark(col: RGB): Img {
  const o = img(20, 8), t = [0, 0, 0, 0];
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = px + 0.5 - 14, y = py + 0.5 - 4, k = x > 0 ? Math.exp(-(x * x) / 4) : clamp(1 + x / 13) ** 1.5;
    glow(Math.abs(y), 0.7, 1.7, col, t, k);
    if (t[3] > 0.004) put(o, px, py, t[0], t[1], t[2], t[3]);
  }
  return o;
}
/** Soft smoke puffs (3 variants), grey-white, textured. */
export function smoke(v: number): Img {
  return paint(img(40, 40), (x, y, o) => {
    const r = Math.hypot(x, y) / 18, n = fbm(x * 0.12 + v * 7, y * 0.12, 4, 70 + v);
    const a = clamp((1 - smooth(0.25, 1, r + (n - 0.5) * 0.6)) * (0.55 + 0.6 * n) * 0.85);
    const lit = 0.68 + 0.3 * clamp(-(x + y) / 40 + n * 0.6);
    o[0] = lit; o[1] = lit; o[2] = lit * 1.03; o[3] = a;
  });
}
/** Fireball frames (k = 0..3): white-hot core -> yellow -> orange -> dark smoke at the edge, textured. */
export function fireball(k: number): Img {
  const hotc = hex("#fff6d8"), yel = hex("#ffc23a"), org = hex("#ff6a1a"), red = hex("#8a1c08"), soot = hex("#2a2220");
  return paint(img(64, 64), (x, y, o) => {
    const age = k / 3, r = Math.hypot(x, y) / (18 + 10 * age);
    const n = fbm(x * 0.13 + k * 3.1, y * 0.13 - k * 1.7, 4, 90);
    const q = r + (n - 0.5) * 0.7;
    if (q > 1.05) return;
    const heat = clamp(1 - q * (0.9 + age * 0.8)) * (1 - age * 0.55);
    let c = mixc(soot, red, smooth(0.0, 0.25, heat));
    c = mixc(c, org, smooth(0.2, 0.5, heat)); c = mixc(c, yel, smooth(0.45, 0.75, heat)); c = mixc(c, hotc, smooth(0.75, 0.95, heat));
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = clamp((1 - smooth(0.75, 1.05, q)) * (0.75 + 0.25 * heat));
  });
}
/** The shockwave ring (radius 56 image px at s = 1: drawn scaled to the blast radius). */
export const RING_R = 56;
export function ring(): Img {
  return paint(img(128, 128), (x, y, o) => {
    const d = Math.hypot(x, y) - RING_R, inner = d < 0 ? Math.exp(-(d * d) / 60) * 0.35 : 0;
    const a = clamp(Math.exp(-(d * d) / 3) + Math.exp(-(d * d) / 22) * 0.45 + inner);
    const w = Math.exp(-(d * d) / 3);
    o[0] = mix(1, 1, w); o[1] = mix(0.86, 1, w); o[2] = mix(0.62, 1, w); o[3] = a;
  });
}
/** A scorch decal on the deck (fades over 3 s). */
export function scorchDecal(): Img {
  return paint(img(64, 64), (x, y, o) => {
    const r = Math.hypot(x, y) / 26, ang = Math.atan2(y, x);
    const n = fbm(x * 0.15, y * 0.15, 4, 120), streak = 0.6 + 0.6 * vnoise(ang * 4, r * 2, 121);
    const q = r / streak + (n - 0.5) * 0.5;
    const a = clamp((1 - smooth(0.2, 1, q)) * 0.85);
    o[0] = 0.06; o[1] = 0.05; o[2] = 0.045; o[3] = a;
  });
}

/** A lit metal canister/body helper: a capsule along x with half length hl and radius rr, team band, nose light. */
function capsule(w: number, h: number, hl: number, rr: number, band: RGB | null, nose: RGB | null, ang = 0): Img {
  const n = [0, 0, 1], c = [0, 0, 0], steel = hex("#5c636c"), dark = hex("#2b2f35");
  const ca = Math.cos(ang), sa = Math.sin(ang);
  return paint(img(w, h), (x0, y0, o) => {
    const x = x0 * ca + y0 * sa, y = -x0 * sa + y0 * ca;
    const dx = Math.max(0, Math.abs(x) - hl), d = Math.hypot(dx, y);
    const a = cover(d - rr);
    if (a <= 0) return;
    const t = Math.min(1, d / rr), sx = Math.sign(x) * dx / rr, sy = y / rr;
    const lz = Math.sqrt(Math.max(0.05, 1 - t * t));
    // normal back to the image frame
    n[0] = sx * ca - sy * sa; n[1] = sx * sa + sy * ca; n[2] = lz; norm(n);
    let alb: RGB = steel;
    const ring1 = Math.abs(Math.abs(x) - hl * 0.45) < 0.7;
    if (ring1) alb = dark;
    if (band && Math.abs(x + hl * 0.1) < hl * 0.22) alb = band;
    if (Math.abs(x) > hl + rr * 0.55 && x < 0) alb = dark; // the tail
    shade(n, alb, 1, 0.6, 30, 0.5, c);
    if (nose && x > hl + rr * 0.35) { const k = smooth(hl + rr * 0.35, hl + rr * 0.9, x); c[0] = mix(c[0], nose[0] + 0.3, k); c[1] = mix(c[1], nose[1] + 0.3, k); c[2] = mix(c[2], nose[2] + 0.3, k); }
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = a;
  });
}
/** Seeker missile body (9 x 3 world px) pointing +x with a team nose light, and its exhaust flicker (2 frames). */
export const missile = (col: RGB) => capsule(44, 20, 13, 5.6, mixc(col, [0, 0, 0], 0.35), col);
export function exhaust(f: number): Img {
  const o = img(30, 14), org = hex("#ff8a2a");
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    const x = 28 - (px + 0.5), y = py + 0.5 - 7, len = f ? 20 : 26;
    const q = Math.hypot(x / len, y / (3.2 * (1 - clamp(x / len) * 0.6)));
    const a = clamp(Math.exp(-q * q * 3) * (0.9 + 0.1 * Math.sin(x * (f ? 1.3 : 0.9))));
    const w = Math.exp(-q * q * 12);
    if (a > 0.004) put(o, px, py, mix(org[0], 1, w), mix(org[1], 0.95, w), mix(org[2], 0.8, w), a);
  }
  return o;
}
/** Grenade canister (6 world px), 4 tumble frames, a hazard band; its shadow; the amber trail dot. */
export const grenade = (f: number) => capsule(30, 30, 5.5, 6.2, hex("#e0a020"), null, f * Math.PI / 4);
export function blob(r: number, a0: number, col: RGB = [0, 0, 0]): Img {
  const s = Math.ceil(r * 2 + 6);
  return paint(img(s, s), (x, y, o) => { const d = Math.hypot(x, y) / r; o[0] = col[0]; o[1] = col[1]; o[2] = col[2]; o[3] = a0 * Math.exp(-d * d * 2.2); });
}
export function dot(col: RGB): Img {
  const t = [0, 0, 0, 0];
  return paint(img(14, 14), (x, y, o) => { glow(Math.hypot(x, y), 1.3, 2.8, col, t, 1); o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; o[3] = t[3]; });
}
/** Mine: a flat 10 px disc of 4 quadrant plates round a lens (the light is its own layer: it blinks). */
export function mine(): Img {
  const n = [0, 0, 1], c = [0, 0, 0], steel = hex("#4f565f"), dark = hex("#1a1d21"), R = 20;
  return paint(img(48, 48), (x, y, o) => {
    const r = Math.hypot(x, y), a = cover(r - R);
    if (a <= 0) return;
    const rr = r / R, bev = smooth(0.8, 1, rr);
    n[0] = x / r * bev * 1.1 || 0; n[1] = y / r * bev * 1.1 || 0; n[2] = 1; norm(n);
    let alb: RGB = steel, ao = 1;
    const sd = Math.min(Math.abs(x), Math.abs(y));
    if (sd < 1 && r > 7) { alb = dark; ao = 0.5; }
    else if (sd < 2.2 && r > 7) ao = 0.75;
    const lens = r < 6.5;
    if (r > 6.5 && r < 8) { alb = dark; ao = 0.5; }
    // a bolt in each plate
    const bx = Math.abs(x) - 10.5, by = Math.abs(y) - 10.5, bd = Math.hypot(bx, by);
    if (bd < 1.6) { n[0] = bx / 1.6; n[1] = by / 1.6; n[2] = 1; norm(n); alb = hex("#9aa1aa"); }
    // hazard notches on the rim
    if (rr > 0.84 && rr < 0.95 && Math.cos(Math.atan2(y, x) * 12) > 0.6) alb = mixc(alb, hex("#c89418"), 0.7);
    if (lens) { alb = [0.06, 0.05, 0.05]; n[0] = -x / 14; n[1] = -y / 14; n[2] = 1; norm(n); }
    shade(n, alb, ao, lens ? 0.9 : 0.5, lens ? 60 : 26, 0.4, c);
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = a;
  });
}
export function lightGlow(col: RGB, core = 2.2, body = 5): Img {
  const t = [0, 0, 0, 0], s = Math.ceil(body * 6);
  return paint(img(s, s), (x, y, o) => { glow(Math.hypot(x, y), core, body, col, t, 1); o[0] = t[0]; o[1] = t[1]; o[2] = t[2]; o[3] = t[3]; });
}
/** A small tumbling debris shard (3 variants), lit steel with a scorched edge. */
export function shard(v: number): Img {
  const n = [0, 0, 1], c = [0, 0, 0];
  const pts = Array.from({ length: 5 }, (_, i) => { const a = i / 5 * Math.PI * 2 + hash(i, v, 5); const r = 3 + hash(i, v, 6) * 3.5; return [Math.cos(a) * r, Math.sin(a) * r]; });
  return paint(img(16, 16), (x, y, o) => {
    let inside = true;
    for (let i = 0; i < 5; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % 5]; if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0) inside = false; }
    if (!inside) return;
    n[0] = -0.3 + v * 0.3; n[1] = -0.4 + hash(v, 2, 3) * 0.6; n[2] = 1; norm(n);
    shade(n, hex("#6d747e"), 1, 0.7, 30, 0.3, c);
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = 1;
  });
}

// ------------------------------------------------------------------------------------------------ HUD icons
/** The special's icon for the bottom HUD (64 px, rendered from the same parts as the in-game objects). */
export function icon(kind: "ricochet" | "seeker" | "grenade" | "mine", col: RGB): Img {
  const o = img(64, 64);
  const stamp = (src: Img, cx: number, cy: number, k = 1) => {
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      const i = (y * src.w + x) * 4;
      if (src.d[i + 3] > 0) put(o, Math.round(cx - src.w / 2 + x), Math.round(cy - src.h / 2 + y), src.d[i], src.d[i + 1], src.d[i + 2], src.d[i + 3] * k);
    }
  };
  const t = [0, 0, 0, 0];
  if (kind === "ricochet") { // a forked beam bouncing off a wall plate
    paint(o, (x, y, p) => {
      const wall = Math.abs(x + 22) < 3 ? 1 : 0;
      const seg = (ax: number, ay: number, bx: number, by: number) => { const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy), u = clamp(((x - ax) * dx + (y - ay) * dy) / (l * l)); return Math.hypot(x - ax - dx * u, y - ay - dy * u); };
      const d = Math.min(seg(24, -20, -19, 0), seg(-19, 0, 24, 20), seg(-19, 0, 20, 4));
      glow(d, 1.6, 4.2, col, t, 1);
      if (wall) { const lit = 0.45 + 0.35 * clamp(-(x + 22) / 3); p[0] = lit; p[1] = lit * 1.02; p[2] = lit * 1.08; p[3] = 1; }
      if (t[3] > p[3]) { p[0] = t[0]; p[1] = t[1]; p[2] = t[2]; p[3] = Math.max(p[3], t[3]); }
    });
  } else if (kind === "seeker") {
    const sm = smoke(1);
    for (let i = 0; i < 4; i++) stamp(sm, 14 - i * 8, 46 + i * 5, 0.45 - i * 0.08);
    stamp(exhaust(0), 21, 42);
    const m = capsule(56, 30, 15, 6.6, mixc(col, [0, 0, 0], 0.35), col, -Math.PI / 4);
    stamp(m, 36, 28);
  } else if (kind === "grenade") {
    const dt = dot(hex("#ffb43a"));
    for (let i = 0; i < 5; i++) { const u = i / 5; stamp(dt, 8 + u * 30, 50 - Math.sin(u * Math.PI) * 26 - u * 8, 0.7); }
    stamp(blob(9, 0.5), 46, 52);
    stamp(capsule(40, 40, 7.5, 8.6, hex("#e0a020"), null, -0.7), 44, 30);
  } else {
    const mm = mine();
    stamp(mm, 32, 32);
    stamp(lightGlow(col, 2.6, 5.5), 32, 32);
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ the cursor
/** The crosshair cursor (own screen only; 48 CSS px drawn at 2x): 4 bracket ticks round a gap, a broken ring, a
 *  centre dot, a dark under-stroke so it reads over deck and galaxy. Neutral cyan-white; `hot` when over an enemy. */
export const CURSOR_PX = 96;
export function crosshair(col: RGB): Img {
  const t = [0, 0, 0, 0], dark: RGB = [0.02, 0.03, 0.05];
  return paint(img(CURSOR_PX, CURSOR_PX), (x, y, o) => {
    const r = Math.hypot(x, y), ax = Math.abs(x), ay = Math.abs(y), th = Math.atan2(y, x);
    // ticks along the axes, from r 12 to 30
    const tick = Math.min(Math.max(ax - 1.4, Math.abs(ay - 21) - 9), Math.max(ay - 1.4, Math.abs(ax - 21) - 9));
    // a ring at r 26, broken at the ticks (gaps of +-16 deg round each axis) and with 4 short corner notches
    const gapAng = Math.min(Math.abs(th % (Math.PI / 2)), Math.PI / 2 - Math.abs(th % (Math.PI / 2)));
    const ringD = Math.abs(r - 27) - 1.1 + (gapAng < 0.32 ? 99 : 0);
    const dotD = r - 2.4;
    const d = Math.min(tick, ringD, dotD);
    const shape = cover(d, 1.2), under = cover(d - 2.2, 1.6) * 0.75;
    glow(Math.max(0, d), 0.8, 2.4, col, t, 0.55);
    const a = clamp(shape + under * (1 - shape) + t[3] * 0.4);
    if (a <= 0) return;
    const c = mixc(dark, mixc(col, [1, 1, 1], 0.35), shape);
    o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; o[3] = a;
  });
}
export const CURSOR_COLORS = { neutral: "#cfefff", enemy: "#ff4630" };

/** Every FX layer for these teams (keys: `laser.<team>`, `beam.<team>`, `spark.<team>` ..., shared ones bare). */
export function fxLayers(teamIdx: number[]): Map<string, FxLayer> {
  const m = new Map<string, FxLayer>();
  const cols: [string, RGB][] = teamIdx.filter((i) => TEAMS[i]).map((i) => [TEAMS[i].id, hex(TEAMS[i].body)]);
  cols.push(["neutral", hex(NEUTRAL.body)]);
  for (const [k, c] of cols) {
    m.set("laser." + k, L(laser(c), LASER_LEN * 4 + 4, 10));
    m.set("beam." + k, L(beam(c), 0, 14));
    m.set("spark." + k, L(spark(c), 14, 4));
    m.set("missile." + k, L(missile(c)));
    m.set("light." + k, L(lightGlow(c)));
  }
  m.set("spark.fire", L(spark(hex("#ffa040")), 14, 4));
  for (let v = 0; v < 3; v++) { m.set("smoke" + v, L(smoke(v), 20, 20, 4)); m.set("shard" + v, L(shard(v))); }
  for (let k = 0; k < 4; k++) { m.set("fire" + k, L(fireball(k), 32, 32, 2)); m.set("grenade" + k, L(grenade(k))); }
  m.set("ring", L(ring(), 64, 64, 1));
  m.set("scorch", L(scorchDecal(), 32, 32, 2));
  m.set("exhaust0", L(exhaust(0), 28, 7)); m.set("exhaust1", L(exhaust(1), 28, 7));
  m.set("gshadow", L(blob(10, 0.55)));
  m.set("trail", L(dot(hex("#ffb43a"))));
  m.set("mine", L(mine()));
  for (const k of ["ricochet", "seeker", "grenade", "mine"] as const) m.set("icon." + k, L(icon(k, hex("#bff3ff")), 32, 32, 2));
  m.set("cursor", L(crosshair(hex(CURSOR_COLORS.neutral)), CURSOR_PX / 2, CURSOR_PX / 2, 2));
  m.set("cursor.enemy", L(crosshair(hex(CURSOR_COLORS.enemy)), CURSOR_PX / 2, CURSOR_PX / 2, 2));
  return m;
}
