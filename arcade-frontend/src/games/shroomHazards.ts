// Shroom World's hazards on the 2D layer (brief docs/art/shroom-world.md step 10): every enemy is a Menagerie model
// (modelLayer.ts), so no red ellipses, reach rings, aim lines or post markers here. What's left in 2D: an archer's
// shot (Tower Defense's tracer, its flash and spark as soft glows), the marks a shot or blast leaves (groundMarksLogic),
// the troll's real flail chains and balls, and emoji stand-ins only until the models load.
import { archerShot, dragonBlast, type MarkPool } from "./groundMarksLogic";
import { drawFlash } from "./groundMarksArt";

/** When each hazard last fired and where its arrow hit (reused per hazard: nothing allocated per shot). */
export type Shot = { t: number; x: number; y: number };

export type HazardCtx = {
  now: number; T: number; key: string; marks: MarkPool; rng: () => number; atlas: CanvasImageSource;
  shots: Map<string, Shot>;
  /** Is this Menagerie kind drawn as a model (loaded)? */
  has: (kind: string) => boolean;
  /** May a mark lie at world x, y (on the path, off the checkpoint bands)? */
  ok: (x: number, y: number) => boolean;
  emoji: Record<string, string>;
};

const TRACER = 140, IDLE = -1e12;

/** One hazard `e` (a snapshot entry) on the 2D layer; spawns the marks when a blast starts. */
export function shroomHazard2D(g2: CanvasRenderingContext2D, e: any, c: HazardCtx) {
  if (e.k === "boom") return boom(g2, e, c);
  if (e.k === "spin") { // a troll swinging spiked iron balls on chains (real chains: they stay)
    g2.strokeStyle = "#495057"; g2.lineWidth = 3;
    for (const [x, y] of e.p) { g2.beginPath(); g2.moveTo(e.c[0], e.c[1]); g2.lineTo(x, y); g2.stroke(); }
    for (const [x, y] of e.p) {
      g2.fillStyle = "#343a40"; g2.beginPath(); g2.arc(x, y, 10, 0, Math.PI * 2); g2.fill();
      g2.strokeStyle = "#adb5bd"; g2.lineWidth = 2;
      for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + c.now / 200; g2.beginPath(); g2.moveTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9); g2.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); g2.stroke(); }
    }
    return;
  }
  if (c.has(e.k === "chase" ? "nightshade" : "mutant")) return;
  g2.font = "22px system-ui"; g2.textAlign = "center";
  for (const [x, y] of e.p) g2.fillText(c.emoji[e.k] || "👾", x, y + 8); // until the model loads
}

function boom(g2: CanvasRenderingContext2D, e: any, c: HazardCtx) {
  const dragon = e.by === "fire-dragon";
  const [sx, sy] = e.s ?? [e.h[0], e.h[1] - 3 * c.T];
  let shot = c.shots.get(c.key);
  if (!shot) { shot = { t: IDLE, x: 0, y: 0 }; c.shots.set(c.key, shot); }
  if (e.bl && shot.t === IDLE) { // the blast starts: the arrow lands (a hole, maybe the arrow) or the fire hits (a crater)
    shot.t = c.now;
    if (dragon) dragonBlast(c.marks, c.rng, c.now, e.h[0], e.h[1], e.r);
    else {
      const hit = archerShot(c.marks, c.rng, c.now, sx, sy, e.h[0], e.h[1], e.r, c.T, c.ok);
      shot.x = hit ? hit.x : e.h[0]; shot.y = hit ? hit.y : e.h[1];
    }
  }
  if (!e.bl && shot.t !== IDLE && c.now - shot.t > 1200) shot.t = IDLE;
  const since = c.now - shot.t;
  if (dragon || since >= TRACER) return; // the dragon's flame jet is in the 3D layer (breathFx)
  // owner: "arrows aren't shot 20 at a time and they dont explode ... use an effect from tower defense": one arrow,
  // Tower Defense's tracer (a hot streak, a flash at the bow, a spark where it lands); it then stands in the ground
  const k = 1 - since / TRACER;
  g2.strokeStyle = `rgba(255,220,160,${0.9 * k})`; g2.lineWidth = 2.2;
  g2.beginPath(); g2.moveTo(sx, sy); g2.lineTo(shot.x, shot.y); g2.stroke();
  drawFlash(g2, c.atlas, sx, sy, 16 * k + 6, k);
  drawFlash(g2, c.atlas, shot.x, shot.y, 12, k);
}
