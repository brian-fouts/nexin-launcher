// The Capture the Flag arena preview (/capture-the-flag?preview=arena&arena=quarry|fort; the Menagerie's Terrain page
// shows it in a frame): the real FlintScene (the game's own arena art, rock pieces / castle kit, lights and Gunners)
// fed a made-up scene, no server, so the owner reviews the arena art on the live site. A tour of the arena at the game
// camera: each level, every set of steps (a Red and a Green Gunner walking up and down them), mid-map, the flag rooms,
// then each flag room up close (flag sway, banners, braziers burning).
// Options (default shown; 0/1): &gunners=1 the two Gunners; &watcher=0 the far, whole-map camera; &close=0 a low
// close-up camera; &hold=<n> stays on stop n of the tour.
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import { arenaLayout } from "./flintlockArena";
import type { Static } from "./flintlockLogic";
import { FlintScene, type PlayerDraw } from "./flintlockScene";
import { tourStops, type TourStop } from "./flintlockArenaPreviewLogic";

const STOP_S = 7; // seconds per tour stop

export function arenaPreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const on = (k: string, d: boolean) => (q.has(k) ? q.get(k) !== "0" : d);
  const arena: "Quarry" | "Old Fort" = q.get("arena") === "fort" ? "Old Fort" : "Quarry";
  const gunners = on("gunners", true), watcher = on("watcher", false), close = on("close", false);
  const hold = q.has("hold") ? Number(q.get("hold")) : null;
  document.title = `Capture the Flag: ${arena} preview`;
  const fx = ARENA_FIXTURES[arena];
  const st = { ...fx, blurb: "", w: fx.grid[0].length * fx.tile, h: fx.grid.length * fx.tile, base_r: 320, view: 900,
    teams: ["Red", "Green"], guns: {}, gadgets: {}, swap_lock: 2 } as unknown as Static;
  const stops: TourStop[] = tourStops(arenaLayout(fx), fx);
  const fs = new FlintScene();
  const canvas = fs.renderer.domElement;
  Object.assign(canvas.style, { display: "block", width: "100vw", height: "100vh" });
  const cap = document.createElement("div");
  Object.assign(cap.style, { position: "fixed", left: "12px", top: "10px", color: "#fff", font: "14px system-ui, sans-serif",
    textShadow: "0 1px 3px #000", pointerEvents: "none" });
  document.body.style.margin = "0";
  app.append(canvas, cap);
  const size = () => fs.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
  size();
  addEventListener("resize", size);
  fs.arena(st);
  const g = { fl: st.bases.map(([x, y], tm) => ({ tm, st: "home", x, y })), pu: [], br: [], m: [], kg: [], pr: [] };
  const t0 = performance.now();
  let last = t0;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (fs.arenaStatus !== "ready") { cap.textContent = fs.arenaStatus === "error" ? "The arena art failed to load" : "Loading the arena…"; fs.follow(st.w / 2, st.h / 2, true); fs.draw(now, dt, [], g); return; }
    const t = (now - t0) / 1000, k = hold ?? Math.floor(t / STOP_S) % stops.length, s = stops[Math.max(0, Math.min(stops.length - 1, k))];
    const u = (t % STOP_S) / STOP_S, w = 0.5 - 0.5 * Math.cos(u * 2 * Math.PI * 2); // there and back twice per stop
    const players: PlayerDraw[] = [];
    if (gunners) s.walk.forEach(([[ax, ay], [bx, by]], i) => {
      const back = Math.sin(u * 2 * Math.PI * 2) < 0, x = ax + (bx - ax) * w, y = ay + (by - ay) * w;
      const a = back ? Math.atan2(ay - by, ax - bx) : Math.atan2(by - ay, bx - ax);
      players.push({ id: i ? "green" : "red", tm: i, x, y, a, moving: true, jz: 0, firing: false, carry: -1, shield: false, buffs: [] });
    });
    if (watcher) fs.follow(st.w / 2, st.h / 2, true);
    else {
      fs.follow(s.x, s.y);
      if (close) { const gz = fs.ground(s.x, s.y); fs.camera.position.set(s.x - 120, gz + 170, s.y + 230); fs.camera.lookAt(s.x, gz, s.y); }
      else if (s.close) { const gz = fs.ground(s.x, s.y); fs.camera.position.set(s.x, gz + 200, s.y + 300); fs.camera.lookAt(s.x, gz + 40, s.y); }
    }
    fs.draw(now, dt, players, g);
    cap.textContent = `${arena}: ${s.name}${watcher ? " (whole map)" : close && !s.name.endsWith("(close)") ? " (close-up)" : ""}`;
  };
  requestAnimationFrame(frame);
}
