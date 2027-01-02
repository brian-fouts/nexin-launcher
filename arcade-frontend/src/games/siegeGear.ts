// Nexin Siege: what you have and what the shop sells, as the page works it out (docs/arcade/nexin-siege-balance.md 4 to 6). The tables come from
// the server's own (arcade-backend/arcade/tools/siege_move_record.py writes siegeGear.json); what you may buy and what it costs is the
// server's word, and siegeMove.fixture.json holds packs both must agree on.
import tables from "./siegeGear.json";

export type JobName = "rifleman" | "heavy" | "medic" | "engineer" | "infiltrator";
export type BuildKey = "turret-gun" | "turret-rocket" | "barricade" | "sensor";
export type GunKey = "pistol" | "rifle" | "battle" | "smg" | "shotgun" | "hmg" | "launcher" | "plasma" | "blade";
export type ArmourKey = "vest" | "combat" | "plate";
export interface Weapon { n: number; damage: number; rate: number; speed: number; reach: number; bounces: number; magazine: number; reload: number; spread: number; slows: number; pellets: number;
  blast?: number[]; name?: string; who?: string[]; price: number; kg: number; spare_kg: number; spare_price: number; free: number; main: boolean; up: number; far: number; aim: number; melee: boolean; behind: number; line?: string }
export interface Job { n: number; name: string; top: number; health: number; r: number; limit: number; gun: string; /** none: an infiltrator */ armour?: string; grenades: number; kits: number; tool: number; cloak: number; extra?: string[]; builds: number; line: string }

export const WEAPONS = tables.weapons as Record<GunKey | "grenade", Weapon>;
export const JOBS = tables.jobs as Record<JobName, Job>;
export const ARMOUR = tables.armour as Record<ArmourKey, { n: number; name: string; lets: number; kg: number; price: number; line: string }>;
export const ITEMS = tables.items as Record<"grenade" | "medkit", { name: string; kg: number; price: number; line: string }>;
export const SETS = tables.sets as unknown as Record<JobName, [string, Record<string, number>][]>;
/** what an engineer puts down and builds */
export const BUILDS = tables.builds as Record<BuildKey, { n: number; name: string; price: number; kg: number; work_s: number; health: number; cells: number; most: number; team: number; line: string }>;
export const BUILD_KEYS = Object.keys(BUILDS) as BuildKey[], BUILD_REACH = tables.build.reach;
/** the turrets' own guns, by their numbers on the wire */
export const TURRET_GUN = tables.turrets.gun as Weapon, TURRET_ROCKET = tables.turrets.rocket as Weapon;
/** what the shop calls a gun's magazines -> the gun */
export const AMMO = tables.ammo as Record<string, GunKey>;
export const PAY = tables.pay;
export const GUN_KEYS = Object.keys(WEAPONS).filter((k) => k !== "grenade") as GunKey[], JOB_NAMES = Object.keys(JOBS) as JobName[], ARMOURS = Object.keys(ARMOUR) as ArmourKey[];
export const weaponOf = (n: number): Weapon => BY_N.get(n) ?? WEAPONS.rifle;
export const gunOf = (n: number): GunKey => KEY_N.get(n) ?? "rifle";
export const jobOf = (n: number): JobName => JOB_NAMES.find((k) => JOBS[k].n === n) ?? "rifleman";
const BY_N = new Map([...Object.values(WEAPONS), TURRET_GUN, TURRET_ROCKET].map((w) => [w.n, w])), KEY_N = new Map(GUN_KEYS.map((k) => [WEAPONS[k].n, k]));
const isGun = (k: string): k is GunKey => k in WEAPONS && k !== "grenade", isArmour = (k: string): k is ArmourKey => k in ARMOUR, isBuild = (k: string): k is BuildKey => k in BUILDS;

/** What somebody looks like, from the number in his row: class + 8 x weapon + 128 x (armour + 1). */
export const looks = (n: number): { cls: JobName; gun: GunKey; armour: 0 | 1 | 2 } => ({ cls: jobOf(n & 7), gun: gunOf((n >> 3) & 15), armour: Math.max(0, (n >> 7) - 1) as 0 | 1 | 2 });

/** What you have: the server's `w` ([class, armour or -1, the gun in hand, [gun, rounds in it, rounds kept (-1: endless)][], bought, what he could build on him]) and the rest of it from `me`. */
export class Pack {
  job: JobName = "rifleman"; armour: ArmourKey | null = "vest"; hold = 0; guns: number[][] = []; bought = new Set<string>(); builds: number[] = [0, 0, 0, 0];
  money = 0; grenades = 0; kits = 0; kg = 0;
  told(w: readonly any[]): void { this.job = jobOf(w[0]); this.armour = ARMOURS.find((k) => ARMOUR[k].n === w[1]) ?? null; this.hold = w[2]; this.guns = w[3].map((g: number[]) => [...g]); this.bought = new Set(w[4]); this.builds = BUILD_KEYS.map((_, i) => w[5]?.[i] ?? 0); } // the release before this one knows of fewer
  get j(): Job { return JOBS[this.job]; }
  /** part of the limit he is over it: 0.1 is 10% */
  get over(): number { return overOf(this.kg, this.j.limit); }
  has(k: string): boolean { return this.bought.has(k) || k === this.j.gun || k === this.j.armour || k === "pistol" || !!this.j.extra?.includes(k); }
  carries(k: string): boolean { return k === this.armour || this.guns.some((g) => gunOf(g[0]) === k); }
  count(k: string): number {
    if (k in AMMO) { const g = this.guns.find((q) => gunOf(q[0]) === AMMO[k]); return g ? Math.ceil(g[2] / WEAPONS[AMMO[k]].magazine) : 0; }
    if (isBuild(k)) return this.builds[BUILD_KEYS.indexOf(k)];
    return k === "grenade" ? this.grenades : k === "medkit" ? this.kits : this.carries(k) ? 1 : 0;
  }
  sells(k: string): boolean {
    if (isGun(k)) return !!WEAPONS[k].who?.includes(this.job) && !this.has(k);
    if (isArmour(k)) return !this.has(k);
    if (k in AMMO) return this.carries(AMMO[k]) && this.count(k) < tables.stack;
    return (k in ITEMS || (isBuild(k) && this.j.builds > 0)) && this.count(k) < tables.stack;
  }
  /** kg more with one more of this, or with this put on */
  adds(k: string): number {
    if (isArmour(k)) return ARMOUR[k].kg - (this.armour ? ARMOUR[this.armour].kg : 0);
    if (k in ITEMS) return ITEMS[k as "grenade"].kg;
    if (isBuild(k)) return BUILDS[k].kg;
    if (k in AMMO) return WEAPONS[AMMO[k]].spare_kg;
    const w = WEAPONS[k as GunKey];
    let kg = w.kg + w.spare_kg * w.free;
    if (w.main) for (const g of this.guns) { const o = weaponOf(g[0]); if (o.main) kg -= o.kg + (o.spare_kg * Math.max(0, g[2])) / o.magazine; }
    return kg;
  }
  /** kg less without this: all of a gun with its ammo, all of the armour, one of a stack */
  drops(k: string): number {
    if (isArmour(k)) return ARMOUR[k].kg;
    if (!isGun(k)) return this.adds(k);
    const g = this.guns.find((q) => gunOf(q[0]) === k), w = WEAPONS[k]; return g ? w.kg + (w.spare_kg * Math.max(0, g[2])) / w.magazine : 0;
  }
  /** the first ready-made set that isn't complete: what one click buys of it. Nothing in it puts you over your limit */
  ready(): { name: string; keys: string[]; price: number } | null {
    for (const [name, want] of SETS[this.job]) {
      const keys: string[] = []; let kg = this.kg;
      for (const [k, n] of Object.entries(want)) {
        if (isArmour(k) && this.armour && ARMOUR[this.armour].n > ARMOUR[k].n) continue;
        for (let i = this.count(k); i < n; i++) if (this.sells(k) && kg + this.adds(k) <= this.j.limit + 1e-9) { kg += this.adds(k); keys.push(k); }
      }
      if (keys.length) return { name, keys, price: keys.reduce((s, k) => s + priceOf(k), 0) };
    }
    return null;
  }
}
export const priceOf = (k: string): number => (k in AMMO ? WEAPONS[AMMO[k]].spare_price : isGun(k) ? WEAPONS[k].price : isArmour(k) ? ARMOUR[k].price : isBuild(k) ? BUILDS[k].price : ITEMS[k as "grenade"].price);
export const nameOf = (k: string): string => (k in AMMO ? (k === "rocket" ? "Rocket" : k === "ammo-hmg" ? "Belt" : "Magazine") : isGun(k) ? WEAPONS[k].name! : isArmour(k) ? ARMOUR[k].name : isBuild(k) ? BUILDS[k].name : ITEMS[k as "grenade"].name);
export const overOf = (kg: number, limit: number): number => Math.max(0, (kg - limit) / limit);
/** How much of your speed the weight leaves, in words; "" up to the limit. */
export function slowWord(over: number): string { return over <= 1e-6 ? "" : over >= 0.5 - 1e-6 ? "Can't move" : `Slow: ${Math.max(1, Math.round((0.5 - over) * 100))}% speed`; }
/** "2 grenades, combat armour and a medkit" for a set's keys. */
export function inWords(keys: readonly string[]): string {
  const n = new Map<string, number>(); for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].map(([k, c]) => (c > 1 ? `${c} ${nameOf(k).toLowerCase()}s` : nameOf(k).toLowerCase())).join(", ").replace(/^./, (c) => c.toUpperCase());
}
export const GRENADE_N = WEAPONS.grenade.n;

/** One thing in the shop, as it stands for you now. `buy`: a click buys it; `poor`: not enough money; `on`: you have it on you; `yours`: bought,
 *  but left behind, a click picks it up; `full`: no more of it. */
export interface Card { key: string; pic: string; name: string; line: string; tag: string; state: "buy" | "poor" | "on" | "yours" | "full"; adds: number; heavy: boolean; put: boolean }
/** Row 1: guns and armour for your class. Row 2: ammo for the guns on you, grenades, medkits, and what an engineer builds. */
export function cards(p: Pack): [Card[], Card[]] {
  const card = (k: string): Card => {
    const stack = k in AMMO || k in ITEMS || isBuild(k), n = p.count(k), on = !stack && n > 0, yours = !stack && !on && p.has(k), cost = priceOf(k);
    const state = on ? "on" : yours ? "yours" : !p.sells(k) ? "full" : cost > p.money ? "poor" : "buy", adds = on ? 0 : p.adds(k);
    const line = k in AMMO ? WEAPONS[AMMO[k]].name! : isGun(k) ? WEAPONS[k].line! : isArmour(k) ? ARMOUR[k].line : isBuild(k) ? BUILDS[k].line : ITEMS[k as "grenade"].line;
    return { key: k, pic: k, name: nameOf(k), line, tag: on ? "On you" : yours ? "Yours" : `${cost}`, state, adds, heavy: adds > 0 && p.kg + adds > p.j.limit + 1e-9, put: n > 0 && k !== "pistol" };
  };
  const guns = GUN_KEYS.filter((k) => k !== "pistol" && WEAPONS[k].who?.includes(p.job));
  const supplies = [...Object.keys(AMMO).filter((k) => p.carries(AMMO[k])), ...Object.keys(ITEMS), ...(p.j.builds ? BUILD_KEYS : [])];
  return [[...guns, ...ARMOURS].map(card), supplies.map((k) => { const c = card(k); return { ...c, name: `${c.name} x${p.count(k)}` }; })];
}
/** What you would weigh, in words: "16 kg of 35" or "16 + 6 = 22 kg of 35. Full speed". */
export function weightLine(p: Pack, adds: number): { text: string; over: number } {
  const kg = (v: number) => `${Math.round(v * 10) / 10}`, over = overOf(p.kg + adds, p.j.limit), speed = slowWord(over) || "Full speed";
  const sum = Math.abs(adds) < 0.05 ? kg(p.kg) : `${kg(p.kg)} ${adds > 0 ? "+" : "-"} ${kg(Math.abs(adds))} = ${kg(p.kg + adds)}`;
  return { text: `Weight ${sum} of ${p.j.limit} kg. ${speed}`, over };
}
