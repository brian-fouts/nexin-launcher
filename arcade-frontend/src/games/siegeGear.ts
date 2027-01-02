// Nexin Siege: what you have and what the shop sells, as the page works it out (docs/arcade/nexin-siege-balance.md 4 to 6). The tables come from
// the server's own (arcade-backend/arcade/tools/siege_move_record.py writes siegeGear.json); what you may buy and what it costs is the
// server's word, and siegeMove.fixture.json holds packs both must agree on.
import tables from "./siegeGear.json";

export type JobName = "rifleman" | "heavy" | "medic" | "engineer" | "infiltrator";
export type BuildKey = "turret-gun" | "turret-rocket" | "barricade" | "sensor";
export type GunKey = "pistol" | "rifle" | "battle" | "smg" | "shotgun" | "hmg" | "launcher" | "plasma" | "blade" | "plasma-rifle" | "plasma-carbine";
export type ArmourKey = "vest" | "combat" | "plate";
export interface Weapon { n: number; damage: number; rate: number; speed: number; reach: number; bounces: number; magazine: number; reload: number; spread: number; slows: number; pellets: number;
  blast?: number[]; name?: string; who?: string[]; price: number; kg: number; spare_kg: number; spare_price: number; free: number; main: boolean; up: number; far: number; aim: number; melee: boolean; behind: number;
  /** no ammo: `magazine` is its charge, `reload` how long it recharges. It wants the core */ energy: boolean; line?: string }
export interface Job { n: number; name: string; top: number; health: number; r: number; limit: number; gun: string; /** none: an infiltrator */ armour?: string; grenades: number; smokes: number; pulses: number; kits: number; tool: number; cloak: number; extra?: string[]; builds: number; line: string }

export const WEAPONS = tables.weapons as Record<GunKey | "grenade" | "smoke", Weapon>;
export const JOBS = tables.jobs as Record<JobName, Job>;
export const ARMOUR = tables.armour as Record<ArmourKey, { n: number; name: string; lets: number; kg: number; price: number; line: string }>;
export const ITEMS = tables.items as Record<"grenade" | "smoke" | "medkit", { name: string; kg: number; price: number; line: string; most: number }>;
export const SETS = tables.sets as unknown as Record<JobName, [string, Record<string, number>, string?][]>;
/** One serves every energy gun: sold with the first of them, and on you while you carry one. */
export const CORE = tables.core.key, OFF = tables.off as readonly string[];
/** what an engineer puts down and builds */
export const BUILDS = tables.builds as Record<BuildKey, { n: number; name: string; price: number; kg: number; work_s: number; health: number; cells: number; most: number; team: number; line: string }>;
export const BUILD_KEYS = Object.keys(BUILDS) as BuildKey[], BUILD_REACH = tables.build.reach;
/** the turrets' own guns, by their numbers on the wire */
export const TURRET_GUN = tables.turrets.gun as Weapon, TURRET_ROCKET = tables.turrets.rocket as Weapon;
/** what a team builds in a workshop: m, m/s and s (siege_data.py Vehicle) */
export const CAR = tables.cars.car, CAR_GUN = tables.turrets.car as Weapon, CARS = tables.car;
/** what the shop calls a gun's magazines -> the gun */
export const AMMO = tables.ammo as Record<string, GunKey>;
export const PAY = tables.pay;
export const GUN_KEYS = Object.keys(WEAPONS).filter((k) => k !== "grenade" && k !== "smoke") as GunKey[], JOB_NAMES = Object.keys(JOBS) as JobName[], ARMOURS = Object.keys(ARMOUR) as ArmourKey[];
export const weaponOf = (n: number): Weapon => BY_N.get(n) ?? WEAPONS.rifle;
export const gunOf = (n: number): GunKey => KEY_N.get(n) ?? "rifle";
export const jobOf = (n: number): JobName => JOB_NAMES.find((k) => JOBS[k].n === n) ?? "rifleman";
const BY_N = new Map([...Object.values(WEAPONS), TURRET_GUN, TURRET_ROCKET, CAR_GUN].map((w) => [w.n, w])), KEY_N = new Map(GUN_KEYS.map((k) => [WEAPONS[k].n, k]));
const isGun = (k: string): k is GunKey => k in WEAPONS && k !== "grenade" && k !== "smoke", isArmour = (k: string): k is ArmourKey => k in ARMOUR, isBuild = (k: string): k is BuildKey => k in BUILDS;

/** What somebody looks like, from the number in his row: class + 8 x weapon + 128 x (armour + 1). */
export const looks = (n: number): { cls: JobName; gun: GunKey; armour: 0 | 1 | 2 } => ({ cls: jobOf(n & 7), gun: gunOf((n >> 3) & 15), armour: Math.max(0, (n >> 7) - 1) as 0 | 1 | 2 });

/** What you have: the server's `w` ([class, armour or -1, the gun in hand, [gun, rounds in it, rounds kept (-1: endless)][], bought, what he could build on him]) and, since ammo costs money, whether it is
 *  bought when you come back, what that cost the last time, your guns left behind, [gun, most magazines you want of it][]) and the rest of it from `me`. */
export class Pack {
  job: JobName = "rifleman"; armour: ArmourKey | null = "vest"; hold = 0; guns: number[][] = []; bought = new Set<string>(); builds: number[] = [0, 0, 0, 0];
  money = 0; grenades = 0; smokes = 0; /** charges of his pulse */ pulses = 0; /** a server of the release before, which has neither smoke nor the pulse */ old = false; kits = 0; kg = 0; /** null: the server is of the release before, and ammo costs nothing there */ auto: boolean | null = null; spent = 0; left: number[][] = []; fewer: number[][] = [];
  told(w: readonly any[]): void { this.job = jobOf(w[0]); this.armour = ARMOURS.find((k) => ARMOUR[k].n === w[1]) ?? null; this.hold = w[2]; this.guns = w[3].map((g: number[]) => [...g]); this.bought = new Set(w[4]); this.builds = BUILD_KEYS.map((_, i) => w[5]?.[i] ?? 0); // the release before this one knows of fewer
    this.auto = w.length > 6 ? w[6] > 0 : null; this.spent = w[7] ?? 0; this.left = w[8] ?? []; this.fewer = w[9] ?? []; }
  /** What this server sells, when it says so. One of the release before says nothing and has no ammo for money: it hasn't the plasma rifle and carbine either. */
  shop: ReadonlySet<string> | null = null;
  stocks(k: string): boolean { if (k === "smoke" && this.old) return false; return !OFF.includes(k) && (this.shop ? this.shop.has(k) || k in AMMO || k === CORE : this.auto !== null || (k !== "plasma-rifle" && k !== "plasma-carbine")); }
  get j(): Job { return JOBS[this.job]; }
  /** part of the limit he is over it: 0.1 is 10% */
  get over(): number { return overOf(this.kg, this.j.limit); }
  /** is the energy core on you? */
  get cored(): boolean { return this.auto !== null && this.guns.some((g) => weaponOf(g[0]).energy); }
  has(k: string): boolean { return this.bought.has(k) || k === this.j.gun || k === this.j.armour || k === "pistol" || !!this.j.extra?.includes(k); }
  carries(k: string): boolean { return k === this.armour || this.guns.some((g) => gunOf(g[0]) === k); }
  count(k: string): number {
    if (k in AMMO) { const g = this.guns.find((q) => gunOf(q[0]) === AMMO[k]); return g ? Math.ceil(g[2] / WEAPONS[AMMO[k]].magazine) : 0; }
    if (isBuild(k)) return this.builds[BUILD_KEYS.indexOf(k)];
    if (k === CORE) return this.cored ? 1 : 0;
    return k === "grenade" ? this.grenades : k === "smoke" ? this.smokes : k === "medkit" ? this.kits : this.carries(k) ? 1 : 0;
  }
  sells(k: string): boolean {
    if (!this.stocks(k)) return false;
    if (isGun(k)) return !!WEAPONS[k].who?.includes(this.job) && !this.has(k);
    if (isArmour(k)) return !this.has(k);
    if (k in AMMO) return this.carries(AMMO[k]) && this.count(k) < tables.stack;
    return (k in ITEMS || (isBuild(k) && this.j.builds > 0)) && this.count(k) < (k in ITEMS ? ITEMS[k as "smoke"].most : tables.stack);
  }
  /** kg more with one more of this, or with this put on */
  adds(k: string): number {
    if (isArmour(k)) return ARMOUR[k].kg - (this.armour ? ARMOUR[this.armour].kg : 0);
    if (k in ITEMS) return ITEMS[k as "grenade"].kg;
    if (isBuild(k)) return BUILDS[k].kg;
    if (k in AMMO) return WEAPONS[AMMO[k]].spare_kg;
    const w = WEAPONS[k as GunKey];
    let kg = w.kg, core = w.energy; const mine = this.left.find((g) => g[0] === w.n);
    kg += mine ? (w.spare_kg * Math.max(0, mine[2])) / w.magazine : w.spare_kg * w.free; // the standard spares come with it only once
    for (const g of this.guns) { const o = weaponOf(g[0]); if (w.main && o.main) kg -= o.kg + (o.spare_kg * Math.max(0, g[2])) / o.magazine; else core ||= o.energy; }
    return kg + (this.auto === null ? 0 : tables.core.kg * (Number(core) - Number(this.cored)));
  }
  /** kg less without this: all of a gun with its ammo, all of the armour, one of a stack */
  drops(k: string): number {
    if (isArmour(k)) return ARMOUR[k].kg;
    if (!isGun(k)) return this.adds(k);
    const g = this.guns.find((q) => gunOf(q[0]) === k), w = WEAPONS[k]; return g ? w.kg + (w.spare_kg * Math.max(0, g[2])) / w.magazine + (w.energy && this.cored && !this.guns.some((q) => q !== g && weaponOf(q[0]).energy) ? tables.core.kg : 0) : 0;
  }
  /** what you pay for it: with your first energy gun comes the core */
  cost(k: string): number { return priceOf(k) + (isGun(k) && WEAPONS[k].energy && !this.has(CORE) ? tables.core.price : 0); }
  /** What you weigh with this ammo on top once all your guns are loaded: rounds in a gun weigh nothing. */
  loaded(more: readonly string[] = []): number {
    let kg = this.kg;
    for (const [n, ammo, spare] of this.guns) { const w = weaponOf(n); if (w.spare_kg) kg += (w.spare_kg * (Math.max(0, ammo + spare + more.filter((a) => AMMO[a] === gunOf(n)).length * w.magazine - w.magazine) - spare)) / w.magazine; }
    return kg;
  }
  /** The magazines missing for a full gun and its standard spares, the start gun's first. None that would put you over
   *  your limit, but one if all your guns are empty; who is over it already gets them all. */
  lacks(): string[] {
    if (this.auto === null) return [];
    const out: string[] = [], w = (g: number[]) => weaponOf(g[0]), most = this.j.limit + 1e-9;
    const mine = this.guns.filter((g) => w(g).spare_kg > 0).sort((a, b) => Number(gunOf(b[0]) === this.j.gun) - Number(gunOf(a[0]) === this.j.gun));
    const over = this.loaded() > most; let armed = mine.some((g) => g[1] || g[2] > 0);
    for (const g of mine) {
      const a = Object.keys(AMMO).find((k) => AMMO[k] === gunOf(g[0]))!, free = Math.min(w(g).free, this.fewer.find((f) => f[0] === g[0])?.[1] ?? Infinity), want = free * w(g).magazine - g[1] - g[2];
      for (let i = 0; i < (want < 0 ? 0 : Math.floor(want / w(g).magazine) + 1); i++) { if (armed && !over && this.loaded([...out, a]) > most) break; armed = true; out.push(a); }
    }
    return out;
  }
  /** Nothing is left but the pistol and the blade: what a magazine for one of the others costs. Else 0. */
  dry(): number { const g = this.guns.filter((q) => q[0] !== WEAPONS.pistol.n && !weaponOf(q[0]).melee); return g.length && g.every((q) => !q[1] && !q[2]) ? Math.min(...g.map((q) => weaponOf(q[0]).spare_price)) : 0; }
  /** Is the magazine in your gun the last one? */
  get last(): boolean { const g = this.guns[this.hold]; return this.auto !== null && !!g && g[1] > 0 && !g[2] && weaponOf(g[0]).spare_kg > 0; }
  /** What "Fill up ammo" would buy, as far as the money goes, and what all of it would cost. */
  refill(): { keys: string[]; price: number; all: number } {
    const all = this.lacks(), keys: string[] = []; let price = 0;
    for (const k of all) if (price + priceOf(k) <= this.money) { price += priceOf(k); keys.push(k); }
    return { keys, price, all: all.reduce((s, k) => s + priceOf(k), 0) };
  }
  /** What one click buys now, or leaves behind ("-smg"): the first ready-made set that isn't complete, or those of it you choose from, each after
   *  the ammo you lack for the guns you keep. Nothing in it puts you over your limit. */
  offers(): Offer[] {
    const ammo = this.lacks(), out: Offer[] = [], sets = SETS[this.job].filter(([, want]) => Object.keys(want).every((k) => this.stocks(k))), owns = (want: Record<string, number>) => Object.keys(want).some((k) => this.bought.has(k));
    const offer = (name: string, keys: string[]): Offer => ({ name, keys, price: keys.reduce((s, k) => s + (k[0] === "-" ? 0 : this.cost(k)), 0), words: inWords(keys, !this.has(CORE)) });
    let of: string | undefined;
    for (const [name, want, group] of sets) {
      if (out.length && (!group || group !== of)) break;
      if (group && !owns(want) && sets.some(([, o, g]) => g === group && owns(o))) continue; // you have chosen
      // no ammo for a gun that this replaces or leaves behind
      const swaps = Object.entries(want).some(([k, n]) => n > 0 && isGun(k) && WEAPONS[k].main && this.sells(k)), need = ammo.filter((a) => want[AMMO[a]] !== 0 && !(swaps && WEAPONS[AMMO[a]].main));
      const keys: string[] = []; let kg = this.auto === null ? this.kg : this.loaded(need);
      // `kg` is with the guns loaded: what goes into them isn't there to be left behind as well
      const extra = (k?: string): number => this.auto === null ? 0 : this.guns.reduce((s, g) => { const w = weaponOf(g[0]); return w.main && w.spare_kg && g[2] > 0 && (k === undefined || gunOf(g[0]) === k) ? s + (w.spare_kg * Math.min(w.magazine - g[1], g[2])) / w.magazine : s; }, 0);
      for (const [k, n] of Object.entries(want)) {
        if (isArmour(k) && this.armour && ARMOUR[this.armour].n > ARMOUR[k].n) continue;
        if (!n && this.count(k)) { kg -= this.drops(k) - extra(k); keys.push(`-${k}`); }
        for (let i = this.count(k) + need.filter((a) => a === k).length; i < n; i++) { const more = this.adds(k) + (isGun(k) && WEAPONS[k].main ? extra() : 0); if (this.sells(k) && kg + more <= this.j.limit + 1e-9) { kg += more; keys.push(k); } }
      }
      if (keys.some((k) => k[0] !== "-")) { out.push(offer(name, [...need, ...keys])); of = group; }
    }
    return out.length || !ammo.length ? out : [offer("Ammo", ammo)];
  }
  ready(): Offer | null { return this.offers()[0] ?? null; }
}
export interface Offer { name: string; keys: string[]; price: number; words: string }
export const priceOf = (k: string): number => (k in AMMO ? WEAPONS[AMMO[k]].spare_price : isGun(k) ? WEAPONS[k].price : isArmour(k) ? ARMOUR[k].price : isBuild(k) ? BUILDS[k].price : k === CORE ? tables.core.price : ITEMS[k as "grenade"].price);
export const nameOf = (k: string): string => (k in AMMO ? (k === "rocket" ? "Rocket" : k === "ammo-hmg" ? "Belt" : "Magazine") : isGun(k) ? WEAPONS[k].name! : isArmour(k) ? ARMOUR[k].name : isBuild(k) ? BUILDS[k].name : k === CORE ? tables.core.name : ITEMS[k as "grenade"].name);
export const overOf = (kg: number, limit: number): number => Math.max(0, (kg - limit) / limit);
/** How much of your speed the weight leaves, in words; "" up to the limit. */
export function slowWord(over: number): string { return over <= 1e-6 ? "" : over >= 0.5 - 1e-6 ? "Can't move" : `Slow: ${Math.max(1, Math.round((0.5 - over) * 100))}% speed`; }
/** "2 grenades, combat armour and a medkit" for a set's keys. `core`: an energy gun among them brings the core. */
export function inWords(keys: readonly string[], core = false): string {
  const n = new Map<string, number>(), gone = keys.filter((k) => k[0] === "-"); if (gone.length) return `${inWords(keys.filter((k) => k[0] !== "-"), core)}. Leaves your ${gone.map((k) => nameOf(k.slice(1)).toLowerCase()).join(" and ")}`;
  for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].map(([k, c]) => (c > 1 ? `${c} ${nameOf(k).toLowerCase()}s` : nameOf(k).toLowerCase()) + (core && isGun(k) && WEAPONS[k].energy ? ` with ${tables.core.name.toLowerCase()}` : "")).join(", ").replace(/^./, (c) => c.toUpperCase());
}
/** thrown, not fired: both fly and lie alike */
export const GRENADE_N = WEAPONS.grenade.n, SMOKE_N = WEAPONS.smoke.n, isLob = (n: number): boolean => n === GRENADE_N || n === SMOKE_N;

/** One thing in the shop, as it stands for you now. `buy`: a click buys it; `poor`: not enough money; `on`: you have it on you; `yours`: bought,
 *  but left behind, a click picks it up; `full`: no more of it. */
export interface Card { key: string; pic: string; name: string; line: string; tag: string; state: "buy" | "poor" | "on" | "yours" | "full"; adds: number; heavy: boolean; put: boolean }
/** Row 1: guns and armour for your class. Row 2: the energy core, ammo for the guns on you, grenades, medkits, and what an engineer builds. */
export function cards(p: Pack): [Card[], Card[]] {
  const card = (k: string): Card => {
    const stack = k in AMMO || k in ITEMS || isBuild(k), n = p.count(k), on = !stack && n > 0, yours = !stack && !on && p.has(k), cost = p.cost(k);
    const state = on ? "on" : yours ? "yours" : !p.sells(k) ? "full" : cost > p.money ? "poor" : "buy", adds = on ? 0 : p.adds(k);
    const line = k in AMMO ? WEAPONS[AMMO[k]].name! : isGun(k) ? (cost > priceOf(k) && p.auto !== null ? `With ${tables.core.name.toLowerCase()}` : WEAPONS[k].line!) : isArmour(k) ? ARMOUR[k].line : isBuild(k) ? BUILDS[k].line : k === CORE ? tables.core.line : ITEMS[k as "grenade"].line;
    return { key: k, pic: k, name: nameOf(k), line, tag: on ? "On you" : yours ? "Yours" : `${cost}`, state, adds, heavy: adds > 0 && p.kg + adds > p.j.limit + 1e-9, put: n > 0 && k !== "pistol" && k !== CORE };
  };
  const guns = GUN_KEYS.filter((k) => k !== "pistol" && p.stocks(k) && WEAPONS[k].who?.includes(p.job));
  const supplies = [...Object.keys(AMMO).filter((k) => p.carries(AMMO[k])), ...Object.keys(ITEMS).filter((k) => p.stocks(k)), ...(p.j.builds ? BUILD_KEYS.filter((k) => p.stocks(k)) : [])];
  return [[...guns, ...ARMOURS.filter((k) => p.stocks(k))].map(card), [...(p.cored ? [card(CORE)] : []), ...supplies.map((k) => { const c = card(k); return { ...c, name: `${c.name} x${p.count(k)}` }; })]];
}
/** What you would weigh, in words: "16 kg of 35" or "16 + 6 = 22 kg of 35. Full speed". */
export function weightLine(p: Pack, adds: number): { text: string; over: number } {
  const kg = (v: number) => `${Math.round(v * 10) / 10}`, over = overOf(p.kg + adds, p.j.limit), speed = slowWord(over) || "Full speed";
  const sum = Math.abs(adds) < 0.05 ? kg(p.kg) : `${kg(p.kg)} ${adds > 0 ? "+" : "-"} ${kg(Math.abs(adds))} = ${kg(p.kg + adds)}`;
  return { text: `Weight ${sum} of ${p.j.limit} kg. ${speed}`, over };
}
