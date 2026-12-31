// Nexin Tanks (docs/arcade/nexin-tanks.md, how it works: docs/tech/nexin-tanks.md): tanks from up to four cities on one big
// map, without an end. Your own tank runs ahead of the server (tanksPredict.ts, tanksDrive.ts); everybody else is shown a
// moment late, and what happens to them waits for that moment too. The pictures: src/art/tanksArt.ts, tanksGround.ts.
import { audioCtx, loadClips, play } from "../audio";
import { TanksArt, type TankLook } from "../art/tanksArt";
import { TanksGround } from "../art/tanksGround";
import mapFile from "./tanksMap.json";
import { cellBox, cellWalls, drive, rockAhead, TankMap, walk, LAVA, type Body, type Box, type Site } from "./tanksDrive";
import { TanksHud } from "./tanksHud";
import { firstTouch, Gun, Held } from "./tanksLogic";
import { Clock, Other, Own } from "./tanksPredict";
import { TANKS_CLIPS, TANKS_SOUNDS } from "./tanksSounds";
import { viewBox } from "./nebulaLogic";
import { canvasSize, type GameClient, type GameCtx } from "./types";

const HIT_R = 1, SEND_EVERY = 1 / 15, WRECK_S = 4, RETRY = [2, 4, 8, 15];
const FX = { muzzle: [4, 40], hit: [8, 24], explosion: [16, 20] } as const; // frames, and how many a second
interface Shot { id: number; mine: boolean; team: number; x: number; y: number; a: number; from: number; far: number; stone: boolean; t0: number }
interface Puff { kind: "muzzle" | "hit" | "explosion"; row: number; x: number; y: number; a: number; t0: number; who: number }
const STRIDE = 1.3; // tiles the driver covers in one round of walking frames (tanks.json `stride`), so the boots don't slide
/** What a tank does that nobody sends: its tracks, its barrel's kick, its weight. */
interface Moves { left: number; right: number; a: number; v: number; push: number; fired: number; x: number; y: number; seen: number; stride: number }
export interface TanksPerf { ready: boolean; frames: number; ms: number[]; me: Body | null; shots: number; tanks: number; ppt: number }

export default function tanks(c: GameCtx): GameClient {
  const map = new TankMap(mapFile), hud = new TanksHud(c), player = c.role === "player", held = new Held(), gun = new Gun();
  const own = new Own(), clock = new Clock(4), others = new Map<number, { o: Other; foot: boolean; team: number; last: number }>(), moves = new Map<number, Moves>();
  const shots: Shot[] = [], puffs: Puff[] = [], wrecks: { x: number; y: number; a: number; t0: number }[] = [], later: { t: number; e: any }[] = [], ended = new Set<number>();
  const box = { w: 49, h: 20, k: 1 }, eye = { x: 256, y: 256 };
  const perf: TanksPerf = { ready: false, frames: 0, ms: [], me: null, shots: 0, tanks: 0, ppt: 0 };
  (window as unknown as { __tanks: TanksPerf }).__tanks = perf;
  let stat: any = null, g: any = null, art: TanksArt | null = null, ground: TanksGround | null = null, loading = false, gone = false, misses = 0, settled = false;
  let foot = false, boxes: Box[][] = [], yard: Box = [0, 0, 1, 1], team = -1, meN = 0, sentAt = 0, last = 0, clips = false, gates: number[] = [], aspect = 0, told = 0;

  const teamOf = (n: number) => hud.rows.find((r) => r.n === n)?.team ?? -1;
  const near = (s: { x: number; y: number }): readonly Box[] => { const i = stat.sites.findIndex((q: Site) => Math.abs(s.x - q[0]) < 20 && Math.abs(s.y - q[1]) < 20); return i < 0 ? [] : boxes[i]; };
  const step = (s: Body, k: number) => (foot ? walk(yard, s, k) : drive(map, s, k, near(s)));
  const sfx = (k: keyof typeof TANKS_SOUNDS, x: number, y: number) => {
    const s = TANKS_SOUNDS[k], dx = (x - eye.x) / (box.w / 2), far = Math.hypot(dx, (y - eye.y) / (box.h / 2));
    if (far < 1.6) play(s.clip, { vol: s.vol * Math.max(0.15, 1 - 0.55 * far), gap: s.gap, pan: Math.max(-0.8, Math.min(0.8, dx * 0.7)) });
  };
  const moveOf = (n: number, s: Body): Moves => { let m = moves.get(n); if (!m) moves.set(n, m = { left: 0, right: 0, a: s.a, v: s.v, push: 0, fired: -9, x: s.x, y: s.y, seen: 0, stride: 0 }); return m; };

  // ---------------------------------------------------------------------------------------- loading
  const load = () => {
    if (loading || art || gone || !stat) return;
    loading = true;
    Promise.all([TanksArt.load(), TanksGround.load(map)]).then(([a, l]) => { if (gone) { l.destroy(); return; } for (let t = 0; t < stat.sites.length; t++) a.ready(t); art = a; ground = l; })
      .catch((e) => { if (++misses === 2) console.error("Nexin Tanks: its files won't load", e); setTimeout(load, RETRY[Math.min(misses, RETRY.length) - 1] * 1000); }) // the loading card stays
      .finally(() => { loading = false; });
  };

  // ---------------------------------------------------------------------------------------- shots
  const puff = (kind: Puff["kind"], x: number, y: number, a = 0, row = 0, who = 0) => { puffs.push({ kind, row, x, y, a, t0: last, who }); if (puffs.length > 60) puffs.shift(); };
  const fire = (s: Body, n: number, id: number, mine: boolean, far: number, stone: boolean, t0: number) => {
    shots.push({ id, mine, team: teamOf(n), x: s.x, y: s.y, a: s.a, from: stat.muzzle, far, stone, t0 });
    moveOf(n, s).fired = last; puff("muzzle", s.x, s.y, s.a, 0, n); sfx("cannon", s.x, s.y);
  };
  const took = (keys: number) => {
    if (foot || !gun.step(keys)) return;
    const s = own.at, most = stat.cannon.range + stat.muzzle, far = rockAhead(map, s.x, s.y, Math.cos(s.a), Math.sin(s.a), most, near(s));
    fire({ ...s }, meN, 0, true, far, far < most, last);
  };
  /** A shot is over: what it struck shows where it struck. */
  const strike = (row: number, x: number, y: number) => { puff("hit", x, y, 0, row); sfx(row === 0 ? "hit" : row === 1 ? "stone" : "ground", x, y); };
  const fly = (at: { n: number; x: number; y: number }[]) => {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i], ux = Math.cos(s.a), uy = Math.sin(s.a), d = Math.min(s.far, s.from + (last - s.t0) * stat.cannon.speed);
      let hit: number | null = null;
      if (s.mine) for (const o of at) { const t = firstTouch(s.x, s.y, ux, uy, o.x, o.y, HIT_R); if (t !== null && t <= d && (hit === null || t < hit)) hit = t; }
      if (hit === null && d < s.far) continue;
      const e = hit ?? s.far, x = s.x + ux * e, y = s.y + uy * e;
      if (hit !== null) strike(0, x, y); else if (s.stone) strike(1, x, y); else if (map.at(x, y) !== LAVA) strike(2, x, y);
      if (s.id) { ended.add(s.id); if (ended.size > 200) ended.delete(ended.values().next().value!); }
      shots.splice(i, 1);
    }
  };
  /** Something the server told of, at the moment the page shows. */
  const happen = (e: any) => {
    if (e.k === "shot") fire({ x: e.x, y: e.y, a: e.a, v: 0 }, e.o, e.i, false, e.d, !!e.st, last);
    else if (e.k === "hit") {
      const i = shots.findIndex((s) => s.id === e.i); if (i >= 0) shots.splice(i, 1);
      if (!ended.delete(e.i)) strike(0, e.x, e.y); // else its end was shown when it touched on this screen
    } else if (e.k === "boom") { puff("explosion", e.x, e.y); wrecks.push({ x: e.x, y: e.y, a: e.a, t0: last + 4 / FX.explosion[1] }); if (wrecks.length > 24) wrecks.shift(); sfx("explosion", e.x, e.y); moves.delete(e.o); }
    else if (e.k === "kill") hud.kill(e, meN);
  };

  // ---------------------------------------------------------------------------------------- input
  const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey;
  const kd = (e: KeyboardEvent) => { if (!typing(e) && held.press(e.code)) e.preventDefault(); else if (e.code === "Space" && !typing(e)) e.preventDefault(); };
  const ku = (e: KeyboardEvent) => held.release(e.code);
  const pd = (e: PointerEvent) => { if (e.button === 0) held.click(); };
  const pu = (e: PointerEvent) => { if (e.button === 0) held.mouse = false; };
  const blur = () => held.clear(), menu = (e: Event) => e.preventDefault();
  const hide = () => { if (document.hidden) held.clear(); };
  if (player) { window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("blur", blur); window.addEventListener("pointerup", pu); c.canvas.addEventListener("pointerdown", pd); }
  c.canvas.addEventListener("contextmenu", menu); document.addEventListener("visibilitychange", hide);
  const send = () => {
    const m = own.pack(); if (!m && aspect === told) return;
    c.send({ ...(m ?? {}), ...(aspect !== told ? { aspect } : {}) }); told = aspect;
  };

  // ---------------------------------------------------------------------------------------- drawing
  /** What a tank's parts do, from how it moved since the last frame. */
  const look = (n: number, s: Body, dt: number, out: TankLook) => {
    const m = moveOf(n, s), d = (s.x - m.x) * Math.cos(s.a) + (s.y - m.y) * Math.sin(s.a), turned = Math.atan2(Math.sin(s.a - m.a), Math.cos(s.a - m.a)) * 0.72;
    if (Math.abs(d) < 2) { m.left += d + turned; m.right += d - turned; }
    const v = dt > 0 ? d / dt : 0;
    m.push += (Math.max(-1, Math.min(1, (m.v - v) / Math.max(dt, 1e-3) / 12)) - m.push) * Math.min(1, dt / 0.08); m.v += (v - m.v) * Math.min(1, dt / 0.05);
    m.x = s.x; m.y = s.y; m.a = s.a; m.seen = last;
    const f = last - m.fired, kick = f < 0.03 ? f / 0.03 : f < 0.28 ? 1 - (f - 0.03) / 0.25 : 0;
    out.x = s.x; out.y = s.y; out.a = out.turret = s.a; out.team = teamOf(n); out.left = m.left; out.right = m.right; out.speed = v;
    out.gun = (kick * 7) / 64; out.lean = (m.push * 2 - kick * 2) / 64;
    return out;
  };
  const T: TankLook = { x: 0, y: 0, a: 0, turret: 0, team: 0, left: 0, right: 0, speed: 0, gun: 0, lean: 0 };
  const walker = (n: number, s: Body, dt: number) => {
    const m = moveOf(n, s), d = Math.hypot(s.x - m.x, s.y - m.y); m.x = s.x; m.y = s.y; m.seen = last;
    const goes = d / Math.max(dt, 1e-3) > 0.4, feet = m.stride % (STRIDE / 2) < 0.1; // stands still only with the feet together
    if (goes || !feet) m.stride += goes ? d : 2.5 * dt;
    return goes || !feet ? 4 + (Math.floor((m.stride / STRIDE) * 8) % 8) : Math.floor((last * 2 + n) % 4);
  };
  const draw = (dt: number, now: number) => {
    const q = c.g2, A = art!, [w, h] = canvasSize(c.canvas);
    viewBox(w, h, stat.viewArea, stat.aspect[0], stat.aspect[1], box);
    const raw = Math.min(64, box.k * Math.min(2, window.devicePixelRatio || 1)), W = Math.max(1, Math.round(box.w * raw)), H = Math.max(1, Math.round(box.h * raw));
    const ppt = Math.max(1, Math.round(raw * 8)) / 8; box.w = W / ppt; box.h = H / ppt; // so 8 tiles of ground are a whole number of px
    if (c.canvas.width !== W || c.canvas.height !== H) { c.canvas.width = W; c.canvas.height = H; }
    perf.ppt = ppt; aspect = Math.round((w / Math.max(1, h)) * 100) / 100;
    const t = clock.at(now);
    while (later.length && later[0].t <= t) happen(later.shift()!.e);
    const me = own.on ? own.draw() : null; if (me) { eye.x = me.x; eye.y = me.y; } perf.me = me;
    // whole px, so the ground doesn't shimmer as it goes by
    const ox = Math.round((eye.x - box.w / 2) * ppt), oy = Math.round((eye.y - box.h / 2) * ppt);
    q.setTransform(1, 0, 0, 1, 0, 0); q.imageSmoothingQuality = "high";
    if (me && !foot && g.me.hp <= stat.health * 0.4 && team >= 0) ground!.soon(yard[0] + yard[2] / 2, yard[1] + yard[3] / 2); // the cell may be next
    if (ground!.draw(q, ox, oy, W, H, ppt, last)) settled = true;
    q.setTransform(ppt, 0, 0, ppt, -ox, -oy);
    const seen = (x: number, y: number, r: number) => Math.abs(x - eye.x) < box.w / 2 + r && Math.abs(y - eye.y) < box.h / 2 + r;

    const at: { n: number; x: number; y: number }[] = [], feet: { n: number; s: Body; team: number }[] = [], cars: { n: number; s: Body }[] = [];
    for (const [n, o] of others) { const s = o.o.draw(t); if (o.foot) feet.push({ n, s, team: teamOf(n) }); else { cars.push({ n, s }); at.push({ n, x: s.x, y: s.y }); } }
    if (me) { if (foot) feet.push({ n: meN, s: me, team }); else cars.push({ n: meN, s: me }); }
    fly(at); perf.tanks = cars.length; perf.shots = shots.length;

    stat.sites.forEach((s: Site, i: number) => {
      if (!seen(s[0], s[1], 20)) return;
      const y = cellBox(s, stat.cell), left = s[2] < 0, k = stat.wall;
      A.put(q, "cell", left ? 1 : 0, y[0] - k, y[1] - k, 0, i);
      const opens = last - (gates[i] ?? -9), open = opens < 0.4 ? opens / 0.4 : opens < 1.6 ? 1 : opens < 2 ? (2 - opens) / 0.4 : 0; // its gate, beside the yard
      A.put(q, "cell-gate", Math.round(open * 5), left ? y[0] - k / 2 : y[0] + y[2] + k / 2, y[1] + y[3] / 2, 0, i);
    });
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const r = wrecks[i], age = last - r.t0; if (age > WRECK_S) { wrecks.splice(i, 1); continue; }
      if (age < 0) { continue; } q.globalAlpha = Math.min(1, WRECK_S - age); A.wreck(q, r.x, r.y, r.a); q.globalAlpha = 1;
    }
    for (const f of feet) if (seen(f.s.x, f.s.y, 1)) A.driver(q, f.s.x, f.s.y, f.s.a, f.team, walker(f.n, f.s, dt));
    for (const o of cars) { const l = look(o.n, o.s, dt, T); if (seen(o.s.x, o.s.y, 2) && l.team >= 0) A.tank(q, l); }
    for (const s of shots) { const d = Math.min(s.far, s.from + (last - s.t0) * stat.cannon.speed); A.put(q, "shot-cannon", 0, s.x + Math.cos(s.a) * d, s.y + Math.sin(s.a) * d, s.a, s.team); }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i], [n, fps] = FX[p.kind], f = Math.floor((last - p.t0) * fps); if (f >= n) { puffs.splice(i, 1); continue; }
      let { x, y, a } = p;
      if (p.kind === "muzzle") { const o = cars.find((k) => k.n === p.who)?.s; if (o) { x = o.x; y = o.y; a = o.a; } x += Math.cos(a) * 1.3; y += Math.sin(a) * 1.3; } // it goes with the barrel
      A.put(q, `fx-${p.kind}`, p.row * 8 + Math.max(0, f), x, y, a);
    }
    for (const [n, m] of moves) if (last - m.seen > 5) moves.delete(n);
    hud.minimap({ me, team, mates: g.team ?? [], site: team >= 0 ? stat.sites[team] : null }, map.size);
  };

  return {
    state(view: any, fx: any[], s: any | undefined, now: number) {
      if (s) { stat = s; gun.every = s.cannon.every; boxes = s.sites.map((q: Site) => cellWalls(q, s.cell, s.wall)); hud.map(map); load(); }
      if (!stat) return;
      g = view; clock.view(view.t, now);
      const m = view.me ?? null;
      if (m) {
        const wasFoot = foot, fresh = !own.on || wasFoot !== (m.cell !== undefined) || m.n !== meN;
        meN = m.n; foot = m.cell !== undefined;
        if (view.board) team = view.board.find((r: any) => r[0] === meN)?.[2] ?? team;
        if (team >= 0) yard = cellBox(stat.sites[team], stat.cell);
        if (wasFoot && !foot) gates[team] = last;
        own.view({ x: m.x, y: m.y, a: m.a, v: m.v }, m.ack, step, fresh); gun.view(m.cd, own.pending());
      }
      hud.view(view, stat, meN);
      const here = new Set<number>();
      for (const [list, onFoot] of [[view.tanks ?? [], false], [view.feet ?? [], true]] as const) for (const r of list) {
        here.add(r[0]); let o = others.get(r[0]);
        if (!o || o.foot !== onFoot) others.set(r[0], o = { o: new Other(), foot: onFoot, team: teamOf(r[0]), last: 0 });
        o.o.view(view.t, r[1], r[2], r[3], r[4]); o.last = view.t;
      }
      for (const n of others.keys()) if (!here.has(n)) others.delete(n);
      for (const e of fx) {
        if (e.k === "shot" && e.o === meN && player) { const q = shots.find((z) => z.mine && !z.id); if (q) q.id = e.i; else ended.add(e.i); continue; } // yours was shown as you fired
        later.push({ t: view.t, e });
      }
      if (later.length > 300) later.splice(0, later.length - 300);
    },
    frame(now: number) {
      hud.shell.hold(!settled); hud.shell.fit();
      const dt = Math.min(0.1, Math.max(0, now / 1000 - last)); last = now / 1000;
      if (!stat || !g || !art || !ground) return;
      if (!clips && audioCtx()) { clips = true; void loadClips(TANKS_CLIPS); }
      const t0 = performance.now();
      if (player) { own.run(dt, () => held.take(), step, took); if (last - sentAt >= SEND_EVERY - 0.004) { sentAt = last; send(); } }
      draw(dt, now); perf.ready = settled; perf.frames++; perf.ms.push(performance.now() - t0); if (perf.ms.length > 600) perf.ms.shift();
    },
    busy: () => !settled,
    loadNote: () => (settled ? null : "Loading the map and tanks…"),
    notice: hud.shell.notice,
    destroy() {
      gone = true; window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", blur); window.removeEventListener("pointerup", pu);
      c.canvas.removeEventListener("pointerdown", pd); c.canvas.removeEventListener("contextmenu", menu); document.removeEventListener("visibilitychange", hide);
      ground?.destroy(); hud.destroy();
    },
  };
}
