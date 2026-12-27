// TP step 28 (docs/arcade "Numbers (TP)" items 9 and 10, docs/tech "TP wire", TP-R22, R23): the plan, the vote and the tips as
// pure functions of the wire. The wire's shapes come from fangTown.fixture.json, which the server's own tests hold.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { GHOST_TRIS, PlanGhosts } from "../art/fangGhosts";
import { CHANGE_TILE, GOES_ROUND, LEAVES_GAP, NOW_BUILD, WallAsk, inLinesWay, NextStep, PICK_FIRST, PLANS, PLAN_KEY, PLAN_TILE, PROPOSE_R, StandsLine, VoteState, byStorehouse, countdown, emptyLine, offerRows, planLine, planOf, planRow, planState, planTip, voteOf } from "./fangPlan";
import { changeView, voteView } from "./fangVote";
import { buildingRows, firstHint, KINDS, villageOf } from "./fangVillage";
import { FangSelection, CMD_KEYS, orderLine } from "./fangSelect";
import { ownSiteAt } from "./fangBuildMode";
import { ACT_KEYS } from "./fangLogic";
import T from "./fangTown.fixture.json";

const K = Object.fromEntries(KINDS.map((k, i) => [k, i]));
/** A small square of a plan: two runs a side, one a gate, braziers or a post first. */
const LINE = [[K.wall, 100, 60, 0], [K.gate, 104, 60, 0], [K.wall, 107, 63, 1], [K.wall, 107, 67, 1]];
const st = (p: number, extra: number[][] = [], rows: number[][] = []) => ({ plan: [p, 1, [...extra, ...LINE]], buildings: rows });
let bid = 0;
const row = (k: number, x: number, y: number, along: boolean, stage = 3, stone = 0, owner = 0) => {
  const [a, b] = k <= 1 ? (along ? [2, 1] : [1, 2]) : k === 2 ? [2, 2] : [1, 1];
  return [++bid, k, x - a, y - b, x + a, y + b, stone, stage, 100, 0, owner, 1, 0];
};
const state = (s: any) => planState(planOf(s), buildingRows(s.buildings));

describe("the vote", () => {
  it("reads the server's pv; numbers and names in the server's order", () => {
    expect(PLANS.map((p) => p.id.replace("-", "_"))).toEqual(T.plans);
    expect(PROPOSE_R).toBe(T.propose_r);
    const v = voteOf(T.pv)!;
    expect(v).toMatchObject({ no: 1, end: 30, by: 0, want: -1 });
    expect(v.rows.map((r) => [r.p, r.votes, r.stands, r.mine, r.why])).toEqual([[0, 0, true, false, null], [1, 0, false, false, null], [2, 0, false, false, null]]);
    expect(voteView(v, 3, () => "")).toMatchObject({ who: "", what: "Town plan", left: "0:27" });
  });
  it("a proposal names who and what; a tie shows both counts as they are (the server decides it)", () => {
    const v = voteOf([4, 900, 1, 7, 0, 2, [0, 1, 0], [1, 0, 2], [2, 1, 1]])!;
    expect(voteView(v, 68, (u) => (u === 7 ? "Ben" : ""))).toMatchObject({ who: "Ben:", what: "Stone Ring?", left: "0:22" });
    expect(v.rows.map((r) => r.votes)).toEqual([1, 0, 1]);
    expect(v.rows.some((r) => r.stands)).toBe(false); // the mark of the plan that stands if nobody votes goes with the first vote
    expect(v.rows[1].why).toBe("Not enough wood"); expect(v.rows[2].why).toBe("The herds are hunted out"); expect(v.rows[2].mine).toBe(true);
  });
  it("shuts at its end or on the event, and a round that is over never opens again", () => {
    const s = new VoteState();
    s.take(T.pv); expect(s.at(29.9)).not.toBeNull(); expect(s.at(30)).toBeNull();
    s.take(undefined); expect(s.at(10)).not.toBeNull(); // sent on a change and every 2 s: kept between
    s.close(); s.take(T.pv); expect(s.at(10)).toBeNull();
    s.take([2, 1200, ...T.pv.slice(2)]); expect(s.at(100)).not.toBeNull(); // the next one does
  });
  it("counts whole seconds down", () => { expect([30, 29.95, 1.01, 0.2, 0, -3].map(countdown)).toEqual(["0:30", "0:30", "0:02", "0:01", "0:00", "0:00"]); });
  it("anything else is no vote", () => { for (const x of [undefined, null, [], "x", [1, 2], [1, 300, 0, 0, -1, -1, [9, 0, 0]]]) expect(voteOf(x)).toBeNull(); });
  it("Change plan: the offer without counts, the plan in force not to be asked for again", () => {
    const r = offerRows([[0, 1], [1, 0], [2, 0]], 1);
    expect(r.map((x) => [x.p, x.votes, x.why])).toEqual([[0, null, "No stone in reach"], [1, null, "The plan now"], [2, null, null]]);
    expect(changeView(r)).toMatchObject({ what: "Change plan", left: "" });
    expect(offerRows(undefined, 0)).toEqual([]);
  });
});

describe("what stands and what is marked on the ground", () => {
  it("k of n counts finished pieces, a gate for a wall and the other way round; a site has no ghost and doesn't count", () => {
    const s = state(st(1, [], [row(K.gate, 100, 60, true), row(K.wall, 104, 60, true, 1), row(K.wall, 107, 63, true), row(K.wall, 90, 90, true)]))!;
    expect(planRow(s)).toEqual(["Firelight", "1 of 4"]); // the third lies across the plan's, the fourth is off it
    expect(s.ghosts.map((g) => [g.kind, !!g.stands, !!g.next])).toEqual([["wall", true, false], ["gate", true, false], ["wall", false, false], ["wall", false, true]]); // the blocked spot is skipped
    expect(s.ghosts[2]).toMatchObject({ x: 107, z: -63, f: 1 });
  });
  it("the next piece is the first in build order that is missing, and moves on when that one is begun", () => {
    const a = state(st(2, [[K.tower, 80, 60, 0]]))!, b = state(st(2, [[K.tower, 80, 60, 0]], [row(K.tower, 80, 60, true, 0)]))!;
    expect(a.ghosts.findIndex((g) => g.next)).toBe(0); expect(a.ghosts[0].kind).toBe("watchtower");
    expect(b.ghosts.findIndex((g) => g.next)).toBe(1);
  });
  it("once a piece of the line stands, both its open ends come next; one that's blocked is not marked", () => {
    const next = (rows: number[][], extra: number[][] = []) => state(st(0, extra, rows))!.ghosts.flatMap((g, i) => (g.next ? [i] : []));
    expect(next([])).toEqual([0]);
    expect(next([row(K.gate, 104, 60, true)])).toEqual([0, 2]); // on either side of the gate, the second round a corner
    expect(next([row(K.gate, 104, 60, true, 0)])).toEqual([0, 2]); // a site counts
    expect(next([row(K.gate, 104, 60, true), row(K.torch, 100, 60, true)])).toEqual([2]);
    expect(next([row(K.wall, 100, 60, true), row(K.wall, 107, 67, false)])).toEqual([1, 2]); // both sides of a gap
    expect(next([row(K.gate, 104, 60, true)], [[K.brazier, 95, 65, 0]])).toEqual([0]); // the plan's own order: its light first
  });
  it("the first piece differs per plan; the Stone Ring's line is marked as stone, the others' as wood", () => {
    const first = [state(st(0))!, state(st(1, [[K.brazier, 95, 65, 0]]))!, state(st(2, [[K.tower, 80, 60, 0]]))!].map((s) => s.ghosts.find((g) => g.next)!);
    expect(first.map((g) => [g.kind, !!g.stone])).toEqual([["wall", true], ["brazier", false], ["watchtower", false]]);
  });
  it("a wall broken unseen is still in this side's static: no ghost, no lower count; seen as gone, both change", () => {
    const rows = [row(K.wall, 100, 60, true)], before = state(st(0, [], rows))!;
    expect(before.k).toBe(1); expect(state(st(0, [], rows))).toEqual(before); // the same static says the same, whatever really stands
    const after = state(st(0, [], []))!;
    expect(after.k).toBe(0); expect(after.ghosts[0].stands).toBeUndefined();
  });
  it("one draw, at most 4,000 triangles for 120 pieces, rebuilt only when the list changes", () => {
    const many = Array.from({ length: 120 }, (_, i) => [[K.wall, K.gate, K.tower, K.brazier][i % 4], 40 + (i % 12) * 8, 40 + Math.floor(i / 12) * 8, i % 2]);
    const s = state({ plan: [0, 1, many], buildings: [] })!, g = new PlanGhosts(() => 0);
    g.set(s.ghosts); g.set(state({ plan: [0, 1, many], buildings: [] })!.ghosts);
    expect(g.builds).toBe(1); expect(g.mesh).toBeInstanceOf(THREE.Mesh); expect(Array.isArray(g.mesh.material)).toBe(false);
    expect(g.tris).toBeGreaterThan(0); expect(g.tris).toBeLessThanOrEqual(GHOST_TRIS.plan);
  });
  it("no plan (an older server, a vampire, a watcher): nothing at all", () => {
    for (const x of [{}, null, { plan: null }, { plan: [9, 1, []] }, { plan: [1, 1] }]) { expect(planOf(x)).toBeNull(); }
    expect(planState(null, [])).toBeNull(); expect(planRow(null)).toBeNull(); expect(planTip(null)).toBeNull();
  });
});

describe("the lines", () => {
  it("the plan is named when the vote ends, with what to do", () => {
    expect(planLine({ p: 1, h: T.how.voted }, false)).toBe("Plan: Firelight. Pick a villager, then Build the plan (P).");
    expect(planLine({ p: 1, h: T.how.default }, false)).toBe(planLine({ p: 1, h: 0 }, false));
    expect(planLine({ p: 2, h: T.how.at_once }, true)).toBe("Plan: Watchposts. Your builders go on with it.");
    expect(planLine({ p: 0, h: T.how.kept }, true)).toBe("The plan stays: Stone Ring.");
    expect(planLine({ p: 7 }, false)).toBeNull();
    expect(emptyLine({ w: "forge" })).toBe("The forge stands idle. Any villager can work it.");
    expect(emptyLine({ w: "plan" })).toBe("Nobody builds the plan now. Any villager can (P).");
    expect(emptyLine({ w: "bell" })).toBeNull();
  });
  it("\"Firelight stands.\" once, as the last ghost goes: not to one who joins a finished town", () => {
    const l = new StandsLine(), all = LINE.map(([k, x, y, f]) => row(k, x, y, f % 2 === 0));
    expect(l.step(state(st(1, [], all)), 1)).toBeNull(); // joined later
    expect(l.step(state(st(1, [], all.slice(1))), 1)).toBeNull();
    expect(l.step(state(st(1, [], all)), 1)).toBe("Firelight stands."); expect(l.step(state(st(1, [], all)), 1)).toBeNull();
    expect(l.step(state(st(0, [], all)), 2)).toBeNull(); // a new plan on the same line: nothing went up
  });
  it("the tips: each plan's own first pieces, then the ring until a minute before dusk", () => {
    const br = [[K.brazier, 95, 65, 0], [K.brazier, 95, 75, 0]], tw = [[K.tower, 80, 60, 0]];
    for (const s of [st(0), st(1, br), st(2, tw)]) expect(planTip(state(s))).not.toMatch(/Pick a villager/); // item 11b: in the status box
    expect(planTip(state(st(0, [], [row(K.wall, 100, 60, true)])))).toBe("Close the ring: 1 of 4 walls. Gaps let beasts in");
    expect(planTip(state(st(1, br, [row(K.brazier, 95, 65, true)])))).toBe("Light the corners: 1 of 2 braziers");
    expect(planTip(state(st(2, tw)))).toBe("Raise the posts: 0 of 1. Each needs a bowman");
    expect(planTip(state(st(2, tw, [row(K.tower, 80, 60, true)])))).toBe("Close the ring: 0 of 4 walls. Gaps let beasts in");
    expect(planTip(state(st(0)), true)).toBeNull();
    expect(planTip(state(st(0, [], LINE.map(([k, x, y, f]) => row(k, x, y, f % 2 === 0)))))).toBeNull(); // it stands
  });
  it("the next step stands until the first builder of the match has the order, by day only, and never comes back", () => {
    const s = state(st(1)), n = new NextStep();
    expect(n.line(s, true, null)).toBeNull(); // joined just now: the server hasn't said who builds
    n.take([]); expect(n.line(s, true, null)).toBe(PICK_FIRST); expect(n.line(s, true, "worker")).toBe(NOW_BUILD);
    expect(n.line(s, true, "other")).toBeNull(); // soldiers don't build
    expect(n.line(s, false, null)).toBeNull(); expect(n.line(null, true, null)).toBeNull(); expect(n.line(s, true, null)).toBe(PICK_FIRST);
    expect(n.line(state(st(0, [], LINE.map(([k, x, y, f]) => row(k, x, y, f % 2 === 0)))), true, null)).toBeNull(); // it stands
    n.take([7]); n.take([]); expect(n.line(s, true, null)).toBeNull(); expect(n.line(s, true, "worker")).toBeNull();
    const v = new NextStep(); v.chosen(); expect(v.line(s, true, null)).toBe(PICK_FIRST); // from the end of the vote
  });
  it("water, food and first wood come before them; the old wall, torch, tower and bell tips give way", () => {
    const v = (wood: number, water = 99) => ({ stock: { food: 99, water, wood, stone: 0 }, alive: 5, cap: 10, settlers: 0, hungry: 0, people: 6 });
    const h = (o: object, vv = v(200)) => firstHint({ day: 1, phase: "day", v: vv, built: {}, litTorches: 4, ...o } as any);
    expect(h({ plan: "PLAN" })).toBe("PLAN"); expect(h({ plan: null })).toBeNull();
    expect(h({ plan: "PLAN" }, v(200, 2))).toMatch(/water for dawn/); expect(h({ plan: "PLAN" }, v(10))).toMatch(/chop wood/);
    expect(h({})).toMatch(/build a wall/); // an older server: as before
    expect(h({ plan: "PLAN", day: 2 })).toBeNull();
  });
});

describe("the order and the keys", () => {
  it("P: up to 20 picked workers, no target; not on W, A, S or D, and nobody else's key among the humans", () => {
    const s = new FangSelection();
    expect(s.plan()).toBeNull();
    for (let i = 1; i <= 25; i++) s.ids.add(i);
    expect(s.plan()).toEqual({ t: "cmd", c: "plan", v: Array.from({ length: 20 }, (_, i) => i + 1) });
    expect(PLAN_KEY).toBe("p"); expect(CMD_KEYS.p).toBe("plan"); expect(ACT_KEYS.p).toBeUndefined();
    expect([PLAN_TILE.hot, CHANGE_TILE.hot]).toEqual(["P", "P"]);
    expect(orderLine("plan", 2)).toBe("Building the town plan: 2 villagers");
  });
  it("by a storehouse: 8 m of its middle, a finished one", () => {
    const rows = (stage: number) => buildingRows([[1, K.storehouse, 97, 58, 103, 62, 0, stage, 100]]);
    expect(byStorehouse(rows(3), { x: 100, y: 68 })).toBe(true); expect(byStorehouse(rows(3), { x: 100, y: 68.1 })).toBe(false);
    expect(byStorehouse(rows(2), { x: 100, y: 60 })).toBe(false); expect(byStorehouse(rows(3), null)).toBe(false);
  });
  it("cancelling: your own sites, and those the caller allows (the plan's, a bot's); never a finished one", () => {
    const rows = buildingRows([row(K.wall, 100, 60, true, 1, 0, 9), row(K.wall, 120, 60, true, 3, 0, 9)]);
    expect(ownSiteAt(rows, 100, 60, 1)).toBeNull(); expect(ownSiteAt(rows, 100, 60, 1, () => true)?.bid).toBe(rows[0].bid);
    expect(ownSiteAt(rows, 120, 60, 1, () => true)).toBeNull(); expect(ownSiteAt(rows, 100, 60, 9)?.bid).toBe(rows[0].bid);
  });
});

describe("the first day's wood tip", () => {
  const h = (plan?: string | null) => ({ day: 1, phase: "day", v: villageOf([90, 90, 20, 0, 5, 12, 0, 0, 6])!, built: {}, litTorches: 0, ...(plan === undefined ? {} : { plan }) });
  it("with a plan in force nothing of walls", () => {
    expect(firstHint(h("x"))).toBe("Day 1: chop wood (G by the trees)"); expect(firstHint(h(null))).toBe("Day 1: chop wood (G by the trees)");
    expect(firstHint(h())).toBe("Day 1: chop wood (G by the trees), then build walls (B)");
  });
});

describe("before the click: a building in hand over the plan's line (TP 13 b)", () => {
  const plan = planOf(st(1))!, at = (x: number, y: number, a = 2, b = 2) => ({ x0: x - a, y0: y - b, x1: x + a, y1: y + b });
  it("speaks up only over a piece that isn't there, never for that piece itself", () => {
    expect(inLinesWay(plan, [], "tower", at(100, 60))).toBe(true);
    expect(inLinesWay(plan, [], "tower", at(100, 63))).toBe(false); // beside it
    expect(inLinesWay(plan, [], "torch", at(99, 61, 1, 1))).toBe(true); // one cell of it
    expect(inLinesWay(plan, [], "wall", at(100, 60, 2, 1))).toBe(false);
    expect(inLinesWay(plan, [], "gate", at(100, 60, 2, 1))).toBe(false);
    expect(inLinesWay(plan, [], "wall", at(102, 60, 2, 1))).toBe(true); // off its place: two gaps
    expect(inLinesWay(plan, buildingRows([row(K.wall, 100, 60, true)]), "tower", at(100, 60))).toBe(false); // it stands
    expect(inLinesWay(null, [], "tower", at(100, 60))).toBe(false);
  });
  it("asks once a spot, waits for the server's word, and says what is true there", () => {
    const a = new WallAsk(), sent: any[] = [], send = (m: object) => void sent.push(m), r = at(100, 60);
    expect(a.line("tower", r, 0, 1000, send)).toBeNull(); expect(a.line("tower", r, 0, 1016, send)).toBeNull();
    expect(sent).toEqual([{ t: "plan", a: "ask", k: "tower", f: 0, x: 100, y: 60 }]);
    a.take({ kd: "tower", f: 0, x: 98, y: 58, r: 1 }); expect(a.line("tower", r, 0, 1100, send)).toBe(LEAVES_GAP);
    a.take({ kd: "tower", f: 0, x: 98, y: 58, r: 2 }); expect(a.line("tower", r, 0, 1100, send)).toBe(GOES_ROUND);
    expect(a.line("tower", at(102, 60), 0, 1100, send)).toBeNull(); expect(sent).toHaveLength(1); // moved on: its turn comes
    expect(a.line("tower", at(102, 60), 0, 1400, send)).toBeNull(); expect(sent).toHaveLength(2);
    a.line("tower", at(102, 60), 0, 3500, send); expect(sent).toHaveLength(3); // the town may have changed
    a.take({ kd: "tower", f: 0, x: 100, y: 58, r: 0 }); expect(a.line("tower", at(102, 60), 0, 3501, send)).toBeNull();
    a.clear(); expect(a.line("tower", r, 0, 9000, send)).toBeNull();
  });
});
