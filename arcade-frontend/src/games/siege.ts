// Nexin Siege (docs/arcade/nexin-siege.md, how it works: docs/tech/nexin-siege.md): soldiers fight over flags in steel bases, and whoever
// holds them long enough wins. Your own soldier runs ahead of the server (siegeWorld.ts Me) and the others are carried on along their way;
// whom you see, what hits and who holds what is the server's word. Pictures: src/art/siegeScene.ts. This file and all it needs are
// fetched only when a match opens (main.ts, lazyGame.ts).
import * as THREE from "three";
import { SiegeCrowd } from "../art/siegeCrowd";
import type { SoldierView } from "../art/siegeCrowd";
import type { MapPicture } from "../art/siegeMapArt";
import { CAMERA_DOWN } from "../art/siegeKit";
import { ScopeView } from "../art/siegeArtScope";
import type { GunName } from "../art/siegeArtGuns";
import type { EnergyGun } from "../art/siegeArtShots";
import { SiegeScene, loadSiegeArt, type SiegeArt } from "../art/siegeScene";
import { SiegeSounds } from "../art/siegeSounds";
import type { SiegeDig, SiegeHuntSounds } from "../art/siegeDig"; // the code comes only with that map
import { BUILDS, BUILD_KEYS, CAR, CARS, CAR_GUN, GRENADE_N, JOBS, JOB_NAMES, TURRET_GUN, TURRET_ROCKET, WEAPONS, gunOf, looks, type BuildKey, type GunKey, type JobName } from "./siegeGear";
import { Cars } from "./siegeCars";
import { SiegeHud } from "./siegeHud";
import { nameTag, plain, type Base, type Match, type Person, type Self } from "./siegeHudLogic";
import { Beasts, Places, Purse, beastLine, crew, huntHint, huntRules, lay as stand, stageLine, stageOf, type HuntRules, type Stage } from "./siegeHunt";
import { SiegeMap, mapUrl, type MapFile } from "./siegeMapLogic";
import { BUILDING, FIRED, DT, LOW_OVER, SCOPE_STEPS, gap, THREW, VEIL_STEPS, lobHeight, sprints } from "./siegeMoveLogic";
import { Fog } from "./siegeSight";
import { Works } from "./siegeWorks";
import { AHEAD, type Foe, Flights, GAME_KEYS, Hands, Me, Others, Wishes, scopeOut, viewOf } from "./siegeWorld";
import { sizeCanvas, type GameClient, type GameCtx } from "./types";

const CATCH_UP = 8; // steps one picture makes up for, at most
const QUIET_MS = 1000; // without a word from the server this long your soldier waits too
const SHADE = 0.46, SHADE_RGB = [12, 15, 20]; // over what you can't see
const FW = 26, FH = 18; // m each way the shade is drawn
const SIN = Math.sin(CAMERA_DOWN), SPECIAL = /^Key[TXE]$/;
const CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="27" height="27"><g fill="none" stroke-linecap="square"><path id="a" d="M13.5 2v7M13.5 18v7M2 13.5h7M18 13.5h7" stroke="#0b0b0c" stroke-width="4"/><path d="M13.5 2v7M13.5 18v7M2 13.5h7M18 13.5h7" stroke="#f3ecd8" stroke-width="2"/></g></svg>')}") 13 13, crosshair`;

export default function siege(c: GameCtx): GameClient {
  const player = c.role === "player", hands = new Hands(), me = new Me(), sounds = new SiegeSounds(), wishes = new Wishes(), lens = new ScopeView();
  const hud = new SiegeHud(c, (to) => { if (player) c.send({ act: "pad", to }); }, (code) => { if (!special(code)) { hands.press(code); hands.release(code); } }, (o) => { if (player) c.send(o); });
  let stat: any = null, gone = false, opening = false, failed = false, last = 0, acc = 0, heard = 0, lastU = 0, saidU = 0, toldAspect = 0;
  let M: SiegeMap | null = null, scene: SiegeScene | null = null, fog: Fog | null = null, others: Others | null = null, flights: Flights | null = null, works: Works | null = null, cars: Cars | null = null, renderer: THREE.WebGLRenderer | null = null;
  /** Bug Hunt (siegeHunt.ts): null on every other map */
  let hunt: { rules: HuntRules; file: MapFile; places: Places; beasts: Beasts; dig: SiegeDig; ears: SiegeHuntSounds; stage: Stage | null; purse: Purse } | null = null;
  const BEAST = 1000; // numbers from here on are creatures
  let match: Match = { flags: [], holder: -1, count: 0, need: 0 }, start: [number, number][] = [], serverS = 0, serverAt = 0, reloading = false, hudDue = 0;
  const early: [any, any][] = [], people = new Map<number, Person>(), teams = new Map<number, string>(), known = new Set<number>();
  const mouse = { x: 0, y: 0, on: false }, cam = { x: 50, y: 50 }, aim = { x: 0, y: 0 };
  let paid = 0, pushed = 0, reach = 8, facing = 0, batch: { n: number; k: number[]; a: number[] } | null = null, view = { half: 23, aspect: 2, px: 28 }, W = 1280, H = 486;
  const perf = { wrecks: 0, ready: false, frames: 0, ms: [] as number[], gap: [] as number[], calls: 0, tris: 0, kills: 0, booms: 0, shimmers: 0, seen: 0, ghosts: 0, beasts: 0 };

  // ---- opening: the map, its pictures and the soldier, all behind the loading card
  const open = async (): Promise<void> => {
    opening = true;
    try {
      const rules = huntRules(stat.rules);
      const [file, art, digs] = await Promise.all([fetch(mapUrl(stat.map, stat.hash)).then((r) => { if (!r.ok) throw new Error(`map ${r.status}`); return r.json() as Promise<MapPicture>; }), loadSiegeArt(),
        rules ? import("../art/siegeDig").then((d) => d.loadDigArt().then((a) => ({ d, a }))) : null]);
      if (gone) return;
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
      r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = false;
      renderer = r; M = new SiegeMap(file); if (rules) stand(M, file); fog = new Fog(M); others = new Others(M); flights = new Flights(M); works = new Works(M); cars = new Cars(M, (file.bases ?? []).flatMap((b) => (b.workshop ? [b.workshop] : [])));
      const s = new SiegeScene(file, art, digs ? digs.d.digIn(digs.a) : undefined); s.warm(r);
      if (rules && digs) { const places = new Places(file), dig = s.part as SiegeDig, ears = new digs.d.SiegeHuntSounds(); dig.ears = ears; hunt = { rules, file, places, beasts: new Beasts(M, places), dig, ears, stage: null, purse: new Purse() }; }
      const floors = file.floors ? atob(file.floors) : "", n = file.size;
      hud.map(M, (x, y) => { const i = y * n + x; return !!floors && ((floors.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3) > 0; }, file.safe, (file.bases ?? []) as unknown as Base[]);
      hud.pictures(manPicture(r, art, "rifleman", true), Object.fromEntries(JOB_NAMES.map((k) => [k, manPicture(r, art, k, false)])) as Record<JobName, string>);
      start = (file.places ?? []).map(([x, y]) => [x, y]);
      s.men.onStep = (x, y, id) => hunt?.dig.boot(id, x, y) ? hunt.ears.at("soft", x, y, id === String(me.num)) : sounds.step(x, y, s.steel(x, y), id === String(me.num));
      scene = s;
      const p = start[0] ?? [n / 2, n / 2]; cam.x = p[0]; cam.y = p[1];
      for (const [g, st] of early.splice(0)) take(g, st);
      perf.ready = true;
    } catch (e) { console.error("[nexin-siege] the map or its pictures won't load", e); failed = true; if (!gone) setTimeout(() => { failed = false; if (!gone) void open(); }, 3000); }
  };

  // ---- what the server says
  const take = (g: any, st: any): void => {
    if (st) roster(st);
    if (g.u <= lastU) { for (const i of works!.clear()) scene!.unbuilt(String(i)); for (const i of cars!.clear()) scene!.uncar(`c${i}`); hunt?.beasts.clear(); } // a new connection
    lastU = g.u; heard = performance.now();
    if (g.s > serverS) { serverS = g.s; serverAt = heard; }
    const S = scene!;
    if (g.k) for (const [n, k, d, price] of g.k) { const p = people.get(n); if (p) { p.kills = k; p.deaths = d; p.price = price ?? 0; } }
    if (g.m) matched(g.m);
    if (!g.me) return;
    const wasAlive = me.alive, before = me.at(1);
    const money = me.pack.money, had = me.pack.bought.size + me.pack.kg; paid = 0;
    const rode = me.ride; for (const i of cars!.told(g.s, g.c, g.r?.[0] ?? -1, others!.clock)) { if (!(g.f ?? []).some((e: any[]) => e[0] === "wreck")) S.uncar(`c${i}`); else lately.set(i, g.s); }
    me.told(M!, g.a, g.me, g.w, g.r);
    if (!!rode !== !!me.ride || rode?.seat !== me.ride?.seat) { sounds.at("hatch", me.s.x, me.s.y, true); if (me.ride && !me.ride.seat) sounds.at("carstart", me.s.x, me.s.y, true); hands.mouse = false; }
    if (g.w && me.pack.money < money && me.pack.bought.size + me.pack.kg !== had) sounds.buy();
    for (const [kind, n] of g.p ?? []) if (kind === "kill") paid += n; else if (kind === "bug" && hunt) hunt.purse.add(n, heard / 1000); else if (kind !== "bounty") hud.paid(kind, n); // the line of the kill tells of a bounty
    if (me.rose && me.pack.spent) hud.paid("ammo", -me.pack.spent);
    if (me.alive && !wasAlive) { hands.mouse = hands.mouse && mouse.on; fog!.stand(me.s.x, me.s.y); }
    const id = String(me.num), lead = me.ahead(g.s, g.a), O = others!, F = flights!;
    for (const e of g.f ?? []) event(e, id, before);
    hunt?.places.told(g.q);
    for (const h of works!.told(g.q, heard / 1000)) sounds.at(h.k, h.x, h.y);
    for (const [i, how] of g.y ?? []) {
      const w = works!.gone(i); if (!w) continue;
      if (!how) { S.unbuilt(String(i)); continue; }
      S.wrecked(String(i), how === 1); sounds.at(how === 1 ? "wreck" : "crash", w.x, w.y);
    }
    if (me.alive) fog!.stand(me.s.x, me.s.y);
    const seen = (x: number, y: number): boolean => me.alive && Math.abs(x - me.s.x - lens.x) < view.half && Math.abs(y - me.s.y - lens.y) < H / 2 / view.px / SIN && fog!.sees(x, y);
    O.told(g.s, g.t, g.e, seen); hunt?.beasts.told(g.s, g.z, seen); for (const i of cars!.look(seen)) S.uncar(`c${i}`);
    for (const [i, x, y, strength] of g.h ?? []) { S.shimmer(`h${i}`, x / 100, y / 100, strength); perf.shimmers++; } // somebody invisible, close by: no more than that
    for (const i of g.x ?? []) { const f = F.list.find((q) => q.id === i && q.w.energy); if (f) { S.burst(f.q.x, f.q.y, f.q.vx, f.q.vy, energy(f.w.n)); sounds.lands(energy(f.w.n), f.q.x, f.q.y); } }
    const shooters = new Set<string>();
    for (const f of F.told(g.b, g.x, g.a, Math.round(Math.min(lead, AHEAD)))) if (f.n < 0 && f.q.over >= 3) { // just fired
      const since = (Math.ceil((LOW_OVER / f.w.speed) * 30) - f.q.over) * DT, tower = f.w === TURRET_GUN || f.w === TURRET_ROCKET, tx = f.q.x - f.q.vx * since, ty = f.q.y - f.q.vy * since;
      if (tower) { const t = works!.from(tx, ty); if (t) S.builtFired(String(t.id)); sounds.at(f.w === TURRET_GUN ? "turret" : "launch", tx, ty); continue; }
      if (f.w === CAR_GUN) { const k = cars!.near(tx, ty, 2.5, (q) => q.seats[1] > 0); if (k) S.carFired(`c${k.id}`); sounds.at("cargun", tx, ty); continue; }
      const by = nearest(tx, ty);
      if (f.w.n === GRENADE_N || shooters.has(by)) continue; // a shotgun is one shot
      shooters.add(by); if (by) S.fired(by);
      sounds.gun(art(gunOf(f.w.n)), f.q.x, f.q.y);
    }
  };
  const nearest = (x: number, y: number): string => {
    let best = "", d = 1.5 * 1.5;
    for (const q of others!.men.values()) if (!q.ghost) { const e = (q.x - x) ** 2 + (q.y - y) ** 2; if (e < d) { d = e; best = String(q.n); } }
    return best;
  };
  const event = (e: any[], id: string, mineAt: { x: number; y: number }): void => {
    const S = scene!;
    if (e[0] === "kill") { // [by, who]: everybody hears of it
      const mine = people.get(me.num)?.team ?? -1, got = hunt && !e[1] ? beastLine(e[3], people.get(e[2]), me.num) : null;
      const ours = e[1] === me.num && e[2] !== me.num && paid > 0, n = ours ? Math.min(paid, 100) : 0; paid -= n;
      if (got) hud.note(got); else hud.kill(people.get(e[1]), people.get(e[2]), me.num, mine, e[3] === GRENADE_N || e[3] === WEAPONS.launcher.n, n, e[3] === TURRET_GUN.n, e[3] === WEAPONS.blade.n, e[3] === CARS.ran, e[4] ?? 0); perf.kills++;
      if (e[2] !== me.num) { others!.gone(e[2]); S.gone(String(e[2])); }
      return;
    }
    if (e[0] === "streak") { hud.streak(people.get(e[1]), e[2], e[3], me.num, people.get(me.num)?.team ?? -1); return; }
    if (e[0] === "boom") { S.blast(e[1] / 100, e[2] / 100, e[3] / 100); sounds.at("boom", e[1] / 100, e[2] / 100); perf.booms++; return; }
    if (e[0] === "dent") { const k = cars!.near(e[1] / 100, e[2] / 100, 2.5); if (k) S.carHit(`c${k.id}`, e[1] / 100, e[2] / 100, Math.cos(e[3] / 100), Math.sin(e[3] / 100), e[4]); sounds.at("plate", e[1] / 100, e[2] / 100); return; }
    if (e[0] === "wreck") { wrecked(e[1] / 100, e[2] / 100); return; }
    if (e[0] === "clang" && hunt?.places.near(e[1] / 100, e[2] / 100)) { hunt.dig.chipped(e[1] / 100, e[2] / 100); sounds.at("dirt", e[1] / 100, e[2] / 100); return; }
    if (e[0] === "clang") { sounds.at("plate", e[1] / 100, e[2] / 100); return; }
    if (e[0] === "stab") { if (String(e[3]) !== id) { S.stabbed(String(e[3])); sounds.at("blade", e[1] / 100, e[2] / 100); } return; }
    if (e[0] === "throw") { if (String(e[3]) !== id) { S.threw(String(e[3])); sounds.at("throw", e[1] / 100, e[2] / 100); } return; }
    if (e[0] !== "hit" && e[0] !== "dead") return;
    const who = String(e[3]), a = e[4] / 100, x = e[1] / 100, y = e[2] / 100, own = who === id;
    if (hunt && e[3] >= BEAST) { if (e[0] === "hit") hunt.dig.struck(e[3], x, y, Math.cos(a), Math.sin(a)); else { hunt.dig.died(e[3], x, y, Math.cos(a), Math.sin(a)); hunt.beasts.gone(e[3]); } return; }
    if (e[0] === "hit") { S.struck(who, Math.cos(a), Math.sin(a)); sounds.at("hit", x, y, own); return; }
    if (own) S.soldier(who, { x: mineAt.x, y: mineAt.y, vx: 0, vy: 0, a: facing, enemy: false });
    S.died(who, Math.cos(a), Math.sin(a)); sounds.at("die", x, y, own);
    if (!own) others!.gone(e[3]);
  };
  /** vehicles that are told of no more, and the step that was: one that blew up is gone from the same update as the news of it */
  const lately = new Map<number, number>();
  const wrecked = (x: number, y: number): void => {
    const k = cars!.near(x, y, 3), id = k?.id ?? [...lately.keys()].at(-1); sounds.at("carwreck", x, y, !!me.ride); perf.wrecks++;
    if (id === undefined) return; cars!.drop(id); lately.delete(id); scene!.carWrecked(`c${id}`);
  };
  const roster = (st: any): void => {
    teams.clear(); for (const [t, name] of st.teams) teams.set(t, name);
    const now = new Set<number>();
    for (const [n, name, team, bot] of st.who) { now.add(n); const p = people.get(n); if (p) { p.name = name; p.team = team; p.bot = !!bot; } else people.set(n, { n, name, team, bot: !!bot, kills: 0, deaths: 0 }); }
    for (const n of people.keys()) if (!now.has(n)) { people.delete(n); others?.gone(n); scene?.gone(String(n)); }
  };
  const matched = (m: any): void => {
    if (hunt) { const was = hunt.stage, now = hunt.stage = stageOf(m, hunt.rules, hunt.file); hunt.places.stage(now, hunt.rules); if (was && was.at !== now.at && now.kind === 2) sounds.count(); return; } // they begin to dig: time to go back
    const was = match; match = { flags: m[0], holder: m[1], count: m[2], need: m[3] };
    if (was.flags.length && match.flags.some((f, i) => was.flags[i] && f[3] !== was.flags[i][3])) sounds.flag();
    if (match.holder >= 0 && match.holder !== was.holder) sounds.count();
  };

  // ---- hands
  const kd = (e: KeyboardEvent): void => {
    if (over || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.("input,textarea")) return;
    const pad = /^(Digit|Numpad)([1-4])$/.exec(e.code);
    if (pad && !e.repeat) { c.send({ act: "pad", to: Number(pad[2]) - 1 }); e.preventDefault(); return; }
    if (SPECIAL.test(e.code) && (me.pack.j.builds || me.s.cloak) && (e.repeat || special(e.code))) { e.preventDefault(); return; }
    if (e.code === "KeyV" && !e.repeat) { if (player && stat?.cars) c.send({ act: "car" }); e.preventDefault(); return; }
    if (me.ride && /^Key[QTXERFG]$/.test(e.code)) { if (e.code === "KeyQ" && !e.repeat) c.send({ act: "seat" }); e.preventDefault(); return; }
    if ((e.code === "KeyB" || e.code === "KeyC") && !e.repeat) { hud.toggle(e.code === "KeyB" ? "shop" : "classes"); e.preventDefault(); return; }
    if (e.code === "Escape" && hud.close()) { e.preventDefault(); return; }
    if (!GAME_KEYS.has(e.code)) return;
    e.preventDefault(); if (!e.repeat) hands.press(e.code);
  };
  /** The keys that mean something else to each class: T puts down what an engineer builds, or is an infiltrator's scope, X changes what T puts down, E turns him invisible. */
  const special = (code: string): boolean => {
    if (me.pack.j.builds && code === "KeyT") lay(); else if (me.pack.j.builds && code === "KeyX") change();
    else if (me.s.cloak && code === "KeyT") wishes.press("scope", me.s); else if (me.s.cloak && code === "KeyE") wishes.press("cloak", me.s); else return false;
    return true;
  };
  /** What an engineer's T puts down: what he chose with X, else the first he carries. */
  let chosen: BuildKey = "turret-gun";
  const next = (): BuildKey | null => (me.pack.j.builds ? (me.pack.count(chosen) ? chosen : (BUILD_KEYS.find((k) => me.pack.count(k)) ?? null)) : null);
  const change = (): void => { const now = next(), i = now ? BUILD_KEYS.indexOf(now) : 0; chosen = BUILD_KEYS.map((_, k) => BUILD_KEYS[(i + k + 1) % BUILD_KEYS.length]).find((k) => me.pack.count(k)) ?? chosen; };
  const lay = (): void => {
    if (!player || !me.alive || !me.pack.j.builds) return;
    const k = next(), d = Math.min(reach, 2.2); if (!k) { hud.paid("no", "none"); return; }
    c.send({ act: "place", what: k, x: Math.round((me.s.x + Math.cos(facing) * d) * 100) / 100, y: Math.round((me.s.y + Math.sin(facing) * d) * 100) / 100 });
  };
  const ku = (e: KeyboardEvent): void => hands.release(e.code);
  const pd = (e: PointerEvent): void => { move(e); if (e.button === 0) hands.click(); else if (e.button === 2) wishes.press("scope", me.s); };
  const pu = (e: PointerEvent): void => { if (e.button === 0) hands.mouse = false; };
  const move = (e: PointerEvent): void => { const r = c.canvas.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true; };
  const wheel = (e: WheelEvent): void => { e.preventDefault(); if (Math.abs(e.deltaY) > 2 && !me.ride) { hands.press("KeyQ"); hands.release("KeyQ"); } };
  const clear = (): void => hands.clear(), menu = (e: Event): void => e.preventDefault(), hide = (): void => { if (document.hidden) hands.clear(); };
  if (player) { window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("blur", clear); window.addEventListener("pointerup", pu); window.addEventListener("pointermove", move); c.canvas.addEventListener("pointerdown", pd); c.canvas.addEventListener("wheel", wheel, { passive: false }); }
  c.canvas.addEventListener("contextmenu", menu); document.addEventListener("visibilitychange", hide);
  c.canvas.style.cursor = CURSOR;

  let healDue = 0;
  const working = (): boolean => !!(heldKeys & 512) && me.s.heal === BUILDING && !(heldKeys & 16);
  const healing = (): boolean => !!(heldKeys & 512) && me.s.heal > 0 && me.s.heal !== BUILDING && !(heldKeys & 16) && !me.s.tired;
  let heldKeys = 0, over = false;
  /** One step of everything here. */
  const step = (): void => {
    const F = flights!, S = scene!;
    if (me.on) {
      const k = over ? 0 : hands.take() | wishes.take(me.s, me.alive && !me.ride, M!.isHaven(Math.floor(me.s.x), Math.floor(me.s.y))), a = Math.round(facing * 1000) / 1000, wasLoading = me.s.reload > 0;
      const w = me.ride ? CAR_GUN : me.s.w, unseen = me.s.veil > 0, was = heldKeys, did = me.step(M!, k, a); pushed = k & 15; heldKeys = k;
      if (did === FIRED && me.ride) { // from the gun on the roof, where this page shows it
        const k = cars!.all.get(me.ride.id), p = k ? cars!.at(k, Math.round(others!.clock)) : me.ride.c, x = p.x + Math.cos(p.a) * CAR.gun_at, y = p.y + Math.sin(p.a) * CAR.gun_at;
        F.mine(me.n, x, y, a, CAR_GUN); S.carFired(`c${me.ride.id}`); sounds.at("cargun", x, y, true);
      } else if (did === FIRED && w.melee) { S.stabbed(String(me.num)); sounds.at("blade", me.s.x, me.s.y, true); }
      else if (did === FIRED) { F.mine(me.n, me.s.x, me.s.y, a, w, me.s.scope >= SCOPE_STEPS); S.fired(String(me.num)); sounds.gun(art(gunOf(w.n)), me.s.x, me.s.y, true); }
      if (me.s.veil > 0 !== unseen && me.alive) sounds.veil(!unseen);
      if (did === THREW) { S.threw(String(me.num)); sounds.at("throw", me.s.x, me.s.y, true); }
      if (me.alive && me.s.reload > 0 && !wasLoading && !reloading) { S.reload(String(me.num)); sounds.reload(me.s.w.reload, art(gunOf(me.s.w.n))); }
      if (reloading && !(me.alive && me.s.reload > 0) && !(me.alive && me.s.w === w && me.s.ammo >= w.magazine - 1)) sounds.cut();
      if (me.alive && w.energy && !me.s.ammo && k & 16 && !(was & 16)) sounds.empty();
      reloading = me.alive && me.s.reload > 0;
      batch ??= { n: me.n, k: [], a: [] }; batch.k.push(k); batch.a.push(a);
      if (batch.k.length === 2) {
        c.send({ ...batch, c: lastU, ...(Number.isFinite(others!.clock) ? { v: Math.round(others!.clock) } : {}), ...(batch.k.some((q) => q & 256) ? { d: Math.round(reach * 100) / 100 } : {}), ...(me.s.scope > 0 ? { o: Math.round(Math.hypot(far.x, far.y) * 10) / 10 } : {}), ...(view.aspect !== toldAspect ? { aspect: view.aspect } : {}) }); toldAspect = view.aspect; saidU = lastU; batch = null;
      }
    }
    others!.step(); cars!.step(others!.clock); hunt?.beasts.step();
    const foes: Foe[] = [], sat = riders();
    for (const k of cars!.all.values()) if (!k.ghost && k.id !== me.ride?.id) foes.push({ ...cars!.at(k, others!.clock), r: 0, thing: true, ours: k.ours }); else if (k.id === me.ride?.id) foes.push({ ...carAt(1)!, r: 0, thing: true, ours: true });
    for (const q of others!.men.values()) if (!sat.has(q.n) && !q.mate && !q.ghost && others!.shown(q)) foes.push({ ...others!.at(q), r: JOBS[looks(q.look).cls].r });
    for (const w of works!.all.values()) if (!w.ours && w.cells.length < 2) foes.push({ x: w.x, y: w.y, r: 0.45, thing: true });
    if (hunt) foes.push(...hunt.beasts.foes(), ...hunt.places.foes(hunt.stage));
    F.step(foes, me.alive && !me.ride ? me.s : null, (m) => {
      if (m.w.n === GRENADE_N) sounds.at("bounce", m.x, m.y); else if (m.w.energy) { S.burst(m.x, m.y, m.vx, m.vy, energy(m.w.n)); sounds.lands(energy(m.w.n), m.x, m.y); } else if (!m.w.blast) { S.bounced(m.x, m.y, m.dx, m.dy); sounds.at("plate", m.x, m.y); }
    });
    if (--healDue <= 0) { // the tool is heard about once a second
      healDue = 27; if (me.alive && healing()) sounds.at("heal", me.s.x, me.s.y, true);
      for (const q of others!.men.values()) if (q.heals & 1 && !q.ghost) sounds.at("heal", q.x, q.y);
    }
  };

  /** Who sits in which vehicle, and where. */
  const riders = (): Map<number, { car: number; seat: 0 | 1 }> => { const out = new Map<number, { car: number; seat: 0 | 1 }>(); for (const k of cars!.all.values()) k.seats.forEach((n, i) => { if (n) out.set(n, { car: k.id, seat: i as 0 | 1 }); }); return out; };
  /** The vehicle you sit in as it is shown: ahead of the server when you steer it. */
  const carAt = (part: number): { x: number; y: number; a: number } | null => {
    if (!me.ride) return null; if (!me.ride.seat) return me.wheel(part);
    const k = cars!.all.get(me.ride.id); return k ? cars!.at(k, others!.clock + part) : me.ride.c;
  };

  // ---- drawing
  const shade = document.createElement("canvas"); shade.width = 2 * FW + 1; shade.height = 2 * FH + 1;
  const sg = shade.getContext("2d")!, sd = sg.createImageData(shade.width, shade.height);
  for (let i = 0; i < sd.data.length; i += 4) { sd.data[i] = SHADE_RGB[0]; sd.data[i + 1] = SHADE_RGB[1]; sd.data[i + 2] = SHADE_RGB[2]; }
  const tags = new Map<string, HTMLCanvasElement>();
  const tag = (name: string, color: string, k: number): HTMLCanvasElement => {
    const key = `${name}|${color}|${k}`, had = tags.get(key);
    if (had) return had;
    if (tags.size > 120) tags.clear();
    const t = document.createElement("canvas"), g = t.getContext("2d")!, font = `600 ${12 * k}px system-ui, sans-serif`;
    g.font = font; t.width = Math.ceil(g.measureText(name).width + 8 * k); t.height = 18 * k;
    g.font = font; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 3 * k; g.lineJoin = "round"; g.strokeStyle = "rgba(8,8,9,.85)"; g.fillStyle = color;
    g.strokeText(name, t.width / 2, t.height / 2); g.fillText(name, t.width / 2, t.height / 2);
    tags.set(key, t); return t;
  };
  const X = (x: number): number => W / 2 + (x - cam.x) * view.px, Y = (y: number): number => H / 2 + ((y - cam.y) * SIN + 0.45) * view.px; // on the ground

  /** where the scope looks: m from him, by where the cursor is on the screen */
  let far = { x: 0, y: 0 };
  const draw = (dt: number): void => {
    const S = scene!, r = renderer!, part = acc / DT, g = c.g2, k = Math.min(1.5, window.devicePixelRatio || 1);
    const own = carAt(part), sat = riders(), at = own ?? (me.on ? me.at(me.alive ? part : 1) : null), id = String(me.num);
    const scoped = me.alive && me.s.scope > 0;
    if (at) { lens.update(dt, scoped && wishes.scope, far.x, far.y); if (!me.alive) lens.reset(); fog!.scoped(scoped || lens.out); cam.x = at.x + lens.x; cam.y = at.y + lens.y; } else if (match.flags.length && !player) { cam.x += (match.flags[0][0] - cam.x) * Math.min(1, dt * 2); cam.y += (match.flags[0][1] - cam.y) * Math.min(1, dt * 2); }
    S.look(cam.x, cam.y, W, H, view.px);
    if (mouse.on && at) {
      S.under(mouse.x / W, mouse.y / H, aim);
      if (scoped) { const c = { x: aim.x - cam.x, y: aim.y - cam.y }; far = scopeOut(c.x, c.y); if (c.x * c.x + c.y * c.y > 0.04) facing = Math.atan2(c.y, c.x); } // the same way once the view is there
      else if ((aim.x - at.x) ** 2 + (aim.y - at.y) ** 2 > 0.04) facing = Math.atan2(aim.y - at.y, aim.x - at.x); reach = Math.hypot(aim.x - at.x, aim.y - at.y); }
    const carried = new Map<number, number>(); match.flags.forEach((f, i) => { if (f[3]) carried.set(f[3], i + 1); });
    const now = new Set<number>();
    if (at && me.alive) { now.add(me.num); S.soldier(id, { x: at.x, y: at.y, vx: me.s.vx, vy: me.s.vy, a: facing, enemy: false, sprint: sprints(me.s), firing: me.s.firing > 0, hidden: me.s.veil > 0, scope: me.s.scope > 0, carries: carried.get(me.num) ?? 0, ...mine(), ...(me.ride ? { ride: { car: `c${me.ride.id}`, seat: me.ride.seat ? "gun" : "drive" }, build: false, heal: null, sprint: false, firing: false } : {}) }); }
    for (const k of cars!.all.values()) {
      const mineIs = k.id === me.ride?.id, p = mineIs ? own! : cars!.at(k, others!.clock + part), id = `c${k.id}`, there = k.seats.some((n) => n) || mineIs;
      S.car(id, { ...p, gun: mineIs && me.ride!.seat ? facing : k.gun, crew: there ? (k.ours ? "own" : "enemy") : null, done: k.done, paid: k.paid / CAR.price, health: k.health });
      if (k.seats[0] || (mineIs && !me.ride!.seat)) { const go = S.cars?.going(id); sounds.engine(id, p.x, p.y, go?.speed ?? 0, go?.skid ?? 0, mineIs); }
      if (k.done < 1 && !k.ghost && ((at && working() && gap(k, at.x, at.y) < CARS.reach) || [...others!.men.values()].some((q) => q.heals & 4 && !q.ghost && gap(k, q.x, q.y) < CARS.reach))) sounds.work(id, k.x, k.y);
    }
    for (const q of others!.men.values()) {
      if (!others!.shown(q, part)) continue;
      const in_ = sat.get(q.n), kar = in_ && cars!.all.get(in_.car), p = kar ? (kar.id === me.ride?.id ? own! : cars!.at(kar, others!.clock + part)) : others!.at(q, part), l = looks(q.look); now.add(q.n);
      const v = Math.hypot(q.vx, q.vy);
      S.soldier(String(q.n), { x: p.x, y: p.y, vx: q.vx, vy: q.vy, a: q.a, enemy: !q.mate, sprint: v > JOBS[l.cls].top * 1.1, firing: q.firing, carries: carried.get(q.n) ?? 0, ...l, gun: art(l.gun), blade: l.gun === "blade", core: (q.heals & 64) > 0, hidden: (q.heals & 8) > 0, scope: (q.heals & 16) > 0, heal: q.heals & 1 ? "injector" : q.heals & 2 ? "medkit" : null, build: (q.heals & 4) > 0, ride: in_ ? { car: `c${in_.car}`, seat: in_.seat ? "gun" : "drive" } : null });
    }
    works!.step(dt);
    for (const w of works!.all.values()) S.built(String(w.id), { kind: w.key === "turret-gun" ? "gun" : w.key === "turret-rocket" ? "rocket" : w.key, x: w.x, y: w.y, a: w.a, enemy: !w.ours, done: w.done, health: w.health });
    if (at && me.alive && working()) sounds.weld(id, at.x, at.y, true);
    for (const q of others!.men.values()) if (q.heals & 4 && !q.ghost) sounds.weld(String(q.n), q.x, q.y);
    for (const n of known) if (!now.has(n)) S.gone(String(n));
    known.clear(); for (const n of now) known.add(n);
    for (const f of flights!.list) if (!f.hidden) {
      const q = f.q, v = Math.hypot(q.vx, q.vy) || 1, m = part * (f.behind > 0 ? 2 : 1) * DT, x = q.x + q.vx * m, y = q.y + q.vy * m;
      if (M!.at(Math.floor(x), Math.floor(y)) === 1) continue;
      if (!f.ours && !fog!.sees(x, y) && !f.bounced) continue;
      if (f.w.n === GRENADE_N) S.grenade(f.key, x, y, lobHeight(f.left - part)); else if (f.w.blast || f.w === TURRET_ROCKET) S.rocket(f.key, x, y, q.vx / v, q.vy / v); else if (f.w.energy) S.plasma(x, y, q.vx / v, q.vy / v, f.run + f.w.speed * m, energy(f.w.n)); else S.bullet(x, y, q.vx / v, q.vy / v, f.run + f.w.speed * m, f.bounced);
    }
    match.flags.forEach((f, i) => S.flag(i + 1, { state: f[3] ? "carried" : start.some(([x, y]) => Math.abs(x - f[0]) < 0.2 && Math.abs(y - f[1]) < 0.2) ? "planted" : "dropped", x: f[0], y: f[1], by: f[3] ? String(f[3]) : undefined }));
    if (hunt) { const all = hunt.beasts.shown(part); perf.beasts = all.length; hunt.dig.places(hunt.places.all.values(), hunt.places.dug(hunt.stage, now_())); hunt.dig.creatures(all, dt); }
    S.update(dt);
    if (hunt) { hunt.ears.ear(cam.x, cam.y, view.half, H / 2 / view.px / SIN); hunt.ears.update(dt); }
    sounds.ear(cam.x, cam.y, view.half, H / 2 / view.px / SIN); sounds.update(dt);
    const cw = Math.round(W * k), ch = Math.round(H * k);
    if (r.domElement.width !== cw || r.domElement.height !== ch) r.setSize(cw, ch, false);
    r.info.reset(); S.render(r); perf.calls = r.info.render.calls; perf.tris = r.info.render.triangles;
    g.drawImage(r.domElement, 0, 0, W, H);
    if (me.on) { // what you can't see lies in shade
      fog!.update(dt, FW, FH, cam.x, cam.y);
      const x0 = Math.floor(cam.x) - FW, y0 = Math.floor(cam.y) - FH, f = fog!;
      for (let y = 0, i = 3; y < shade.height; y++) for (let x = 0; x < shade.width; x++, i += 4) sd.data[i] = f.shade(x0 + x, y0 + y) * SHADE * 255;
      sg.putImageData(sd, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
      g.drawImage(shade, X(x0), Y(y0), shade.width * view.px, shade.height * view.px * SIN);
    }
    const t = Math.min(2, window.devicePixelRatio || 1);
    const name = (n: number, x: number, y: number, color: string, hp: number, most = 100): void => {
      const p = people.get(n); if (!p) return;
      const pic = tag(nameTag(p, people.get(me.num)?.team ?? -1), color, t), w = pic.width / t, h = pic.height / t, px = Math.round(X(x)), py = Math.round(Y(y + 0.75));
      g.drawImage(pic, px - w / 2, py, w, h);
      if (hp > 0) { g.fillStyle = "rgba(8,8,9,.85)"; g.fillRect(px - 19, py + h, 38, 5); g.fillStyle = hp <= most * 0.35 ? "#d9683f" : "#8fb37a"; g.fillRect(px - 18, py + h + 1, 36 * Math.min(1, hp / most), 3); }
    };
    perf.seen = perf.ghosts = 0;
    for (const q of others!.men.values()) { if (q.ghost) { perf.ghosts++; continue; } if (!others!.shown(q, part)) continue; const s = sat.get(q.n), k = s && cars!.all.get(s.car), on = k && (k.id === me.ride?.id ? own! : cars!.at(k, others!.clock + part)), p = on ? { x: on.x, y: on.y + 0.5 + s!.seat * 0.75 } : others!.at(q, part); if (!q.mate) perf.seen++; if (S.sees(p.x, p.y, 1)) name(q.n, p.x, p.y, q.mate ? "#a9d8fb" : "#ffc2a2", q.mate && !on ? q.hp : 0, JOBS[looks(q.look).cls].health); }
    if (at && me.alive) name(me.num, at.x, at.y + (me.ride ? 0.5 + me.ride.seat * 0.75 : 0), "#f3ecd8", me.ride ? 0 : me.health, me.pack.j.health);
  };
  /** How your own soldier looks: what he has on him, how heavy it is, and where he heaves when it is too much. */
  const mine = (): Partial<SoldierView> => {
    const p = me.pack, c = Math.cos(facing), s = Math.sin(facing), f = (pushed & 1 ? 1 : 0) - (pushed & 2 ? 1 : 0), r = (pushed & 8 ? 1 : 0) - (pushed & 4 ? 1 : 0);
    return { core: p.cored, cls: p.job, gun: art(gunOf(me.s.w.n)), blade: me.s.w.melee, armour: Math.max(0, ["vest", "combat", "plate"].indexOf(p.armour ?? "")) as 0 | 1 | 2, over: p.over, pushX: c * f - s * r, pushY: s * f + c * r, heal: healing() ? "injector" : me.kitting > 0 ? "medkit" : null, build: working() };
  };
  const art = (g: GunKey): GunName => (g === "blade" ? "smg" : g); // what is on him while the blade is in his hand
  const energy = (n: number): EnergyGun => gunOf(n) as EnergyGun;
  /** the gun that Q brings */
  const nextGun = (): number => (me.pack.guns.length > 1 ? (me.pack.hold + 1) % me.pack.guns.length : -1);
  /** What an engineer has to do here, and what he could put down. */
  const crafts = (): { job?: { name: string; done: number; health: number }; next?: string } => {
    if (!me.pack.j.builds || !me.alive || !works || me.ride) return {};
    const k = next(), b = cars!.job(me.s.x, me.s.y), w = b ? undefined : works.job(me.s.x, me.s.y);
    return { job: b ? { name: CAR.name, done: b.done, health: b.health } : w ? { name: BUILDS[w.key].name, done: w.done, health: w.health } : hunt?.places.job(me.s.x, me.s.y), next: k ? BUILDS[k].name : undefined };
  };
  /** The vehicle he sits in, or what V does where he stands. */
  const cabin = (): Partial<Self> => {
    if (!cars || !stat?.cars || !me.alive) return {};
    const k = me.ride && cars.all.get(me.ride.id); if (me.ride) return { ride: { seat: me.ride.seat, health: k?.health ?? 1, free: !k?.seats[1 - me.ride.seat] } };
    return { car: cars.offer(me.s.x, me.s.y), builds: me.pack.j.builds > 0 };
  };
  /** s of the match, now */
  const now_ = (): number => serverS * DT + Math.min(1, (performance.now() - serverAt) / 1000);
  /** The enemy at his cursor, if he sees him and there is a bounty on him. */
  const wanted = (): { name: string; price: number } | null => {
    for (const q of mouse.on && others ? others.men.values() : []) {
      const p = q.mate || q.ghost || q.lost || Math.hypot(q.x - aim.x, q.y - aim.y) > 1 ? undefined : people.get(q.n);
      if (p?.price) return { name: plain(p.name), price: p.price };
    }
    return null;
  };
  const shown = (): void => {
    const mine = people.get(me.num)?.team ?? -1, rules = stat?.rules ?? { time: 1200, unlock: 20 }, t = now_();
    const size = [...people.values()].filter((p) => p.team === mine).length;
    const q = hunt, got = q?.purse.take(performance.now() / 1000); if (got) hud.paid("bug", got);
    hud.view({ ...(q ? { hunt: { line: q.stage ? stageLine(q.stage, q.rules, q.file, t) : { text: "", kind: "normal" as const }, generator: q.places.generator.health, hint: { ...huntHint(q.stage, me.pack.j.name), camp: q.places.camp(me.s.x, me.s.y) }, crew: crew([...people.values()], me.num, 6) } } : {}), people: [...people.values()], teams, match, me: me.num, mine, t, time: rules.time, unlock: rules.unlock, energy: me.on ? me.s.energy : 100, tired: me.s.tired, need: 30 + 3 * Math.max(1, size), pack: me.pack, other: nextGun(), thrown: me.s.thrown, kitting: me.kitting, lays: next(),
      cloak: wishes.cloak, scope: wishes.scope,
      self: { player: player && me.on, alive: me.alive, back: me.back * DT, pad: me.pad, haven: !!M?.isHaven(Math.floor(me.s.x), Math.floor(me.s.y)), carries: me.num > 0 ? match.flags.filter((f) => f[3] === me.num).length : 0, health: me.health, ammo: me.s.ammo, reload: me.s.reload,
        cls: me.pack.j.name, most: me.pack.j.health, kg: me.pack.kg, limit: me.pack.j.limit, money: me.pack.money, set: me.pack.ready()?.price ?? 0, charges: me.s.w.energy, dry: me.pack.dry(), fill: me.pack.refill().price, last: me.pack.last, auto: !!me.pack.auto, heal: healing() || working() ? me.s.heal : 0, ...cabin(), wanted: wanted(), spent: !!(heldKeys & 512) && me.s.tired && me.pack.j.tool > 0 && !me.pack.j.builds, ...crafts(),
        ...(me.s.cloak ? { arts: { wants: wishes.cloak, veil: me.s.veil / VEIL_STEPS, shown: me.s.shown * DT, scope: me.s.scope > 0, far: me.s.w.far > 0, aims: me.s.w.aim > 0 && me.s.scope <= 0 && me.s.aim > 0 && me.s.cool <= 0 } } : {}), crate: !!q && me.alive && !me.ride && q.places.crate(me.s.x, me.s.y) } });
    if (M && others) {
      const mates: { x: number; y: number }[] = [], foes: { x: number; y: number }[] = [];
      for (const q of others.men.values()) if (!q.ghost) (q.mate ? mates : foes).push({ x: q.x, y: q.y });
      if (hunt) foes.push(...hunt.beasts.dots());
      hud.minimap({ me: me.on && me.alive ? { x: me.s.x, y: me.s.y, a: me.ride && !me.ride.seat ? me.ride.c.a : facing } : null, mates, foes, match, mine, pad: me.pad, marks: hunt?.places.marks(hunt.stage) }, M.size);
    }
  };

  const client: GameClient & { perf?: unknown } = {
    state(g, _fx, st) {
      if (st) { stat = st; if (st.sells) me.pack.shop = new Set(st.sells); if (!opening) void open(); if (!scene) roster(st); }
      if (!g) return;
      if (!scene) { early.push([g, st]); return; } // the server waits after eight without an answer
      take(g, st);
    },
    frame(now) {
      hud.shell.hold(!scene); hud.shell.fit();
      const dt = Math.min(0.25, Math.max(0, now / 1000 - last)); last = now / 1000;
      if (!scene || !c.canvas.clientWidth) return;
      const t0 = performance.now();
      [W, H] = sizeCanvas(c.canvas, c.g2); view = viewOf(W, H);
      if (serverS > 0 && t0 - heard < QUIET_MS) {
        acc = Math.min(acc + dt, CATCH_UP * DT);
        while (acc >= DT) { acc -= DT; step(); }
      }
      if (saidU !== lastU && (!me.on || serverS === 0 || t0 - heard > 200)) { saidU = lastU; c.send({ c: lastU }); }
      draw(Math.min(dt, 0.1));
      if (t0 >= hudDue) { hudDue = t0 + 90; shown(); }
      perf.frames++; perf.ms.push(performance.now() - t0); perf.gap.push(dt * 1000);
      if (perf.ms.length > 3600) { perf.ms.shift(); perf.gap.shift(); }
    },
    busy: () => !scene,
    ended: () => { if (!hunt || !scene) return 0; over = true; hands.clear(); hud.close(); return 2000; }, // the generator blows up, or the last creature falls
    loadNote: () => (scene ? null : failed ? "The map won't load. Trying again" : "Loading the map and soldiers"),
    notice: hud.shell.notice,
    destroy() {
      gone = true;
      window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("blur", clear); window.removeEventListener("pointerup", pu); window.removeEventListener("pointermove", move);
      c.canvas.removeEventListener("pointerdown", pd); c.canvas.removeEventListener("wheel", wheel); c.canvas.removeEventListener("contextmenu", menu); document.removeEventListener("visibilitychange", hide); c.canvas.style.cursor = "";
      sounds.stop(); hunt?.ears.stop(); hunt = null; scene?.dispose(); renderer?.dispose(); renderer?.forceContextLoss(); scene = null; hud.destroy();
    },
  };
  if (import.meta.env.DEV) (window as any).__siege = { perf, me, match: () => match, people, others: () => others, flights: () => flights, wishes, lens, fog: () => fog, M: () => M, works: () => works, cars: () => cars, hunt: () => hunt, stat: () => stat, part: () => acc / DT, carAt: () => carAt(acc / DT), next: () => next(), scene: () => scene, time: () => serverS * DT, hands, cam, pos: () => me.at(1), screen: (x: number, y: number) => [X(x), Y(y) - (1.25 * Math.cos(CAMERA_DOWN)) * view.px + c.canvas.getBoundingClientRect().top] };
  return client;
}

/** A tile's picture, from the models as they are: `put` fills a scene, `w` metres of it are shown from in front and a little above. */
function picture(r: THREE.WebGLRenderer, put: (s: THREE.Scene) => void, w: number, y: number, from: [number, number, number], px = 144): HTMLCanvasElement {
  const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-w / 2, w / 2, w / 2, -w / 2, 0.1, 50), sun = new THREE.DirectionalLight("#fff3df", 4);
  sun.position.set(-3, 6, 5); s.add(sun, new THREE.HemisphereLight("#dbe6f2", "#8a8178", 3)); put(s);
  cam.position.set(from[0], y + from[1], from[2]); cam.lookAt(0, y, 0);
  r.setSize(px, px, false); r.setClearColor(0, 0); r.clear(); r.render(s, cam);
  const out = document.createElement("canvas"); out.width = out.height = px; out.getContext("2d")!.drawImage(r.domElement, 0, 0); return out;
}
function manPicture(r: THREE.WebGLRenderer, art: SiegeArt, cls: JobName, runs: boolean): string {
  let crowd: SiegeCrowd | null = null;
  const out = picture(r, (s) => {
    crowd = new SiegeCrowd(art.soldier); crowd.view(0, 0, 5, 5); s.add(crowd.root);
    const gun = JOBS[cls].gun as "rifle";
    for (let i = 0; i < 40; i++) { crowd.set("a", { x: 0, y: 0, vx: runs ? JOBS[cls].top * 1.35 : 0, vy: 0, a: runs ? 0 : 0.35, enemy: false, sprint: runs, cls, gun, armour: cls === "heavy" ? 1 : 0 }); crowd.update(1 / 60); }
  }, runs ? 2.1 : 1.95, 0.92, runs ? [2, 1.6, 4] : [0.6, 1.1, 4], runs ? 144 : 256);
  (crowd as SiegeCrowd | null)?.dispose(); return out.toDataURL();
}
