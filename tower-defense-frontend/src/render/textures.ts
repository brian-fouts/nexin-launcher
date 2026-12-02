// Procedural textures painted on canvases: the ground (grass, path, banks), water normals, particle sprite.
import { shorePolygon } from "../game/lakes";
import * as THREE from "three";
import { rng } from "../game/geometry";
import type { GameMap, Point } from "../game/protocol";

export const GROUND_PX = 2048;

function strokePolyline(ctx: CanvasRenderingContext2D, pts: Point[], toPx: (p: Point) => [number, number]) {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const [x, y] = toPx(p);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

/** The painted ground for the playable square: grass with variation, the dirt road, river banks, shade under trees. */
export function paintGround(map: GameMap): HTMLCanvasElement {
  // The painted ground is a square as wide as the map, centred on it (the map is wider than it is deep).
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const size = maxX - minX;
  const z0 = (minZ + maxZ) / 2 - size / 2;
  const W = GROUND_PX;
  const sx = W / size;
  const toPx = (p: Point): [number, number] => [(p[0] - minX) * sx, (p[1] - z0) * sx];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = W;
  const ctx = canvas.getContext("2d")!;
  const rand = rng(map.seed * 101 + 3);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Grass base and broad tonal variation.
  ctx.fillStyle = "#5c9442";
  ctx.fillRect(0, 0, W, W);
  const greens = ["#4f8a3a", "#6aa34b", "#78ad52", "#558e3c", "#82b45a", "#4a7f36"];
  for (let i = 0; i < 1400; i++) {
    const x = rand() * W;
    const y = rand() * W;
    const r = 20 + rand() * 120;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = greens[Math.floor(rand() * greens.length)];
    g.addColorStop(0, c + "40");
    g.addColorStop(1, c + "00");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Sunny meadows.
  for (let i = 0; i < 14; i++) {
    const x = rand() * W;
    const y = rand() * W;
    const r = 120 + rand() * 220;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(190,210,110,0.16)");
    g.addColorStop(1, "rgba(190,210,110,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Grain.
  for (let i = 0; i < 60000; i++) {
    ctx.fillStyle = rand() < 0.5 ? "rgba(30,60,20,0.18)" : "rgba(170,210,120,0.14)";
    ctx.fillRect(rand() * W, rand() * W, 1 + rand() * 2, 1 + rand() * 2);
  }

  // Shade under trees (soft contact shadow) and around rocks.
  for (const [x, z, r] of map.trees) {
    const [px, py] = toPx([x, z]);
    const rr = r * sx * 1.9;
    const g = ctx.createRadialGradient(px, py, 0, px, py, rr);
    g.addColorStop(0, "rgba(22,48,18,0.55)");
    g.addColorStop(1, "rgba(22,48,18,0)");
    ctx.fillStyle = g;
    ctx.fillRect(px - rr, py - rr, rr * 2, rr * 2);
  }

  // Road: soft dark verge, packed dirt, worn lighter middle, ruts and pebbles.
  const hw = map.path.halfWidth;
  ctx.save();
  ctx.filter = "blur(6px)";
  ctx.strokeStyle = "rgba(60,45,25,0.55)";
  ctx.lineWidth = (hw * 2 + 3.5) * sx;
  strokePolyline(ctx, map.path.points, toPx);
  ctx.restore();
  ctx.strokeStyle = "#a9814f";
  ctx.lineWidth = hw * 2 * sx;
  strokePolyline(ctx, map.path.points, toPx);
  ctx.save();
  ctx.filter = "blur(8px)";
  ctx.strokeStyle = "rgba(214,178,122,0.75)";
  ctx.lineWidth = hw * 1.1 * sx;
  strokePolyline(ctx, map.path.points, toPx);
  ctx.restore();
  const pts = map.path.points;
  for (const off of [-0.42, 0.42]) {
    const shifted: Point[] = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      return [p[0] - (dz / l) * hw * off, p[1] + (dx / l) * hw * off];
    });
    ctx.save();
    ctx.filter = "blur(2px)";
    ctx.strokeStyle = "rgba(110,80,45,0.35)";
    ctx.lineWidth = 1.4 * sx;
    strokePolyline(ctx, shifted, toPx);
    ctx.restore();
  }
  for (let i = 0; i < 5000; i++) {
    const p = pts[Math.floor(rand() * pts.length)];
    const a = rand() * Math.PI * 2;
    const d = rand() * hw * 0.95;
    const [px, py] = toPx([p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d]);
    const r = 0.6 + rand() * 1.8;
    ctx.fillStyle = rand() < 0.5 ? "rgba(120,95,65,0.6)" : "rgba(225,205,165,0.55)";
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Water banks: sand, wet mud, deep bed (the water mesh sits on top, translucent).
  const rh = map.river.halfWidth;
  const bank = (width: number, style: string, blur: number) => {
    ctx.save();
    ctx.filter = `blur(${blur}px)`;
    ctx.strokeStyle = style;
    ctx.fillStyle = style;
    ctx.lineWidth = width * sx;
    strokePolyline(ctx, map.river.points, toPx);
    map.lakes.forEach((lake, i) => {  // the same wobbly shore as the water mesh (game/lakes.ts)
      const pts = shorePolygon(lake, i, width / 2 - rh);
      ctx.beginPath();
      pts.forEach((p, k) => {
        const [px, py] = toPx(p);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  };
  bank(rh * 2 + 7, "rgba(201,184,131,0.9)", 6);
  bank(rh * 2 + 2.5, "#6f6040", 3);
  bank(rh * 2 - 1, "#2d5560", 5);
  bank(rh * 2 - 7, "#1d3f4f", 8);

  // Castle forecourt: flagstones.
  {
    const c = map.castle;
    const [px, py] = toPx([c.x, c.z]);
    const r = (c.r + 7) * sx;
    const g = ctx.createRadialGradient(px, py, r * 0.6, px, py, r);
    g.addColorStop(0, "#a39b8e");
    g.addColorStop(1, "rgba(163,155,142,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Monster gate: scorched earth.
  {
    const [px, py] = toPx([map.spawn.x, map.spawn.z]);
    const r = 22 * sx;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, "rgba(40,22,40,0.85)");
    g.addColorStop(0.6, "rgba(60,40,50,0.35)");
    g.addColorStop(1, "rgba(60,40,50,0)");
    ctx.fillStyle = g;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }
  // Fade the square's border into the surrounding ground colour.
  const edge = 40;
  for (const [x0, y0, x1, y1] of [[0, 0, 0, edge], [0, W, 0, W - edge], [0, 0, edge, 0], [W, 0, W - edge, 0]]) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(74,120,54,1)");
    g.addColorStop(1, "rgba(74,120,54,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, W);
  }
  return canvas;
}

/** Tileable water normal map from summed integer-frequency waves. */
export function waterNormals(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const rand = rng(99);
  const waves = Array.from({ length: 14 }, () => ({
    kx: Math.floor(rand() * 9) - 4 || 1, ky: Math.floor(rand() * 9) - 4 || 2, ph: rand() * Math.PI * 2, a: 0.3 + rand(),
  }));
  const h = (x: number, y: number) =>
    waves.reduce((s, w) => s + w.a * Math.sin(((w.kx * x + w.ky * y) / size) * Math.PI * 2 + w.ph), 0);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = h(x + 1, y) - h(x - 1, y);
      const dy = h(x, y + 1) - h(x, y - 1);
      const n = new THREE.Vector3(-dx * 0.6, -dy * 0.6, 1).normalize();
      const i = (y * size + x) * 4;
      img.data[i] = (n.x * 0.5 + 0.5) * 255;
      img.data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      img.data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Soft round sprite for particles. */
export function softDot(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.75)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** Swirl for the monster gate. */
export function portalSwirl(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, "#f3c6ff");
  g.addColorStop(0.25, "#9c3dd6");
  g.addColorStop(0.7, "#2a0b3d");
  g.addColorStop(1, "#0a0210");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = "lighter";
  for (let arm = 0; arm < 5; arm++) {
    ctx.beginPath();
    for (let t = 0; t < 1; t += 0.01) {
      const a = arm * ((Math.PI * 2) / 5) + t * 5;
      const r = t * 120;
      const x = 128 + Math.cos(a) * r;
      const y = 128 + Math.sin(a) * r;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = "rgba(220,140,255,0.35)";
    ctx.lineWidth = 7;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const MASK_PX = 1024;

/**
 * Where each photo texture goes on the playable square (render/ground.ts blends them):
 * red = dirt road, green = sand/mud banks around water, blue = forest floor (leaf litter under and around trees).
 * Grass is what's left. Soft edges so surfaces blend like real ground does.
 */
export function paintMask(map: GameMap): HTMLCanvasElement {
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const size = maxX - minX;
  const z0 = (minZ + maxZ) / 2 - size / 2;
  const W = MASK_PX;
  const sx = W / size;
  const toPx = (p: Point): [number, number] => [(p[0] - minX) * sx, (p[1] - z0) * sx];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = W;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, W);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalCompositeOperation = "lighter"; // channels add up independently

  // Forest floor: soft pools under every tree, merging into continuous litter in the woods.
  for (const [x, z, r] of map.trees) {
    const [px, py] = toPx([x, z]);
    const rr = r * sx * 2.4;
    const g = ctx.createRadialGradient(px, py, 0, px, py, rr);
    g.addColorStop(0, "rgba(0,0,255,0.75)");
    g.addColorStop(1, "rgba(0,0,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(px - rr, py - rr, rr * 2, rr * 2);
  }

  // Banks: a wide soft band around the river and every lake (the water mesh covers the middle).
  const rh = map.river.halfWidth;
  ctx.save();
  ctx.filter = `blur(${Math.max(2, 2.2 * sx)}px)`;
  ctx.strokeStyle = ctx.fillStyle = "rgb(0,255,0)";
  ctx.lineWidth = (rh * 2 + 5) * sx;
  strokePolyline(ctx, map.river.points, toPx);
  map.lakes.forEach((lake, i) => {
    const pts = shorePolygon(lake, i, 2.5);
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(...toPx(p)) : ctx.lineTo(...toPx(p))));
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();

  // Road: packed dirt with a soft worn verge.
  const hw = map.path.halfWidth;
  ctx.globalCompositeOperation = "source-over";
  ctx.save();
  ctx.filter = `blur(${Math.max(2, 1.2 * sx)}px)`;
  ctx.strokeStyle = "rgba(255,0,0,0.55)";
  ctx.lineWidth = (hw * 2 + 2.2) * sx;
  strokePolyline(ctx, map.path.points, toPx);
  ctx.restore();
  ctx.save();
  ctx.filter = `blur(${Math.max(1, 0.35 * sx)}px)`;
  ctx.strokeStyle = "rgb(255,0,0)";
  ctx.lineWidth = hw * 2 * sx;
  strokePolyline(ctx, map.path.points, toPx);
  ctx.restore();
  return canvas;
}
