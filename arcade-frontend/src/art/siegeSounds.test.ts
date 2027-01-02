import { describe, expect, it } from "vitest";
import { A_FRAME, AT_ONCE, SIEGE_CLIPS, SiegeSounds, VOL, SHOT, CUT_S, WELD_S } from "./siegeSounds";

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
    const said: { name: string; group?: string; exact?: boolean }[] = [], cuts: [string, number][] = [], s = new SiegeSounds((name, o) => { said.push({ name, ...o }); }, async () => {}, (g, t) => { cuts.push([g, t]); });
    s.reload(2.5, "plasma-rifle"); s.cut(); s.reload(2, "rifle"); s.cut();
    expect(said.map((a) => a.group)).toEqual(["ns_hands", "ns_hands"]); expect(said[0].exact).toBe(true) /* as long as the charge takes */; expect(cuts).toEqual([["ns_hands", CUT_S], ["ns_hands", CUT_S]]); expect(CUT_S).toBe(0.15);
  });
  it("keeps an engineer's tool going without piling up", () => {
    const { s, said } = make();
    for (let i = 0; i < 180; i++) { s.weld("e", 50, 50, true); s.update(1 / 60); }
    expect(said.length).toBe(Math.ceil(3 / WELD_S)); expect(said.every((a) => a.name.startsWith("ns_weld1"))).toBe(true);
  });
  it("uses the flag the owner approved and its own clips for the rest", () => {
    const { s, said } = make();
    s.flag(); s.count(); s.reload(); s.step(50, 50, true, true); s.step(50, 50, false, true); s.update(0.02);
    expect(said.map((a) => a.name.split("|")[0])).toEqual(["flag", "ns_count", "ns_reload", "ns_steel1", "ns_dirt1"]);
  });
});
