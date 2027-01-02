// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./siegeMove.fixture.json";
import { SiegeMap } from "./siegeMapLogic";
import { WEAPONS } from "./siegeGear";
import { FIRE, FIRED, FWD, RELOAD, SWAP, THROW, THREW, drive } from "./siegeMoveLogic";
import { FH, FW, Fog, SPAN, look } from "./siegeSight";
import { Flights, Hands, Me, Others, Wishes, scopeOut, viewOf, type Met } from "./siegeWorld";
import { man, row, told } from "./siegeStock.fixture";

const M = new SiegeMap(JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8")));
const HALL: [number, number] = [48, 56.5]; // open floor south of the flag
/** The server's side of a soldier: takes inputs `late` steps after they were made. */
class Server {
  s = man(...HALL);
  ack = -1; alive = 1; changed = false;
  take(n: number, k: number, a: number): void { drive(M, this.s, k, a); this.ack = n; }
  row(): number[] { return row(this.s, { alive: this.alive }); }
}

describe("your own soldier", () => {
  it("moves at once and agrees with the server at 100 ms of ping", () => {
    const me = new Me(), srv = new Server(), on: [number, number, number][] = [];
    me.told(M, -1, srv.row());
    let fired = 0;
    for (let i = 0; i < 300; i++) {
      const k = Math.floor(i / 40) % 3 === 0 ? FWD : Math.floor(i / 40) % 3 === 1 ? FWD | FIRE : 8, a = Math.sin(i / 25) * 2;
      const was = me.at(1); if (me.step(M, k, a)) fired++;
      if (i === 1) expect(me.at(1).x !== was.x || me.at(1).y !== was.y).toBe(true); // no wait for the server
      on.push([me.n, k, a]);
      if (on.length > 4) srv.take(...on.shift()!);
      if (i % 2) me.told(M, srv.ack, srv.row());
      expect(me.lead).toBeLessThanOrEqual(6);
    }
    expect(fired).toBeGreaterThan(5);
    expect(Math.max(...me.off)).toBeLessThan(0.01);
  });
  it("runs as fast as the server says, and as fast as it was before with a server that doesn't", () => {
    const srv = new Server(), me = new Me(); me.told(M, -1, srv.row()); expect(me.s.top).toBe(4.5); me.told(M, -1, srv.row().slice(0, 29)); expect(me.s.top).toBe(6);
  });
  it("changes guns, throws and loads at once, as the server will at 100 ms of ping", () => {
    const me = new Me(), srv = new Server(), on: [number, number, number][] = [], did: number[] = [], hold: number[] = [];
    srv.s.ammo = 20; me.told(M, -1, srv.row(), told(srv.s));
    for (let i = 0; i < 400; i++) {
      const t = i % 130, k = t === 20 ? SWAP : t === 60 ? THROW : t === 90 ? RELOAD : t > 30 && t < 50 || t > 100 ? FIRE : 0;
      did.push(me.step(M, k, 0)); hold.push(me.s.hold); on.push([me.n, k, 0]);
      if (on.length > 4) { const was = srv.s.hold; srv.take(...on.shift()!); if (srv.s.hold !== was) srv.changed = true; }
      if (i % 2) { me.told(M, srv.ack, srv.row(), srv.changed ? told(srv.s) : undefined); srv.changed = false; }
      if (i > 30) expect([me.s.hold, me.s.w.n]).toEqual([hold[i], me.s.guns[me.s.hold][0]]); // no step back when the word comes
    }
    expect(did.filter((d) => d === THREW).length).toBe(2); expect(did.filter((d) => d === FIRED).length).toBeGreaterThan(6); expect(new Set(hold)).toEqual(new Set([0, 1]));
    expect(Math.max(...me.off)).toBeLessThan(0.01);
  });
  it("glides over a small mistake and jumps over a large one", () => {
    const me = new Me(), srv = new Server(); me.told(M, -1, srv.row());
    srv.s.x += 0.6; me.told(M, -1, srv.row());
    expect(me.at(1).x).toBeCloseTo(HALL[0], 2); // the picture stays
    for (let i = 0; i < 20; i++) me.step(M, 0, 0);
    expect(me.at(1).x).toBeCloseTo(HALL[0] + 0.6, 2);
    srv.s.x -= 9; srv.ack = me.n; me.told(M, srv.ack, srv.row());
    expect(me.at(0).x).toBeCloseTo(HALL[0] - 8.4, 2);
  });
  it("knows how far ahead it is, steadily, though messages come in fits and starts", () => {
    const me = new Me(), srv = new Server(); me.told(M, -1, srv.row()); const got: number[] = [];
    for (let i = 0; i < 200; i++) { me.step(M, 0, 0); if (i > 20 && i % 2) got.push(me.ahead(i - 2, i - 6 + (i % 4 === 1 ? 1 : -1))); } // the input used now and then one early or late
    const late = got.slice(40); expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.2); expect(late[0]).toBeGreaterThan(4); expect(late[0]).toBeLessThan(8);
  });
  it("plays a match that still runs on the first release's server", () => {
    const me = new Me(), srv = new Server(), old = () => srv.row().slice(0, 18); me.told(M, -1, old());
    expect(me.pack.guns).toEqual([[1, srv.s.ammo, -1]]);
    let fired = 0;
    for (let i = 0; i < 200; i++) {
      const k = i < 60 ? FWD : [FIRE, RELOAD, SWAP, THROW][Math.floor(i / 35) % 4];
      const d = me.step(M, k, 1); if (d === FIRED) fired++;
      srv.take(me.n, k & (FWD | FIRE | RELOAD), 1); if (i % 2) me.told(M, srv.ack, old());
      const p = me.at(1); expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
      if (i === 59) expect(Math.hypot(p.x - HALL[0], p.y - HALL[1])).toBeGreaterThan(3);
    }
    expect(fired).toBeGreaterThan(3); expect(me.s.w.n).toBe(1);
  });
  it("tells a return to life from a page opened in the middle of one", () => {
    const srv = new Server(), me = new Me(); me.told(M, -1, srv.row()); expect(me.rose).toBe(false); // opened again: what the ammo cost was told before
    srv.alive = 0; me.told(M, -1, srv.row()); expect(me.rose).toBe(false); srv.alive = 1; me.told(M, -1, srv.row()); expect(me.rose).toBe(true); me.told(M, -1, srv.row()); expect(me.rose).toBe(false);
  });
  it("does nothing while dead", () => {
    const me = new Me(), srv = new Server(); srv.alive = 0; me.told(M, -1, srv.row());
    for (let i = 0; i < 9; i++) expect(me.step(M, FWD | FIRE, 0)).toBe(0);
    expect(me.at(1)).toEqual({ x: HALL[0], y: HALL[1] });
  });
});

describe("the others", () => {
  const foe = (n: number, x: number, y: number) => [n, x * 100, y * 100, 0, 0, 0];
  /** He runs to and fro; the updates come 3 steps late, and now and then later. What is shown between two steps, m. */
  const zigzag = (late: (i: number) => number) => {
    const o = new Others(M), way: number[] = [], due: [number, number][] = [], moved: number[] = []; let x = 48, was = NaN, off = 0;
    for (let i = 0; i < 300; i++) {
      x += (Math.floor(i / 12) % 2 ? -1 : 1) * 0.15; way.push(x); if (i % 2 === 0) due.push([Math.max(i + 3 + late(i), due.at(-1)?.[0] ?? 0), i]);
      while (due.length && due[0][0] <= i) { const [, s] = due.shift()!; o.told(s, [], [foe(2, way[s], 56.5)], () => false); }
      o.step(); const q = o.men.get(2); if (!q || i < 30) continue;
      const p = o.at(q).x; if (Number.isFinite(was)) moved.push(Math.abs(p - was)); was = p; off = Math.max(off, Math.abs(p - way[Math.round(o.clock)]));
    }
    return { most: Math.max(...moved), off };
  };
  it("move as they really went: no skip when somebody turns round, and where the page says it shows them", () => {
    const r = zigzag(() => 0); expect(r.most).toBeLessThan(0.16); expect(r.off).toBeLessThan(0.2);
  });
  it("don't skip when updates are late now and then", () => { expect(zigzag((i) => (i % 14 === 0 ? 3 : 0)).most).toBeLessThan(0.45); });
  it("walk on over a short moment out of sight, and into no wall", () => {
    const o = new Others(M); let was = NaN, big = 0;
    for (let i = 0; i < 60; i++) {
      if (i % 2 === 0) o.told(i, [], i >= 30 && i < 34 ? [] : [foe(2, 46 + i * 0.1, 56.5)], () => false);
      o.step(); const p = o.at(o.men.get(2)!).x; if (i > 4) big = Math.max(big, Math.abs(p - was)); was = p;
    }
    expect(big).toBeLessThan(0.3);
    o.told(60, [], [foe(3, 33.2, 42)], () => false); o.told(62, [], [foe(3, 33.9, 42)], () => false); // towards a wall
    for (let i = 0; i < 9; i++) o.step();
    const p = o.at(o.men.get(3)!); expect(M.at(Math.floor(p.x), Math.floor(p.y))).not.toBe(1);
  });
  /** He runs, and nobody tells of him after step 10: where he is shown from then on. `doing`: his row's. */
  const vanish = (doing: number, seen: boolean) => {
    const o = new Others(M), row = (i: number) => [2, (46 + i * 0.15) * 100, 5650, 0, 0, doing];
    for (let i = 0; i <= 10; i++) { if (i % 2 === 0) o.told(i, [], [row(i)], () => seen); o.step(); }
    o.told(12, [], [], () => seen); const q = o.men.get(2), xs = new Set<number>();
    for (let i = 0; i < 20; i++) { const m = o.men.get(2); if (m) xs.add(o.at(m, 0.5).x); o.step(); o.told(14 + i, [], [], () => seen); }
    return { q, xs: [...xs], o };
  };
  it("are gone at once when they turned invisible or left a sensor's reach, and never walk on", () => {
    for (const doing of [16, 64, 16 | 1]) {
      expect(vanish(doing, true).q, String(doing)).toBeUndefined(); // in plain sight: nothing is left of him
      const r = vanish(doing, false); expect(r.q!.ghost).toBe(true); expect(r.xs).toEqual([47.5]); // where the last message had him, no step further
    }
    expect(vanish(0, false).xs.length).toBeGreaterThan(3); // anybody else walks on a moment, behind a corner
  });
  it("who turned invisible and is seen again elsewhere isn't shown coming from where he vanished", () => {
    const { o } = vanish(16, true); o.told(36, [], [[2, 4900, 5650, 0, 0, 0]], () => true); const q = o.men.get(2)!; expect(q.way.length).toBe(1);
    for (let i = 0; i < 8; i++) { if (o.shown(q)) expect(o.at(q).x).toBe(49); o.step(); }
    const quick = vanish(64, true).o; quick.told(18, [], [[2, 4760, 5650, 0, 0, 64]], () => true); expect(quick.men.get(2)!.way.length).toBe(1);
  });
  it("aren't shown before the moment they came into view in", () => {
    const o = new Others(M); for (let s = 0; s < 20; s += 2) { o.told(s, [], [], () => false); o.step(); o.step(); }
    o.told(20, [], [foe(2, 48, 56.5)], () => false); expect(o.shown(o.men.get(2)!)).toBe(false); for (let i = 0; i < 4; i++) o.step(); expect(o.shown(o.men.get(2)!)).toBe(true);
  });
  it("stay where they were seen last until that place is seen to be empty, or they die", () => {
    const o = new Others(M);
    o.told(0, [], [foe(2, 48, 56.5), foe(3, 52, 56.5)], () => false);
    o.told(2, [], [], () => false);
    for (let i = 0; i < 300; i++) o.step();
    expect([...o.men.values()].map((q) => [q.n, q.ghost, o.at(q).x])).toEqual([[2, true, 48], [3, true, 52]]);
    o.told(4, [], [], (x) => x < 50); expect([...o.men.keys()]).toEqual([3]);
    o.gone(3); expect(o.men.size).toBe(0);
  });
  it("your own people are always told of, so one who isn't is gone", () => {
    const o = new Others(M); o.told(0, [[4, 4800, 5400, 0, 0, 0, 80]], [], () => false);
    expect(o.men.get(4)).toMatchObject({ mate: true, hp: 80 });
    o.told(2, [], [], () => false); expect(o.men.size).toBe(0);
  });
});

describe("shots", () => {
  const none = () => {};
  it("yours flies at once, takes the server's number when it comes, and goes if it never does", () => {
    const f = new Flights(M); f.mine(10, 50, 56.5, 0);
    for (let i = 0; i < 3; i++) f.step([], null, none);
    expect(f.list[0].q.x).toBeCloseTo(50 + 3 * WEAPONS.rifle.speed / 30, 5);
    expect(f.told([[5, 5000, 5650, 1100, 0, 0, 1, 5, 30, 1, 10]], [], 10, 3)).toEqual([]); // no second one
    expect(f.list.map((q) => q.id)).toEqual([5]);
    f.told([], [], 20, 3); expect(f.list.length).toBe(1);
    f.mine(21, 50, 56.5, 0); f.told([], [], 24, 3); expect(f.list.length).toBe(2);
    f.told([], [], 25, 3); expect(f.list.length).toBe(1);
    f.told([], [5], 25, 3); expect(f.list.length).toBe(0);
  });
  it("others' catch up with the time you live in", () => {
    const f = new Flights(M), fresh = f.told([[9, 4400, 5650, 1100, 0, 0, 1, 5, 30, 0]], [], 0, 4);
    expect(fresh.length).toBe(1);
    for (let i = 0; i < 6; i++) f.step([], null, none);
    expect(f.list[0].q.x).toBeCloseTo(44 + 10 * WEAPONS.rifle.speed / 30, 5); expect(f.list[0].left).toBe(20);
  });
  it("is kept out of sight once it touches somebody, until the server says what came of it", () => {
    const f = new Flights(M); f.mine(1, 50, 56.5, 0);
    for (let i = 0; i < 6; i++) f.step([{ x: 52, y: 56.5, r: 0.4 }], null, none);
    expect(f.list[0].hidden).toBeGreaterThan(0);
  });
  it("tells of a bounce and of its end", () => {
    const f = new Flights(M), met: boolean[] = []; f.mine(1, 50, 30.5, Math.PI / 2); // north of Keystone's wall, at it
    f.list[0].q.x = 45.5; for (let i = 0; i < 40; i++) f.step([], null, (m) => met.push(m.on));
    expect(met[0]).toBe(true); expect(f.list.length).toBe(0);
  });
});

describe("other guns", () => {
  const none = () => {};
  it("a shotgun's seven pellets each get their own number", () => {
    const f = new Flights(M); f.mine(10, 50, 56.5, 0, WEAPONS.shotgun); expect(f.list.length).toBe(7); expect(new Set(f.list.map((q) => q.key)).size).toBe(7);
    f.told(Array.from({ length: 7 }, (_, p) => [p + 1, 5000, 5650, 1100, 0, 6, 1, 5, 15, 1, 10, p]), [], 10, 3);
    expect(f.list.map((q) => [q.id, q.p])).toEqual(Array.from({ length: 7 }, (_, p) => [p + 1, p]));
  });
  it("a grenade flies to its place and lies there until it goes off", () => {
    const f = new Flights(M), fresh = f.told([[3, 4400, 5650, 500, 0, 9, 9, 45, 45, 1, 12, 0]], [], 12, 0); expect(fresh.length).toBe(1);
    for (let i = 0; i < 24; i++) f.step([{ x: 46, y: 56.5, r: 0.4 }], null, none); // over their heads
    expect(f.list[0].q.x).toBeCloseTo(48, 5); for (let i = 0; i < 19; i++) f.step([], null, none); expect(f.list[0].q.x).toBeCloseTo(48, 5); f.step([], null, none); f.step([], null, none); expect(f.list.length).toBe(0);
  });
  it("a short press of a key waits for busy hands, and the wheel's press too", () => { const h = new Hands(); h.press("KeyQ"); h.release("KeyQ"); let n = 0; while (h.take() & 128) n++; expect(n).toBe(10); h.press("KeyE"); expect(h.take()).toBe(512); });
});

describe("what you see", () => {
  it("is what the server works out, from places all over the map", () => {
    expect(fixture.sights.length).toBeGreaterThan(12);
    for (const [x, y, hex] of fixture.sights as [number, number, string][]) {
      const bits = [...look(M, x, y)].join(""), want = [...hex].map((h) => parseInt(h, 16).toString(2).padStart(4, "0")).join("").padStart(bits.length, "0").slice(-bits.length);
      expect(bits === want, `${x}, ${y}`).toBe(true);
    }
  });
  it("is light, the rest dark, and changes gently", () => {
    const f = new Fog(M); f.stand(50.5, 56.5); expect(f.sees(50.5, 56.5)).toBe(true); expect(f.sees(29.5, 56.5)).toBe(false); expect(f.sees(5, 5)).toBe(false);
    const i = 56 * M.size + 50; f.update(0.03, FW, FH); expect(f.dark[i]).toBeGreaterThan(0.5); expect(f.dark[i]).toBeLessThan(1);
    for (let k = 0; k < 60; k++) f.update(0.03, FW, FH); expect(f.dark[i]).toBeLessThan(0.01); expect(f.dark[0]).toBe(1); expect(SPAN).toBe(51);
  });
});

describe("an infiltrator's wishes and his scope", () => {
  const spy = () => man(50, 32, "infiltrator", { w: WEAPONS.plasma }), CLOAK = 2048, SCOPE = 4096;
  it("E and T stay on until he changes his mind, or it cannot be", () => {
    const w = new Wishes(), s = spy(); w.press("cloak", s); expect(w.take(s, true, false)).toBe(CLOAK); s.shown = 50; expect(w.take(s, true, false)).toBe(CLOAK); // he attacked: invisible again by himself
    w.press("scope", s); expect(w.take(s, true, false)).toBe(CLOAK | SCOPE); w.press("cloak", s); expect(w.take(s, true, false)).toBe(CLOAK); w.press("cloak", s); expect(w.take(s, true, false)).toBe(0); // from the scope straight to hiding
    for (const o of [{ tired: true }, { cap: 5 }, { cloak: false }]) { w.cloak = true; expect(w.take({ ...s, ...o }, true, false) & CLOAK).toBe(0); expect(w.cloak).toBe(false); }
    for (const [o, alive, haven] of [[{ cap: 5 }, true, false], [{ w: WEAPONS.smg }, true, false], [{}, false, false], [{}, true, true]] as const) { w.scope = true; expect(w.take({ ...s, ...o }, alive, haven) & SCOPE).toBe(0); expect(w.scope).toBe(false); }
    const r = man(50, 32); w.press("cloak", r); w.press("scope", r); expect(w.take(r, true, false)).toBe(0); // nobody else can
  });
  it("looks out by where the cursor is: all the way at 8 m, never further", () => {
    expect(scopeOut(0, 0)).toEqual({ x: 0, y: 0 }); expect(scopeOut(4, 0).x).toBeCloseTo(12.5); expect(scopeOut(0, -8).y).toBeCloseTo(-25); expect(Math.hypot(...Object.values(scopeOut(20, 9)) as [number, number])).toBeCloseTo(25);
  });
  it("sees through the scope what the server sends: far off, nothing near him, and comes back", () => {
    const e = new Fog(M); e.stand(50.5, 1.5); e.dark.fill(1); expect([e.shade(50, -3), e.shade(-1, 50)]).toEqual([1, 1]); // past the edge as at the edge
    e.scoped(true); for (let i = 0; i < 90; i++) e.update(1 / 60, 3, 3); expect(e.shade(20, 0)).toBe(1); expect(e.shade(20, -1)).toBeCloseTo(0.5, 2); expect(e.shade(20, -2)).toBeCloseTo(0, 2); expect(e.shade(-4, -4)).toBeCloseTo(0, 2); // through a scope gone within 2 m
    const f = new Fog(M);
    for (const [x, y, hex] of fixture.fars as [number, number, string][]) {
      f.stand(x + 0.5, y + 0.5); f.scoped(true); let bits = ""; for (let i = 0; i < M.size * M.size; i++) bits += f.sees(i % M.size, Math.floor(i / M.size)) ? 1 : 0;
      expect(bits === [...hex].map((h) => parseInt(h, 16).toString(2).padStart(4, "0")).join(""), `${x}, ${y}`).toBe(true);
    }
    f.stand(40.5, 31.5); f.scoped(true); expect([f.sees(75, 31), f.sees(44, 31)]).toEqual([true, false]); f.update(1, FW, FH, 65, 31); expect([f.dark[31 * M.size + 75], f.dark[31 * M.size + 47]]).toEqual([0, 1]);
    f.scoped(false); expect([f.sees(75, 31), f.sees(44, 31)]).toEqual([false, true]);
  });
  it("a bolt flies as far as its scope, and says where it lands", () => {
    const f = new Flights(M); f.mine(1, 40, 31.5, 0, WEAPONS.plasma); f.mine(2, 40, 31.5, 0, WEAPONS.plasma, true); expect(f.list.map((q) => Math.round((q.left * 13) / 30))).toEqual([19, 35]);
    const wall = new Flights(M), met: Met[] = []; wall.mine(1, 45.5, 30.5, Math.PI / 2, WEAPONS.plasma); for (let i = 0; i < 40; i++) wall.step([], null, (m) => met.push(m)); expect(met.length).toBe(1); expect(met[0]).toMatchObject({ on: false }); expect(met[0].vy).toBeCloseTo(13);
  });
  it("is told of his arts by the server, and by the one before it of none", () => {
    const me = new Me(), s = man(50, 32, "infiltrator", { veil: 15, scope: 3, shown: 2, aim: 7 }); me.told(M, 0, row(s), [5, -1, 0, s.guns, [], [0, 0, 0, 0]]); expect(me.s).toMatchObject({ cloak: true, veil: 15, scope: 3, shown: 2, aim: 7 });
    me.told(M, 0, row(s).slice(0, 29)); expect(me.s).toMatchObject({ veil: 0, scope: 0, shown: 0, aim: 0 });
  });
});

describe("keys and the view", () => {
  it("a click shorter than a step still fires, and nothing stays pressed when the page loses the keyboard", () => {
    const h = new Hands(); h.click(); h.mouse = false; expect(h.take() & 16).toBe(16); h.take(); expect(h.take()).toBe(0);
    h.press("KeyW"); h.press("ShiftLeft"); expect(h.take()).toBe(33); h.clear(); expect(h.take()).toBe(0);
    h.press("KeyR"); h.release("KeyR"); expect(h.take()).toBe(64);
  });
  it("shows as much as the server cuts, in windows of every shape", () => {
    for (const [w, h, half] of [[1280, 435, 23], [1920, 795, 20.9], [800, 900, 19.5]]) expect(viewOf(w, h).half).toBeCloseTo(half, 1);
    expect(viewOf(1280, 435).px * viewOf(1280, 435).half).toBeCloseTo(640, 6);
  });
});

describe("the dropship", () => {
  const ship = new SiegeMap(JSON.parse(readFileSync(`public/siege/${(readdirSync("public/siege") as string[]).find((f) => f.startsWith("dropship."))}`, "utf8")));
  const { sent, told } = fixture.ship as { sent: number[][]; told: [number, number, number[], number[]][] };
  it("walks aboard as the server does, 4 steps ahead of it, and stops in the light by itself", () => {
    const me = new Me(); me.told(ship, -1, told[0][3], undefined, undefined, [told[0][2][0], 1, 0, 0, 0, 0]); expect(me.aboard).toBe(true);
    const LATE = 4; let fell = -1, landed = -1; (me as any).s.x = told[0][3][2] / 1000;
    for (let i = 0; i + LATE < sent.length; i++) {
      const at = told[i][2]; if (!at[1] && landed < 0) landed = i;
      if (landed >= 0) break;
      if (i === 0) for (let j = 0; j < LATE; j++) expect(me.step(ship, sent[j][0], sent[j][1])).toBe(0);
      me.told(ship, told[i][1], told[i][3], undefined, undefined, at); // from here on exactly where the server will have him
      expect(me.step(ship, sent[i + LATE][0], sent[i + LATE][1])).toBe(0); // no shot, no grenade
      const then = told[i + LATE]; if (then[2][1] && i > 1) { expect(Math.hypot(me.s.x - then[3][2] / 1000, me.s.y - then[3][3] / 1000), `step ${i}`).toBeLessThan(0.01); expect(me.falls).toBe(then[2][3] > 0); }
      if (me.falls && fell < 0) fell = i + LATE;
    }
    expect(fell).toBeGreaterThan(60); expect(landed - fell).toBe(30); // always as long
  });
  it("forgets what you pressed in the one place as soon as you are in the other, and doesn't slide there", () => {
    const me = new Me(), last = told.findIndex((q) => !q[2][1]), [, a0, at0, r0] = told[last - 40], [, a1, at1, r1] = told[last]; me.told(ship, a0, r0, undefined, undefined, at0);
    for (let i = 0; i < 6; i++) me.step(ship, 1, 0); expect(me.lead).toBe(6);
    me.told(M, a1, r1, undefined, undefined, at1); expect([me.aboard, me.falls, me.lead, me.place!.area]).toEqual([false, false, 0, at1[0]]); expect(me.at(0)).toEqual({ x: r1[2] / 1000, y: r1[3] / 1000 }); expect(me.rose).toBe(false);
    me.step(M, FWD, 0); expect(me.at(1).x).toBeGreaterThan(r1[2] / 1000);
  });
  it("forgets the steps of the map on coming aboard, also when the area number is the same", () => {
    const me = new Me(), srv = new Server(), at = (aboard: number) => [3, aboard, 0, 0, 0, 0]; me.told(M, -1, srv.row(), undefined, undefined, at(0));
    for (let i = 0; i < 12; i++) me.step(M, FWD, 0);
    srv.s.x += 1; me.told(M, -1, srv.row(), undefined, undefined, at(1));
    expect(me.aboard).toBe(true); expect(me.at(0).x).toBeCloseTo(srv.s.x, 3); expect(me.at(0).y).toBeCloseTo(srv.s.y, 3);
  });
  it("takes a server of before it as ever", () => { const me = new Me(), srv = new Server(); me.told(M, -1, srv.row()); expect([me.place, me.aboard, me.falls]).toEqual([null, false, false]); });
});
