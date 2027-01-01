// Nexin Tanks (docs/arcade/nexin-tanks.md, how it works: docs/tech/nexin-tanks.md): tanks from up to four cities on one big
// map, without an end. Your own tank runs ahead of the server (tanksPredict.ts, tanksDrive.ts); everybody else is shown a
// moment late, and what happens to them waits for that moment too. The pictures: src/art/tanksArt.ts, tanksGround.ts.
import { audioCtx, loadClips, play } from "../audio";
import { TanksArt, type TankLook } from "../art/tanksArt";
import { TanksGround } from "../art/tanksGround";
import mapFile from "./tanksMap.json";
import { opened, inTheWay, onGrid, housingIf, ITEM_KEYS, ITEM_NAMES, NO, ownOf, planName, Things, type Building, type Own as City, type Plan } from "./tanksCity";
import { cellBox, drive, rockAhead, TankMap, walk, LAVA, type Body, type Box } from "./tanksDrive";
import { TanksHud } from "./tanksHud";
import { atEdge, firstTouch, Gun, Held, TEAM_NAMES } from "./tanksLogic";
import { BuildMenu, MainMenu, PeoplePanel } from "./tanksPanels";
import { TOP_H } from "./hud";
import { Clock, Other, Own } from "./tanksPredict";
import { TANKS_CLIPS, TANKS_SOUNDS } from "./tanksSounds";
import { viewBox } from "./nebulaLogic";
import { canvasSize, type GameClient, type GameCtx } from "./types";

const FALL_S = 1.6, BLAST_S = 2.6; // seconds between the end of your city and the main menu; the second when it was orbed
const WAVE = 20; // tiles a second: how fast an orb's blast reaches the buildings around
const HIT_R = 1, SEND_EVERY = 1 / 15, WRECK_S = 4, RETRY = [2, 4, 8, 15];
const FX = { muzzle: [4, 40], hit: [8, 24], explosion: [16, 20], "laser-hit": [8, 24], dfg: [12, 14], building: [20, 20], "rocket-hit": [10, 20] } as const; // frames, and how many a second
interface Shot { id: number; mine: boolean; team: number; x: number; y: number; a: number; from: number; far: number; stone: boolean; t0: number; kind: number }
interface Puff { kind: keyof typeof FX; row: number; x: number; y: number; a: number; t0: number; who: number }
const STRIDE = 1.3; // tiles the driver covers in one round of walking frames (tanks.json `stride`), so the boots don't slide
/** What a tank does that nobody sends: its tracks, its barrel's kick, its weight. */
interface Moves { left: number; right: number; a: number; v: number; push: number; fired: number; x: number; y: number; seen: number; stride: number }
export interface TanksPerf { ready: boolean; frames: number; ms: number[]; me: Body | null; buildings: number; placed: number; menu: boolean; bag?: Record<string, number>; shots: number; tanks: number; ppt: number }

export default function tanks(c: GameCtx): GameClient {
  const map = new TankMap(mapFile), hud = new TanksHud(c, (k) => press(k)), player = c.role === "player", held = new Held(), gun = new Gun();
  const own = new Own(), clock = new Clock(4), others = new Map<number, { o: Other; foot: boolean; team: number; last: number }>(), moves = new Map<number, Moves>();
  const shots: Shot[] = [], puffs: Puff[] = [], wrecks: { x: number; y: number; a: number; t0: number }[] = [], later: { t: number; e: any }[] = [], ended = new Set<number>();
  const box = { w: 49, h: 20, k: 1 }, eye = { x: 256, y: 256 };
  const perf: TanksPerf = { ready: false, frames: 0, ms: [], me: null, buildings: 0, placed: 0, menu: false, shots: 0, tanks: 0, ppt: 0 };
  (window as unknown as { __tanks: TanksPerf }).__tanks = perf;
  let stat: any = null, g: any = null, art: TanksArt | null = null, ground: TanksGround | null = null, loading = false, gone = false, misses = 0, settled = false;
  let foot = false, yard: Box = [0, 0, 1, 1], team = -1, meN = 0, sentAt = 0, last = 0, clips = false, gates: number[] = [], aspect = 0, told = 0;
  let things = new Things(), city: City | null = null, teams: number[][] = [], frozen = false, plan: Plan | null = null, onBay = false, hereAt = 0, fallT = 0;
  const mouse = { x: 0, y: 0, on: false }, rubble: { x: number; y: number; bay: boolean; t0: number }[] = [], heads = new Map<number, { a: number; fired: number }>(), fuses = new Map<number, number>();
  const blasts: { x: number; y: number; t0: number }[] = [], doomed: { b: Building; t: number }[] = []; const orbs = new Set<number>(); let pace = 1;
  const say = (m: Record<string, unknown>) => { if (player) c.send(m); };
  const mayor = () => teams.find((q) => q[0] === team)?.[1] ?? 0;
  const build = new BuildMenu(c.hud, (p) => { plan = p; show(null); hud.shell.hint(p === "raze" ? "Click a building of your city to tear it down. Esc: stop" : `Click where the ${planName(p).toLowerCase()} goes. Shift + click: place more. Esc: stop`); });
  const people = new PeoplePanel(c.hud, () => show(null), say), start = new MainMenu(c.hud, say);
  const drop = () => { plan = null; hud.shell.hint(""); };
  function show(k: "build" | "people" | null) {
    const on = k === "build" && !build.open; build.hide(); people.show(k === "people" && !people.open, hud.shell.bottomH);
    if (k) drop(); if (city && g?.me) { if (on) build.show(mouse.x, mouse.y, TOP_H, hud.shell.bottomH, city, stat, g.me.coins); people.view(city, hud.rows, team, meN, mayor(), stat.perCity); }
  }
  function press(k: string) {
    if (!player || !g?.me) return;
    if (k === "build") { if (mayor() === meN) show("build"); else hud.shell.message("Only the mayor builds", undefined, "no", "now"); }
    else if (k === "people") show("people"); else if (k === "grab") say({ act: "grab" });
    else if (k === "laser" || k === "rocket") held.fire(); else if (g.me.bag?.[k]) say({ act: "use", item: k });
  }

  const teamOf = (n: number) => hud.rows.find((r) => r.n === n)?.team ?? -1;
  const near = (s: { x: number; y: number }, r = 4): readonly Box[] => things.around(s.x, s.y, r);
  const step = (s: Body, k: number) => { if (foot) walk(yard, s, k); else if (frozen) s.v = 0; else drive(map, s, k, near(s), pace); };
  const sfx = (k: keyof typeof TANKS_SOUNDS, x: number, y: number) => {
    const s = TANKS_SOUNDS[k], dx = (x - eye.x) / (box.w / 2), far = Math.hypot(dx, (y - eye.y) / (box.h / 2));
    if (far < 1.6) play(s.clip, { vol: s.vol * Math.max(0.15, 1 - 0.55 * far), gap: s.gap, pan: Math.max(-0.8, Math.min(0.8, dx * 0.7)) });
  };
  const moveOf = (n: number, s: Body): Moves => { let m = moves.get(n); if (!m) moves.set(n, m = { left: 0, right: 0, a: s.a, v: s.v, push: 0, fired: -9, x: s.x, y: s.y, seen: 0, stride: 0 }); return m; };

  // ---------------------------------------------------------------------------------------- loading
  const load = () => {
    if (loading || art || gone || !stat) return;
    loading = true;
    Promise.all([TanksArt.load(), TanksGround.load(map)]).then(([a, l]) => { if (gone) { l.destroy(); return; } for (let t = 0; t < stat.sites.length; t++) a.ready(t); art = a; ground = l; hud.pictures(a); })
      .catch((e) => { if (++misses === 2) console.error("Nexin Tanks: its files won't load", e); setTimeout(load, RETRY[Math.min(misses, RETRY.length) - 1] * 1000); }) // the loading card stays
      .finally(() => { loading = false; });
  };

  /** An orb went off: one blast from the command centre, and each building goes as it passes. */
  const orbed = (tm: number, x: number, y: number) => {
    blasts.push({ x, y, t0: last }); sfx("city", x, y);
    for (const b of things.buildings.values()) if (b.team === tm) doomed.push({ b: { ...b }, t: last + 0.15 + Math.hypot(b.x + 3 - x, b.y + 3 - y) / WAVE });
  };

  // ---------------------------------------------------------------------------------------- shots
  const puff = (kind: Puff["kind"], x: number, y: number, a = 0, row = 0, who = 0) => { puffs.push({ kind, row, x, y, a, t0: last, who }); if (puffs.length > 60) puffs.shift(); };
  const speedOf = (kind: number): number => (kind === 3 ? stat.rocket : kind === 2 ? stat.turret : stat.laser).speed;
  const fire = (s: Body, n: number, id: number, mine: boolean, far: number, stone: boolean, t0: number, kind: number, tm: number) => {
    shots.push({ id, mine, team: tm, x: s.x, y: s.y, a: s.a, from: Math.min(far, stat.muzzle), far, stone, t0, kind });
    if (kind === 2) { for (const p of things.placed.values()) if (p.kind === "turret" && Math.abs(p.x - s.x) < 0.1 && Math.abs(p.y - s.y) < 0.1) heads.set(p.id, { a: s.a, fired: last }); sfx("turret", s.x, s.y); return; }
    moveOf(n, s).fired = last; if (kind !== 1) puff("muzzle", s.x, s.y, s.a, 0, n); sfx(kind === 3 ? "rocket" : "laser", s.x, s.y);
  };
  const took = (keys: number) => {
    const what = foot || frozen ? 0 : gun.step(keys); if (!what) return;
    const s = own.at, most = (what === 4 ? stat.rocket : stat.laser).range + stat.muzzle, far = rockAhead(map, s.x, s.y, Math.cos(s.a), Math.sin(s.a), most, near(s, most + 1));
    fire({ ...s }, meN, 0, true, far, far < most, last, what - 1, team);
  };
  /** A shot is over: what it struck shows where it struck. */
  const strike = (row: number, x: number, y: number, kind = 0) => { if (kind === 1) puff("laser-hit", x, y); else if (kind === 3) puff("rocket-hit", x, y); else puff("hit", x, y, 0, row); sfx(row === 0 ? "hit" : row === 1 ? "stone" : "ground", x, y); };
  const fly = (at: { n: number; x: number; y: number }[]) => {
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i], ux = Math.cos(s.a), uy = Math.sin(s.a), d = Math.min(s.far, s.from + (last - s.t0) * speedOf(s.kind));
      let hit: number | null = null;
      if (s.mine) for (const o of at) { const t = firstTouch(s.x, s.y, ux, uy, o.x, o.y, HIT_R); if (t !== null && t <= d && (hit === null || t < hit)) hit = t; }
      if (hit === null && d < s.far) continue;
      const e = hit ?? s.far, x = s.x + ux * e, y = s.y + uy * e;
      if (hit !== null) strike(0, x, y, s.kind); else if (s.stone) strike(1, x, y, s.kind); else if (map.at(x, y) !== LAVA) strike(2, x, y, s.kind);
      if (s.id) { ended.add(s.id); if (ended.size > 200) ended.delete(ended.values().next().value!); }
      shots.splice(i, 1);
    }
  };
  /** Something the server told of, at the moment the page shows. */
  const happen = (e: any) => {
    if (e.k === "shot") fire({ x: e.x, y: e.y, a: e.a, v: 0 }, e.o, e.i, false, e.d, !!e.st, last, e.w ?? 0, e.tm);
    else if (e.k === "hit") {
      const i = shots.findIndex((s) => s.id === e.i); const kind = shots[i]?.kind ?? 0; if (i >= 0) shots.splice(i, 1);
      if (!ended.delete(e.i)) strike(e.r ? 1 : 0, e.x, e.y, kind); // else its end was shown when it touched on this screen
    } else if (e.k === "boom") { puff("explosion", e.x, e.y); wrecks.push({ x: e.x, y: e.y, a: e.a, t0: last + 4 / FX.explosion[1] }); if (wrecks.length > 24) wrecks.shift(); sfx("explosion", e.x, e.y); moves.delete(e.o); }
    else if (e.k === "kill") hud.kill(e, meN);
    else if (e.k === "ruin") { const b = things.buildings.get(e.i), bay = b ? b.kind !== "house" && b.kind !== "research" : true; puff("building", e.x, e.y); rubble.push({ x: e.x, y: e.y, bay, t0: last + 9 / FX.building[1] }); if (rubble.length > 20) rubble.shift(); sfx("explosion", e.x, e.y); }
    else if (e.k === "burst") { if (e.th === "dfg") puff("dfg", e.x, e.y); else if (e.th === "wall") strike(1, e.x, e.y); else { puff("explosion", e.x, e.y); sfx("explosion", e.x, e.y); } }
    else if (e.k === "built") sfx("built", e.x, e.y);
    else if (e.k === "used") sfx("placed", e.x, e.y);
    else if (e.k === "took") { hud.shell.log(`You took ${e.c} × ${ITEM_NAMES[e.it]}`, "good"); sfx("placed", eye.x, eye.y); }
    else if (e.k === "no") hud.shell.message(NO[e.why] ?? "That isn't possible now", undefined, "no", "now");
    else if (e.k === "known") { hud.shell.message(`${ITEM_NAMES[e.it]} research complete`); for (const line of opened(e.it, stat)) hud.shell.log(line, "good"); }
    else if (e.k === "lost") hud.shell.log(`The ${ITEM_NAMES[e.it]} factory is gone, and everything it made`, "warn");
    else if (e.k === "mayor") { const m = hud.rows.find((r) => r.n === e.n); hud.shell.message(e.n === meN ? "You are the mayor now" : `${m?.name ?? "Somebody"} is the mayor now`); }
    else if (e.k === "fell") { const by = hud.rows.find((r) => r.n === e.by); const ours = e.bt === team && team >= 0; hud.shell.log(`${by && e.how === "orbed" ? `${by.name} orbed ${TEAM_NAMES[e.tm]}'s city` : `${TEAM_NAMES[e.tm]}'s city is gone${by ? `: ${by.name} destroyed its last tank` : ""}`}${ours && e.pts ? `. ${e.pts} points for each of you` : ""}`, ours ? "good" : "normal"); }
    else if (e.k === "noorb") hud.shell.message("No rival city is big enough to orb yet");
    else if (e.k === "orb") hud.shell.message("Your orb is ready on its bay");
    else if (e.k === "orbgone") hud.shell.message("A rival destroyed the orb on your bay");
    else if (e.k === "orbable") hud.shell.message("Rivals can orb your city now. Guard the command centre");
    else if (e.k === "idle") hud.shell.message("Still there? Press a key, or you leave the game in a minute");
  };

  // ---------------------------------------------------------------------------------------- input
  const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey;
  const spot = () => { const b = c.canvas.getBoundingClientRect(); return { x: eye.x + ((mouse.x - b.left) / Math.max(1, b.width) - 0.5) * box.w, y: eye.y + ((mouse.y - b.top) / Math.max(1, b.height) - 0.5) * box.h }; };
  /** The corner of a building under the mouse, on the city's grid. */
  const corner = () => { const p = spot(); return onGrid(stat.sites[team], stat.grid, p.x, p.y); };
  const under = () => { const p = spot(); return city?.b.find((b) => b.kind !== "centre" && p.x >= b.x && p.x < b.x + 6 && p.y >= b.y && p.y < b.y + 6); };
  /** Ground nobody may build on, as far as this page sees: arrivals, the cell, tanks, turrets and walls. */
  /** What a building may not touch, each with the words for it. The city's own bots aren't in it: they drive off. */
  const taken = (): [string, Box][] => {
    const at = clock.at(performance.now()), tank = (x: number, y: number): Box => [x - 0.95, y - 0.95, 1.9, 1.9], bots = new Set(hud.rows.filter((r) => r.team === team && r.name.endsWith("(bot)")).map((r) => r.n));
    return [...things.around(eye.x, eye.y, 60).map((b): [string, Box] => ["Something stands here", b]),
      ...[...others].filter(([n, o]) => !o.foot && !bots.has(n)).map(([, o]): [string, Box] => { const s = o.o.draw(at); return ["A tank is in the way", tank(s.x, s.y)]; }),
      ...(foot ? [] : [["Your tank is in the way", tank(own.at.x, own.at.y)] as [string, Box]])];
  };
  const put = (more: boolean) => {
    if (plan === "raze") { const b = under(); if (b) say({ act: "raze", id: b.id }); if (!more) drop(); return; }
    if (plan) { const p = corner(); say({ act: "build", kind: plan.kind, item: plan.item, x: p.x, y: p.y }); if (!more) drop(); }
  };
  const HOT: Record<string, string> = { KeyB: "build", KeyT: "people", KeyF: "grab", ...Object.fromEntries(ITEM_KEYS.filter(([k]) => k !== "laser" && k !== "rocket").map(([k, h]) => [`Digit${h}`, k])) };
  const move = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.on = true; stay(); };
  /** The server learns now and then that somebody is there, even when no key is down. */
  const stay = () => { if (last - hereAt > 20 && g?.me) { hereAt = last; say({ act: "here" }); } };
  const kd = (e: KeyboardEvent) => {
    stay(); if (!typing(e) && !e.repeat && HOT[e.code]) { press(HOT[e.code]); return; }
    if (e.code === "Escape") { show(null); drop(); return; }
     if (!typing(e) && held.press(e.code)) e.preventDefault(); else if (e.code === "Space" && !typing(e)) e.preventDefault(); };
  const ku = (e: KeyboardEvent) => { if (e.code === "Space" && !typing(e)) e.preventDefault(); held.release(e.code); }; // or a tile you clicked before is pressed again
  const pd = (e: PointerEvent) => {
    move(e); if (plan) { if (e.button === 0) put(e.shiftKey && plan !== "raze"); else drop(); return; }
    if (e.button === 2) { build.hide(); press("build"); } else if (build.open) build.hide(); else if (e.button === 0) held.click();
  };
  const pu = (e: PointerEvent) => { if (e.button === 0) held.mouse = false; };
  const blur = () => held.clear(), menu = (e: Event) => e.preventDefault();
  const hide = () => { if (document.hidden) held.clear(); };
  if (player) { window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("blur", blur); window.addEventListener("pointerup", pu); c.canvas.addEventListener("pointerdown", pd); window.addEventListener("pointermove", move); }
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
    out.x = s.x; out.y = s.y; out.a = out.turret = s.a; out.team = teamOf(n); out.mayor = teams.some((q) => q[1] === n); out.left = m.left; out.right = m.right; out.speed = v;
    out.gun = (kick * 7) / 64; out.lean = (m.push * 2 - kick * 2) / 64;
    return out;
  };
  const T: TankLook = { x: 0, y: 0, a: 0, turret: 0, team: 0, mayor: false, left: 0, right: 0, speed: 0, gun: 0, lean: 0 };
  const walker = (n: number, s: Body, dt: number) => {
    const m = moveOf(n, s), d = Math.hypot(s.x - m.x, s.y - m.y); m.x = s.x; m.y = s.y; m.seen = last;
    const goes = d / Math.max(dt, 1e-3) > 0.4, feet = m.stride % (STRIDE / 2) < 0.1; // stands still only with the feet together
    if (goes || !feet) m.stride += goes ? d : 2.5 * dt;
    return goes || !feet ? 4 + (Math.floor((m.stride / STRIDE) * 8) % 8) : Math.floor((last * 2 + n) % 4);
  };
  /** What the mayor is about to build, where the mouse is: green fits, red doesn't and says why, amber is what would lose its housing. */
  let pointed = { x: 0, y: 0, at: -9 };
  const ghost = (q: CanvasRenderingContext2D) => {
    if (!city || !plan) return;
    const frame = (x: number, y: number, hex: string, text = "") => {
      q.fillStyle = `${hex}30`; q.strokeStyle = hex; q.lineWidth = 0.12; q.fillRect(x, y, 6, 6); q.strokeRect(x, y, 6, 6);
      if (text) { q.font = "700 0.62px system-ui, sans-serif"; q.textAlign = "center"; q.lineWidth = 0.16; q.strokeStyle = "#0b0b0c"; q.strokeText(text, x + 3, y - 0.5); q.fillStyle = "#f3ecd8"; q.fillText(text, x + 3, y - 0.5); }
    };
    if (plan === "raze") { const b = under(); if (b) frame(b.x, b.y, "#e0452f", "Tear down"); return; }
    const p = corner(), no = inTheWay(city, stat, map, stat.sites[team], taken(), p.x, p.y), h = no ? null : housingIf(city, stat, plan.kind, p.x, p.y);
    if (pointed.x !== p.x || pointed.y !== p.y || last - pointed.at > 1) { if (last - pointed.at > 0.15) { pointed = { x: p.x, y: p.y, at: last }; say({ act: "plan", x: p.x, y: p.y }); } } // so its bots make room
    q.globalAlpha = 0.65; art!.building(q, { id: 0, kind: plan.kind, item: plan.item, x: p.x, y: p.y, team, housed: true, done: false, stock: 0 }, true, 0); q.globalAlpha = 1;
    if (h) for (const b of city.b) if (h.lose.includes(b.id)) frame(b.x, b.y, "#f0a030", "Loses housing");
    frame(p.x, p.y, no ? "#e0452f" : "#6fce5a", no || (h!.has ? "" : "Runs once it has a house nearby"));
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

    for (let i = wrecks.length - 1; i >= 0; i--) {
      const r = wrecks[i], age = last - r.t0; if (age > WRECK_S) { wrecks.splice(i, 1); continue; }
      if (age < 0) { continue; } q.globalAlpha = Math.min(1, WRECK_S - age); A.wreck(q, r.x, r.y, r.a); q.globalAlpha = 1;
    }
    for (let i = rubble.length - 1; i >= 0; i--) {
      const r = rubble[i], age = last - r.t0; if (age > WRECK_S) { rubble.splice(i, 1); continue; }
      if (age >= 0) { q.globalAlpha = Math.min(1, WRECK_S - age); A.put(q, "b-rubble", r.bay ? 1 : 0, r.x, r.y); q.globalAlpha = 1; }
    }
    const put3: { p: (typeof things.placed extends Map<number, infer P> ? P : never) }[] = []; A.warm();
    // shadows are part of the pictures and fall down and right, so what stands further that way comes later
    const stand = [...[...things.buildings.values()].map((b) => ({ z: b.x + b.y + 6, b, p: null })), ...[...things.placed.values()].filter((p) => p.kind === "wall").map((p) => ({ z: p.x + p.y, b: null, p }))].sort((m, n) => m.z - n.z);
    for (const { b, p } of stand) if (b) { A.city(b.team); A.building(q, b, b.kind === "centre" || b.housed, last); } else A.wall(q, p!);
    for (const b of things.buildings.values()) if (b.kind === "centre" && seen(b.x + 3, b.y + 3, 6)) { // the gate between its holding cell and its bay
      const y = cellBox(stat.sites[b.team], stat.cell), opens = last - (gates[b.team] ?? -9), open = opens < 0.4 ? opens / 0.4 : opens < 1.6 ? 1 : opens < 2 ? (2 - opens) / 0.4 : 0;
      A.put(q, "cell-gate", Math.round(open * 5), y[0] + y[2] / 2, y[1] + y[3] + 0.25, 0, b.team);
    }
    for (let i = doomed.length - 1; i >= 0; i--) {
      const { b, t: at } = doomed[i]; if (last < at) { A.building(q, b, false, last); continue; }
      const x = b.x + 3, y = b.y + 3; doomed.splice(i, 1); puff("building", x, y); rubble.push({ x, y, bay: b.kind !== "house" && b.kind !== "research", t0: last + 9 / FX.building[1] });
    }
    for (const p of things.placed.values()) {
      if (p.kind === "turret") { q.globalAlpha = p.type === 2 && p.team === team ? 0.5 : 1; A.foot(q, p); q.globalAlpha = 1; put3.push({ p }); }
      else if (p.kind !== "wall") { let f = fuses.get(p.id); if (f === undefined) fuses.set(p.id, f = last); A.lying(q, p, last - f); }
    }
    perf.buildings = things.buildings.size; perf.placed = things.placed.size;
    for (const f of feet) if (seen(f.s.x, f.s.y, 1)) A.driver(q, f.s.x, f.s.y, f.s.a, f.team, walker(f.n, f.s, dt));
    for (const o of cars) { const l = look(o.n, o.s, dt, T); if (seen(o.s.x, o.s.y, 2) && l.team >= 0) { A.tank(q, l); if (o.n === meN ? g.me?.bag?.orb : orbs.has(o.n)) A.carried(q, l.x, l.y, l.a, last); } }
    for (const { p } of put3) {
      let h = heads.get(p.id); if (!h) heads.set(p.id, h = { a: -Math.PI / 2, fired: -9 });
      const o = p.target === meN ? me : cars.find((k) => k.n === p.target)?.s; // it follows who it aims at, and leads when it fires
      if (o && !foot && last - h.fired > 0.15) { const want = Math.atan2(o.y - p.y, o.x - p.x), d = Math.atan2(Math.sin(want - h.a), Math.cos(want - h.a)); h.a += d * Math.min(1, dt * 10); }
      q.globalAlpha = p.type === 2 && p.team === team ? 0.5 : 1; A.head(q, p, h.a, last - h.fired, last); q.globalAlpha = 1;
    }
    for (const s of shots) { const d = Math.min(s.far, s.from + (last - s.t0) * speedOf(s.kind)); if (s.kind === 2) A.put(q, "shot-turret", 0, s.x + Math.cos(s.a) * d, s.y + Math.sin(s.a) * d, s.a); else if (s.kind === 3) A.put(q, "shot-rocket", Math.floor(last * 16) % 4, s.x + Math.cos(s.a) * d, s.y + Math.sin(s.a) * d, s.a); else A.put(q, "shot-laser", 0, s.x + Math.cos(s.a) * d, s.y + Math.sin(s.a) * d, s.a, s.team); }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i], [n, fps] = FX[p.kind], f = Math.floor((last - p.t0) * fps); if (f >= n) { puffs.splice(i, 1); continue; }
      let { x, y, a } = p;
      if (p.kind === "muzzle") { const o = cars.find((k) => k.n === p.who)?.s; if (o) { x = o.x; y = o.y; a = o.a; } x += Math.cos(a) * 1.3; y += Math.sin(a) * 1.3; } // it goes with the barrel
      A.put(q, `fx-${p.kind}`, p.row * 8 + Math.max(0, f), x, y, a);
    }
    for (let i = blasts.length - 1; i >= 0; i--) { const b = blasts[i], f = Math.floor((last - b.t0) * 12); if (f >= 24) blasts.splice(i, 1); else A.put(q, "blast-city", f, b.x, b.y, 0, -1, false, 4); }
    if (me && !foot) for (const [tm] of g.to ?? []) { const p = atEdge(eye, box.w, box.h, stat.sites[tm][0], stat.sites[tm][1], 1); A.pointer(q, p.x, p.y, p.a, tm); }
    for (const [n, m] of moves) if (last - m.seen > 5) moves.delete(n);
    if (heads.size > 200) for (const id of heads.keys()) if (!things.placed.has(id)) heads.delete(id);
    if (fuses.size > 100) for (const id of fuses.keys()) if (!things.placed.has(id)) fuses.delete(id);
    if (me && team >= 0) for (const h of ["dfg"] as const) if (frozen) A.put(q, `fx-${h}`, Math.floor(last * 14) % 12, me.x, me.y);
    if (plan && city && mouse.on && team >= 0) ghost(q);
    hud.minimap({ me, team, mates: g.team ?? [], site: team >= 0 ? stat.sites[team] : null, city: city?.b ?? [] }, map.size);
  };

  return {
    state(view: any, fx: any[], s: any | undefined, now: number) {
      if (s) { stat = s; gun.every = s.laser.every; gun.rocketEvery = s.rocket.every; things = new Things(); hud.map(map); load(); }
      if (!stat) return;
      g = view; clock.view(view.t, now);
      const m = view.me ?? null, menu = view.menu;
      if (view.teams) teams = view.teams;
      if (menu) {
        meN = menu.n;
        if (team !== -1 || own.on) {
          // the last tank of a city: its driver sees it go up before the menu comes
          const orb = menu.news?.[0] === "orbed"; if (orb && team >= 0) { orbed(team, stat.sites[team][0], stat.sites[team][1]); things.clear(); fallT = last + BLAST_S; }
          if ((orb || menu.news?.[0] === "wiped") && own.on && !foot) { puff("explosion", own.at.x, own.at.y); wrecks.push({ x: own.at.x, y: own.at.y, a: own.at.a, t0: last + 4 / FX.explosion[1] }); sfx("explosion", own.at.x, own.at.y); fallT = Math.max(fallT, last + FALL_S); }
          team = -1; own.on = false; foot = frozen = false; city = null; show(null); drop();
        }
        if (last >= fallT) { things.clear(); eye.x = eye.y = map.size / 2; }
      } else fallT = 0;
      if (view.own) city = ownOf(view.own, stat);
      for (const e of fx) if (e.k === "blast" && m) orbed(e.tm, e.x, e.y); // before its buildings go from the list
      if (last >= fallT) things.view(view.th, view.un, stat); frozen = !!m?.fz; perf.menu = !!menu && last >= fallT; perf.bag = m?.bag;
      if (m) {
        const wasFoot = foot, fresh = !own.on || wasFoot !== (m.cell !== undefined) || m.n !== meN;
        meN = m.n; foot = m.cell !== undefined;
        if (view.board) team = view.board.find((r: any) => r[0] === meN)?.[2] ?? team;
        if (team >= 0) yard = cellBox(stat.sites[team], stat.cell);
        if (wasFoot && !foot) gates[team] = last;
        pace = m.bag?.orb ? stat.orbSlow : 1;
        own.view({ x: m.x, y: m.y, a: m.a, v: m.v }, m.ack, step, fresh); gun.view(m.cd, own.pending(), m.bag?.laser ?? 0, m.bag?.rocket ?? 0);
      }
      onBay = !!m && !foot && [...things.buildings.values()].some((b) => b.team === team && b.kind === "factory" && b.stock > 0 && m.x >= b.x && m.x <= b.x + 6 && m.y >= b.y + 4 && m.y <= b.y + 6);
      if (mayor() !== meN) { if (plan) drop(); build.hide(); }
      hud.view(view, stat, meN, city, mayor(), onBay, [...things.buildings.values()].some((b) => b.team === team && b.kind === "factory" && b.item === "laser"));
      start.view(player && last >= fallT ? menu : undefined, hud.rows, teams, stat);
      if (city && m) { build.view(city, stat, m.coins); people.view(city, hud.rows, team, meN, mayor(), stat.perCity); }
      const here = new Set<number>(); orbs.clear();
      for (const [list, onFoot] of [[view.tanks ?? [], false], [view.feet ?? [], true]] as const) for (const r of list) {
        here.add(r[0]); if (!onFoot && r[5] & 2) orbs.add(r[0]); let o = others.get(r[0]);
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
      if (player) { own.run(dt, () => held.take(), step, took); if (own.on && last - sentAt >= SEND_EVERY - 0.004) { sentAt = last; send(); } }
      draw(dt, now); perf.ready = settled; perf.frames++; perf.ms.push(performance.now() - t0); if (perf.ms.length > 600) perf.ms.shift();
    },
    busy: () => !settled,
    loadNote: () => (settled ? null : "Loading the map and tanks…"),
    notice: hud.shell.notice,
    destroy() {
      gone = true; window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", blur); window.removeEventListener("pointerup", pu);
      c.canvas.removeEventListener("pointerdown", pd); window.removeEventListener("pointermove", move); build.el.remove(); people.el.remove(); start.el.remove(); c.canvas.removeEventListener("contextmenu", menu); document.removeEventListener("visibilitychange", hide);
      ground?.destroy(); hud.destroy();
    },
  };
}
