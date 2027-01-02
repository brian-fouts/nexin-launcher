// Nexin Siege test data: a soldier of any class as the server tells of him (siege_gear.Pack.told and the `me` row).
import { ARMOUR, BUILDS, BUILD_KEYS, JOBS, Pack, WEAPONS, type GunKey, type JobName } from "./siegeGear";
import type { Driven } from "./siegeMoveLogic";

/** The start kit of a class, with what was bought on top. */
export function stock(job: JobName = "rifleman", o: { money?: number; armour?: string; guns?: GunKey[]; bought?: string[]; grenades?: number; smokes?: number; kits?: number; builds?: number[]; auto?: boolean; left?: GunKey[]; old?: boolean } = {}): Pack {
  const p = new Pack(), j = JOBS[job], guns = (o.guns ?? [j.gun as GunKey, ...((j.extra ?? []) as GunKey[]), "pistol"]).map((k) => WEAPONS[k]), armour = (o.armour ?? j.armour) as "vest", worn = ARMOUR[armour];
  p.told([j.n, worn?.n ?? -1, 0, guns.map((w) => [w.n, w.magazine, w.spare_kg ? w.free * w.magazine : -1]), o.bought ?? [], o.builds ?? [j.builds, 0, 0, 0], ...(o.old ? [] : [Number(o.auto ?? true), 0, (o.left ?? []).map((k) => [WEAPONS[k].n, WEAPONS[k].magazine, 0]), []])]);
  p.money = o.money ?? 400; p.grenades = o.grenades ?? j.grenades; p.smokes = o.smokes ?? (o.old ? 0 : j.smokes); p.pulses = o.old ? 0 : j.pulses; p.old = !!o.old; p.kits = o.kits ?? j.kits;
  p.kg = (p.cored ? 5 : 0) + j.tool + j.cloak + (worn?.kg ?? 0) + p.grenades + p.smokes + p.kits + guns.reduce((s, w) => s + w.kg + w.spare_kg * w.free, 0) + BUILD_KEYS.reduce((s, k, i) => s + p.builds[i] * BUILDS[k].kg, 0);
  return p;
}
/** A soldier to drive, with these guns on him. */
export function man(x: number, y: number, job: JobName = "rifleman", o: Partial<Driven> = {}): Driven {
  const j = JOBS[job], w = WEAPONS[j.gun as GunKey], free = w.free * w.magazine;
  return { x, y, vx: 0, vy: 0, energy: 100, rest: 0, tired: false, up: 0, cool: 0, away: 0, reload: 0, ammo: w.magazine, cap: 0, top: j.top, r: j.r, load: 1, w, spare: free,
    guns: [[w.n, w.magazine, free], [WEAPONS.pistol.n, 12, -1]], hold: 0, grenades: j.grenades, smokes: j.smokes, pulses: j.pulses, pushed: 0, thrown: 0, firing: 0, heal: 0, cloak: j.cloak > 0, scope: 0, veil: 0, shown: 0, aim: 0, ...o };
}
/** His `me` row. */
export const row = (s: Driven, o: { alive?: number; health?: number; kg?: number; money?: number; kits?: number } = {}): number[] =>
  [7, o.alive ?? 1, s.x * 1000, s.y * 1000, s.vx * 1000, s.vy * 1000, 0, o.health ?? 100, s.ammo, s.reload, 0, s.energy * 100, s.rest, s.tired ? 1 : 0, Math.floor(Math.max(0, s.cool) * 1000), s.up, s.cap * 100, -1,
    s.w.n, s.spare, s.grenades, o.kits ?? 0, 0, (o.kg ?? 16) * 100, o.money ?? 400, s.heal, s.thrown, s.firing, Math.floor(Math.max(0, s.away) * 1000), s.top * 100, s.scope, s.veil, s.shown, s.aim, s.smokes, s.pulses, s.pushed].map(Math.round);
export const told = (s: Driven): any[] => [1, 0, s.hold, s.guns.map((g) => [...g]), []];
