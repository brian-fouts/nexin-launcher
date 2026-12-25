// Nexin Nebula (docs/arcade/nexin-nebula.md): teams of small ships fight over one station on a map that wraps round.
// WASD thrusts (with the ship's nose or the screen: nebulaOptions.ts), the mouse aims, the left button fires. The server
// decides everything; this sends what you press and draws its views, all on one timeline (nebulaPredict.ts), so shots land
// where enemies appear. Messages go only into the HUD's fixed places (nebulaHud.ts).
import { audioCtx, loadClips, loopVoice, play, stopGroup, type LoopVoice } from "../audio";
import { ARM_ANGLES, BARE, STATION, type StationLook } from "../art/nebulaModels";
import { nebulaCrosshair, type MapMark, type MapView, type PlaqueLook } from "../art/nebulaHudArt";
import { blastOf, reloadOf, shellFlight, shotAt, showable } from "./nebulaGuns";
import { NebulaHud } from "./nebulaHud";
import { Garage } from "./nebulaGarage";
import { Careful, Cover, deathHint, gunOf, hullEdge, Sender, stationNews, stationParts, thrustOf, turn, viewBox, type Part, type StationRow } from "./nebulaLogic";
import { Options, thrustFor } from "./nebulaOptions";
import { Clock, meetsArm, meetsCircle, Other, Own, Shots, Trigger, type Beam, type Flight, type Shot } from "./nebulaPredict";
import { NebulaScene, type Boom, type Burst, type DockAt, type Flash, type Frame, type Ripple, type ShipDraw, type Spark } from "./nebulaScene";
import { NEBULA_CLIPS, NEBULA_LOOPS, NEBULA_SOUNDS } from "./nebulaSounds";
import { diff, dist, norm } from "./nebulaWrap";
import { canvasSize, type GameClient, type GameCtx } from "./types";

const SHIPS = 12, RETRY = [2, 4, 8, 15]; // s between two tries at loading the files
const SHIMMER_S = 0.25; // how long a shield shimmers where it stopped a shot
const SEEN_PAST = 12; // px past the screen's edge at which part of a ship still shows
const FRESH = 500; // ms without the match moving on, after which your gun stops answering
/** For scripts/nebula-play.mjs and the tests: what the page has drawn and measured. */
export interface NebulaPerf { ready: boolean; frames: number; ms: number[]; calls: number; triangles: number; clears: number; me: { x: number; y: number; gap: number }; cam: { x: number; y: number }; view: { w: number; h: number }; writes: number; views: number; frame: Frame }

export default function nebula(c: GameCtx): GameClient {
  const hud = new NebulaHud(c), player = c.role === "player", garage = player ? new Garage(c.hud, hud, c.send, () => letGo(), () => { options?.close(); release(); }) : null; // however it opens: never both popovers, and your guns rest
  const options = player ? new Options(c.hud, hud.shell.bar.el, () => { garage?.close(); release(); }, () => letGo()) : null; // another steering starts with the keys at rest
  const time = new Clock(), own = new Own(time), shots = new Shots(), gun = new Trigger(), sender = new Sender();
  const others = Array.from({ length: SHIPS }, () => new Other());
  const flights: Flight[] = Array.from({ length: SHIPS }, () => ({ thrust: 0, top: 0, friction: 0 }));
  const ships: ShipDraw[] = Array.from({ length: SHIPS }, () => ({ on: false, x: 0, y: 0, a: 0, px: 0, py: 0, hurt: 0, shield: false, flash: 0, fit: { ...BARE }, docked: false, mend: false, struck: { a: 0, k: 1 }, cls: "scout", up: 0, charge: 0 }));
  const radius = new Array(SHIPS).fill(15), gunAt: string[] = new Array(SHIPS).fill("light"), filled = new Array(SHIPS).fill(0); // each ship's hit circle, its gun, how far that is charged or heated
  const level = new Array(SHIPS).fill(6), flags = new Array(SHIPS).fill(0), deg: (number | null)[] = new Array(SHIPS).fill(null);
  const flashAt = new Array(SHIPS).fill(-1e9), flashOf = new Array(SHIPS).fill(0.35), aimed = new Array(SHIPS).fill(0), aimedAt = new Array(SHIPS).fill(-1e9), fresh = new Array(SHIPS).fill(true), struckAt = new Array(SHIPS).fill(-1e9), stuckAt = new Array(SHIPS).fill(-1e9), stuckN = new Array(SHIPS).fill(0);
  const sparks: Spark[] = Array.from({ length: 48 }, () => ({ on: false, x: 0, y: 0, a: 0, team: 0, t: 0, size: 19, seed: 0, ship: -1, ox: 0, oy: 0, streak: 0 }));
  const flashes: Flash[] = Array.from({ length: 24 }, () => ({ on: false, ship: 0, gun: -1, side: 0, a: 0, t: 0 }));
  const booms: Boom[] = Array.from({ length: 12 }, () => ({ on: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, a: 0, team: 0, seed: 0 }));
  const ripples: Ripple[] = Array.from({ length: 16 }, () => ({ on: false, x: 0, y: 0, a: 0, team: 0, t: 0 }));
  /** `told`: the server's word on this blast has come; until then it is this page's own. */
  const bursts: (Burst & { told: boolean })[] = Array.from({ length: 16 }, () => ({ on: false, x: 0, y: 0, r: 0, w: "", team: 0, t: -1e9, seed: 0, told: false }));
  const beams: Beam[] = Array.from({ length: SHIPS }, () => ({ on: false, i: -1, x: 0, y: 0, x2: 0, y2: 0, w: "", team: 0, stopped: false, hit: -1 }));
  const rays = Array.from({ length: SHIPS }, () => ({ on: false, a: 0, now: 0, w: "" })); let loose: any[] = []; // the others' beams: which way they point; those whose ship is off the view
  const box = { w: 1192, h: 671, k: 1 }, held = new Set<string>(), stuck = new Set<string>(), wish = { x: 0, y: 0 }, thrust = { x: 0, y: 0 }, mouse = { x: 0, y: 0, down: false, in: false };
  const arms: Part[] = ["none", "none", "none", "none"], built = [false, false, false, false], gunAim: number[] = [...ARM_ANGLES], gunSeen = [-1e9, -1e9, -1e9, -1e9];
  const look: StationLook = { team: -1, arms, orb: "none", open: 0, burnt: 0, aim: gunAim };
  const frame: Frame = { now: 0, cx: 0, cy: 0, w: 1192, h: 671, me: -1, ships, shots: shots.list, sparks, flashes, booms, ripples, bursts, beams, station: null };
  const place = { x: 0, y: 0, look };
  const perf: NebulaPerf = { ready: false, frames: 0, ms: [], calls: 0, triangles: 0, clears: 0, me: { x: 0, y: 0, gap: 0 }, cam: { x: 0, y: 0 }, view: box, writes: 0, views: 0, frame };
  (window as unknown as { __nebula: NebulaPerf }).__nebula = perf;
  let can = showable({ classes: {} }), myGun = ""; const inSight: Shot[] = []; // what of this match has finished art
  let stat: any = null, g: any = null, me: any = null, scene: NebulaScene | null = null, loading = false, gone = false, misses = 0, grewAt = -1e9;
  let seq = 0, press = 0, aim = 0, reach = 0, ever = false, wasOwner = -1, side = 0, last = 0, aspect = 16 / 9;
  const cover = new Cover();
  const careful = new Careful();
  let hint = "", life = -1, born = 0, camSet = false, launched = false, since = 0, out = false, clips = false, started = false, cursor = "";
  const P = { x: 0, y: 0, a: 0 };

  const sfx = (k: keyof typeof NEBULA_SOUNDS, x?: number, y?: number) => {
    const s = NEBULA_SOUNDS[k];
    if (x === undefined) { play(s.clip, { vol: s.vol, gap: s.gap }); return; }
    const dx = diff(frame.cx, x), far = Math.hypot(dx, diff(frame.cy, y!)) / box.w; // softer towards the screen's edge
    if (far < 1) play(s.clip, { vol: s.vol * (1 - 0.6 * far), gap: s.gap, pan: (dx / box.w) * 0.8 });
  };
  /** A gun's own sound, once there is one: nothing stands in for it. */
  const bang = (k: string, x: number, y: number) => { if (k in NEBULA_SOUNDS) sfx(k as keyof typeof NEBULA_SOUNDS, x, y); };
  const heard = { laser: 0, focus: 0 }; // how loud the beams are, this frame
  const gunSound = (w: string) => (w === "light" ? "shot" : w);
  const loops: { -readonly [k in keyof typeof NEBULA_LOOPS]?: { voice: LoopVoice; vol: number } } = {};
  /** Lets a running sound swell to `want` (0..1) of its level, or die away, within a quarter of a second. */
  const hum = (k: keyof typeof NEBULA_LOOPS, want: number, dt: number) => {
    let l = loops[k];
    if (!l) { if (!want || !clips) return; const voice = loopVoice(NEBULA_LOOPS[k].clip); if (!voice) return; l = loops[k] = { voice, vol: 0 }; }
    if (l.vol !== want) { l.vol = Math.abs(want - l.vol) < 0.01 ? want : l.vol + (want - l.vol) * Math.min(1, dt * 9); l.voice.set(l.vol * NEBULA_LOOPS[k].vol); }
  };
  /** A hidden page draws no frames, so nothing would fade its running sounds: they stop at once. hum() brings them back. */
  const hide = () => { if (!document.hidden) return; for (const l of Object.values(loops)) { l.vol = 0; l.voice.set(0); } swells(""); gun.swap(); }; // (what it was charged with went off, or is lost, while nobody looked)
  /** Your gun's charge, "" for none: one long swell, cut short when the charge ends before it does. */
  type Swell = "" | "charge" | "charge_rail"; const CHARGES: Record<string, Swell> = { charged: "charge", rail: "charge_rail" };
  let swell: Swell = ""; const swells = (to: Swell) => {
    if (to === swell) return;
    if (swell) stopGroup("neb_charge");
    swell = to; if (to) { const k = NEBULA_SOUNDS[to]; play(k.clip, { vol: k.vol, gap: k.gap, exact: true, group: "neb_charge" }); }
  };
  document.addEventListener("visibilitychange", hide);
  const spark = (x: number, y: number, a: number, team: number, size = 19, ship = -1, w = "") => {
    let q = sparks[0]; for (const s of sparks) { if (!s.on) { q = s; break; } if (s.t < q.t) q = s; }
    q.on = true; q.x = x; q.y = y; q.a = a; q.team = team; q.t = frame.now; q.size = size; q.seed = (q.seed + 31) % 97; q.ship = ship; q.w = w;
    if (ship >= 0) { // it stands in the hull and turns with it
      const s = ships[ship], on = Math.atan2(diff(s.y, y), diff(s.x, x)) - s.a, r = hullEdge(on, s.cls) * 0.86; q.a = a - s.a; q.ox = Math.cos(on) * r; q.oy = Math.sin(on) * r; q.streak = stuckN[ship] = frame.now - stuckAt[ship] < 1 ? stuckN[ship] + 1 : 1; stuckAt[ship] = frame.now;
    }
  };
  const burst = (w: string, team: number, x: number, y: number, r: number, told: boolean) => {
    if (!can.guns.has(w)) return;
    let q = bursts[0]; for (const b of bursts) if (b.t < q.t) q = b; // the oldest
    q.on = true; q.x = x; q.y = y; q.r = r; q.w = w; q.team = team; q.t = frame.now; q.seed = ((q.seed ?? 0) + 37) % 101; q.told = told; bang(`blast_${w}`, x, y);
  };
  const flash = (ship: number, gunNo: number, a: number, s: number) => {
    let q = flashes[0]; for (const f of flashes) { if (!f.on) { q = f; break; } if (f.t < q.t) q = f; }
    q.on = true; q.ship = ship; q.gun = gunNo; q.a = a; q.side = s; q.t = frame.now;
  };
  /** The docks, each open towards the station. */
  const docks = (): DockAt[] => stat.dock.at[stat.nteams].map(([x, y]: [number, number]) => ({ x, y, a: Math.atan2(diff(y, stat.station.y), diff(x, stat.station.x)) }));
  const teamOf = (i: number) => Math.floor(i / stat.perTeam);

  // -------------------------------------------------------------------------------------------- loading
  const load = () => {
    if (loading || scene || gone || !stat) return;
    loading = true;
    NebulaScene.load(c.canvas, Array.from({ length: SHIPS }, (_, i) => teamOf(i)), docks()).then((s) => { if (gone) s.destroy(); else { scene = s; perf.ready = true; } })
      .catch((e) => { // the loading card stays, and the files are asked for again
        if (++misses === 2) console.error("Nexin Nebula: its files won't load", e);
        setTimeout(load, RETRY[Math.min(misses, RETRY.length) - 1] * 1000);
      })
      .finally(() => { loading = false; });
  };

  // -------------------------------------------------------------------------------------------- input
  const aimNow = () => {
    const [w, h] = canvasSize(c.canvas), x = (mouse.x - w / 2) / box.k, y = (mouse.y - h / 2) / box.k;
    if (mouse.in) { aim = Math.atan2(y, x); reach = Math.min(1000, Math.hypot(x, y)); }
    else if (me) aim = me.aim ?? aim; // the mouse hasn't said anything yet: the heading the ship has
  };
  const send = (now: number, hard: boolean) => {
    if (!player || !me || !scene) return; // a bot flies your ship until you can see it
    aimNow(); point();
    if (!talked) { talked = true; if (me.st === "docked") letGo(); }
    const turned = aim + (mouse.in && stat.weapons[me.gun]?.kind === "shell" ? Math.round(reach / 6) * 1e-3 : 0); // a shell bursts where you aim, so how far counts too
    if (!sender.due(now, hard, turned)) return;
    sender.sent(now, turned);
    if (thrust.x || thrust.y) { if (!going) { going = true; pushed = seq + 1; } } else going = false;
    time.input(++seq, thrust.x, thrust.y, aim, now);
    c.send({ seq, mx: thrust.x, my: thrust.y, ...(mouse.in ? { aim: Math.round(aim * 1e4) / 1e4, dist: Math.round(reach) } : {}), fire: mouse.down ? 1 : 0, press, aspect, life: me.life });
  };
  const release = () => { if (mouse.down) { mouse.down = false; send(performance.now(), true); } };
  const typing = (e: KeyboardEvent) => (e.target as HTMLElement)?.tagName === "INPUT" || e.ctrlKey || e.metaKey || e.altKey;
  /** The keys down now count as let go until they are pressed again: a new ship waits in its dock, whatever you still hold. */
  const letGo = () => { for (const k of held) stuck.add(k); keys(); };
  const steer = () => { const { x, y } = wish; thrustOf(held, wish, stuck); if (x !== wish.x || y !== wish.y) { point(); pending = true; garage?.steer(!wish.x && !wish.y); } };
  /** The keys' thrust for the aim of this moment: what is sent, predicted and drawn turn together. */
  const point = () => { if (options) thrustFor(options.settings.steering, wish, aim, thrust); };
  const keys = () => { steer(); if (pending) { pending = false; send(performance.now(), true); } };
  let pending = false, talked = false, going = false, pushed = 0; // pushed: the message this press went out with
  const kd = (e: KeyboardEvent) => {
    if (typing(e)) return;
    if (!e.repeat && e.code === "KeyB") { garage?.toggle(); return; }
    if (!e.repeat && e.code === "KeyO") { options?.toggle(); return; }
    if (e.code === "Escape") { garage?.close(); options?.close(); }
    if (!/^Key[WASD]$/.test(e.code)) return;
    if (e.repeat && !held.has(e.code)) return; // still down from before the window lost the keyboard: no new press
    held.add(e.code); keys();
  };
  const ku = (e: KeyboardEvent) => { stuck.delete(e.code); if (!held.delete(e.code)) return; keys(); };
  const pm = (e: PointerEvent) => { const r = c.canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.in = true; };
  const pd = (e: PointerEvent) => { if (e.button !== 0 || !scene) return; pm(e); if (options?.takes(e.clientX, e.clientY) || garage?.takes(e.clientX, e.clientY)) return; mouse.down = true; press++; gun.press(time.at(performance.now())); send(performance.now(), true); };
  const pu = (e: PointerEvent) => { if (e.button === 0) release(); };
  const blur = () => { held.clear(); stuck.clear(); mouse.down = false; steer(); send(performance.now(), true); };
  const cm = (e: Event) => e.preventDefault();
  if (player) {
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("blur", blur);
    window.addEventListener("pointerup", pu); window.addEventListener("pointermove", pm); c.canvas.addEventListener("pointerdown", pd);
  }
  c.canvas.addEventListener("contextmenu", cm);

  // -------------------------------------------------------------------------------------------- the server's word
  const muzzleOf = (r: any, o: { x: number; y: number; d: number }): boolean => {
    const team = r[2], x = r[3], y = r[4], ux = Math.cos(r[5]), uy = Math.sin(r[5]);
    if (r[1] === "arm") {
      const i = gunOf(diff(stat.station.x, x) - ux * 20, diff(stat.station.y, y) - uy * 20, ARM_ANGLES, STATION.gunAt);
      if (i < 0) return false;
      const gx = Math.cos(ARM_ANGLES[i]) * STATION.gunAt, gy = Math.sin(ARM_ANGLES[i]) * STATION.gunAt, s = side++ & 1;
      gunAim[i] = r[5]; gunSeen[i] = frame.now; flash(0, i, r[5], s);
      o.d = Math.max(0, diff(stat.station.x + gx, x) * ux + diff(stat.station.y + gy, y) * uy);
      o.x = norm(stat.station.x + gx + ux * 23 - uy * (s ? 5 : -5)); o.y = norm(stat.station.y + gy + uy * 23 + ux * (s ? 5 : -5));
      sfx("armGun", o.x, o.y);
      return true;
    }
    let best = -1, bd = 30, along = 0;
    for (const row of g.ships) { // its shooter lies behind it on its line
      if (teamOf(row[0]) !== team || (hulls() && gunAt[row[0]] !== r[1])) continue;
      const dx = diff(row[1], x), dy = diff(row[2], y), back = dx * ux + dy * uy, off = Math.abs(dx * uy - dy * ux);
      if (back > -20 && back < r[6] * 0.1 + 20 && off < bd) { bd = off; best = row[0]; along = back; }
    }
    if (best < 0) return false;
    const s = side++ & 3, sh = ships[best];
    aimed[best] = r[5]; aimedAt[best] = frame.now; o.d = Math.max(0, along);
    if (!sh.on || !scene) return false;
    sh.a = r[5]; flash(best, -1, r[5], s);
    scene.muzzle(best, s, diff(frame.cx, sh.x), diff(frame.cy, sh.y), sh.a, P);
    o.x = norm(frame.cx + P.x); o.y = norm(frame.cy + P.y); bang(gunSound(r[1]), o.x, o.y);
    return true;
  };
  const ballistics = (w: string) => (w === "arm" ? stat.armGun : stat.weapons[w]);
  const hulls = () => Object.keys(stat.classes).length > 1;

  /** The ship a hit here belongs to, or -1. */
  const nearest = (x: number, y: number, shielded = false) => {
    let best = -1, bd = 60; for (let i = 0; i < SHIPS; i++) if (ships[i].on && (!shielded || ships[i].fit.shield)) { const d = dist(ships[i].x, ships[i].y, x, y); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  /** A shield stopped a shot here: the ship under it shimmers on that side. */
  const shimmer = (x: number, y: number) => {
    const best = nearest(x, y, true);
    if (best >= 0) { struckAt[best] = frame.now; ships[best].struck.a = Math.atan2(diff(ships[best].y, y), diff(ships[best].x, x)); }
  };
  const news = (fx: any[]) => {
    for (const e of fx) {
      if (e.k === "hit") {
        if (e.sh) shimmer(e.x, e.y);
        let known = false; // the spark shown when it touched on this screen
        for (const q of sparks) if (frame.now - q.t < 0.5 && dist(q.x, q.y, e.x, e.y) < 70) { known = true; break; }
        if (!known) { if (!e.sh && can.guns.has(e.w ?? "light")) { const w = e.w === "cannon" ? e.w : "", i = w ? nearest(e.x, e.y) : -1; spark(e.x, e.y, i < 0 ? 0 : Math.atan2(diff(ships[i].y, e.y), diff(ships[i].x, e.x)), -1, 19, -1, w); } sfx("hit", e.x, e.y); } // on a shield the shimmer is all there is to see
      } else if (e.k === "blast") { // the one this page showed already moves to where it was
        shots.burst(e.w, e.tm, e.x, e.y, time.at(frame.now * 1000)); let mine: (typeof bursts)[number] | null = null;
        for (const q of bursts) if (!q.told && q.w === e.w && q.team === e.tm && frame.now - q.t < 0.8 && dist(q.x, q.y, e.x, e.y) < 150) { mine = q; break; }
        if (mine) { mine.told = true; mine.x = e.x; mine.y = e.y; mine.r = e.r; } else burst(e.w, e.tm, e.x, e.y, e.r, true);
      } else if (e.k === "kill") {
        hud.log.kill(e, me ? me.id : -1, hud.nameOf, stat.weapons); if (me && e.by === me.id && e.g > 0) sfx("gold");
      } else if (e.k === "bought") {
        sfx("buy");
      } else if (e.k === "boom") {
        const o = e.i === me?.id ? own.pos : others[e.i]?.pos; let b = booms[0]; for (const q of booms) { if (!q.on) { b = q; break; } if (q.t < b.t) b = q; }
        b.on = can.hulls.has(ships[e.i]?.cls ?? "scout"); b.cls = ships[e.i]?.cls; b.x = o?.on ? o.x : e.x; b.y = o?.on ? o.y : e.y; b.vx = o?.on ? o.vx : 0; b.vy = o?.on ? o.vy : 0; b.a = ships[e.i]?.a ?? 0; b.t = frame.now; b.team = teamOf(e.i); b.seed = (b.seed + 17) % 89;
        const down = `down_${b.cls}`; if (down in NEBULA_SOUNDS) bang(down, b.x, b.y); else sfx("shipDown", b.x, b.y);
      } else if (e.k === "arm" || e.k === "orb" || e.k === "take") {
        const mine = !!me && (e.o === teamOf(me.id) || e.tm === teamOf(me.id));
        hud.log.news(stationNews(e), mine);
        if (e.k === "take") { ever = true; built.fill(false); sfx("capture"); } else if (e.k === "orb") { ever = true; sfx("orbDown"); } else sfx("armBreak", e.x, e.y);
      }
    }
  };

  /** Is a ship there on this screen? The server sends a margin around it too, to have ships in place as they come in. */
  const onScreen = (x: number, y: number) => {
    const S = stat.station;
    return Math.abs(diff(me ? me.x : S.x, x)) <= box.w / 2 + SEEN_PAST && Math.abs(diff(me ? me.y : S.y, y)) <= box.h / 2 + SEEN_PAST;
  };
  const died = (now: number) => {
    if (!me.auto) careful.died(now / 1000);
    const t = teamOf(me.id); let foes = 0, friends = 0;
    for (const r of g.ships) { if (r[0] === me.id) continue; if (teamOf(r[0]) !== t) { if (!(r[8] & 2) && onScreen(r[1], r[2])) foes++; } else if (dist(r[1], r[2], me.x, me.y) <= 650) friends++; }
    const st = g.st as StationRow | null, near = dist(me.x, me.y, stat.station.x, stat.station.y) < 420;
    hint = deathHint({ gun: me.by?.[1] ?? "", nearStation: near, theirStation: near && !!st && st.o >= 0 && st.o !== t && st.b > 0, leftStation: now / 1000 - cover.left, foes, friends, life: now / 1000 - born, fromDock: 0 });
  };

  const client: GameClient = {
    state(view: any, fx: any[], s: any | undefined, now: number) {
      if (s) { stat = s; can = showable(s); load(); }
      if (!stat || !view.ships) return;
      const board = view.board ?? g?.board;
      if (!g || view.t > g.t) grewAt = now;
      g = view; g.board = board; perf.views++;
      frame.now = now / 1000;
      const old = time.at(now), was = me;
      me = view.me ?? null;
      time.view(view.t, me ? me.seq : -1, me ? me.at : 0, now);
      const s2 = time.at(now);
      if (me && seq < me.seq) seq = me.seq; // a page that came back goes on counting
      for (let i = 0; i < SHIPS; i++) if (others[i].pos.on) fresh[i] = false;
      const inView = new Set<number>();
      for (const r of view.ships) {
        const i = r[0], id = Object.keys(stat.classes)[r[9] ?? 0] ?? "scout", cls = stat.classes[id], f = flights[i];
        const n = r[10] ?? 0, P = stat.parts; // the engine on its hull
        f.thrust = cls.thrust * (1 + (P?.thrust[n] ?? 0)); f.top = cls.top * (1 + (P?.top[n] ?? 0)); f.friction = stat.friction;
        inView.add(i); level[i] = r[6]; flags[i] = r[8]; deg[i] = r[5];
        const q = ships[i], fit = q.fit; fit.engine = n; fit.shield = r[11] ?? 0; fit.bot = r[12] ?? 0; fit.gun = r[13] && id === "scout" ? "needle" : "base"; q.cls = id; q.up = r[13] ?? 0; radius[i] = cls.r; gunAt[i] = cls.guns?.[q.up ? 1 : 0] ?? "light"; filled[i] = (r[14] ?? 0) / 4; q.mend = (r[8] & 4) > 0;
        if (me && i === me.id) continue;
        others[i].view(r[1], r[2], r[3], r[4], r[5], r[7], view.t, old, s2, f);
      }
      for (let i = 0; i < SHIPS; i++) if (!inView.has(i) || (me && i === me.id)) { others[i].drop(); fresh[i] = true; }
      if (me) {
        own.view(me, me.auto ? deg[me.id] : null, view.t, old, s2, stat.friction);
        if (me.life !== life) { life = me.life; born = now / 1000; launched = false; camSet = false; if (me.st === "docked") { own.block = seq; letGo(); } }
        const shut = !!view.docks && !!me.wait; // the docks are shut for everybody: no press launches yet, and a key that counted as ready may stay down
        if (shut !== (own.block === Infinity)) own.block = shut ? Infinity : -1;
        if (shut && view.docks[2]) { /* it launches when they open */ }
        else if (me.wait && (thrust.x || thrust.y) && me.seq >= pushed) { own.block = seq; letGo(); } // the server saw this press and says it isn't a fresh one
        if (me.st === "dead" && was && was.st !== "dead" && was.id === me.id) died(now);
        cover.see(view.st?.o === teamOf(me.id) && view.st.b > 0, dist(me.x, me.y, stat.station.x, stat.station.y) <= stat.station.deck, me.st === "flying", now / 1000);
        let mine = false; for (const q of shots.list) if (q.mine && q.id < 0) { mine = true; break; }
        if (!mine) gun.sync(me.cd > 0 ? view.t + me.cd : 0); // ready is ready, also when this view came a moment early: a beam doesn't blink
        if (me.gun !== myGun) { myGun = me.gun; gun.swap(); }
      } else own.drop();
      shots.view(view.shots, view.t, s2, ballistics, muzzleOf);
      const lit = new Set<number>(); loose = [];
      for (const b of view.beams ?? []) {
        const i = b[0]; if (!can.guns.has(b[5]) || (me && !me.auto && i === me.id)) continue; // yours is drawn from your own mouse, unless a bot flies your ship
        if (i < 0) { loose.push(b); continue; }
        const q = rays[i]; q.a = Math.atan2(diff(b[2], b[4]), diff(b[1], b[3])); if (!q.on || q.w !== b[5]) q.now = q.a; q.on = true; q.w = b[5]; lit.add(i);
      }
      for (let i = 0; i < SHIPS; i++) if (!lit.has(i)) rays[i].on = false;
      const st = view.st as StationRow | null;
      if (st) {
        if (st.o >= 0 && st.b > 0) { ever = true; if (st.o !== wasOwner) built.fill(false); wasOwner = st.o; } else if (st.o < 0) { if (wasOwner >= 0) wasOwner = -1; }
        for (let i = 0; i < 4; i++) if (st.o >= 0 && st.a[i] > 0) built[i] = true;
      }
      news(fx);
      if (!started && view.t < 3) { started = true; sfx("start"); }
      hud.view(view, stat, hint, plaque(st), minimap(st), careful.on); garage?.view(me, stat);
    },

    frame(now: number) {
      hud.shell.hold(!scene);
      hud.frame();
      if (!stat || !g || !scene) return;
      const t0 = performance.now(), dt = Math.min(0.1, Math.max(0, now / 1000 - last)); last = now / 1000; frame.now = last;
      if (!clips && audioCtx()) { clips = true; void loadClips(NEBULA_CLIPS); }
      const levels = stat.hpLevels ?? 4; // a match begun before this release tells hulls apart in four steps
      const [w, h] = canvasSize(c.canvas); garage?.frame(w, h); options?.frame(hud.shell.bottomH);
      viewBox(w, h, stat.viewArea, stat.aspect[0], stat.aspect[1], box); aspect = Math.round((w / Math.max(1, h)) * 100) / 100;
      send(now, false);
      const s = time.at(now), mine = me ? me.id : -1, alive = !!me && me.st !== "dead";
      if (me) { const p = own.draw(s); frame.cx = p.x; frame.cy = p.y; } else if (!camSet) { frame.cx = stat.station.x; frame.cy = stat.station.y; }
      camSet = true;
      if (me && own.flying && !launched && !me.auto) { launched = true; since = frame.now; if (me.st === "docked") sfx("launch"); if (stuck.size) { stuck.clear(); keys(); } }
      if (launched && me?.st === "flying") careful.lives(frame.now - since);
      const home = !!me && alive && me.st === "docked" && !own.flying; if (home && out) sfx("dock"); out = alive && !home;
      for (let i = 0; i < SHIPS; i++) {
        const q = ships[i];
        if (i === mine) {
          q.on = alive && can.hulls.has(q.cls!); if (!alive) continue;
          q.x = own.pos.x; q.y = own.pos.y;
          if (me.auto) { const a = deg[i] === null ? q.a : (deg[i]! * Math.PI) / 180; q.a = rays[i].on ? rays[i].now = turn(rays[i].now, rays[i].a, 14 * dt) : turn(q.a, a, 8 * dt); } else { aimNow(); point(); q.a = aim; }
          const push = own.flying && !me.auto; q.px = push ? thrust.x : 0; q.py = push ? thrust.y : 0;
        } else {
          q.on = others[i].pos.on && can.hulls.has(q.cls!); if (!q.on) continue;
          const p = others[i].draw(s), d = deg[i]; q.x = p.x; q.y = p.y;
          q.px = d === null ? 0 : Math.cos((d * Math.PI) / 180); q.py = d === null ? 0 : Math.sin((d * Math.PI) / 180);
          // nobody is told where others aim (V2): a nose points where its last shot went, else where the ship is headed
          if (rays[i].on) { rays[i].now = turn(rays[i].now, rays[i].a, 14 * dt); aimed[i] = rays[i].now; aimedAt[i] = frame.now; fresh[i] = true; } // its nose follows its beam
          const to = frame.now - aimedAt[i] < 1.2 ? aimed[i] : flags[i] & 2 ? Math.atan2(diff(p.y, stat.station.y), diff(p.x, stat.station.x)) : Math.hypot(p.vx, p.vy) > 25 ? Math.atan2(p.vy, p.vx) : q.a;
          q.a = fresh[i] ? to : turn(q.a, to, 9 * dt); fresh[i] = false;
        }
        q.charge = filled[i] > (q.charge ?? 0) ? Math.min(filled[i], q.charge! + dt * 2) : Math.max(filled[i], q.charge! - dt * 6); // told in quarters, 15 times a second
        q.docked = (flags[i] & 2) > 0 && !(i === mine && own.flying);
        q.hurt = level[i] <= levels / 3 ? 2 : level[i] <= (levels * 2) / 3 ? 1 : 0; q.struck.k = Math.min(1, (frame.now - struckAt[i]) / SHIMMER_S); q.shield = (flags[i] & 1) > 0; q.flash = frame.now - flashAt[i] < 0.05 ? flashOf[i] : 0;
      }
      // results or a lost connection: nothing moves any more, so both are silent within a second of the last view
      const runs = now - grewAt < FRESH && !document.hidden, pace = runs ? dt : dt * 2;
      hum("engine", runs && alive && own.flying && !me.auto ? (thrust.x || thrust.y ? 1 : 0.35) : 0, pace); hum("weld", runs && alive && ships[mine].mend ? 1 : 0, pace);
      // your gun
      const wpn = me && can.guns.has(me.gun) ? stat.weapons[me.gun] : null; let burning = false, filling: Swell = ""; hud.burst = false;
      if (wpn && alive && !me.auto && own.flying && now - grewAt < FRESH) {
        let ring = false; for (const [x, y] of stat.dock.at[stat.nteams]) if (dist(x, y, own.pos.x, own.pos.y) <= stat.dock.r) ring = true;
        const warhead = wpn.remote && !ring ? shots.list.find((o) => o.mine && !o.done && o.w === me.gun) : undefined;
        hud.burst = !!warhead;
        if (wpn.kind === "beam") burning = gun.burns(s, mouse.down, !ring);
        else if (warhead && gun.clicked(s)) { warhead.done = s; spent(warhead); } // this click sets it off where it is
        else {
          const share = wpn.charge ? gun.release(s, mouse.down, !ring, wpn.charge, !!wpn.full_only, reloadOf(wpn)) : gun.fires(s, mouse.down, !ring, reloadOf(wpn)) ? 1 : null;
          if (share !== null) {
            const k = side++ & 3, cls = me.cls ?? "scout", L = shotAt(stat, cls, me.gun, share); scene.muzzle(mine, k, 0, 0, aim, P);
            const o = shots.fire(seq, me.gun, teamOf(mine), own.pos.x, own.pos.y, norm(frame.cx + P.x), norm(frame.cy + P.y), aim, L.speed, wpn.kind === "shell" ? shellFlight(mouse.in ? reach : null, stat.classes[cls].r, L.range) : L.range, s, wpn);
            if (share < 1) o.r = L.r;
            flash(mine, -1, aim, k); bang(gunSound(me.gun), own.pos.x, own.pos.y);
          }
          if (wpn.charge) { const f = ships[mine].charge = gun.charge(s, wpn.charge); if (f > 0 && (swell || f < 0.25)) filling = CHARGES[me.gun] ?? ""; } // yours to the frame
        }
      }
      swells(document.hidden ? "" : filling); shots.step(s, meets, met, spent);
      let lines = 0; const team = me ? teamOf(mine) : -1;
      if (burning) cast(beams[lines++], mine, aim, me.gun, team);
      if (now - grewAt < FRESH) {
        for (let i = 0; i < SHIPS; i++) if (rays[i].on && ships[i].on && (i !== mine || me!.auto)) cast(beams[lines++], i, ships[i].a, rays[i].w, teamOf(i));
        for (const b of loose) if (lines < SHIPS) { const q = beams[lines++]; q.on = true; q.i = q.hit = -1; [, q.x, q.y, q.x2, q.y2, q.w, q.team] = b; q.stopped = !!b[7]; }
      }
      while (lines < SHIPS) beams[lines++].on = false;
      heard.laser = heard.focus = 0; // of each kind of beam the loudest is heard: yours, or one near you
      for (const b of beams) {
        if (!b.on || !(b.w in heard)) continue;
        const k = b.w as keyof typeof heard, far = me && b.i === mine ? 0 : Math.min(dist(frame.cx, frame.cy, b.x, b.y), dist(frame.cx, frame.cy, b.x2, b.y2)) / box.w;
        if (far < 1) heard[k] = Math.max(heard[k], (1 - 0.6 * far) * (k === "focus" ? 0.5 + 0.5 * (ships[b.i]?.charge ?? 0) : 1));
      }
      hum("laser", runs ? heard.laser : 0, pace); hum("focus", runs ? heard.focus : 0, pace);
      if (can.all) frame.shots = shots.list; else { inSight.length = 0; for (const o of shots.list) if (can.guns.has(o.w)) inSight.push(o); frame.shots = inSight; }
      station(dt);
      cross();
      scene.size(w, h, Math.min(2, window.devicePixelRatio || 1)); scene.follow(c.canvas);
      frame.w = box.w; frame.h = box.h; frame.me = mine; frame.station = g.st ? place : null;
      scene.draw(frame);
      perf.frames++; perf.calls = scene.calls.draw; perf.triangles = scene.calls.triangles; perf.writes = hud.writes;
      perf.me.x = own.pos.x; perf.me.y = own.pos.y; perf.me.gap = own.gap; perf.cam.x = frame.cx; perf.cam.y = frame.cy;
      if (perf.ms.length >= 600) perf.ms.length = 0; perf.ms.push(performance.now() - t0);
    },
    busy: () => !scene,
    loadNote: () => (perf.frames > 1 ? null : // it has been drawn, so there is something to see
      misses < 2 ? "" : "The game's files aren't loading. It keeps trying."),
    notice: hud.shell.notice,
    destroy() {
      gone = true; swells(""); for (const l of Object.values(loops)) l.voice.stop(); document.removeEventListener("visibilitychange", hide); scene?.destroy(); garage?.destroy(); options?.destroy(); hud.destroy(); c.canvas.style.cursor = "";
      window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", blur);
      window.removeEventListener("pointerup", pu); window.removeEventListener("pointermove", pm); c.canvas.removeEventListener("pointerdown", pd); c.canvas.removeEventListener("contextmenu", cm);
    },
  };

  // -------------------------------------------------------------------------------------------- what the HUD's pictures show
  const known: Part[] = ["none", "none", "none", "none"], face: PlaqueLook = { team: -1, arms: known, open: true, orbHurt: false, burnt: false, seen: false };
  const plaque = (st: StationRow | null): PlaqueLook => {
    const S = stat.station, x = me ? me.x : S.x, y = me ? me.y : S.y;
    if (!st) { known.fill("none"); face.team = -1; face.open = true; face.burnt = false; face.seen = false; return face; }
    const p = stationParts(st, ever, built, known);
    face.team = st.o >= 0 && st.b > 0 ? st.o : -1; face.open = p.open; face.orbHurt = p.orb === "worn" || p.orb === "hurt"; face.burnt = p.burnt;
    face.seen = Math.abs(diff(x, S.x)) < box.w / 2 + STATION.deckR && Math.abs(diff(y, S.y)) < box.h / 2 + STATION.deckR;
    return face;
  };
  const marks: MapMark[] = Array.from({ length: SHIPS }, () => ({ x: 0, y: 0, team: 0 })), shown: MapMark[] = [];
  const spot = { x: 0, y: 0, team: -1, arms: known, burnt: false }, map: MapView = { size: 6000, x: 0, y: 0, me: null, ships: shown, docks: [], station: spot };
  /** The minimap: you, your team, the enemies on your screen, the docks and the station as you last saw it. */
  const minimap = (st: StationRow | null): MapView => {
    const S = stat.station; let n = 0; shown.length = 0;
    const add = (i: number, x: number, y: number) => { if (me && i === me.id) return; const m = marks[n++]; m.x = x; m.y = y; m.team = teamOf(i); shown.push(m); };
    for (const r of g.ships) if ((me && teamOf(r[0]) === teamOf(me.id)) || onScreen(r[1], r[2])) add(r[0], r[1], r[2]);
    for (const r of g.mates ?? []) add(r[0], r[1], r[2]);
    map.size = stat.map; map.x = me ? me.x : S.x; map.y = me ? me.y : S.y; map.me = me && me.st !== "dead" ? (me.auto && deg[me.id] !== null ? (deg[me.id]! * Math.PI) / 180 : aim) : null;
    if (!map.docks.length) map.docks = stat.dock.at[stat.nteams].map(([x, y]: [number, number], team: number) => ({ x, y, team }));
    spot.x = S.x; spot.y = S.y; spot.team = face.team; spot.burnt = !!st && face.burnt;
    return map;
  };

  let struck = -1;
  const meets = (o: Shot, x: number, y: number, dx: number, dy: number) => reaches(o.team, o.r || (ballistics(o.w)?.r ?? 3), o.past, x, y, dx, dy);
  /** What a shot or a beam of a team, `r` wide each way, reaches on this screen first: an enemy ship (but those in `past`), the
   *  held station, a dock's ring. */
  const reaches = (tm: number, r: number, past: number, x: number, y: number, dx: number, dy: number): number | null => {
    let best: number | null = null; struck = -1;
    for (let i = 0; i < SHIPS; i++) {
      const q = ships[i];
      if (!q.on || teamOf(i) === tm || flags[i] & 2 || past & (1 << i)) continue;
      const k = meetsCircle(x, y, dx, dy, q.x, q.y, radius[i] + r);
      if (k !== null && (best === null || k < best)) { best = k; struck = i; }
    }
    for (const [cx, cy] of stat.dock.at[stat.nteams]) { const k = meetsCircle(x, y, dx, dy, cx, cy, stat.dock.r); if (k !== null && (best === null || k < best)) { best = k; struck = -2; } }
    const st = g.st as StationRow | null, S = stat.station;
    if (st && st.o >= 0 && st.b > 0 && st.o !== tm) {
      const rx = diff(S.x, x), ry = diff(S.y, y);
      if (rx * rx + ry * ry < 330 * 330) {
        const k = meetsCircle(x, y, dx, dy, S.x, S.y, S.orb + r); if (k !== null && (best === null || k < best)) { best = k; struck = -1; }
        for (let i = 0; i < 4; i++) { if (!(st.a[i] > 0)) continue; const q = meetsArm(rx, ry, dx, dy, ARM_ANGLES[i], S.armFrom, S.armTo, S.armHalf + r); if (q !== null && (best === null || q < best)) { best = q; struck = -1; } }
      }
    }
    return best;
  };
  /** A beam from ship `i` along `a`, as far as it gets on this screen; its light starts at the muzzle. */
  const cast = (q: Beam, i: number, a: number, w: string, team: number) => {
    const s = ships[i], R: number = stat.weapons[w].range, ux = Math.cos(a), uy = Math.sin(a), k = reaches(team, stat.weapons[w].r, 0, s.x, s.y, ux * R, uy * R);
    const sx = diff(frame.cx, s.x), sy = diff(frame.cy, s.y); scene!.muzzle(i, 0, sx, sy, a, P);
    const long = Math.max(R * (k ?? 1), (P.x - sx) * ux + (P.y - sy) * uy); // never back into its own hull
    q.on = true; q.i = i; q.w = w; q.team = team; q.stopped = k !== null; q.hit = k === null ? -1 : Math.max(-1, struck);
    q.x = norm(frame.cx + P.x); q.y = norm(frame.cy + P.y); q.x2 = norm(s.x + ux * long); q.y2 = norm(s.y + uy * long);
  };
  /** A shell at the end of its flight, or a warhead you set off: it bursts in open space. */
  const spent = (o: Shot) => burst(o.w, o.team, o.px, o.py, blastOf(stat, o.w, o.r), false);
  const met = (o: Shot, x: number, y: number) => {
    const through = struck >= 0 && !!stat.weapons[o.w]?.through; if (through) o.past |= 1 << struck;
    if (!can.guns.has(o.w)) return through;
    if (struck === -2) { // a dock's ring stops it: a spark and a short local ripple
      stat.dock.at[stat.nteams].forEach(([dx, dy]: [number, number], team: number) => {
        const ox = diff(dx, x), oy = diff(dy, y); if (Math.abs(Math.hypot(ox, oy) - stat.dock.r) > 30) return;
        let q = ripples[0]; for (const r of ripples) { if (!r.on) { q = r; break; } if (r.t < q.t) q = r; }
        q.on = true; q.x = x; q.y = y; q.a = Math.atan2(oy, ox); q.team = team; q.t = frame.now;
      });
      spark(x, y, o.a + Math.PI, o.team, 11); return false;
    }
    const blast = blastOf(stat, o.w, o.r); if (blast) burst(o.w, o.team, x, y, blast, false);
    if (struck >= 0) { // it shows on the hull, not on the circle round it; needles come fast, so each lights the hull less
      const s = ships[struck], on = Math.atan2(diff(s.y, y), diff(s.x, x)), r = hullEdge(on - s.a, s.cls) * 0.9; x = norm(s.x + Math.cos(on) * r); y = norm(s.y + Math.sin(on) * r);
      flashAt[struck] = frame.now; flashOf[struck] = o.w === "needle" ? 0.14 : 0.35;
    }
    if (!blast) { spark(x, y, o.a + Math.PI, o.team, o.w === "arm" ? 24 : 19, o.w === "needle" || o.w === "rail" ? struck : -1, o.w); sfx("hit", x, y); } // chips off a cannon's, a hole through what a rail shot pierced
    return through;
  };
  const station = (dt: number) => {
    const st = g.st as StationRow | null; if (!st) return;
    const p = stationParts(st, ever, built, arms);
    place.x = stat.station.x; place.y = stat.station.y;
    look.team = st.o >= 0 && st.b > 0 ? st.o : -1; look.orb = p.orb; look.burnt = p.burnt ? 1 : 0; look.open = p.open ? 1 : 0; // where it is heading: nebulaShow.ts plays the way there
    for (let i = 0; i < 4; i++) {
      let to = ARM_ANGLES[i] + 0.5 * Math.sin(frame.now * 0.7 + i * 1.6);
      if (frame.now - gunSeen[i] < 1) continue; // it points where it last fired
      const gx = stat.station.x + Math.cos(ARM_ANGLES[i]) * STATION.gunAt, gy = stat.station.y + Math.sin(ARM_ANGLES[i]) * STATION.gunAt; let near = 380;
      for (let k = 0; k < SHIPS; k++) if (ships[k].on && teamOf(k) !== look.team) { const d = dist(gx, gy, ships[k].x, ships[k].y); if (d < near) { near = d; to = Math.atan2(diff(gy, ships[k].y), diff(gx, ships[k].x)); } }
      gunAim[i] = turn(gunAim[i], to, (arms[i] === "hurt" ? 1.1 : 3) * dt);
    }
  };
  /** The crosshair, as in Skimmer: another colour over an enemy, nothing else. */
  const cross = () => {
    if (!player) return;
    const x = norm(frame.cx + Math.cos(aim) * reach), y = norm(frame.cy + Math.sin(aim) * reach); let hot = false;
    if (me) for (let i = 0; i < SHIPS; i++) if (ships[i].on && teamOf(i) !== teamOf(me.id) && dist(x, y, ships[i].x, ships[i].y) <= radius[i] + 5) { hot = true; break; }
    const k = hot ? "hot" : "idle"; if (k !== cursor) { cursor = k; c.canvas.style.cursor = nebulaCrosshair(hot); }
  };
  return client;
}
