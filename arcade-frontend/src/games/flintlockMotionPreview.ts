// The Capture the Flag Gunner motion preview (/capture-the-flag?preview=motion; the Menagerie's Terrain page shows it in
// a frame): the real FlintScene and Gunner (the game's own clips, leg blend, bodies, muzzle flash and balls) at the game
// camera, fed a scripted Gunner on a flat yard, no server (flintlockMotionLogic.ts). Buttons pick a move; with none
// picked the page cycles through them. Options (0/1): &move=<id> (MOVES), &fire=1 shots while moving, &close=0 a low
// close-up camera; &zoom=<n> the game camera moved n times closer along its own line of sight (same angle and fov);
// &gun=musket: the non-crank moves fire musket balls (default blunderbuss pellets; the crank is the volley gun).
// The page counts its drawn frames in the canvas's data-frames (the recorder checks the page is drawing). For the
// art-director's step 4 motion review (art AD6) and scripts/ctf-motion.py.
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import type { Static } from "./flintlockLogic";
import { FlintScene, GUN_Z, type PlayerDraw } from "./flintlockScene";
import { JUMP, MOVES, cycleAt, flatYard, moveAt, moveLength, previewShot, type Move } from "./flintlockMotionLogic";

export function motionPreviewPage(app: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const on = (k: string, d: boolean) => (q.has(k) ? q.get(k) !== "0" : d);
  const fire = on("fire", true), close = on("close", false), zoom = Math.max(1, Number(q.get("zoom")) || 1);
  // fixed=<s>: the camera stays on the ground where the Gunner is <s> into the move (foot slide can be measured)
  const fixed = q.has("fixed") ? Math.max(0, Number(q.get("fixed")) || 0) : null;
  let pinned: Move | null = MOVES.find((m) => m.id === q.get("move")) ?? null;
  document.title = "Capture the Flag: Gunner motion preview";
  const fx = ARENA_FIXTURES["Old Fort"], cols = 80, rows = 80;
  // open floor round the line walked (no wall in view even zoomed out); the flag rooms out in the corners
  const st = { ...fx, grid: flatYard(cols, rows), bases: [[160, 160], [cols * fx.tile - 160, rows * fx.tile - 160]], blurb: "", w: cols * fx.tile, h: rows * fx.tile, base_r: 320, view: 900,
    teams: ["Red", "Green"], guns: {}, gadgets: {}, swap_lock: 2 } as unknown as Static;
  const cx = st.w / 2, cy = st.h / 2;
  const fs = new FlintScene();
  const canvas = fs.renderer.domElement;
  Object.assign(canvas.style, { display: "block", width: "100vw", height: "100vh" });
  const cap = document.createElement("div");
  Object.assign(cap.style, { position: "fixed", left: "12px", top: "10px", color: "#fff", font: "14px system-ui, sans-serif",
    textShadow: "0 1px 3px #000", pointerEvents: "none" });
  const bar = document.createElement("div");
  bar.className = "ff-motion-buttons";
  Object.assign(bar.style, { position: "fixed", left: "0", right: "0", bottom: "8px", display: "flex", flexWrap: "wrap", gap: "6px",
    justifyContent: "center", font: "13px system-ui, sans-serif" });
  let t0 = performance.now();
  const pickMove = (m: Move | null) => { pinned = m; t0 = performance.now(); fs.spawned("gunner"); };
  for (const m of [null, ...MOVES]) {
    const b = document.createElement("button");
    b.textContent = m ? m.label : "Cycle all";
    b.dataset.move = m?.id ?? "";
    b.onclick = () => pickMove(m);
    bar.append(b);
  }
  document.body.style.margin = "0";
  app.append(canvas, cap, bar);
  const size = () => fs.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2));
  size();
  addEventListener("resize", size);
  fs.arena(st);
  // balls from the scripted shots, flown like the server's (no gravity over this short a hop)
  type Ball = { id: number; x: number; y: number; z: number; vx: number; vy: number; t0: number; k: string };
  const gun = q.get("gun");
  const balls: Ball[] = [];
  let ballId = 0, last = t0, cur: Move | null = null, frames = 0, started = -1, lastX = cx, lastY = cy;
  const g = { fl: [], pu: [], br: [], m: [], kg: [], pr: [] as unknown[] };
  // one clock for the move's start and its frames: a recorder's fake clock gave requestAnimationFrame's timestamp and
  // performance.now() different epochs, and the Gunner's first filmed frames were far off the camera
  const frame = () => {
    const now = performance.now();
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (fs.arenaStatus !== "ready") { cap.textContent = fs.arenaStatus === "error" ? "The art failed to load" : "Loading…"; fs.follow(cx, cy); fs.draw(now, dt, [], g); return; }
    const t = (now - t0) / 1000;
    const c = pinned ? { m: pinned, t: pinned.die ? t % moveLength(pinned) : t } : cycleAt(t), m = c.m;
    const fresh = m !== cur || t0 !== started;
    if (m !== cur) { if (cur) fs.spawned("gunner"); cur = m; }
    started = t0;
    const f = moveAt(m, c.t, dt, cx, cy, fire);
    if (f.respawn) fs.spawned("gunner");
    const p: PlayerDraw = { id: "gunner", tm: 0, x: f.x, y: f.y, a: f.a, moving: f.moving, jz: 0, input: f.moving,
      firing: f.shot, carry: -1, shield: 0, buffs: [], dead: f.dead || undefined, rel: f.rel, cranking: f.cranking };
    if (f.shot) {
      const ox = f.x + Math.cos(f.a) * 24, oy = f.y + Math.sin(f.a) * 24;
      fs.shot("gunner", now, ox, oy);
      const sh = previewShot(!!m.crank, gun);
      balls.push({ id: ++ballId, x: ox, y: oy, z: fs.ground(ox, oy) + GUN_Z, vx: Math.cos(f.a) * sh.speed, vy: Math.sin(f.a) * sh.speed, t0: now, k: sh.k });
    }
    while (balls.length && now - balls[0].t0 > 500) balls.shift();
    g.pr = balls.map((b) => { const s = (now - b.t0) / 1000; return [b.id, b.x + b.vx * s, b.y + b.vy * s, b.z, b.vx, b.vy, 0, b.k, 0]; });
    // a new move starts on the Gunner (the follow's easing would pan in from the last spot over the first frames)
    // and whenever the Gunner jumps (a respawn, or the first frames of a move under a recorder's clock)
    const jump = Math.hypot(f.x - lastX, f.y - lastY) > JUMP;
    lastX = f.x; lastY = f.y;
    if (fixed !== null) { const o = moveAt(m, fixed, 0, cx, cy, false); for (let i = 60; i > 0; i--) fs.follow(o.x, o.y, false, zoom); }
    else for (let i = fresh || jump ? 60 : 1; i > 0; i--) fs.follow(f.x, f.y, false, zoom);
    if (close) { const gz = fs.ground(f.x, f.y); fs.camera.position.set(f.x - 120, gz + 170, f.y + 230); fs.camera.lookAt(f.x, gz + 40, f.y); }
    fs.draw(now, dt, [p], g);
    canvas.dataset.frames = String(++frames);
    cap.textContent = `Gunner motion: ${m.label}${fire ? ", firing" : ""}${close ? " (close-up)" : fixed !== null ? `, camera fixed on the ground${zoom > 1 ? `, ${zoom}x closer` : ""}` : zoom > 1 ? ` (game camera, ${zoom}x closer)` : " (game camera)"}`;
  };
  requestAnimationFrame(frame);
}
