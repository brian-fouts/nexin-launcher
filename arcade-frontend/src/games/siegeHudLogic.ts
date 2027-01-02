// Nexin Siege: the words of its HUD, DOM-free (tested alone; siegeHud.ts shows them).
import type { TeamCol } from "./hudLogic";
import type { CarOffer } from "./siegeCars";
import { CAR, CARS } from "./siegeGear";

/** Your team's colour and everybody else's, as on the soldiers (src/art/siegeSoldier.ts). */
export const OWN = "#58b4f0", FOE = "#ff834e";

export interface Person { n: number; name: string; team: number; bot: boolean; kills: number; deaths: number;
  /** the bounty on him; an older server tells of none */
  price?: number;
  /** somebody of your team who is on the dropship, while you are not */
  away?: boolean }
/** x, y, the team that has it (-1: none), who carries it (0: it lies there) */
export type FlagRow = readonly [number, number, number, number];
export interface Match { flags: readonly FlagRow[]; holder: number; count: number; need: number }
export interface Base { name: string; x: number; y: number; w: number; h: number }
export type Line = { text: string; kind: "normal" | "warn" | "good" };

export const plain = (name: string): string => name.replace(/ \(bot\)$/, "");

/** m:ss left of the match. */
export function clock(s: number): string {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

/** Where a place on the map is, in words. */
export function placeName(bases: readonly Base[], x: number, y: number): string {
  const b = bases.find((q) => x >= q.x - 1 && x <= q.x + q.w + 1 && y >= q.y - 1 && y <= q.y + q.h + 1);
  return b ? (b.name.startsWith("The ") ? `the ${b.name.slice(4)}` : b.name) : "the open";
}

/** What the top bar says about the flags, all match long. `ends`: who is ahead wins when the time is up. */
export function flagLine(m: Match, me: number, mine: number, teams: ReadonlyMap<number, string>, bases: readonly Base[], t: number, unlock: number): Line {
  const n = m.flags.length, what = n > 1 ? "The flags" : "The flag", ours = mine >= 0;
  if (t < unlock) return { text: `${what} can be taken in ${Math.ceil(unlock - t)} s`, kind: "normal" };
  const left = Math.max(0, Math.ceil(m.need - m.count)), lost = m.flags.find((f) => f[3] === 0);
  if (m.holder >= 0) {
    const we = ours && m.holder === mine, name = teams.get(m.holder) ?? "Somebody", who = name.length > 16 ? `${name.slice(0, 12)}...` : name; // the seconds must stay in sight
    if (lost) { // short: it has to fit the top bar at 1280; the team table says whose it is
      const at = placeName(bases, lost[0], lost[1]);
      return { text: `Flag down${at === "the open" ? "" : `: ${at}`}, ${left} s`, kind: we ? "good" : "warn" };
    }
    return we ? { text: `${m.flags.some((f) => f[3] === me) ? "You win" : "Your team wins"} in ${left} s`, kind: "good" } : { text: `${who} wins in ${left} s`, kind: "warn" };
  }
  if (n === 1) return { text: `Flag free: ${placeName(bases, m.flags[0][0], m.flags[0][1])}`, kind: "normal" };
  const held = ours ? m.flags.filter((f) => f[2] === mine && f[3]).length : 0;
  return { text: ours ? `You have ${held} of ${n} flags` : "Nobody has all the flags", kind: "normal" };
}

/** A kill as the log tells it. */
export function killLine(by: Person | undefined, who: Person | undefined, me: number, mine: number, blast = false, paid = 0, turret = false, blade = false, ran = false, bounty = 0): Line | null {
  if (!who) return null;
  if (by && by.n === who.n) return { text: who.n === me ? "You blew yourself up" : `${plain(who.name)} went up with a blast`, kind: who.team === mine ? "warn" : "normal" };
  const a = by ? (by.n === me ? "You" : plain(by.name)) : "Somebody", of = turret ? (by?.n === me ? "Your turret" : `${a}'s turret`) : a, b = who.n === me ? "you" : plain(who.name);
  return { text: `${of} ${blast ? "blew up" : blade ? "stabbed" : ran ? "ran over" : "shot"} ${b}${paid ? `: +${paid}` : ""}${bounty ? `, bounty ${paid ? "+" : ""}${cash(bounty)}` : ""}`, kind: who.n === me || who.team === mine ? "warn" : by && (by.n === me || by.team === mine) ? "good" : "normal" };
}

/** 1,600 */
export const cash = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
/** The name at somebody in view, with the bounty on him when he is an enemy. */
export const nameTag = (p: Person, mine: number): string => plain(p.name) + (p.price && p.team !== mine ? `: ${cash(p.price)}` : "");
/** A streak that puts a bounty on somebody, or a higher one. */
export const streakLine = (p: Person, kills: number, price: number, me: number, mine: number): Line => ({ text: `${p.n === me ? "You" : plain(p.name)}: ${kills} kills, bounty ${cash(price)}`, kind: p.team === mine ? "warn" : "normal" });
/** The bounty before the numbers of a row, so that a long name never hides it; the column is there only while somebody has one, and the
 *  heads of the others are a letter then, or "Your team" would be cut. */
const priced = (price: number | undefined, any: boolean, rest: string): string => (any ? `${(price ? cash(price) : "").padStart(5, "\u2007")}  ${rest}` : rest);

/** The teams for the HUD: whoever holds most first, always with yours, `cap` of them. Each row: its name, the highest bounty in it, flags and kills. */
export function ranking(people: readonly Person[], m: Match, teams: ReadonlyMap<number, string>, mine: number, cap: number): TeamCol {
  const rows = [...new Set(people.map((p) => p.team))].map((t) => ({ t, name: teams.get(t) ?? "?", flags: m.flags.filter((f) => f[2] === t && f[3]).length,
    kills: people.filter((p) => p.team === t).reduce((s, p) => s + p.kills, 0), price: Math.max(...people.map((p) => (p.team === t ? p.price ?? 0 : 0))) }));
  rows.sort((a, b) => b.flags - a.flags || b.kills - a.kills || a.t - b.t);
  const top = rows.slice(0, cap), own = rows.find((r) => r.t === mine);
  if (own && !top.includes(own)) top[top.length - 1] = own;
  const any = top.some((r) => r.price > 0);
  return { name: "Team", color: "", score: any ? "Bounty  F   K" : "Flags  Kills", rows: top.map((r) => ({ name: r.name, color: r.t === mine ? OWN : FOE, score: priced(r.price, any, `${r.flags || "-"}  ${String(r.kills).padStart(any ? 2 : 3, "\u2007")}`), me: r.t === mine, flag: false })) };
}

/** Your own people, for the second column. */
export function squad(people: readonly Person[], mine: number, me: number): TeamCol {
  const of = people.filter((p) => p.team === mine).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.n - b.n);
  const any = of.some((p) => p.price);
  return { name: of.length > 1 ? "Your team" : "You", color: OWN, score: any ? "Bounty  K   D" : "Kills  Deaths", rows: of.map((p) => ({ name: p.away ? `${plain(p.name).slice(0, 12)} (ship)` : plain(p.name), color: OWN, score: priced(p.price, any, any ? `${String(p.kills).padStart(2, "\u2007")}  ${String(p.deaths).padStart(2, "\u2007")}` : `${p.kills}  ${String(p.deaths).padStart(4, "\u2007")}`), me: p.n === me })) };
}

export interface Self { player: boolean; alive: boolean; back: number; pad: number; haven: boolean; carries: number; health: number; ammo: number; reload: number;
  /** your class, its full health, what you weigh and may weigh, your money, what the shop's first button costs (0: nothing left), what your tool does (1 heals a teammate, 2 you, 3 builds) */
  /** the dropship, if this server has one: you are aboard, s until the pit takes you, its light has you, s until you are up, s until you may go up */
  ship?: { aboard: boolean; gate: number; falls: boolean; rises: number; wait: number };
  cls: string; most: number; kg: number; limit: number; money: number; set: number; heal: number;
  /** he sits in a vehicle: his seat (0: he steers), how whole it is, and whether the other seat is free */
  ride?: { seat: number; health: number; free: boolean };
  /** what V does here, and whether he is an engineer */
  car?: CarOffer | null; builds?: boolean;
  /** an engineer's: what stands unfinished or damaged beside you, and what T puts down */
  job?: { name: string; done: number; health: number }; next?: string;
  /** it is an energy gun that loads */
  charges?: boolean;
  /** only the pistol, or the blade, is left: what a magazine costs */
  dry?: number;
  /** what "Fill up ammo" costs now (0: nothing is missing, or no money for any of it); the gun in hand has no magazine left but the one in it; ammo is bought for him when he comes back */
  fill?: number; last?: boolean; auto?: boolean;
  /** the enemy under your cursor, whom you see and who has a bounty on him */
  wanted?: { name: string; price: number } | null;
  /** a medic who holds E without the energy for it */
  spent?: boolean;
  /** an infiltrator's: he wants to be invisible, how far he is (0 to 1), s he is still seen; his scope is up; he holds the gun that has one, and aims it without */
  arts?: { wants: boolean; veil: number; shown: number; scope: boolean; far: boolean; aims: boolean } }
/** What a deed paid, or what your ammo cost, for the log. The kill itself is told with its line. */
export const payLine = (kind: string, n: number): string => `${{ kill: "A kill", assist: "Helped with a kill", carrier: "Stopped who carried a flag", flag: "Took their flag", built: "Built it", wreck: "Destroyed what they built", car: "Built a car", smash: "Destroyed a car", ammo: "Ammo" }[kind] ?? "Well done"}: ${n < 0 ? "-" : "+"}${Math.abs(n)}`;
/** Why nothing was put down there. */
export const whyNot = (why: string): string => ({ job: "Only an engineer builds", none: "You have none left. The shop sells more", team: "Your team has all of these it may have",
  engineer: "Only an engineer starts one", cars: `There are ${CARS.most} of them already`, car: "Your team has one already", bay: "Something stands in the way", money: "You have no money left", paid: "It is paid for. An engineer builds it",
  full: "Somebody sits there already", theirs: "Enemies sit in it", flag: "Who carries the flag can't ride", far: "No car and no workshop beside you", lane: "A car has to get out here",
  ship_flag: "Lose the flag first. Then U takes you up", ship_seat: "Get out first, with V", ship_fight: "Not within 15 s of a hit on you or an attack of yours",
  camp: "Too close to a safe area", keep: "Too close to a flag", way: "That would close the only way through" } as Record<string, string>)[why] ?? "No room for it there";
/** and what didn't work */
export const noTitle = (why: string): string => (["engineer", "cars", "car", "bay", "money", "paid"].includes(why) ? "No car from here" : ["full", "theirs", "flag", "far"].includes(why) ? "You can't get in" : why === "ship_flag" ? "Not with a flag" : why === "ship_seat" ? "Not from a seat" : why === "ship_fight" ? "No dropship in a fight" : "Can't build that here");
export const PADS = ["north west", "north east", "south west", "south east"];
const LAST = "Last magazine. A safe area sells more", LAST_SHIP = "Last magazine. U: to the dropship", LIGHT = "B: shop. Then walk into the light";
/** The status box on the dropship, and on the way up or down. null: it has nothing to say there. */
function shipStatus(s: Self): { title: string; text: string } | null {
  const q = s.ship!;
  if (!s.alive) return { title: "You are down", text: "In a moment you are on the dropship" };
  if (!q.aboard) return q.rises > 0 ? { title: `Dropship in ${Math.ceil(q.rises)} s`, text: "Stand still. A step, a shot or a hit ends it" } : null;
  if (q.falls) return { title: "Into the light", text: "You land near the middle, away from enemies" };
  const wait = Math.ceil(q.gate), kg = `${Math.round(s.kg * 10) / 10} of ${s.limit} kg`;
  if (s.kg > s.limit + 1e-6) return { title: s.kg >= s.limit * 1.5 - 1e-6 ? "Too heavy to move" : "Too heavy", text: `${kg}. Press B and leave or sell something` };
  const title = wait > 0 ? `The light opens in ${wait} s` : `Dropship: ${s.cls}`;
  if (s.fill && !s.auto) return { title, text: `Your ammo is low. B: fill up for ${s.fill}` };
  return { title, text: LIGHT };
}
/** The status box: what you are doing, and one line on what you can do. */
export function statusOf(s: Self, need: number, all = 1, have = 0): { title: string; text: string } {
  if (!s.player) return { title: "Watching", text: "" };
  const ship = s.ship && shipStatus(s); if (ship) return ship;
  if (!s.alive) return { title: `Back in ${Math.max(1, Math.ceil(s.back))} s${s.auto && s.fill ? ` with ammo for ${s.fill}` : ""}`, text: `${PADS[s.pad] ? PADS[s.pad].replace(/^./, (c) => c.toUpperCase()) : "Nearest"} camp (1-4: another). B: shop, C: class` };
  if (s.ride) return s.ride.seat ? { title: "You have the car's gun", text: `It never runs out.${s.ride.free ? " Q: to the wheel." : ""} V: get out` } : { title: "You drive the car", text: `WASD drives.${s.ride.free ? " Q: to the gun." : ""} V: get out` };
  const over = (s.kg - s.limit) / s.limit, kg = `${Math.round(s.kg * 10) / 10} of ${s.limit} kg`;
  if (over >= 0.5 - 1e-6) return { title: "Too heavy to move", text: s.haven ? `${kg}. Press B and leave something here` : `${kg}. Throw or use up what you can` };
  if (over > 1e-6 && (s.haven || !s.carries)) return { title: `Too heavy: ${Math.max(1, Math.round((0.5 - over) * 100))}% speed`, text: `${kg}, no sprint. ${s.haven ? "Press B and leave something" : s.ship ? "U: to the dropship, to sell something" : "Leave something at a shop"}` };
  if (s.wanted) return { title: `${s.wanted.name}: bounty ${cash(s.wanted.price)}`, text: "Whoever lands the killing blow gets all of it" };
  if (s.carries) return { title: all === 1 ? "You have the flag" : `You carry ${s.carries === all ? "all" : `${s.carries} of`} ${all} flags`,
    text: have < all ? `Your team needs all ${all}. You can shoot, but not sprint` : "Stay alive. You can shoot, but not sprint" };
  if (s.dry && s.haven) return { title: "Out of ammo", text: s.money >= s.dry ? "Press B and fill up your ammo" : "You earn money all the time. In a few seconds you can buy some" };
  if (s.haven && s.fill) return { title: `Safe area: ${s.cls}`, text: `Your ammo is low. Press B: fill up for ${s.fill}` };
  if (s.haven) return { title: `Safe area: ${s.cls}`, text: s.set && s.money >= s.set ? "Press B: one click buys all you need. C changes your class" : s.health < s.most ? "You heal here. Nobody can shoot in or out" : "B: shop, C: class. Nobody can shoot in or out" };
  const pc = (v: number) => `${Math.floor(v * 100 + 1e-6)}%`;
  const car = s.car;
  if (car?.what === "pay") {
    const left = CAR.price - car.paid, pay = Math.min(CARS.pay, left, Math.floor(s.money)), part = pc(car.done), title = s.heal === 3 ? `Building: ${part}` : s.builds && s.job ? `Hold E to build: armoured car ${part}` : left ? `Armoured car: ${car.paid} of ${CAR.price} paid` : `Armoured car: ${part} built`;
    return { title, text: left ? `${pay ? `V pays ${pay} of the ${left} left. ` : `${left} still to pay. `}It is built as far as it is paid` : s.builds ? "Two engineers are faster. It drives when it is finished" : "An engineer has to build it" };
  }
  if (car?.what === "start") return { title: "Workshop", text: s.builds ? `V starts an armoured car. It costs ${CAR.price}, paid in parts` : "An engineer can build an armoured car here" };
  if (car?.what === "board" && !s.job) return { title: "Armoured car", text: car.seat ? "V: get in, to its gun" : "V: get in and drive. Q changes the seat" };
  if (s.job) {
    const { name, done, health } = s.job, text = name === CAR.name ? "V: get in. A repair pays when an enemy did it" : done < 1 ? (name === "Barricade" ? "It blocks already, but it breaks easily until finished" : "It doesn't work until it is finished. Stay beside it") : "Damaged. A repair pays when an enemy did it";
    return { title: s.heal === 3 ? (done < 1 ? `Building: ${pc(done)}` : `Repairing: ${pc(health)}`) : `Hold E to ${done < 1 ? "build" : "repair"}: ${name.toLowerCase()} ${pc(done < 1 ? done : health)}`, text };
  }
  if (s.spent) return { title: "Out of energy", text: "You can't heal until it has filled up a little" };
  if (s.heal === 1 || s.heal === 2) return { title: s.heal === 1 ? "Healing a teammate" : "Healing yourself", text: s.heal === 1 ? "Stay within 3 m. It uses energy" : "Half as fast as a teammate. It uses energy" };
  if (s.dry) return { title: "Out of ammo", text: s.ship ? (s.ship.wait > 0 ? `Dropship in ${Math.ceil(s.ship.wait)} s. Your pistol never runs out` : "U: to the dropship. Your pistol never runs out") : "Your pistol never runs out. A safe area sells more" };
  if (s.reload > 0) return { title: s.charges ? "Recharging" : "Reloading", text: "Strafe with A and D until it's done" };
  if (s.arts) {
    const { wants, veil, shown, scope, far, aims } = s.arts;
    if (scope) return { title: "Looking through your scope", text: "You can't move or see who is near. T: put it away" };
    if (aims) return { title: "Aiming", text: "Keep the button down and it fires by itself" };
    if (wants && shown > 0) return { title: "They can see you", text: `Invisible again in ${Math.ceil(shown)} s` };
    if (wants && veil > 0) return veil < 1 ? { title: "Turning invisible", text: "It uses energy, less when you stand still" } : { title: "Invisible", text: "Within 6 m they may notice a shimmer. Attacks show you" };
    if (wants) return { title: "You can't be invisible yet", text: "It needs a fifth of your energy" };
    if (s.last) return { title: s.cls, text: s.ship ? LAST_SHIP : LAST };
    return { title: s.cls, text: far ? "T or right button: the scope. E: invisible" : "E: invisible. The blade is deadly from behind" };
  }
  if (s.last) return { title: s.cls, text: s.ship ? LAST_SHIP : LAST };
  if (s.next) return { title: s.cls, text: `T puts down a ${s.next.toLowerCase()}, hold E to build it` };
  return { title: s.cls, text: `Hold ${all > 1 ? `all ${all} flags` : "the flag"} for ${need} s to win${all > 1 ? `. Your team has ${have}` : ""}` };
}
