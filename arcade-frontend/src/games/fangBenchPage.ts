// Of Fire and Fang's bench scene (?bench=1, no server; cto B1): the real client fed a synthetic worst case at 10 Hz:
// night (or &t=<match seconds>), 32 torches round the village, 24 palisade runs, 6 vampires, 30 deer, you at the
// storehouse. &side=1 shows the vampires' night vision. The frame's renderer.info is window.__fangInfo; frame times
// go to window.__fangFrames. Driven by scripts/fang-bench.mjs (headless Chrome, muted, under scripts/harness.sh).
import fang from "./fang";
import { DAY_S } from "./fangSun";
import { MAP } from "./fangScene";

export function benchPage(app: HTMLElement) {
  document.title = "Of Fire and Fang bench";
  const q = new URLSearchParams(location.search);
  const side = Number(q.get("side") ?? 0);
  const hidden = q.get("hidden") === "1"; // &hidden=1: the own vampire's hidden look (art 1.4b)
  let t = Number(q.get("t") ?? DAY_S + 60);
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  const client = fang({ canvas, g2, hud, send: () => {}, meId: "p0", role: "player", toast: () => {} } as any);
  const vx = MAP.village.x as number, vy = MAP.village.y as number;
  const lights = Array.from({ length: 32 }, (_, i) => [vx + Math.cos(i / 32 * 6.283) * 22, vy + Math.sin(i / 32 * 6.283) * 22]);
  const buildings = Array.from({ length: 24 }, (_, i) => {
    const a = i / 24 * 6.283, x = vx + Math.cos(a) * 26, y = vy + Math.sin(a) * 26;
    return Math.abs(Math.cos(a)) > 0.7 ? [x - 0.4, y - 2, x + 0.4, y + 2, 3] : [x - 2, y - 0.4, x + 2, y + 0.4, 3];
  });
  const stat = { map_id: MAP.id, teams: ["Humans", "Vampires"], speed: "normal", lights, buildings, torch_r: 10, players: [[1, "p0", side, side === 0 ? 0 : 1], [20, "p1", 0, 0], [21, "p2", 0, 0]] };
  let k = 0;
  const push = () => {
    const u: number[] = [1, side === 0 ? 0 : 1, Math.round(vx * 10), Math.round((vy - 6) * 10), 90, 1, 100];
    for (let i = 0; i < 6; i++) { const a = k / 30 + i; u.push(10 + i, 1, Math.round((vx + Math.cos(a) * 18) * 10), Math.round((vy + Math.sin(a) * 18) * 10), (a * 57) % 360 | 0, 1, 100); }
    for (let i = 0; i < 2; i++) u.push(20 + i, 0, Math.round((vx + 3 + i * 2) * 10), Math.round((vy - 4) * 10), 90, i, 100); // two more heroes (player colours)
    for (let i = 0; i < 30; i++) { const hx = MAP.herds[i % 3].x, hy = MAP.herds[i % 3].y; u.push(100 + i, 4 + (i % 2), Math.round((hx + (i % 5) * 2.5) * 10), Math.round((hy + Math.floor(i / 5) * 2) * 10), (i * 40) % 360, i % 3 === 0 ? 1 : 3, 100); }
    client.state({ map_hash: undefined, phase: "night", t_phase_left: 100, speed: "normal", clock: t, day: 1, u, me: { id: "p0", u: 1, side, hp: 80, max: 80, alive: true, ...(side === 1 ? { hidden } : {}) } }, [], k === 0 ? stat : undefined, performance.now());
    k++; t += 0.1;
  };
  push();
  setInterval(push, 100);
  const frames: number[] = ((window as any).__fangFrames = []);
  let last = performance.now();
  const frame = (now: number) => { frames.push(now - last); if (frames.length > 1200) frames.shift(); last = now; client.frame(now); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
