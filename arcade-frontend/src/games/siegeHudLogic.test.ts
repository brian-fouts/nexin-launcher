import { describe, expect, it } from "vitest";
import { cash, clock, flagLine, killLine, nameTag, payLine, placeName, ranking, squad, statusOf, streakLine, whyNot, type FlagRow, type Match, type Person } from "./siegeHudLogic";

const bases = [{ name: "Keystone", x: 33, y: 36, w: 34, h: 28 }, { name: "The Cistern", x: 2, y: 40, w: 24, h: 20 }];
const teams = new Map([[0, "Ann's team"], [1, "Bo"]]);
const at = (...flags: FlagRow[]): Match => ({ flags, holder: -1, count: 0, need: 0 });
const line = (m: Match, mine = 0, t = 60) => flagLine(m, 5, mine, teams, bases, t, 20);
const man = (n: number, team: number, kills = 0, deaths = 0, name = `M${n}`): Person => ({ n, name, team, bot: false, kills, deaths });

describe("the top bar's line", () => {
  it("tells when the flag can be taken, where it lies and who wins when", () => {
    expect(line(at([50, 50, -1, 0]), 0, 12.2)).toEqual({ text: "The flag can be taken in 8 s", kind: "normal" });
    expect(line(at([50, 50, -1, 0])).text).toBe("Flag free: Keystone");
    expect(line(at([10, 50, -1, 0])).text).toBe("Flag free: the Cistern");
    expect(line({ flags: [[50, 50, 0, 5]], holder: 0, count: 10, need: 36 })).toEqual({ text: "You win in 26 s", kind: "good" });
    expect(line({ flags: [[50, 50, 0, 6]], holder: 0, count: 10, need: 36 }).text).toBe("Your team wins in 26 s");
    expect(line({ flags: [[50, 50, 1, 9]], holder: 1, count: 3, need: 33 })).toEqual({ text: "Bo wins in 30 s", kind: "warn" });
    expect(flagLine({ flags: [[50, 50, 1, 7]], holder: 1, count: 3, need: 33 } as never, 1, 0, new Map([[1, "Bartholomew McFlagface"]]), [], 30, 20).text).toBe("Bartholomew ... wins in 30 s"); // the seconds stay in sight
    expect(line({ flags: [[50, 50, 1, 0]], holder: 1, count: 3, need: 33 }).text).toBe("Flag down: Keystone, 30 s");
  });
  it("counts the flags when there are more", () => {
    expect(line(at([1, 1, 0, 5], [2, 2, 1, 7], [3, 3, -1, 0])).text).toBe("You have 1 of 3 flags");
    expect(line(at([1, 1, 0, 5], [2, 2, 1, 7]), -1).text).toBe("Nobody has all the flags");
  });
  it("shows the time", () => { expect([clock(1200), clock(61.2), clock(-3)]).toEqual(["20:00", "1:02", "0:00"]); expect(placeName(bases, 90, 5)).toBe("the open"); });
});

describe("the log, the teams and the status", () => {
  it("names who shot whom, without the word bot", () => {
    const a = man(5, 0), b = man(6, 1, 0, 0, "Turbo (bot)");
    expect(killLine(a, b, 5, 0)).toEqual({ text: "You shot Turbo", kind: "good" });
    expect(killLine(b, a, 5, 0)).toEqual({ text: "Turbo shot you", kind: "warn" });
    expect(killLine(a, b, 5, 0, true, 100)?.text).toBe("You blew up Turbo: +100"); expect(killLine(a, a, 5, 0, true)).toEqual({ text: "You blew yourself up", kind: "warn" }); expect(payLine("flag", 50)).toBe("Took their flag: +50");
    expect([killLine(a, b, 5, 0, false, 100, true)?.text, killLine(b, a, 5, 0, false, 0, true)?.text]).toEqual(["Your turret shot Turbo: +100", "Turbo's turret shot you"]);
    expect([killLine(a, b, 5, 0, false, 100, false, true)?.text, killLine(b, a, 5, 0, false, 0, false, true)?.text]).toEqual(["You stabbed Turbo: +100", "Turbo stabbed you"]);
    expect(killLine(undefined, b, 5, 0)?.text).toBe("Somebody shot Turbo"); expect(killLine(a, undefined, 5, 0)).toBeNull();
  });
  it("ranks by flags, then kills, and always shows yours", () => {
    const names = new Map(Array.from({ length: 9 }, (_, t) => [t, `T${t}`])), people = Array.from({ length: 9 }, (_, t) => man(t + 1, t, t));
    const r = ranking(people, { flags: [[1, 1, 2, 3]], holder: 2, count: 0, need: 33 }, names, 0, 6).rows;
    expect(r.map((q) => q.name)).toEqual(["T2", "T8", "T7", "T6", "T5", "T0"]); expect(r[5].me).toBe(true);
    expect(squad([man(1, 0, 1), man(2, 0, 4), man(3, 1, 9)], 0, 1).rows.map((q) => q.name)).toEqual(["M2", "M1"]);
  });
  it("sends somebody without ammo to a crate in a Bug Hunt", () => {
    expect(whyNot("cars", true)).toBe("Your side has all the cars it may have"); expect(whyNot("cars")).toMatch(/There are \d+ of them/);
    const s = { player: true, alive: true, back: 0, pad: -1, haven: false, carries: 0, health: 100, ammo: 0, reload: 0, cls: "Rifleman", most: 100, kg: 16, limit: 35, money: 0, set: 400, heal: 0 }, h = { title: "Rifleman", text: "x" };
    for (const q of [{ last: true }, { dry: 10 }]) { expect(statusOf({ ...s, ...q }, 33, 1, 0, h).text).toMatch(/Ammo crates sell more/); expect(statusOf({ ...s, ...q }, 33, 1, 0, { ...h, camp: true }).text).toMatch(/camp/); expect(statusOf({ ...s, ...q }, 33).text).toMatch(/A safe area sells more/); }
  });
  it("tells of a bounty: who has one, and who got it", () => {
    const a = man(5, 0, 0, 0, "Ann"), b = man(6, 1, 0, 0, "Mara (bot)");
    expect(streakLine(b, 5, 400, 5, 0)).toEqual({ text: "Mara: 5 kills, bounty 400", kind: "normal" }); expect(streakLine(a, 7, 1600, 5, 0)).toEqual({ text: "You: 7 kills, bounty 1,600", kind: "warn" });
    expect(killLine(a, b, 5, 0, false, 100, false, false, false, 1600)).toEqual({ text: "You shot Mara: +100, bounty +1,600", kind: "good" }); expect(killLine(b, a, 5, 0, false, 0, true, false, false, 400)?.text).toBe("Mara's turret shot you, bounty 400");
    b.price = 1600; a.price = 100; expect([nameTag(b, 0), nameTag(a, 0), nameTag(man(7, 1), 0)]).toEqual(["Mara: 1,600", "Ann", "M7"]); // only at enemies, who are drawn only while you see them
    expect([cash(0), cash(800), cash(1600), cash(12345678)]).toEqual(["0", "800", "1,600", "12,345,678"]);
  });
  it("has the amount in the score tables only while somebody has one, and never in the name, which may be cut", () => {
    const names = new Map([[0, "Ann's team"], [1, "Mara"]]), m: Match = { flags: [[1, 1, 1, 3]], holder: -1, count: 0, need: 33 }, people = [man(1, 0, 1), man(2, 0, 4), man(3, 1, 9)];
    const before = [ranking(people, m, names, 0, 6), squad(people, 0, 1)]; expect(before.map((t) => t.score)).toEqual(["Flags  Kills", "Kills  Deaths"]);
    people[1].price = 200; people[2].price = 1600; const [r, q] = [ranking(people, m, names, 0, 6), squad(people, 0, 1)];
    expect([r.score, q.score]).toEqual(["Bounty  F   K", "Bounty  K   D"]); expect(r.rows.map((x) => x.name)).toEqual(before[0].rows.map((x) => x.name));
    expect(r.rows.map((x) => String(x.score).replace(/\u2007/g, " "))).toEqual(["1,600  1   9", "  200  -   5"]); expect(q.rows.map((x) => String(x.score).replace(/\u2007/g, " "))).toEqual(["  200   4   0", "        1   0"]);
  });
  it("says one thing at a time", () => {
    const s = { player: true, alive: true, back: 0, pad: -1, haven: false, carries: 0, health: 100, ammo: 30, reload: 0, cls: "Rifleman", most: 100, kg: 16, limit: 35, money: 0, set: 400, heal: 0 };
    expect(statusOf(s, 33)).toEqual({ title: "Rifleman", text: "Hold the flag for 33 s to win" });
    expect(statusOf({ ...s, alive: false, back: 7.2, pad: 2 }, 33)).toEqual({ title: "Back in 8 s", text: "South west camp (1-4: another). B: shop, C: class" });
    expect(statusOf({ ...s, carries: 1 }, 33).title).toBe("You have the flag"); expect(statusOf({ ...s, haven: true, health: 40 }, 33).text).toMatch(/You heal here/);
    expect(statusOf({ ...s, haven: true, money: 400 }, 33)).toEqual({ title: "Safe area: Rifleman", text: "Press B: one click buys all you need. C changes your class" }); // the first thing a new player reads
    expect(statusOf({ ...s, kg: 40 }, 33)).toEqual({ title: "Too heavy: 36% speed", text: "40 of 35 kg, no sprint. Leave something at a shop" }); expect(statusOf({ ...s, kg: 53 }, 33).title).toBe("Too heavy to move");
    for (const q of [{ alive: false, back: 9, pad: 2 }, { haven: true, money: 500 }, { haven: true, kg: 49.5 }, { kg: 49.5 }, { kg: 55.5 }, { haven: true, kg: 55.5 }]) expect(statusOf({ ...s, ...q }, 33).text.length).toBeLessThan(60); // it has to fit at 1280
    expect(statusOf({ ...s, haven: true, money: 200, fill: 40, set: 360 }, 33).text).toBe("Your ammo is low. Press B: fill up for 40");
    expect(statusOf({ ...s, last: true, next: "Gun turret" }, 33).text).toBe("Last magazine. A safe area sells more"); expect(statusOf({ ...s, last: true, dry: 10 }, 33).title).toBe("Out of ammo");
    expect(statusOf({ ...s, alive: false, back: 7.2, fill: 50, auto: true }, 33).title).toBe("Back in 8 s with ammo for 50"); expect(statusOf({ ...s, alive: false, back: 7.2, fill: 50 }, 33).title).toBe("Back in 8 s");
    expect(statusOf({ ...s, heal: 1 }, 33).title).toBe("Healing a teammate");
    expect(statusOf({ ...s, spent: true }, 33)).toEqual({ title: "Out of energy", text: "You can't heal until it has filled up a little" });
    const job = { name: "Gun turret", done: 0.456, health: 0.5 };
    expect(statusOf({ ...s, job }, 33).title).toBe("Hold E to build: gun turret 45%"); expect(statusOf({ ...s, job, heal: 3 }, 33).title).toBe("Building: 45%"); expect(statusOf({ ...s, job: { ...job, done: 1 }, heal: 3 }, 33).title).toBe("Repairing: 50%");
    expect(statusOf({ ...s, job: { ...job, name: "Barricade" } }, 33).text).toMatch(/blocks already/); expect(statusOf({ ...s, job }, 33).text).toMatch(/doesn't work until/);
    for (const q of [{ job }, { job: { ...job, name: "Barricade" } }, { job: { ...job, done: 1 } }, { next: "Rocket turret" }]) expect(statusOf({ ...s, ...q }, 33).text.length).toBeLessThan(60);
    const arts = { wants: false, veil: 0, shown: 0, scope: false, far: false, aims: false }, says = (o: object) => statusOf({ ...s, cls: "Infiltrator", arts: { ...arts, ...o } }, 33);
    expect([{}, { far: true }, { wants: true }, { wants: true, veil: 0.4 }, { wants: true, veil: 1 }, { wants: true, shown: 1.2 }, { scope: true, far: true }, { far: true, aims: true }].map((o) => says(o).title)).toEqual(["Infiltrator", "Infiltrator", "You can't be invisible yet", "Turning invisible", "Invisible", "They can see you", "Looking through your scope", "Aiming"]);
    for (const o of [{}, { far: true }, { wants: true }, { wants: true, veil: 0.4 }, { wants: true, veil: 1 }, { wants: true, shown: 1.2 }, { scope: true }, { aims: true }]) expect(says(o).text.length, says(o).text).toBeLessThan(60);
    expect(statusOf({ ...s, carries: 1, arts: { ...arts, wants: true } }, 33).title).toBe("You have the flag");
    for (const w of ["job", "none", "team", "camp", "keep", "way", "room"]) expect(whyNot(w).length).toBeLessThan(60);
    expect(statusOf(s, 33, 3, 1).text).toBe("Hold all 3 flags for 33 s to win. Your team has 1");
    expect(statusOf({ ...s, carries: 2 }, 33, 3, 2)).toEqual({ title: "You carry 2 of 3 flags", text: "Your team needs all 3. You can shoot, but not sprint" });
    expect(statusOf({ ...s, carries: 3 }, 33, 3, 3)).toEqual({ title: "You carry all 3 flags", text: "Stay alive. You can shoot, but not sprint" });
    expect(statusOf({ ...s, player: false }, 33).title).toBe("Watching");
  });
});
