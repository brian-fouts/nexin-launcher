// Review images of Castle Squabble's Catapult Wagon (docs/art/README.md "Vehicles"): its four clips (moving, firing,
// hit, destroyed) as frame strips, in two side colours, beside an Orc Grunt and a building, at 3 px per game unit, drawn
// exactly as the game draws them (castle.ts: paving, baked building sprite, CastleUnits' 3D layer over it).
//
// Run: copy the private Orc Grunt (art package game LOD) to tools/wagon-review/.out/art/warrok.glb (gitignored), start
// the arcade-frontend dev server, open /tools/wagon-review/index.html; when done, window.__review and
// <pre id="out"> hold { name: PNG data URL } (e.g. headless Chrome --dump-dom, then save.py).
import * as THREE from "three";
import { CastleUnits, type UnitDraw } from "../../src/games/castleUnits";
import { CastleBuildings } from "../../src/games/castleBuildings";
import { imageUnits } from "../../src/games/castleBuildingsLogic";
import { pavingFill, pavingReady, pavingTone } from "../../src/games/castleGround";
import { PAD } from "../../src/games/castleUnitsLogic";
import { COLORS } from "../../src/util";

// the private character models come from the review's own (gitignored) copy
THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/wagon-review/.out/art/"));

const W = 400, H = 230, S = 2.5; // field (game units) and px per unit
const RED = 0, BLUE = 1; // palette indices: side 0 red, side 1 blue
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Frame = { t: number; label: string };
type Scene = {
  name: string; title: string; frames: Frame[];
  /** the units at time t (game units) */
  units: (t: number) => UnitDraw[];
  /** things that happen at a time (fire, die) */
  events?: { t: number; run: (u: CastleUnits) => void }[];
};

const grunt = (t: number): UnitDraw => ({ id: 1, kind: "footman", tm: 0, x: 150 + 0 * t, y: 175, fight: false, col: COLORS[RED] });
const scenes: Scene[] = [
  { name: "wagon_move", title: "Catapult Wagon: move (wheels roll at its speed, slight bob)", frames: [{ t: 0.4, label: "0.4 s" }, { t: 0.8, label: "0.8 s" }, { t: 1.2, label: "1.2 s" }],
    units: (t) => [grunt(t),
      { id: 10, kind: "catapult", tm: 0, x: 200 + 45 * t, y: 110, fight: false, hp: 1, col: COLORS[RED] },
      { id: 11, kind: "catapult", tm: 1, x: 360 - 45 * t, y: 175, fight: false, hp: 1, col: COLORS[BLUE] }] },
  { name: "wagon_fire", title: "Catapult Wagon: attack (arm swings up, boulder lobs to its target)", frames: [{ t: 0.1, label: "0.1 s" }, { t: 0.3, label: "0.3 s" }, { t: 0.6, label: "0.6 s" }, { t: 1.4, label: "1.4 s (winched back)" }],
    units: () => [grunt(0),
      { id: 10, kind: "catapult", tm: 0, x: 220, y: 110, fight: true, hp: 1, col: COLORS[RED] },
      { id: 11, kind: "catapult", tm: 1, x: 330, y: 185, fight: true, hp: 1, col: COLORS[BLUE] }],
    events: [{ t: 0, run: (u) => { u.fired(220, 110, 390, 60); u.fired(330, 185, 30, 200); } }] },
  { name: "wagon_hit", title: "Catapult Wagon: hit (shake)", frames: [{ t: 0.03, label: "0.03 s" }, { t: 0.07, label: "0.07 s" }, { t: 0.4, label: "0.4 s (settled)" }],
    units: (t) => [grunt(t),
      { id: 10, kind: "catapult", tm: 0, x: 220, y: 110, fight: false, hp: t > 0 ? 0.6 : 1, col: COLORS[RED] },
      { id: 11, kind: "catapult", tm: 1, x: 330, y: 175, fight: false, hp: t > 0 ? 0.5 : 1, col: COLORS[BLUE] }] },
  { name: "wagon_die", title: "Catapult Wagon: destroyed (breaks apart, wreck lies, then fades)", frames: [{ t: 0.25, label: "0.25 s" }, { t: 0.6, label: "0.6 s" }, { t: 2, label: "2 s (wreck)" }],
    units: (t) => [grunt(t), ...(t < 0 ? [
      { id: 10, kind: "catapult", tm: 0, x: 220, y: 110, fight: false, hp: 0.1, col: COLORS[RED] },
      { id: 11, kind: "catapult", tm: 1, x: 330, y: 175, fight: false, hp: 0.1, col: COLORS[BLUE] }] : [])],
    events: [{ t: 0, run: (u) => { u.died(10, "catapult"); u.died(11, "catapult"); } }] },
];

function label(g: CanvasRenderingContext2D, s: string, x: number, y: number, px = 14) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.font = `${px}px sans-serif`; g.fillStyle = "#fff";
  g.strokeStyle = "#000"; g.lineWidth = 3; g.strokeText(s, x, y); g.fillText(s, x, y); g.restore();
}

async function run() {
  const out: Record<string, string> = {};
  const towers = new CastleBuildings();
  for (let i = 0; i < 600 && !(towers.ready && pavingReady()); i++) await wait(50);
  let bld: HTMLCanvasElement | null = null;
  for (let i = 0; i < 200 && !bld; i++) { bld = towers.get("barracks", RED); if (!bld) await wait(20); }
  const U = imageUnits();
  for (const sc of scenes) {
    const units = new CastleUnits();
    for (let i = 0; i < 600 && !(units.has("catapult") && units.has("footman")); i++) await wait(50);
    const fw = W * S, fh = H * S, head = 26;
    const c = document.createElement("canvas");
    c.width = fw * sc.frames.length + 8 * (sc.frames.length - 1); c.height = fh + head;
    const g = c.getContext("2d")!;
    g.fillStyle = "#222"; g.fillRect(0, 0, c.width, c.height);
    label(g, sc.title + "  |  red side vs blue side, Orc Grunt and a Barracks for scale", 6, 18);
    // warm up the start pose (t < 0) so the wagons exist, then step in game frames
    const dt = 1 / 30;
    let t = -0.5;
    const fired = new Set<number>();
    let frameImg: HTMLCanvasElement | null = null;
    for (const [i, f] of sc.frames.entries()) {
      while (t < f.t - 1e-6) {
        for (const [k, e] of (sc.events ?? []).entries()) if (!fired.has(k) && t >= e.t) { fired.add(k); e.run(units); }
        frameImg = units.render(sc.units(t), [W, H], (W + 2 * PAD) * S, (H + 2 * PAD) * S, dt, [0, 0]);
        t += dt;
      }
      const ox = i * (fw + 8);
      g.save();
      g.beginPath(); g.rect(ox, head, fw, fh); g.clip();
      g.translate(ox, head); g.scale(S, S);
      g.fillStyle = pavingFill(g, S); g.fillRect(0, 0, W, H); pavingTone(g);
      if (bld) g.drawImage(bld, 60 - U / 2, 95 - U / 2, U, U);
      for (const u of sc.units(t - dt)) { // the game's side ring under each unit
        g.strokeStyle = u.tm === 0 ? "#ff6b6b" : "#4dabf7"; g.lineWidth = 2.5; g.globalAlpha = 0.85;
        g.beginPath(); g.ellipse(u.x, u.y, 24, 15, 0, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
      }
      if (frameImg) g.drawImage(frameImg, -PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
      g.restore();
      label(g, f.label, ox + 8, head + fh - 10);
    }
    out[sc.name] = c.toDataURL("image/png");
    units.dispose();
  }
  (window as unknown as { __review: unknown }).__review = out;
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = JSON.stringify(out);
  document.body.append(pre);
}
run().catch((e) => { (window as unknown as { __review: unknown }).__review = { error: String(e) }; document.body.append(`ERROR ${e}`); });
