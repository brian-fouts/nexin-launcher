import { describe, expect, it } from "vitest";
import { A_FRAME, AT_ONCE, COUGHS, COUGH_EVERY, FAR_BOOM, SIEGE_CLIPS, SiegeSounds, VOL, SHOT, CUT_S, WELD_S, WORK_S, GIVES_AWAY, ENGINES, CREATURE_CLIPS, CREATURE_M, OWN_STEP, SPRINT_M, STEPS, WALK_M } from "./siegeSounds";

type Said = { name: string; vol: number; pan?: number };
const make = () => { const said: Said[] = [], s = new SiegeSounds((name, o) => { said.push({ name, ...o }); }, async () => {}); s.ear(50, 50, 20, 13); return { s, said }; };

describe("Nexin Siege's sounds", () => {
  it("are recorded files in the folder, one for every name, and no file is left over", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const fs = await import("node:fs");
    const dir = new URL("../../public/sfx/", import.meta.url), have = (fs.readdirSync(dir) as string[]).filter((f) => f.startsWith("ns_")).map((f) => f.slice(0, -4));
    expect(have.sort()).toEqual([...SIEGE_CLIPS].sort());
    let size = 0; for (const f of have) size += fs.statSync(new URL(`${f}.mp3`, dir)).size;
    expect(size).toBeLessThan(1.5e6); // docs/tech/nexin-siege.md F: the whole game's sounds
  });
  it("are heard on screen only, quieter with distance, on the side they come from", () => {
    const { s, said } = make();
    s.at("shot", 90, 50); s.update(0.02); expect(said).toEqual([]);
    s.at("shot", 52, 50); s.at("shot", 66, 50); s.update(0.02);
    expect(said.length).toBe(2); expect(said[0].vol).toBe(VOL.shot); expect(said[1].vol).toBeLessThan(VOL.shot / 2); expect(said[1].pan).toBeGreaterThan(0.3);
  });
  it("lets a blast near by throw up earth or steel, and a far one be only its weight", () => {
    const { s, said } = make(), names = () => said.splice(0).map((a) => a.name.split("|")[0]);
    s.boom(52, 50, true); s.update(0.02); expect(names()).toEqual(["ns_boom1", "ns_metalfall1"]);
    for (let i = 0; i < 200; i++) s.update(0.02); s.boom(52, 50); s.update(0.02); expect(names()).toEqual(["ns_boom1", "ns_dirtfall1"]);
    for (let i = 0; i < 200; i++) s.update(0.02); s.boom(50 + FAR_BOOM + 6, 50); s.update(0.02); expect(names()).toEqual(["ns_boomfar1"]);
    for (let i = 0; i < 200; i++) s.update(0.02); s.bounce(51, 50, "smoke", true); s.update(0.02); s.bounce(51, 50, "frag"); s.update(0.02); s.clank(51, 50, "rocket"); s.update(0.02); expect(names()).toEqual(["ns_cansteel1", "ns_ballearth1", "ns_flung1"]);
    for (const k of ["ammo", "frag", "smoke", "pulse"] as const) { s.take(k, 51, 50); s.update(0.3); } expect(names()).toEqual(["ns_takeammo1", "ns_takefrag1", "ns_takesmoke1", "ns_takepulse1"]);
  });
  it("lets each man in the smoke cough once in two seconds, three at a time at most", () => {
    const { s, said } = make();
    for (let i = 0; i < 240; i++) { s.cough(50 + i * 0.01, 50); s.update(1 / 60); } expect(said.length).toBe(Math.ceil(4 / COUGH_EVERY));
    said.length = 0; for (let i = 0; i < 130; i++) s.update(1 / 60); for (let i = 0; i < 30; i++) { for (let k = 0; k < 6; k++) s.cough(40 + k * 4, 50); s.update(1 / 60); } expect(said.length).toBeLessThanOrEqual(COUGHS);
  });
  it("lets yours through first, then the loudest, however many guns are going", () => {
    const { s, said } = make();
    for (let f = 0; f < 10; f++) { for (let i = 0; i < 20; i++) s.at("shot", 40 + i, 52); s.at("shot", 50, 50, true); s.update(1 / 60); }
    expect(said.filter((a) => a.vol === VOL.shot && a.pan === 0).length).toBeGreaterThanOrEqual(10);
    expect(said.length).toBeLessThanOrEqual(10 + AT_ONCE);
    expect(said[0].pan).toBe(0);
    expect(A_FRAME).toBeLessThan(AT_ONCE);
    for (let f = 0; f < 60; f++) s.update(1 / 60);
    const n = said.length; s.at("shot", 52, 50); s.update(1 / 60); expect(said.length).toBe(n + 1); // and room comes back
  });
  it("grows with a cannon's charge until he lets go, and goes with its ball while that flies", () => {
    const said: Said[] = [], hushed: string[] = [], loops: { vol: number; off: boolean }[] = [];
    const s = new SiegeSounds((name, o) => { said.push({ name, ...o }); }, async () => {}, () => { const v = { vol: 0, off: false }; loops.push(v); return { get vol() { return v.vol; }, set(x: number) { v.vol = x; }, stop() { v.off = true; } }; }, (g) => hushed.push(g)); s.ear(50, 50, 20, 13);
    s.charge("a", 50, 50, true); expect(said[0].name).toBe("ns_charge1"); s.uncharge("a"); expect(hushed).toEqual(["ns_charge_a"]);
    for (let i = 0; i < 20; i++) { s.ball("b", 52 + i * 0.1, 50); s.update(1 / 60); } expect(loops.length).toBe(1); expect(loops[0].vol).toBeGreaterThan(0.2);
    for (let i = 0; i < 20; i++) s.update(1 / 60); expect(loops[0].off).toBe(true); // it has burst
    s.ball("far", 90, 50); s.update(1 / 60); expect(loops.length).toBe(1);
    said.length = 0; s.knife("miss", 50, 50); s.update(1 / 60); expect(said.length).toBe(0); s.knife("steel", 50, 50); s.update(1 / 60); expect(said[0].name).toContain("ns_knock1");
  });
  it("gives every gun its own shot, a reload as long as the hands take, and keeps a blast over the gunfire", () => {
    expect(new Set(Object.values(SHOT)).size).toBe(Object.keys(SHOT).length);
    const { s, said } = make();
    s.gun("shotgun", 50, 50, true); s.update(0.02); s.reload(1.2); s.reload(4); s.reload(1.8); s.buy();
    expect(said.map((a) => a.name.split("|")[0])).toEqual(["ns_shotgun1", "ns_reload_short", "ns_reload_long", "ns_reload", "ns_buy"]);
    said.length = 0; for (let i = 0; i < 9; i++) s.at("shot", 51, 50); s.at("boom", 52, 50); s.update(0.02);
    expect(said[0].name).toContain("ns_boom");
  });
  it("charges an energy gun with its own hum, as long as it takes, and lands each plasma with its own sound", () => {
    const { s, said } = make();
    s.reload(2.5, "plasma-rifle"); s.reload(4, "plasma"); s.reload(2, "rifle"); s.lands("plasma-carbine", 51, 50); s.update(0.02); s.lands("plasma", 51, 50); s.update(0.02); s.empty(); s.update(0.02);
    expect(said.map((a) => a.name.split("|")[0])).toEqual(["ns_recharge", "ns_recharge_long", "ns_reload", "ns_sizzle1", "ns_burst1", "ns_empty1"]);
  });
  it("lets a recharge that is cut short die away, so its closing switch never says it is ready", () => {
    const said: { name: string; group?: string; exact?: boolean }[] = [], cuts: [string, number][] = [], s = new SiegeSounds((name, o) => { said.push({ name, ...o }); }, async () => {}, () => null, (g, t) => { cuts.push([g, t]); });
    s.reload(2.5, "plasma-rifle"); s.cut(); s.reload(2, "rifle"); s.cut();
    expect(said.map((a) => a.group)).toEqual(["ns_hands", "ns_hands"]); expect(said[0].exact).toBe(true) /* as long as the charge takes */; expect(cuts).toEqual([["ns_hands", CUT_S], ["ns_hands", CUT_S]]); expect(CUT_S).toBe(0.15);
  });
  it("keeps an engineer's tool going without piling up", () => {
    const { s, said } = make();
    for (let i = 0; i < 180; i++) { s.weld("e", 50, 50, true); s.update(1 / 60); }
    expect(said.length).toBe(Math.ceil(3 / WELD_S)); expect(said.every((a) => a.name.startsWith("ns_weld1"))).toBe(true);
  });
  it("lets a workshop and an engine be heard past the edge of the view, and nothing else", () => {
    const { s, said } = make(), x = 70 + GIVES_AWAY * 0.7;
    for (let i = 0; i < 120; i++) { s.work("c", x, 50); s.at("shot", x, 50); s.update(1 / 60); }
    expect(said.length).toBe(Math.ceil(2 / WORK_S)); expect(said.every((a) => a.name.startsWith("ns_work1"))).toBe(true);
  });
  it("runs an engine while somebody drives, louder with speed, two cars at most, and stops it after", () => {
    const loops: { n: string; vol: number; off: boolean }[] = [], s = new SiegeSounds(() => {}, async () => {}, (n) => { const l = { n, vol: 0, off: false }; loops.push(l); return { set: (v: number) => { l.vol = v; }, stop: () => { l.off = true; }, get vol() { return l.vol; } }; });
    s.ear(50, 50, 20, 13); const go = (t: number, v: number) => { for (let i = 0; i < t * 60; i++) { for (let k = 0; k < 4; k++) s.engine(`c${k}`, 50 + k * 4, 50, v); s.update(1 / 60); } }, sum = (n: string) => loops.filter((l) => l.n === n).reduce((a, l) => a + l.vol, 0);
    go(1, 0); expect(loops.length).toBe(ENGINES * 2); expect(sum("ns_cardrive")).toBe(0); const idle = sum("ns_caridle"); expect(idle).toBeGreaterThan(0.2);
    go(1, 11); expect(sum("ns_cardrive")).toBeGreaterThan(idle); expect(sum("ns_caridle")).toBeLessThan(idle);
    for (let i = 0; i < 180; i++) s.update(1 / 60); expect(loops.every((l) => l.off)).toBe(true);
  });
  it("uses the flag the owner approved and its own clips for the rest", () => {
    const { s, said } = make();
    s.flag(); s.count(); s.reload(); s.step(50, 50, true, { mine: true }); s.step(50, 50, false, { mine: true }); s.update(0.02);
    expect(said.map((a) => a.name.split("|")[0])).toEqual(["flag", "ns_count", "ns_reload", "ns_steel1", "ns_dirt1"]);
  });
  const one = (n: string) => n.split("|")[0], rest = (s: SiegeSounds) => { for (let i = 0; i < 60; i++) s.update(1 / 60); };
  it("carries walking 3 m and sprinting 10 m, each class in its own boots, on steel and on earth", () => {
    const { s, said } = make(), go = (d: number, o: object, steel = true) => { said.length = 0; s.step(50 + d, 50, steel, o); rest(s); return said.map((a) => one(a.name)); };
    expect(go(WALK_M - 0.1, {})).toEqual(["ns_steel1"]); expect(go(WALK_M + 0.1, {})).toEqual([]);
    expect(go(SPRINT_M - 0.1, { sprint: true }, false)).toEqual(["ns_rundirt1"]); expect(go(SPRINT_M + 0.1, { sprint: true })).toEqual([]);
    expect(go(1, { cls: "heavy" })).toEqual(["ns_heavysteel1"]); expect(go(1, { cls: "heavy", sprint: true }, false)).toEqual(["ns_heavyrundirt1"]);
    expect(go(1, { cls: "infiltrator" }, false)).toEqual(["ns_softdirt1"]); expect(go(1, { cls: "infiltrator", sprint: true })).toEqual(["ns_softrunsteel1"]);
    for (const cls of ["rifleman", "engineer", "medic"]) expect(go(1, { cls })).toEqual(["ns_steel1"]);
  });
  it("makes your team's steps clearly softer than an enemy's, and quieter with distance", () => {
    const { s, said } = make(), vol = (d: number, o: object) => { said.length = 0; s.step(50 + d, 50, true, o); rest(s); return said[0].vol; };
    expect(vol(2, { team: true })).toBeLessThan(vol(2, {}) / 2); expect(vol(2.9, {})).toBeLessThan(vol(0.5, {}) * 0.6); expect(vol(0, { mine: true })).toBeCloseTo(VOL.steel * OWN_STEP);
  });
  it("tells of somebody unseen only the side and near or far, as loud from every side", () => {
    const { s, said } = make(), go = (side: number, near: boolean) => { said.length = 0; s.unseenStep(side, near, false, { sprint: true }); rest(s); return said[0]; };
    expect(go(0, true).pan).toBeGreaterThan(0.5); expect(go(4, true).pan).toBeLessThan(-0.5); expect(go(2, true).pan).toBeCloseTo(0); expect(go(6, true).pan).toBeCloseTo(0);
    expect(new Set([0, 1, 2, 3, 4, 5, 6, 7].map((i) => go(i, false).vol)).size).toBe(1); expect(go(3, false).vol).toBeLessThan(go(3, true).vol * 0.7);
    said.length = 0; s.unseen("stab", 4, true); rest(s); expect(one(said[0].name)).toBe("ns_stab1"); expect(said[0].pan).toBeLessThan(-0.5);
  });
  it("stays quiet with thirty people running round you, and a shot still comes through", () => {
    const { s, said } = make(); let t = 0; const at: number[] = [];
    for (let f = 0; f < 180; f++) {
      for (let i = 0; i < 30; i++) if ((f + i * 7) % 20 === 0) s.step(50 + Math.cos(i) * (2 + i / 5), 50 + Math.sin(i) * (2 + i / 5), true, { sprint: true, team: i % 2 === 0 });
      const n = said.length; s.update(1 / 60); t += 1 / 60; for (let i = n; i < said.length; i++) at.push(t);
      expect(at.filter((a) => a > t - 0.38).length).toBeLessThanOrEqual(STEPS);
    }
    expect(said.length).toBeGreaterThan(10); said.length = 0; s.at("shot", 52, 50); s.update(1 / 60); expect(said.some((a) => one(a.name) === "ns_shot1")).toBe(true);
  });
  it("gives each creature its own steps within 8 m, a pack one patter, and fetches them for a hunt only", async () => {
    const { s, said } = make(), kinds = ["scuttler", "slinger", "moundjaw", "plateback", "tender", "delver"] as const;
    const heard = kinds.map((k) => { said.length = 0; s.creature(k, 50 + CREATURE_M - 0.1, 50); s.creature(k, 50 + CREATURE_M + 0.1, 50); rest(s); expect(said.length).toBe(1); return one(said[0].name); });
    expect(new Set(heard).size).toBe(6);
    said.length = 0; s.creature("scuttler", 52, 50, true); rest(s); expect(one(said[0].name)).toBe("nb_steel1");
    said.length = 0; for (let f = 0; f < 60; f++) { for (let i = 0; i < 40; i++) s.creature("scuttler", 48 + i * 0.1, 51); s.update(1 / 60); } expect(said.length).toBeLessThanOrEqual(4); expect(said.length).toBeGreaterThan(2);
    said.length = 0; s.unseenCreature("delver", 4, true); rest(s); expect(one(said[0].name)).toBe("nb_fall1"); expect(said[0].pan).toBeLessThan(-0.5);
    expect(SIEGE_CLIPS.some((c) => c.startsWith("nb_"))).toBe(false);
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const fs = await import("node:fs"); // the Scuttler's and the Plateback's come with the Bug Hunt's branch
    for (const c of CREATURE_CLIPS) if (!/^nb_(patter|steel|hoof)/.test(c)) expect(fs.existsSync(new URL(`../../public/sfx/${c}.mp3`, import.meta.url)), c).toBe(true);
  });
});
