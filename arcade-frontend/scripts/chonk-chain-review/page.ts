// Step 14 art review page (bundled by run.sh with esbuild): replays record.py's server views through the game's own
// chain code (chonkHookMotion -> chonkChainPath -> chonkChain, drawMeatHooks) in Chonk's game camera at 1280x720: the
// play area between the HUD bars (chonkFitLogic), the whole map fitted as chonkFit does (Chonk has no follow camera:
// the map is always all in view), drawn at devicePixelRatio 2 like the game on a Retina screen. Plain ground, Walls,
// the fountain, chonks and their HP bars (the review is the chain; the bleed scenario watches the bar). The server's Wall-cut point is ringed (review aid, not in game).
// window.__review.step() advances 4 frames of 1/60 s (one 1/15 s capture); window.__review.hook is the hook head's
// spot on the page (CSS px) for run.mjs's close-up crop; window.__review.stats the per-capture chain measures.
import { ChainBatch, type Rect } from "../../src/games/chonkChain";
import { drawMeatHooks } from "../../src/games/chonkArt";
import { HookMotion } from "../../src/games/chonkHookMotion";
import { HUD_BOTTOM_H, HUD_TOP_H, SITE_HEADER_H, chonkFit } from "../../src/games/chonkFitLogic";
import { bar } from "../../src/games/types";
import { blendById } from "../../src/util";

const frames: any[] = (window as any).__frames;
const DPR = 2;
const cv = document.createElement("canvas");
cv.width = 1280 * DPR; cv.height = 720 * DPR;
cv.style.width = "1280px"; cv.style.height = "720px";
document.body.style.margin = "0";
document.body.append(cv);
const g2 = cv.getContext("2d")!;
const top = SITE_HEADER_H + HUD_TOP_H, playH = 720 - top - HUD_BOTTOM_H;
const W = frames[0].w, H = frames[0].h, f = chonkFit(1280, playH, W, H);
const view: Rect = [-f.ox / f.s, -f.oy / f.s, (1280 - f.ox) / f.s, (playH - f.oy) / f.s];
const motion = new HookMotion();
let frame = 0; // 60 Hz frames since the start (snapshots at 30 Hz: one per 2 frames)
const hookAt = { x: 640, y: 360 };
let lastA = NaN;
const stats: any[] = [];

/** A recorder batch: the chain points as emitted (for the measures), passed on to the real batch. */
class Rec extends ChainBatch {
  rec: number[] = []; // (not "pts": ChainBatch has a pts getter)
  start(x: number, y: number, fadeIn = false, alpha = 1) { this.rec.length = 0; super.start(x, y, fadeIn, alpha); }
  add(x: number, y: number) { this.rec.push(x, y); super.add(x, y); }
}
const chains = new Rec();

/** The largest turn (deg) between 9 u links over the chain's last 60 u and on along the shank. */
function ringTurn(p: number[], a: number): number {
  const ex = p[p.length - 2], ey = p[p.length - 1];
  const q = [...p, ex + Math.cos(a) * 9, ey + Math.sin(a) * 9, ex + Math.cos(a) * 18, ey + Math.sin(a) * 18];
  const j: number[][] = [[q[0], q[1]]];
  let carry = 0;
  for (let i = 0; i + 3 < q.length; i += 2) {
    const L = Math.hypot(q[i + 2] - q[i], q[i + 3] - q[i + 1]);
    let s = 9 - carry;
    while (s <= L) { j.push([q[i] + ((q[i + 2] - q[i]) * s) / L, q[i + 1] + ((q[i + 3] - q[i + 1]) * s) / L]); s += 9; }
    carry = L - (s - 9);
  }
  let worst = 0;
  for (let k = Math.max(0, j.length - 10); k + 2 < j.length; k++) {
    const [a0, b0, c0] = [j[k], j[k + 1], j[k + 2]], ux = b0[0] - a0[0], uy = b0[1] - a0[1], vx = c0[0] - b0[0], vy = c0[1] - b0[1];
    worst = Math.max(worst, (Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) * 180) / Math.PI);
  }
  return worst;
}

function draw() {
  const k = Math.min(frames.length - 2, frame >> 1), t = (frame % 2) / 2, a = frames[k], b = frames[k + 1];
  motion.update(a, b, t, 1 / 60);
  g2.setTransform(DPR, 0, 0, DPR, 0, 0);
  g2.fillStyle = "#10151c"; g2.fillRect(0, 0, 1280, 720);
  g2.fillStyle = "#1d2430"; g2.fillRect(0, 0, 1280, top); g2.fillRect(0, 720 - HUD_BOTTOM_H, 1280, HUD_BOTTOM_H); // HUD bars
  g2.save(); g2.beginPath(); g2.rect(0, top, 1280, playH); g2.clip();
  g2.setTransform(DPR * f.s, 0, 0, DPR * f.s, DPR * f.ox, DPR * (top + f.oy));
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
  // e35ee13e step 5: the game's HP bar, hp blended with the game's own blendById (the bleed review watches it drain)
  for (const c of blendById(a.chonks, b.chonks, t, (e: any) => e.id, undefined, undefined, ["hp"]) as any[]) {
    const p = pos.get(c.id);
    if (p && c.alive !== false) bar(g2, p.x, p.y - c.r - 12, 40, 5, c.hp / (c.mhp || 100), c.hp > 40 ? "#51cf66" : "#ff6b6b");
  }
  chains.reset(); motion.emit(chains, pos); chains.draw(g2, view);
  drawMeatHooks(g2, motion.list, motion.angles, view);
  g2.strokeStyle = "#ff40ff"; g2.lineWidth = 1.5;
  for (const [x, y] of b.cuts ?? []) { g2.beginPath(); g2.arc(x, y, 7, 0, 2 * Math.PI); g2.stroke(); } // the server's cut
  g2.restore();
  const h = motion.list[0];
  if (h) {
    hookAt.x = f.ox + h.x * f.s; hookAt.y = top + f.oy + h.y * f.s;
    const ang = motion.angles.get(h.o)!;
    if (frame % 4 === 0) {
      stats.push({ frame: frame >> 2, ring: chains.rec.length > 4 ? +ringTurn(chains.rec, ang).toFixed(1) : 0,
        head: lastA === lastA ? +((Math.abs(((ang - lastA + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 180) / Math.PI).toFixed(1) : 0 });
      lastA = ang;
    }
  }
}
(window as any).__review = { ticks: frames.length, hook: hookAt, stats, step() { for (let i = 0; i < 4; i++) { frame++; draw(); } return frame >> 1; } };
draw();
