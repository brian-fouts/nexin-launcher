// Of Fire and Fang (docs/arcade/of-fire-and-fang.md, plan v1 step 4b, the skeleton): humans by day, vampires by
// night, in Fang Vale. WASD moves your hero or vampire (map north = up the screen); the day/night clock runs at the
// lobby's speed (Slow / Normal / Fast) and shows in the top bar. Server-authoritative: this sends intent and draws
// only what your side may see (a vampire in shadow never reaches a human's screen, K2).
// Night by side (owner 2026-12-17): humans see the dark night with torch pools; vampires see a cold, near-day
// night-vision picture (a grade pass over the 3D view).
import { Snapshots } from "../util";
import { Hud } from "./hud";
import { FangHud, type FangMe } from "./fangHud";
import { ClientClock, FANG_MAP_HASH, HUMANS, blendUnits, lookAt, moveIntent, unitRows } from "./fangLogic";
import { FangScene, MAP } from "./fangScene";
import { sizeCanvas, type GameClient, type GameCtx } from "./types";

/** The night-vision grade: desaturate, then a cold tint (a 2D pass over the copied 3D frame, step 4b). */
export function gradePass(g2: CanvasRenderingContext2D, w: number, h: number, k: number) {
  if (k <= 0.01) return;
  g2.save();
  g2.globalCompositeOperation = "saturation";
  g2.globalAlpha = 0.65 * k;
  g2.fillStyle = "#808080";
  g2.fillRect(0, 0, w, h);
  g2.globalCompositeOperation = "soft-light";
  g2.globalAlpha = 0.55 * k;
  g2.fillStyle = "#7fa8ff";
  g2.fillRect(0, 0, w, h);
  g2.restore();
}

export default function fang(c: GameCtx): GameClient {
  const snaps = new Snapshots<any>(110);
  const clock = new ClientClock();
  const scene = new FangScene();
  const shell = new Hud(c, { game: "of-fire-and-fang" });
  const ui = new FangHud(shell);
  const isPlayer = c.role === "player";
  const keys = new Set<string>();
  let st: any = null;
  let me: FangMe & { u?: number } | null = null;
  let speed = "normal";
  let last = performance.now();
  let sent = "";
  let lastSend = 0;
  let mismatch = false;

  const send = (now: number) => {
    if (!isPlayer || !me?.alive) return;
    const m = moveIntent(keys);
    const key = `${m.dx.toFixed(2)},${m.dy.toFixed(2)}`;
    if (key === sent && now - lastSend < 500) return; // on change, plus a 2/s keepalive
    sent = key; lastSend = now;
    c.send({ t: "move", dx: +m.dx.toFixed(3), dy: +m.dy.toFixed(3) });
  };
  const key = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key.toLowerCase());
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = key(e);
    if (k.startsWith("arrow")) e.preventDefault();
    keys.add(k);
    send(performance.now());
  };
  const ku = (e: KeyboardEvent) => { keys.delete(key(e)); send(performance.now()); };
  const blur = () => { keys.clear(); send(performance.now()); };
  if (isPlayer) {
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("blur", blur);
  }
  const timer = setInterval(() => send(performance.now()), 100);

  return {
    state(g, fx, stat, now) {
      if (stat) {
        st = stat;
        speed = stat.speed ?? speed;
        scene.setLights(stat.lights ?? []);
        scene.setBuildings(stat.buildings ?? []);
      }
      if (g.map_hash && g.map_hash !== FANG_MAP_HASH && !mismatch) { // N2: this build's map is not the server's
        mismatch = true;
        shell.message("This page is out of date: reload to get the current map", "warn", "map");
      }
      speed = g.speed ?? speed;
      clock.sync(g.clock ?? 0, now);
      me = g.me ?? null;
      snaps.push({ u: unitRows(g.u), me: g.me }, now);
      for (const e of fx ?? []) if (e.k === "phase") ui.phase(e.p, me?.side ?? HUMANS);
    },

    frame(now) {
      shell.hold(scene.status === "loading");
      shell.fit();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const [w, h] = sizeCanvas(c.canvas, c.g2);
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const g2 = c.g2;
      const t = clock.t(now);
      const teams: string[] = st?.teams ?? ["Humans", "Vampires"];
      ui.top(t, speed, me, teams);
      ui.status(scene.status, scene.heroModel(), me, teams);
      const pair = snaps.pair(now);
      if (!pair || !st) { g2.fillStyle = "#14171a"; g2.fillRect(0, 0, w, h); return; }
      const [a, b, k] = pair;
      const units = blendUnits(a.u, b.u, k);
      const mine = units.find((u) => u.uid === me?.u);
      if (mine) scene.follow(mine.x, mine.y);
      else if (!me) scene.follow(MAP.village.x, MAP.village.y);
      const look = lookAt(t, speed, me?.side ?? HUMANS);
      scene.resize(w, h, dpr);
      scene.draw(now, dt, units, look);
      g2.drawImage(scene.renderer.domElement, 0, 0, w, h);
      gradePass(g2, w, h, look.grade);
      (window as any).__fangInfo = scene.info(); // B1: renderer.info of the real frame (harness reads it)
    },

    busy: () => scene.status === "loading",
    notice: shell.notice,

    destroy() {
      clearInterval(timer);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      shell.destroy();
      scene.destroy();
    },
  };
}
