// CTO HL5 bench page (bundled by run.sh with esbuild): a bare canvas drawing only Chonk's chains and 10 meat hooks
// (chonkArt.ts drawMeatHooks) each animation frame, the world scaled to fit like the game (the 4200-wide map in view).
// 10 L20 + Bouncy chains, 32 bounce points each, as the game draws them since step 3e: snapshots at 30 Hz, each tip
// placed along its chain (chonkHookMotion.ts), the chain rounded at its bends (chonkChainPath.ts) into one batch
// (chonkChain.ts). window.__hookBench.cost() = the last frame's ms {chains, hooks, total}. No server, no terrain.
import { ChainBatch, type Rect } from "../../src/games/chonkChain";
import { drawMeatHooks } from "../../src/games/chonkArt";
import { HookMotion } from "../../src/games/chonkHookMotion";

const W = 4200, H = 2400; // world units in view (about the game's map)
const cv = document.createElement("canvas");
cv.width = innerWidth; cv.height = innerHeight;
document.body.style.margin = "0";
document.body.append(cv);
const g2 = cv.getContext("2d")!;
const s = Math.min(cv.width / W, cv.height / H);
const view: Rect = [0, 0, cv.width / s, cv.height / s];
const chains = new ChainBatch();
const motion = new HookMotion();
const pos = new Map<number, any>(Array.from({ length: 10 }, (_, i) => [i, { id: i, x: 200 + i * 30, y: 300 + i * 150 }]));
let prev: any = null, snap: any = null, n = 0;
let cost = { chains: 0, hooks: 0, total: 0 };
(window as any).__hookBench = { cost: () => cost };
const frame = (now: number) => {
  const t = now / 1000;
  g2.setTransform(1, 0, 0, 1, 0, 0);
  g2.fillStyle = "#2f4a2a"; g2.fillRect(0, 0, cv.width, cv.height);
  g2.setTransform(s, 0, 0, s, 0, 0);
  if (n++ % 2 === 0) { // a new snapshot at 30 Hz: a zigzag of 32 bounces between the banks, the heads moving
    prev = snap;
    snap = { chonks: [...pos.values()], hooks: Array.from({ length: 10 }, (_, i) => {
      const b: number[] = [];
      for (let k = 0; k < 32; k++) b.push(k % 2 ? W - 60 : 60, Math.round(100 + ((k * 70 + i * 211 + t * 90) % (H - 200))));
      return { o: i, r: 38, b, x: W / 2 + Math.cos(t + i) * W * 0.4, y: H / 2 + Math.sin(t * 1.3 + i) * H * 0.4 };
    }) };
  }
  const t0 = performance.now();
  motion.update(prev ?? snap, snap, n % 2 ? 0 : 0.5, 1 / 60);
  chains.reset();
  motion.emit(chains, pos);
  chains.draw(g2, view);
  const t1 = performance.now();
  drawMeatHooks(g2, motion.list, motion.angles, view);
  const t2 = performance.now();
  cost = { chains: t1 - t0, hooks: t2 - t1, total: t2 - t0 };
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
