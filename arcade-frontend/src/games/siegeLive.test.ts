// A reload in a running match gives a player this page while his match goes on with the release before it. siegeLive.fixture.json is what
// that release's own server told somebody (arcade-backend/arcade/tools/siege_live_record.py, which says how to record the next one).
// @ts-expect-error node types are not installed; vitest runs in node
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import live from "./siegeLive.fixture.json";
import { JOB_NAMES, cards, looks } from "./siegeGear";
import { SiegeMap } from "./siegeMapLogic";
import { Flights, Me, Others } from "./siegeWorld";
import { Works } from "./siegeWorks";

it("plays on with the server of the live release, as that server walks", () => {
  const m = new SiegeMap(JSON.parse(readFileSync("public/siege/cinder-basin.json", "utf8"))), me = new Me(), others = new Others(m), flights = new Flights(m), works = new Works(m);
  let went = 0, shots = 0, men = 0, dead = 0; const at: number[] = [];
  live.inputs.forEach(([k, a], i) => {
    const was = me.at(1); me.step(m, k, a); others.step(); flights.step([], me.alive ? me.s : null, () => {});
    if (i % 2 === 0) return;
    const g: any = live.told[(i - 1) / 2]; me.told(m, g.a, g.me, g.w); others.told(g.s, g.t, g.e, 0, () => false); shots += flights.told(g.b, g.x, g.a, 0).length; works.told(g.q, i / 30);
    const now = me.at(1); went += Math.hypot(now.x - was.x, now.y - was.y); at.push(now.x, now.y); men = Math.max(men, others.men.size); if (!me.alive) dead++;
    expect([me.s.x, me.s.y].map((v) => Math.round(v * 1000))).toEqual([g.me[2], g.me[3]]);
  });
  expect(at.every(Number.isFinite)).toBe(true); expect(went).toBeGreaterThan(5); expect(men).toBeGreaterThan(0); expect(shots).toBeGreaterThan(5); expect(dead).toBeGreaterThan(10);
  const off = [...me.off].sort((a, b) => a - b); expect(off[Math.floor(off.length * 0.9)]).toBeLessThan(0.05); // it walks as that server does
  expect(me.pack.bought.has("shotgun")).toBe(true); expect(me.pack.builds).toEqual([0, 0, 0, 0]); expect(cards(me.pack)[0].length).toBeGreaterThan(3); expect(works.all.size).toBe(1); expect([...works.all.values()][0]).toMatchObject({ key: "turret-gun", ours: true });
  for (const q of others.men.values()) expect(JOB_NAMES).toContain(looks(q.look).cls);
});
