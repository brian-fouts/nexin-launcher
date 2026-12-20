// Step 14 art review page (bundled by run.sh with esbuild): replays record.py's server views through the game's own
// chain code (chonkHookMotion -> chonkChainPath -> chonkChain, drawMeatHooks) in the game camera at 1280x720: the
// play area between the HUD bars (chonkFitLogic playArea), the map fitted as chonkFit does. Plain ground, Walls, the
// fountain and chonks (the review is the chain). window.__review.step() advances 4 frames of 1/60 s (one 1/15 s capture).
import { ChainBatch, type Rect } from "../../src/games/chonkChain";
import { drawMeatHooks } from "../../src/games/chonkArt";
import { HookMotion } from "../../src/games/chonkHookMotion";
import { HUD_BOTTOM_H, HUD_TOP_H, SITE_HEADER_H, chonkFit } from "../../src/games/chonkFitLogic";

const frames: any[] = (window as any).__frames;
const cv = document.createElement("canvas");
cv.width = 1280; cv.height = 720;
document.body.style.margin = "0";
document.body.append(cv);
const g2 = cv.getContext("2d")!;
const top = SITE_HEADER_H + HUD_TOP_H, playH = 720 - top - HUD_BOTTOM_H;
const W = frames[0].w, H = frames[0].h, f = chonkFit(1280, playH, W, H);
const view: Rect = [-f.ox / f.s, -f.oy / f.s, (1280 - f.ox) / f.s, (playH - f.oy) / f.s];
const chains = new ChainBatch(), motion = new HookMotion();
let frame = 0; // 60 Hz frames since the start (snapshots at 30 Hz: one per 2 frames)

function draw() {
  const k = Math.min(frames.length - 2, frame >> 1), t = (frame % 2) / 2, a = frames[k], b = frames[k + 1];
  motion.update(a, b, t, 1 / 60);
  g2.setTransform(1, 0, 0, 1, 0, 0);
  g2.fillStyle = "#10151c"; g2.fillRect(0, 0, 1280, 720);
  g2.fillStyle = "#1d2430"; g2.fillRect(0, 0, 1280, top); g2.fillRect(0, 720 - HUD_BOTTOM_H, 1280, HUD_BOTTOM_H); // HUD bars
  g2.save(); g2.beginPath(); g2.rect(0, top, 1280, playH); g2.clip();
  g2.setTransform(f.s, 0, 0, f.s, f.ox, top + f.oy);
  g2.fillStyle = "#3d5a2c"; g2.fillRect(0, 0, W, H);
  g2.fillStyle = "#2c5f7a"; g2.fillRect(W * 0.46, 0, W * 0.08, H); // (the river, roughly)
  g2.fillStyle = "#7a5a3a"; for (const [x, y, w, h] of b.walls) g2.fillRect(x, y, w, h);
  const [fx, fy, fr] = b.fountain;
  g2.fillStyle = "#8a8f96"; g2.beginPath(); g2.arc(fx, fy, fr, 0, 2 * Math.PI); g2.fill(); // the fountain (a bounce)
  const pos = new Map<any, any>();
  for (const c of b.chonks) {
    const p = a.chonks.find((q: any) => q.id === c.id) ?? c, x = p.x + (c.x - p.x) * t, y = p.y + (c.y - p.y) * t;
    pos.set(c.id, { ...c, x, y });
  }
  motion.drags(a, b, t, 1 / 60, [...pos.values()], frame * 16.7);
  for (const c of pos.values()) {
    g2.fillStyle = c.tm === 0 ? "#d9a441" : "#b5543c";
    g2.beginPath(); g2.arc(c.x, c.y, c.r, 0, 2 * Math.PI); g2.fill();
  }
  chains.reset(); motion.emit(chains, pos); chains.draw(g2, view);
  drawMeatHooks(g2, motion.list, motion.angles, view);
  g2.restore();
}
(window as any).__review = { ticks: frames.length, step() { for (let i = 0; i < 4; i++) { frame++; draw(); } return frame >> 1; } };
draw();
