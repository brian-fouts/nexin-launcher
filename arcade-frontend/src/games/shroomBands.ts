// Shroom World checkpoint bands (plan docs/feedback-2026-12-13.md step 7, brief docs/art/shroom-world.md "Step 7",
// CTO SW14; feedback a1d7bbb0, b68f28d6): each band of `C` tiles across the road is a mat of glowing mycelium over
// spore stone, with forward chevrons grown from the same threads and a raised one-way lip on its near (back) edge.
// Code-drawn, baked once per level into the tiles picture (escape.ts bakeTiles): nothing here runs per frame.
//
// The band's forward direction comes from ONE pure function, bandForward(lvl): chevrons, the lip side and (step 10)
// the respawn facing all read it, so they never disagree. Until step 10's route-order normal lands it is taken from
// the road's walking distance to the exit E (forward is where that distance drops); step 10 swaps the source here.

import { bandForwardAt, type BandGeom } from "./shroomOneWay";

/** A checkpoint band: its tiles [col, row] and its forward direction (a unit axis step: fx, fy in -1..1). */
export type Band = { tiles: [number, number][]; fx: number; fy: number };

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const open = (rows: string[], c: number, r: number) => { const ch = rows[r]?.[c]; return ch !== undefined && ch !== "#"; };

/** Walking distance (in tiles, 4-way over every non-void tile) from each tile to the nearest exit E; -1: no way. */
export function exitDistance(rows: string[]): Int32Array {
  const H = rows.length, W = rows[0]?.length ?? 0, d = new Int32Array(W * H).fill(-1), q: number[] = [];
  rows.forEach((row, r) => { for (let c = 0; c < W; c++) if (row[c] === "E") { d[r * W + c] = 0; q.push(r * W + c); } });
  for (let i = 0; i < q.length; i++) {
    const k = q[i], c = k % W, r = (k - c) / W;
    for (const [dc, dr] of DIRS) {
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= W || rr >= H || !open(rows, cc, rr) || d[rr * W + cc] >= 0) continue;
      d[rr * W + cc] = d[k] + 1; q.push(rr * W + cc);
    }
  }
  return d;
}

/**
 * The level's checkpoint bands (4-connected groups of C tiles) and each one's forward direction: the axis step whose
 * road beyond the band is nearest the exit (fallback +x when the band touches no road, e.g. a test map).
 */
export function bandForward(lvl: { map: string[]; bd?: readonly BandGeom[]; t?: number }): Band[] {
  const rows = lvl.map, H = rows.length, W = rows[0]?.length ?? 0;
  const dist = exitDistance(rows), seen = new Uint8Array(W * H), bands: Band[] = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if (rows[r][c] !== "C" || seen[r * W + c]) continue;
    const tiles: [number, number][] = [[c, r]];
    seen[r * W + c] = 1;
    for (let i = 0; i < tiles.length; i++) for (const [dc, dr] of DIRS) {
      const cc = tiles[i][0] + dc, rr = tiles[i][1] + dr;
      if (rows[rr]?.[cc] === "C" && !seen[rr * W + cc]) { seen[rr * W + cc] = 1; tiles.push([cc, rr]); }
    }
    let best: [number, number] = [1, 0], bestD = Infinity;
    for (const [dc, dr] of DIRS) for (const [tc, tr] of tiles) { // the road just past the band, each way
      const cc = tc + dc, rr = tr + dr;
      if (!open(rows, cc, rr) || rows[rr][cc] === "C") continue;
      const v = dist[rr * W + cc];
      if (v >= 0 && v < bestD) { bestD = v; best = [dc, dr]; }
    }
    // step 10: the server's route-order normal (static `bd`) wins when the level has it
    const T = lvl.t ?? 32, srv = bandForwardAt(lvl.bd, (c + .5) * T, (r + .5) * T);
    if (srv) best = srv;
    bands.push({ tiles, fx: best[0], fy: best[1] });
  }
  return bands;
}

/** One chevron on a band tile centred at (cx, cy), pointing (fx, fy): 0.6 T across, 0.35 T deep (brief). */
export function chevron(cx: number, cy: number, fx: number, fy: number, T: number) {
  const half = 0.175 * T, wide = 0.3 * T, px = -fy, py = fx; // (px, py): across the band
  return {
    tip: [cx + fx * half, cy + fy * half] as [number, number],
    left: [cx - fx * half + px * wide, cy - fy * half + py * wide] as [number, number],
    right: [cx - fx * half - px * wide, cy - fy * half - py * wide] as [number, number],
  };
}

/** The band's palette (brief): path purple lifted, pale lilac threads, cool PATCH hues only (never the warm hazards). */
export const BAND = {
  base: "#4b2168", // the path purple #3a1552, lifted
  lip: "#7a3fa0", // the lip's top face: a bright lilac ridge, clearly lighter than the mat
  crest: "#efe4ff", // the dense pale threads along its crest
  drop: "#1e0b2c", // its drop face (the backward side)
  thread: "#e9dcff",
  core: "#f4ecff", // chevron threads
  halo: "#3ddc84", // chevron halo (teal)
  haloStroke: "rgba(61,220,132,.55)", // the chevron's halo stroke
  beads: ["#3ddc84", "#2f80ff", "#a64dff"],
};

/** A small seeded generator (the bake is the same every time for a level). */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type G = CanvasRenderingContext2D;

/** A branching thread from (x, y) heading `a`: a few short wobbling segments, sometimes forking. */
function thread(g: G, rnd: () => number, x: number, y: number, a: number, len: number, depth: number) {
  g.moveTo(x, y);
  const steps = 3 + Math.floor(rnd() * 3), seg = len / steps;
  for (let k = 0; k < steps; k++) {
    a += (rnd() - 0.5) * 1.1;
    x += Math.cos(a) * seg; y += Math.sin(a) * seg;
    g.lineTo(x, y);
    if (depth > 0 && rnd() < 0.35) { thread(g, rnd, x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.7), len * 0.55, depth - 1); g.moveTo(x, y); }
  }
}

/**
 * Draws every band onto the baked tiles picture `g` (1 unit = 1 px, tile size T). `markersOnly` (over a 3D board):
 * no stone fill, the threads, chevrons and lip on a transparent background. Call it after the path tiles and before
 * Shroom World's raised glowing edges, so the band tucks under the wall edge.
 */
export function drawBands(g: G, rows: string[], T: number, bands: Band[], markersOnly = false) {
  const isC = (c: number, r: number) => rows[r]?.[c] === "C";
  const road = (c: number, r: number) => open(rows, c, r) && !isC(c, r);
  const lipD = 0.2 * T, fray = 0.18 * T;
  bands.forEach((b, bi) => {
    const { fx, fy } = b, rnd = rng(0x5eed + bi * 7919 + b.tiles[0][0] * 131 + b.tiles[0][1] * 977);
    // where the threads may go: the band, plus the fray strip on the forward side over the road
    const area = () => {
      g.beginPath();
      for (const [c, r] of b.tiles) {
        g.rect(c * T, r * T, T, T);
        if (road(c + fx, r + fy)) {
          const x = fx > 0 ? (c + 1) * T : fx < 0 ? c * T - fray : c * T, y = fy > 0 ? (r + 1) * T : fy < 0 ? r * T - fray : r * T;
          g.rect(x, y, fx ? fray : T, fy ? fray : T);
        }
      }
    };
    // 1. spore stone: the lifted path purple, mottled
    if (!markersOnly) {
      for (const [c, r] of b.tiles) {
        g.fillStyle = BAND.base; g.fillRect(c * T, r * T, T, T);
        for (let k = 0; k < 5; k++) {
          g.fillStyle = rnd() < 0.5 ? "rgba(20,4,34,.22)" : "rgba(120,70,170,.16)";
          g.beginPath(); g.ellipse(c * T + rnd() * T, r * T + rnd() * T, 3 + rnd() * 6, 2 + rnd() * 5, rnd() * 3, 0, Math.PI * 2); g.fill();
        }
      }
    }
    g.save();
    area(); g.clip();
    // 2. the mycelium web: a soft halo pass, then the fine pale threads (1-2 u)
    const web = (R: () => number) => {
      g.beginPath();
      for (const [c, r] of b.tiles) for (let k = 0; k < 7; k++) thread(g, R, c * T + R() * T, r * T + R() * T, R() * Math.PI * 2, 0.45 * T + R() * 0.3 * T, 2);
      for (const [c, r] of b.tiles) if (road(c + fx, r + fy)) { // the frayed forward edge: threads reaching out onto the path
        for (let k = 0; k < 6; k++) {
          const s = R() * T, x = fx > 0 ? (c + 1) * T - 3 : fx < 0 ? c * T + 3 : c * T + s, y = fy > 0 ? (r + 1) * T - 3 : fy < 0 ? r * T + 3 : r * T + s;
          thread(g, R, x, y, Math.atan2(fy, fx) + (R() - 0.5) * 1.2, 0.1 * T + R() * 0.12 * T, 1);
        }
      }
    };
    const webSeed = Math.floor(rnd() * 1e9); // both passes draw the same web
    g.lineCap = "round"; g.lineJoin = "round";
    g.shadowColor = "rgba(200,170,255,.8)"; g.shadowBlur = 5;
    g.strokeStyle = "rgba(233,220,255,.2)"; g.lineWidth = 2.4;
    web(rng(webSeed)); g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = BAND.thread; g.globalAlpha = 0.45; g.lineWidth = 1;
    web(rng(webSeed)); g.stroke();
    g.globalAlpha = 1;
    // 3. spore beads, cool hues, softly glowing
    for (const [c, r] of b.tiles) for (let k = 0; k < 6; k++) {
      const col = BAND.beads[Math.floor(rnd() * 3)];
      g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 4;
      g.beginPath(); g.arc(c * T + 2 + rnd() * (T - 4), r * T + 2 + rnd() * (T - 4), 0.9 + rnd() * 0.8, 0, Math.PI * 2); g.fill();
    }
    g.shadowBlur = 0;
    g.restore();
    // 4. the one-way lip along the back edge: a cast shadow and a dark drop face on the path behind, a lighter top
    for (const [c, r] of b.tiles) {
      if (!road(c - fx, r - fy)) continue; // the band's back edge meets the road here
      const bx = fx > 0 ? c * T : fx < 0 ? (c + 1) * T : c * T, by = fy > 0 ? r * T : fy < 0 ? (r + 1) * T : r * T;
      const strip = (from: number, to: number) => { // a strip from `from` to `to` units forward of the back edge, across the tile
        const a = Math.min(from, to), d = Math.abs(to - from);
        if (fx) g.fillRect(bx + fx * (fx > 0 ? a : a + d), by, d, T);
        else g.fillRect(bx, by + fy * (fy > 0 ? a : a + d), T, d);
      };
      // behind: a soft cast shadow (~0.13 T) on the path, then the dark drop face of the step up (as the walls' raised edge)
      const sh = 0.13 * T, drop = 0.08 * T;
      for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(6,0,14,${0.06 + k * 0.07})`; strip(-drop - sh + (k * sh) / 6, -drop - sh + ((k + 1) * sh) / 6); }
      g.fillStyle = BAND.drop; strip(-drop, 0);
      g.fillStyle = "rgba(0,0,0,.35)"; strip(-drop, -drop + 0.8); // the foot of the drop face
      // the top: a bright lilac ridge, clearly lighter than the mat, lit along its back crest
      g.fillStyle = BAND.lip; strip(0, lipD);
      g.fillStyle = "rgba(225,195,255,.75)"; strip(0.4, 1.8); // the lit crest
      g.fillStyle = "rgba(20,4,34,.55)"; strip(lipD - 1.2, lipD); // where the ridge meets the mat
      g.save();
      g.beginPath(); if (fx) g.rect(fx > 0 ? bx : bx - lipD, by, lipD, T); else g.rect(bx, fy > 0 ? by : by - lipD, T, lipD); g.clip();
      g.lineCap = "round"; g.strokeStyle = BAND.crest; g.shadowColor = BAND.thread; g.shadowBlur = 3;
      g.globalAlpha = 0.8; g.lineWidth = 0.8; g.beginPath(); // dense pale threads matted along the crest
      const along = Math.atan2(fx, -fy); // across the road, along the ridge
      for (let k = 0; k < 14; k++) {
        const s0 = rnd() * T, d0 = 0.5 + rnd() * (lipD - 1.5), x = fx ? bx + fx * d0 : bx + s0, y = fy ? by + fy * d0 : by + s0;
        thread(g, rnd, x, y, along + (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.5, 0.3 * T, 1);
      }
      g.stroke(); g.shadowBlur = 0; g.globalAlpha = 1;
      g.restore();
    }
    // 5. forward chevrons, one per tile, grown from the same threads: a teal halo, then ragged bright cores
    for (const [c, r] of b.tiles) {
      const { tip, left, right } = chevron((c + 0.5) * T + fx * 0.06 * T, (r + 0.5) * T + fy * 0.06 * T, fx, fy, T);
      g.save();
      g.lineCap = "round"; g.lineJoin = "round";
      g.shadowColor = BAND.halo; g.shadowBlur = 8;
      g.strokeStyle = BAND.haloStroke; g.lineWidth = 0.14 * T;
      g.beginPath(); g.moveTo(left[0], left[1]); g.lineTo(tip[0], tip[1]); g.lineTo(right[0], right[1]); g.stroke();
      // each arm a bundle of threads: together at the apex, diverging and frayed towards the arm's end, each strand
      // tapering (thinner, dimmer) outwards, with its own width and brightness
      g.shadowBlur = 2; g.shadowColor = BAND.core; g.strokeStyle = BAND.core;
      const px = -fy, py = fx; // across the band
      for (const end of [left, right]) for (let k = 0; k < 6; k++) {
        const spread = (rnd() - 0.5) * 0.16 * T, near = (rnd() - 0.5) * 0.04 * T, bow = (rnd() - 0.5) * 0.05 * T;
        const reach = 1 + (rnd() - 0.3) * 0.18; // some strands stop short, some run past the end (frayed tips)
        const w0 = 0.9 + rnd() * 0.8, a0 = 0.55 + rnd() * 0.45;
        const ox = tip[0] + near * px, oy = tip[1] + near * py; // strands meet (almost) at the apex
        const ex = tip[0] + (end[0] - tip[0]) * reach, ey = tip[1] + (end[1] - tip[1]) * reach;
        // the arm's own sideways direction (perpendicular to the arm), for the spread at its end
        const ax = end[0] - tip[0], ay = end[1] - tip[1], al = Math.hypot(ax, ay) || 1, nx = -ay / al, ny = ax / al;
        const N = 6;
        for (let i = 0; i < N; i++) {
          const t0 = i / N, t1 = (i + 1) / N;
          const pt = (t: number) => {
            const sp = spread * t * t, bw = bow * Math.sin(Math.PI * t);
            return [ox + (ex - ox) * t + nx * (sp + bw), oy + (ey - oy) * t + ny * (sp + bw)];
          };
          const [x0, y0] = pt(t0), [x1, y1] = pt(t1), taper = 1 - 0.75 * t1;
          g.lineWidth = w0 * taper; g.globalAlpha = a0 * (0.45 + 0.55 * (1 - t0));
          g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        }
      }
      g.shadowBlur = 0; g.lineWidth = 0.5; g.globalAlpha = 0.5; g.beginPath(); // a few loose fibres off each arm's end
      for (const end of [left, right]) for (let k = 0; k < 3; k++) thread(g, rnd, end[0], end[1], Math.atan2(end[1] - tip[1], end[0] - tip[0]) + (rnd() - 0.5) * 1.6, 0.1 * T, 0);
      g.stroke(); g.globalAlpha = 1;
      g.restore();
    }
  });
}

