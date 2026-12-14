// Bling My Grunt ground review (art brief docs/art/bling-my-grunt.md, review images + check (d)). A recording of the
// real server game (record.py: ring8, 1 reviewer + 7 bots) replayed through the real client (bling.ts), muted, with
// ?perf=1 so the view box is readable. shoot.mjs drives it over CDP:
//   __at(dx, dy, wheel): from the reviewer's Garage, pan (arrow keys, world units) and zoom (wheel notches, < 0 = in)
//   __grey(): the check (d) table from the frame on screen (needs the 10 Garages baked: run at max zoom per base)
// Run: python3 record.py .out/ring8.json; copy warrok.glb to .out/art/ (gitignored); start the dev server
// (npm run dev); node shoot.mjs --out <dir>.
import * as THREE from "three";
import "../../src/style.css";
import bling from "../../src/games/bling";
import { watchCanvasSize } from "../../src/games/types";
import { buildMask, DressMask, GRASS, BLOCK } from "../../src/games/blingDressing";
import { roadCentre, ROAD_HW } from "../../src/games/blingMap";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/bling-ground-review/.out/art/"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const W = window as any;
let now = 1_000_000;

async function run() {
  const data = await (await fetch("/tools/bling-ground-review/.out/ring8.json")).json();
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  watchCanvasSize(canvas);
  const g2 = canvas.getContext("2d", { willReadFrequently: true })!;
  const client = bling({ canvas, g2, hud: document.getElementById("hud")!, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any);
  const snaps: any[] = data.snaps, t0 = snaps[0].t;
  for (const s of snaps) client.state(s.g, [], s === snaps[0] ? data.static : undefined, now + (s.t - t0) * 1000);
  now += (snaps[snaps.length - 1].t - t0) * 1000;
  const frame = (ms = 16) => { now += ms; client.frame(now); };
  const settle = async (n = 90) => { for (let k = 0; k < n; k++) { frame(); if (k % 6 === 0) await wait(30); } };
  await settle(60);
  for (let k = 0; k < 40; k++) { frame(); await wait(200); } // models and atlases load in real time
  const key = (k: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { key: k }));
  W.__at = async (dx: number, dy: number, wheel: number) => {
    key(" ", true); key(" ", false); frame();
    const notches = Math.abs(wheel);
    for (let k = 0; k < notches; k++) canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: wheel < 0 ? -100 : 100, clientX: canvas.clientWidth / 2, clientY: canvas.clientHeight / 2, cancelable: true }));
    frame();
    const zoom = () => { const v = W.__view; return canvas.width / (v[2] - v[0]); }; // px per unit
    for (const [k, d] of [["ArrowRight", dx], ["ArrowDown", dy]] as [string, number][]) {
      if (!d) continue;
      const kk = d > 0 ? k : k === "ArrowRight" ? "ArrowLeft" : "ArrowUp";
      const per = 1100 * 0.05 / (zoom() / (canvas.height / 1100)); // PAN * dt / cam.zoom, approximately
      key(kk, true);
      for (let n = Math.round(Math.abs(d) / Math.max(1, per)); n > 0; n--) frame(50);
      key(kk, false);
    }
    await settle(120);
    return W.__view;
  };
  /** Mean grey (0.299 R + 0.587 G + 0.114 B, 0-1) of the frame's pixels in a world rect. */
  const meanGrey = (x0: number, y0: number, x1: number, y1: number) => {
    const v = W.__view, k = canvas.width / (v[2] - v[0]);
    const sx = Math.round((x0 - v[0]) * k), sy = Math.round((y0 - v[1]) * k), sw = Math.round((x1 - x0) * k), sh = Math.round((y1 - y0) * k);
    const d = g2.getImageData(sx, sy, Math.max(1, sw), Math.max(1, sh)).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    return s / (d.length / 4) / 255;
  };
  /** Team-coloured pixels inside a screen rect: mean grey of the pixels whose hue/chroma match `hex`. */
  const teamGrey = (hex: string, sx: number, sy: number, sw: number, sh: number) => {
    const c = new THREE.Color().setStyle(hex, THREE.SRGBColorSpace), hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl, THREE.SRGBColorSpace); c.convertLinearToSRGB();
    const d = g2.getImageData(sx, sy, sw, sh).data, px = new THREE.Color(), p = { h: 0, s: 0, l: 0 };
    let s = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      px.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace); px.getHSL(p, THREE.SRGBColorSpace);
      const dh = Math.min(Math.abs(p.h - hsl.h), 1 - Math.abs(p.h - hsl.h));
      const pale = hsl.s < 0.5 && hsl.l > 0.8; // the near-white team: by RGB distance, not hue
      const hit = pale ? Math.hypot(d[i] - c.r * 255, d[i + 1] - c.g * 255, d[i + 2] - c.b * 255) < 70 && p.l > 0.6 : dh < 0.045 && p.s > 0.5 && p.l > 0.12;
      if (hit) { s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n++; }
    }
    return { grey: n ? s / n / 255 : null, px: n };
  };
  W.__meanGrey = meanGrey; W.__teamGrey = teamGrey; W.__frame = frame; W.__settle = settle;
  W.__static = data.static; W.__bases = snaps[snaps.length - 1].g.bases;
  /** Give bases other team colours (the 2 colours no seat of 8 uses); `spot` [x, y] stands the reviewer's grunts in a
   *  little block there (away from the Garage sprite, for the team-mark measurement). */
  W.__recolour = (map: Record<string, number>, spot?: [number, number]) => {
    const last = snaps[snaps.length - 1];
    const g = JSON.parse(JSON.stringify(last.g));
    for (const b of g.bases) if (b.id in map) b.c = map[b.id];
    if (spot) g.units.filter((u: any) => u[1] === "p1").forEach((u: any, k: number) => { u[2] = spot[0] + (k % 3) * 45; u[3] = spot[1] + Math.floor(k / 3) * 45; u[5] = 0; });
    for (let k = 0; k < 3; k++) { now += 70; client.state(g, [], undefined, now); }
    return g.bases.map((b: any) => [b.id, b.c]);
  };
  // the grounds by world position: grass (the dressing mask's GRASS), yard earth (inside a plot, off the walls, the
  // Garage and the paths), path (within 0.6 x ROAD_HW of a route's centre line)
  const st = data.static, mask = buildMask(st), road = new DressMask(st.size);
  for (const r of st.roads ?? []) for (const [x, y] of roadCentre(r)) road.block(x, y, ROAD_HW * 0.6);
  const kind = (x: number, y: number): number => {
    if (road.at(x, y) === BLOCK) return 2;
    if (mask.at(x, y) === GRASS) return 0;
    for (const [px, py, w, h] of st.plots) {
      if (x < px + 40 || y < py + 40 || x > px + w - 40 || y > py + h - 40) continue;
      const cx = px + w / 2, cy = py + h / 2;
      if (Math.abs(x - cx) < 270 && Math.abs(y - cy) < 300) return -1; // the Garage + its baked shadow
      return 1;
    }
    return -1;
  };
  /** Mean grey of grass, yard earth and path over the whole frame on screen (team-coloured pixels left out). */
  W.__grounds = (near = Infinity) => { // near: only pixels within `near` units of your Garage (inside your sight, no fog)
    const me = W.__bases.find((b: any) => b.id === "p1");
    const v = W.__view, k = canvas.width / (v[2] - v[0]);
    const d = g2.getImageData(0, 0, canvas.width, canvas.height).data, sum = [0, 0, 0], n = [0, 0, 0];
    for (let sy = 0; sy < canvas.height; sy += 2) for (let sx = 0; sx < canvas.width; sx += 2) {
      const wx = v[0] + sx / k, wy = v[1] + sy / k;
      if (Math.hypot(wx - me.x, wy - me.y) > near) continue;
      const t = kind(wx, wy);
      if (t < 0) continue;
      const i = (sy * canvas.width + sx) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 110) continue; // a saturated team colour, not ground
      sum[t] += 0.299 * r + 0.587 * g + 0.114 * b; n[t]++;
    }
    return { grass: n[0] ? sum[0] / n[0] / 255 : null, earth: n[1] ? sum[1] / n[1] / 255 : null, path: n[2] ? sum[2] / n[2] / 255 : null, px: n };
  };
  /** Screen rect of a world rect on the current frame. */
  W.__toScreen = (x0: number, y0: number, x1: number, y1: number) => {
    const v = W.__view, k = canvas.width / (v[2] - v[0]);
    return [Math.round((x0 - v[0]) * k), Math.round((y0 - v[1]) * k), Math.round((x1 - x0) * k), Math.round((y1 - y0) * k)];
  };
  W.__ready = true;
}
run().catch((e) => { W.__error = String(e?.stack ?? e); });
