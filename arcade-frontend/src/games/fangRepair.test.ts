// Of Fire and Fang RP step 13: the pure client side of repairs and sabotage, and the drawn blow on the real models.
import * as THREE from "three";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bowlSide, buildingModel, sabotagePose, type FangTier } from "../art/fangBuildings";
import { KIT_KIND, lookOf, placeOf } from "./fangBuildings";
import { HintSlot, HINT_TIERS } from "./fangHintSlot";
import { ACT_KEYS, CLIP_FALLBACK, KIND, STATE, clipFor, phaseLine } from "./fangLogic";
import {
  BOWL_CLEAR, POSE, REST_TURN, newRest, placeStep, workPose, Channel, OnceTips, REPAIR_BLOWS, REPAIR_FIRST, WAY_IN, sabDesc, standBy, SABOTAGE_S, TIP, TIP_SEEN_MS, WORK_CONTACT, WORK_DRAW_MAX, WORK_FACE, WORK_REACH, barDuskLine, blowIn, blowStep, LOW_REACH, mendClip, hurtAt, isHurt, mendingLine, placeName, repairTile, sabotageTarget,
  sabotageTile, smithStand, workBuilding, workStand,
} from "./fangRepair";
import { CMD_KEYS, FangSelection, orderLine } from "./fangSelect";
import { duskLine } from "./fangTeach";
import { BOX, ORDERS, buildingRows, villagerAt, forgeStand, type BuildingRow, type Kind } from "./fangVillage";
import { DAY_S } from "./fangSun";
import refusals from "./fangRefusals.fixture.json";

const V = { x: 300, y: 200 };
let id = 1;
const row = (kind: Kind, x: number, y: number, o: Partial<BuildingRow> = {}): BuildingRow => {
  const [w, d] = BOX[kind] ? [BOX[kind]![0], BOX[kind]![1]] : [2, 2], turned = (o.f ?? 0) % 2 === 1;
  const hw = Math.max(1, Math.round((turned ? d : w) / 2)), hd = Math.max(1, Math.round((turned ? w : d) / 2));
  return { bid: id++, kind, x0: x - hw, y0: y - hd, x1: x + hw, y1: y + hd, stone: false, stage: 3, hp: 100, ...o };
};
const src = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");

describe("the Repair command", () => {
  it("V and its tile: a standing order for the selection, one named building first", () => {
    const s = new FangSelection();
    expect(s.repair(null)).toBeNull();
    s.click(40, false); s.click(41, true);
    expect(s.repair(null)).toEqual({ t: "cmd", v: [40, 41], c: "repair" });
    expect(s.repair(7)).toEqual({ t: "cmd", v: [40, 41], c: "repair", tgt: { id: 7 } });
    expect(CMD_KEYS.v).toBe("repair");
    expect(orderLine("repair", 2)).toBe("Repairing what is damaged: 2 villagers");
  });
  it("only a damaged or sabotaged, finished building under the cursor is named", () => {
    const whole = row("wall", 300, 230), hurt = row("wall", 310, 230, { hp: 85 }), bar = row("gate", 320, 230, { sab: true }), site = row("wall", 330, 230, { stage: 1, hp: 40 }), rubble = row("wall", 340, 230, { hp: 0 });
    const rows = [whole, hurt, bar, site, rubble];
    expect(rows.map(isHurt)).toEqual([false, true, true, false, false]);
    expect(rows.map((r) => hurtAt(rows, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2))).toEqual([null, hurt.bid, bar.bid, null, null]);
  });
  it("the tile: its count, nothing at 0, standing out only while a bar is broken", () => {
    const bar = row("gate", 300, 230, { sab: true }), wall = row("wall", 310, 230, { hp: 50 }), bowl = row("brazier", 310, 235, { sab: true });
    expect(repairTile(0, [])).toEqual({ cost: "", dim: true, alert: false });
    expect(repairTile(2, [wall, bowl])).toEqual({ cost: "2", dim: false, alert: false });
    expect(repairTile(3, [wall, bowl, bar])).toEqual({ cost: "3", dim: false, alert: true });
  });
  it("row[12] is the sabotage flag", () => {
    const r = [1, 1, 298, 229, 302, 231, 0, 3, 100, 0, 0, 1];
    expect(buildingRows([[...r, 1]])[0].sab).toBe(true);
    expect(buildingRows([[...r, 0]])[0].sab).toBeUndefined();
    expect(buildingRows([r])[0].sab).toBeUndefined();
  });
  it("the status line names the work", () => {
    expect(mendingLine(row("wall", 300, 230, { hp: 45 }), V)).toBe("Mending the north wall: 45%");
    expect(mendingLine(row("gate", 330, 200, { sab: true }), V)).toBe("Mending the east gate's bar");
    expect(mendingLine(row("brazier", 300, 210, { sab: true }), V)).toBe("Setting the brazier up again");
    expect(mendingLine(null, V)).toBeNull();
    expect(placeName(row("tower", 330, 200), V)).toBe("watchtower");
  });
  it("both sides have room: 12 tiles at most, no key twice", () => {
    expect(ORDERS.length + 2).toBeLessThanOrEqual(12); // + Build and Strike
    expect(new Set(ORDERS.map((o) => o.hot)).size).toBe(ORDERS.length);
  });
});

describe("the lines (hint slot only)", () => {
  const bar = (x: number, y: number) => row("gate", x, y, { sab: true });
  it("a broken bar changes the 60 s warning, every broken gate named", () => {
    expect(barDuskLine(60, [row("gate", 300, 230), row("brazier", 300, 210, { sab: true })], V)).toBeNull();
    expect(barDuskLine(60, [bar(300, 230)], V)).toBe("Night in 60 s. North gate is broken: Repair (V)!");
    expect(barDuskLine(20, [bar(300, 230), bar(300, 170)], V)).toBe("Night in 20 s. North and south gates are broken: Repair (V)!");
    const t = DAY_S - 50, plain = duskLine(t, "normal", 0, null)!, broken = duskLine(t, "normal", 0, null, (n) => barDuskLine(n, [bar(300, 230)], V))!;
    expect(plain).toMatch(/at 45 s/);
    expect(broken).toMatch(/North gate is broken/);
  });
  it("the dusk line never says \"at 45 s\" once that is past", () => {
    for (let left = 60; left >= 1; left--) {
      const l = duskLine(DAY_S - left, "normal", 0, null);
      if (!l) continue;
      expect(/at 45 s/.test(l), `${left} s left: ${l}`).toBe(left > 45);
      if (left <= 45) expect(l).toContain("your workers are heading for the light");
    }
  });
  it("the top bar's phase lines fit its message slot", () => {
    for (const p of ["dawn", "day", "dusk", "night"]) for (const side of [0, 1]) expect((phaseLine as any)(p, side)?.length ?? 0).toBeLessThanOrEqual(24);
  });
  it("a sighting replaces a tip, a notice and the dusk line at once; danger and your own command still outrank it", () => {
    const s = new HintSlot(), std = { tip: TIP.hurt, dusk: "Night in 30 s" };
    s.post("news", "A brazier is down.", 0);
    expect(s.pick(1, { tip: TIP.hurt })?.text).toBe("A brazier is down.");
    s.post("report", "Edda saw the vampire in the village, just now", 10);
    expect(s.pick(11, std)?.tier).toBe("report");
    s.post("danger", "Bram was taken", 12);
    expect(s.pick(13, std)?.tier).toBe("danger");
    expect(HINT_TIERS.indexOf("report")).toBeLessThan(HINT_TIERS.indexOf("news"));
    expect(HINT_TIERS.indexOf("news")).toBeLessThan(HINT_TIERS.indexOf("tip"));
  });
  it("each tip once a match, one at a time, counted only while on screen; the bar's goes first", () => {
    const t = new OnceTips();
    expect(t.add("hurt", TIP.hurt)).toBe(true);
    t.step(TIP.hurt, 5000);
    expect(t.add("bar", TIP.bar, true)).toBe(true);
    expect(t.line).toBe(TIP.bar);
    t.step("Edda saw the vampire", 60000); // hidden: doesn't count
    expect(t.line).toBe(TIP.bar);
    t.step(TIP.bar, TIP_SEEN_MS);
    expect(t.line).toBe(TIP.hurt);
    t.step(TIP.hurt, TIP_SEEN_MS);
    expect(t.line).toBeNull();
    expect(t.add("bar", TIP.bar, true)).toBe(false); // the second bar: a notice, not the tip
    expect(TIP.sabotage(SABOTAGE_S)).toBe("Break the gate (B): stand still 3 s. A hit stops you.");
  });
  it("a tip that lost its moment unread may come again; one that was read is done", () => {
    const t = new OnceTips();
    t.add("hurt", TIP.hurt); t.add("bar", TIP.bar);
    t.drop("bar", TIP.bar);
    expect(t.line).toBe(TIP.hurt);
    expect(t.add("bar", TIP.bar)).toBe(true);
    t.step(TIP.hurt, 3000); t.drop("hurt", TIP.hurt);
    expect(t.line).toBe(TIP.bar);
    expect(t.add("hurt", TIP.hurt)).toBe(false);
    t.drop("none", "no such line");
    expect(t.line).toBe(TIP.bar);
  });
  it("the repair tip is dropped when the dawn line has said it", () => {
    const t = new OnceTips();
    t.add("hurt", TIP.hurt); t.step(TIP.hurt, 5000);
    t.skip("hurt", TIP.hurt);
    expect(t.line).toBeNull();
    expect(t.add("hurt", TIP.hurt)).toBe(false);
    expect([standBy(1), standBy(3)]).toEqual(["Nothing to repair now. 1 villager stands by.", "Nothing to repair now. 3 villagers stand by."]);
  });
  it("at 844 x 390 every line of step 13 fits the message column (12 px / 1.3, 6 px 7 px, from the top)", () => {
    const css = src("./hud.css"), at = css.indexOf("@media (max-width: 900px)"), rule = css.slice(at, css.indexOf("\n}", at));
    expect(rule).toContain(".cmdbar.news .hud-news .hud-hint { padding: 6px 7px; font: 12px/1.3 system-ui, sans-serif; align-items: flex-start; }");
    // the column as measured in Chrome at 844 x 390: 93 x 172 px; the widest 12 px letters average under 7 px
    const wide = Math.floor((93 - 14) / 7), rows = Math.floor((172 - 12) / 15.6);
    const linesOf = (s: string) => { let n = 1, x = 0; for (const w of s.split(" ")) { if (x && x + 1 + w.length > wide) { n++; x = w.length; } else x += (x ? 1 : 0) + w.length; } return n; };
    const all = [TIP.hurt, TIP.bar, TIP.sabotage(4.5), REPAIR_FIRST, standBy(12), WAY_IN, "12 to repair, nobody on it. Pick a villager, Repair (V).", refusals.mend_none, refusals.mend_dark, refusals.mend_short, refusals.mend_lamps,
      refusals.sab_day, refusals.sab_none, refusals.sab_far, "The north-east gate's bar is broken.", "A brazier is down.", "A hit stopped you. Start again (B).", "You moved: it stopped. Start again (B).",
      barDuskLine(60, [row("gate", 330, 230, { sab: true })], V)!, barDuskLine(60, [bar(300, 230), bar(300, 170)], V)!];
    for (const s of all) { expect(linesOf(s), s).toBeLessThanOrEqual(rows); expect(Math.max(...s.split(" ").map((w) => w.length)), s).toBeLessThanOrEqual(wide + 1); }
  });
  it("fang.ts: every line goes through the hint slot or the status box, none over the view", () => {
    const f = src("./fang.ts");
    expect(f).toContain('say(e.line, "news"');
    expect(f).toContain('say(t, "news", { tone: "danger" }, 12000)');
    expect(f.match(/tip: tips\.line \?\?/g)?.length).toBe(2);
    expect(f).toContain("sel.line(seen, me?.fl), workLine(now), human() ? crewPanel(sel.ids, crew) : null, human() ? crew.forge : null, person() ? planRow(town) : null,");
    expect(f).toContain("scene.sabotaged(e.b, now)");
  });
});

describe("the vampire's sabotage", () => {
  const gate = row("gate", 300, 230), bowl = row("brazier", 320, 230);
  it("one tile: Break bar at a gate, Tear down at a brazier, never grey without a reason", () => {
    const rows = [gate, bowl], at = (x: number, y: number) => ({ x, y });
    expect(ACT_KEYS.b).toBe("sabotage");
    expect(sabotageTile(rows, at(300, 232.5), true)).toEqual({ icon: "breakbar", label: "Break bar", why: null, bid: gate.bid });
    expect(sabotageTile(rows, at(320, 232), true)).toEqual({ icon: "spill", label: "Tear down", why: null, bid: bowl.bid });
    expect(sabotageTile(rows, at(300, 237), true).why).toBe("Get closer to break it");
    expect(sabotageTile(rows, at(300, 232), false).why).toBe("Only at night");
    expect(sabotageTile(rows, at(300, 270), true)).toMatchObject({ why: "Stand at a gate or a brazier", bid: null });
    expect(sabotageTile([{ ...gate, sab: true }], at(300, 232), true)).toMatchObject({ why: "Its bar is broken already", bid: null }); // not sent
    expect(sabotageTile([{ ...bowl, sab: true }], at(320, 232), true)).toMatchObject({ why: "It is down already", bid: null });
    expect([1, 1.5, 0.6].map((f) => sabDesc(SABOTAGE_S * f).match(/still ([\d.]+) s/)![1])).toEqual(["3", "4.5", "1.8"]); // Normal, Slow, Fast
    expect(sabotageTarget([row("gate", 300, 230, { stage: 1 }), row("wall", 300, 230)], 300, 232)).toBeNull();
  });
  it("the channel: 3 s from the first view, whole seconds in the status box, gone when it ends", () => {
    const c = new Channel();
    expect(c.frac(0, 3)).toBeNull();
    c.set(true, "gate", 10); c.set(true, "gate", 11);
    expect(c.frac(11.5, 3)).toBeCloseTo(0.5);
    expect(c.line(10, 3)).toBe("Breaking the bar: 3 s. Stand still, one hit stops you.");
    expect(c.line(12.9, 3)).toMatch(/: 1 s\./);
    expect(c.frac(99, 3)).toBe(1);
    c.set(false, undefined, 14);
    expect(c.line(14, 3)).toBeNull();
    c.set(true, "gate", 15, 80);
    expect(c.set(true, "gate", 16, 80)).toBe(false);
    expect([c.set(false, undefined, 17, 60), c.stopped]).toEqual([true, "A hit stopped you. Start again (B)."]);
    c.set(true, "gate", 18, 60);
    expect([c.set(false, undefined, 19, 60), c.stopped]).toEqual([true, "You moved: it stopped. Start again (B)."]);
    expect(c.set(false, undefined, 19.1, 60)).toBe(false); // once
    c.set(true, "brazier", 20);
    expect(c.line(20, 3)).toMatch(/^Tearing the brazier down: 3 s/);
  });
});

describe("states 5 and 6: the clips and the blow on the building", () => {
  it("REPAIRING plays repair, TEARING tear; a body without tear never strikes instead", () => {
    expect([STATE.repairing, STATE.tearing]).toEqual([5, 6]);
    expect(clipFor(KIND.villager, 5)).toBe("repair");
    expect(clipFor(KIND.vampire, 6)).toBe("tear");
    expect(CLIP_FALLBACK.tear).toEqual(["idle"]);
  });
  it("two blows a loop, each once, through the loop's seam", () => {
    let n = 0, was = 0;
    for (let i = 1; i <= 210 * 3; i++) { const t = (i / 100) % 2.1; if (blowIn(was, t)) n++; was = t; }
    expect(n).toBe(REPAIR_BLOWS.length * 3);
    expect(blowIn(0.5, 0.5)).toBe(false);
  });

  it("the blows are timed from the start of the repair loop, whatever comes before it and however long that takes", () => {
    for (const lead of [[], [["run", 0.4]], [["repair-in", 0.35]], [["run", 1.1], ["repair-in", 0.4]]] as [string, number][][]) {
      const w = { clipT: 0 }, hits: number[] = [];
      for (const [clip, len] of lead) for (let t = 0; t < len; t += 0.01) expect(blowStep(w, clip, t), clip).toBe(false);
      for (let i = 0; i <= 420; i++) if (blowStep(w, "repair", (i / 100) % 2.1)) hits.push(i / 100);
      expect(hits).toEqual([0.5, 1.24, 2.6, 3.34]);
    }
    const w = { clipT: 0 }; // broken off after the first blow and taken up again: the loop starts over
    for (let i = 0; i < 80; i++) blowStep(w, "repair", i / 100);
    blowStep(w, "idle", 0.3);
    expect(blowStep(w, "repair", 0.02)).toBe(false);
    expect(blowStep(w, "repair", 0.51)).toBe(true);
  });

  it("VS: the smith's hammer meets the anvil twice a loop, and he stands exactly before it, whichever way the forge faces", () => {
    const w = { clipT: 0 }, hits: number[] = [];
    for (let i = 0; i <= 359; i++) if (blowStep(w, "smith", (i / 100) % 1.8)) hits.push(i / 100);
    expect(hits).toEqual([0.5, 1, 2.31, 2.81]);
    for (const f of [0, 1, 2, 3]) {
      const b = row("forge", 300, 200, { f }), s = forgeStand(300, 200, f), out = { x: 0, y: 0, a: 0 };
      expect(smithStand([b], s.x + 0.1, s.y - 0.1, out)).toBe(true);
      expect([out.x, out.y, out.a]).toEqual([s.x, s.y, s.a]);
      expect(smithStand([b], s.x + 3, s.y, out)).toBe(false); expect(smithStand([{ ...b, stage: 1 }], s.x, s.y, out)).toBe(false);
    }
  });
  it("a torn-down brazier is hammered low, with the build clip and its own blows; every other building with repair", () => {
    expect(mendClip(row("brazier", 0, 0, { sab: true }))).toBe("build");
    for (const b of [row("brazier", 0, 0, { hp: 40 }), row("gate", 0, 0, { sab: true }), row("wall", 0, 0, { hp: 40 }), null]) expect(mendClip(b)).toBe("repair");
    const w = { clipT: 0 }, hits: number[] = [];
    for (let i = 0; i <= 366; i++) if (blowStep(w, "build", (i / 100) % (55 / 30))) hits.push(i / 100);
    expect(hits).toEqual([0.47, 1.37, 2.31, 3.21]);
    expect(blowStep(w, "repair", 0.02)).toBe(false); // set up again: the ordinary hammering starts at its own first blow
    expect(blowStep(w, "repair", 0.51)).toBe(true);
  });

  /** The building as drawn, in map-aligned scene axes (x east, z south), its centre at the origin. */
  const drawn = (b: BuildingRow, tearing: boolean) => {
    const lk = lookOf(b), m = buildingModel(KIT_KIND[b.kind], lk.tier as FangTier, lk.state, lk.sabotaged), g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    for (const p of Object.values(m.parts)) g.add(new THREE.Mesh(p, mat));
    if (tearing) for (const mv of m.moving) for (const p of Object.values(mv.parts)) { // shut: the vampire is at the closed leaves
      const o = new THREE.Mesh(p, mat); o.position.set(...mv.pivot); g.add(o);
      if (lk.sabotaged) { o.matrixAutoUpdate = false; sabotagePose(mv.name, lk.tier as FangTier, b.f ?? 0, Infinity, o.matrix, m.wreck); }
    }
    g.rotation.y = placeOf(b).yaw;
    g.updateMatrixWorld(true);
    return g;
  };
  const kinds: [Kind, Partial<BuildingRow>][] = [["wall", { hp: 30 }], ["wall", { hp: 30, stone: true }], ["gate", { hp: 30 }], ["tower", { hp: 30 }], ["tower", { hp: 30, stone: true }], ["storehouse", { hp: 30 }], ["forge", { hp: 30 }], ["forge", { hp: 60 }], ["bell", { hp: 30 }], ["torch", { hp: 30 }], ["wall", { hp: 60 }], ["wall", { hp: 60, stone: true }], ["gate", { sab: true }], ["gate", { sab: true, stone: true }], ["gate", { hp: 60 }],
    ["tower", { hp: 60 }], ["tower", { hp: 60, stone: true }], ["storehouse", { hp: 60 }], ["torch", { hp: 60 }], ["bell", { hp: 60 }], ["brazier", { hp: 60 }], ["brazier", { hp: 30 }], ...[100, 60, 30].map((hp): [Kind, Partial<BuildingRow>] => ["brazier", { sab: true, hp }])];
  /** Distance from the point struck to the nearest solid along the blow, over the mallet's 12 cm face. */
  const gap = (g: THREE.Group, b: BuildingRow, o: { x: number; y: number; a: number }, reach: { ahead: number; side: number; up: number }) => {
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r = (o.a * Math.PI) / 180, hx = Math.cos(r), hy = Math.sin(r);
    let best = Infinity;
    for (const dy of [-0.06, 0, 0.06]) for (const dx of [-0.06, 0, 0.06]) {
      const ray = new THREE.Raycaster(new THREE.Vector3(o.x - cx + hy * (reach.side + dx) - hx, reach.up + dy, -(o.y - cy - hx * (reach.side + dx) - hy)), new THREE.Vector3(hx, 0, -hy));
      const h = ray.intersectObject(g, true)[0];
      if (h) best = Math.min(best, Math.abs(h.distance - 1 - reach.ahead));
    }
    return best;
  };
  for (const model of ["fang-worker", "fang-worker-girl"]) it(`${model}: from every cell round every building and facing, the mallet meets it within 0.2 m, or he stays on his spot turned to it`, () => {
    let contact = 0, face = 0; const bad: string[] = [];
    for (const [kind, o] of kinds) for (const f of [0, 1, 2, 3]) {
      const b = row(kind, 300, 200, { ...o, f }), g = drawn(b, false), out = { x: 0, y: 0, a: 0 };
      let here = 0;
      for (let x = b.x0 - 1; x < b.x1 + 1; x++) for (let y = b.y0 - 1; y < b.y1 + 1; y++) {
        const px = x + 0.5, py = y + 0.5;
        if (px > b.x0 && px < b.x1 && py > b.y0 && py < b.y1) continue;
        const how = workStand(px, py, model, b, false, out);
        if (how === WORK_FACE) { face++; expect([out.x, out.y]).toEqual([px, py]); continue; }
        expect(how).toBe(WORK_CONTACT);
        contact++; here++;
        expect(Math.hypot(out.x - px, out.y - py)).toBeLessThanOrEqual(WORK_DRAW_MAX);
        const miss = gap(g, b, out, (mendClip(b) === "build" ? LOW_REACH : WORK_REACH)[model]);
        if (miss > 0.2) bad.push(`${kind}${b.stone ? " stone" : ""} hp ${b.hp} f${f} from ${x - 300},${y - 200}: ${miss.toFixed(2)}`);
      }
      expect(here, `${kind} f${f}`).toBeGreaterThan(0);
    }
    expect(bad.join("\n")).toBe("");
    console.log(`${model}: ${contact} stands with contact, ${face} on the server spot`);
  });
  it("beside a torn-down brazier nobody stands in its bowl, whichever way it faces and wherever he came from", () => {
    for (const hp of [100, 60, 30]) for (const f of [0, 1, 2, 3]) for (let d = 0; d < 360; d += 5) {
      const b = row("brazier", 300, 200, { sab: true, hp, f }), out = { x: 0, y: 0, a: 0 }, q = (d * Math.PI) / 180;
      expect(workStand(300 + 1.6 * Math.cos(q), 200 + 1.6 * Math.sin(q), "fang-worker", b, false, out)).toBe(WORK_CONTACT);
      // the bowl's middle on the map: 0.6 m out, bowlSide in the model's frame, turned by its yaw
      const w = bowlSide(f, hp < 50) + placeOf(b).yaw, bx = 300 + 0.6 * Math.sin(w), by = 200 - 0.6 * Math.cos(w);
      expect(Math.hypot(out.x - bx, out.y - by), `hp ${hp} f${f} from ${d}`).toBeGreaterThan(0.62); // its rim 0.42 + a body
    }
    expect(BOWL_CLEAR).toBeCloseTo(1.08, 2);
  });
  describe("a job done: the body stays where it worked", () => {
    const DT = 1 / 60, bodies: [string, Partial<BuildingRow>, Kind, boolean][] = [["fang-worker", { hp: 60 }, "brazier", false], ["fang-worker-girl", { hp: 60 }, "wall", false], ["fang-vampire", {}, "gate", true]];
    const turned = (p: number, q: number) => Math.abs(((((p - q + 180) % 360) + 360) % 360) - 180);
    const worked = ([model, o, kind, tearing]: (typeof bodies)[number]) => {
      const b = row(kind, 300, 200, o), at = { x: 0, y: 0, a: 0 }, u = { x: 301.4, y: 200 - 2.1, a: 0 }, p = { ox: 0, oy: 0 }, r = newRest();
      u.a = Math.round((Math.atan2(200 - u.y, 300 - u.x) * 180) / Math.PI);
      for (let i = 0; i < 120; i++) workPose(p, r, u.x, u.y, u.a, workStand(u.x, u.y, model, b, tearing, at), at, DT);
      expect(POSE.run).toBe(false);
      expect(Math.hypot(p.ox, p.oy)).toBeGreaterThan(0.3); // or the test shows nothing
      return { u, p, r, at };
    };
    for (const body of bodies) {
      it(`${body[0]}: 2 s idle, hit or dead without a turn, a step or a run clip`, () => {
        const { u, p, r, at } = worked(body), h = POSE.a, ox = p.ox, oy = p.oy;
        for (let i = 0; i < 120; i++) {
          workPose(p, r, u.x, u.y, u.a, 0, at, DT);
          expect([POSE.run, turned(POSE.a, h) < 0.01, Math.hypot(p.ox - ox, p.oy - oy) < 1e-9]).toEqual([false, true, true]);
        }
        const me = { uid: 7, kind: KIND.villager, x: u.x, y: u.y, a: u.a, state: 0, hp: 100 } as any; // a click picks it where it is drawn
        expect(villagerAt([me], u.x + p.ox, u.y + p.oy, 0.2, () => p)).not.toBeNull();
      });
      it(`${body[0]}: walking off at once, any way, it neither slides back nor pops`, () => {
        for (let dir = 0; dir < 360; dir += 45) {
          const { u, p, r, at } = worked(body), q = (dir * Math.PI) / 180, v = 3, a0 = u.a, da = (((dir - a0 + 180) % 360) + 360) % 360 - 180;
          let last = POSE.a, x = u.x + p.ox, y = u.y + p.oy;
          for (let i = 1; i <= 240; i++) {
            u.x += Math.cos(q) * v * DT; u.y += Math.sin(q) * v * DT; u.a = a0 + da * Math.min(1, i / 6); // blendUnits: over one view
            workPose(p, r, u.x, u.y, u.a, 0, at, DT);
            const nx = u.x + p.ox, ny = u.y + p.oy, on = (nx - x) * Math.cos(q) + (ny - y) * Math.sin(q);
            expect(on).toBeGreaterThan(0.4 * v * DT); expect(Math.hypot(nx - x, ny - y)).toBeLessThan(1.6 * v * DT);
            expect(turned(POSE.a, last)).toBeLessThanOrEqual(Math.abs(da) / 6 + REST_TURN * DT + 0.01);
            last = POSE.a; x = nx; y = ny;
          }
          expect([Math.hypot(p.ox, p.oy), r.on, turned(POSE.a, dir) < 0.01]).toEqual([0, false, true]);
        }
      });
    }
    it("fangScene.ts draws by it: the run clip only on the way in, and nothing walks a body back", () => {
      const t = src("./fangScene.ts");
      expect(t).toContain("const posed = placeStep(a, a.work?.rest, u, work, WORK_OUT, chop ? CHOP_OUT : null, back ? 1e3 : dt);");
      expect(t.match(/chopEase|workPose\(/g)).toBeNull(); // one place moves a body, the one tested here
      expect(t).toContain("const step = posed && POSE.run, face = POSE.a;");
      expect(t).not.toContain("WORK_LINGER");
    });
  });
  it("every kind of work, frame by frame as the scene draws it: the body gets there, stops running and stays", () => {
    const DT = 1 / 60, forge = row("forge", 300, 200), s = forgeStand(300, 200, 0);
    const jobs: [string, number, string, BuildingRow | null, { x: number; y: number }][] = [
      ["repair", STATE.repairing, "fang-worker", row("wall", 300, 200, { hp: 60 }), { x: 301.4, y: 197.9 }], ["repair, girl", STATE.repairing, "fang-worker-girl", row("brazier", 300, 200, { hp: 60 }), { x: 301.4, y: 197.9 }],
      ["sabotage, gate", STATE.tearing, "fang-vampire", row("gate", 300, 200), { x: 300.6, y: 197.6 }], ["sabotage, brazier", STATE.tearing, "fang-vampire", row("brazier", 300, 200), { x: 301.4, y: 197.9 }],
      ["forge", STATE.forging, "fang-worker", forge, { x: s.x + 0.04, y: s.y - 0.03 }], ["chop", 5, "fang-worker", null, { x: 300, y: 200 }], ["mine", 5, "fang-worker", null, { x: 300, y: 200 }]];
    for (const [name, state, model, b, at] of jobs) {
      const u = { ...at, a: 200, state }, o = { ox: 0, oy: 0 }, r = newRest(), out = { x: 0, y: 0, a: 0 };
      const chop = name === "chop" ? { x: 300.7, y: 200.4 } : null; // its trunk; a miner has none and stays where the server has him
      let work = 0, posed = false, ran = 0;
      for (let i = 0; i < 120; i++) {
        if (b) work = state === STATE.forging ? (smithStand([b], u.x, u.y, out) ? WORK_CONTACT : 0) : workStand(u.x, u.y, model, b, state === STATE.tearing, out);
        posed = placeStep(o, r, u, work, out, chop, DT);
        if (posed && POSE.run) ran++;
      }
      const to = b ? out : chop ?? u;
      expect(Math.hypot(u.x + o.ox - to.x, u.y + o.oy - to.y), `${name}: off its stand`).toBeLessThan(0.01);
      expect(posed, name).toBe(!!b);
      if (!b) continue;
      expect(work, name).toBe(WORK_CONTACT); expect([POSE.run, POSE.a], name).toEqual([false, out.a]);
      expect(ran, name).toBeLessThan(state === STATE.forging ? 1 : 60); // the smith never takes a step
    }
  });
  it("the vampire's hands close on the shut leaves of a gate, from either side", () => {
    for (const stone of [false, true]) for (const f of [0, 1, 2, 3]) for (const s of [-1, 1]) {
      const b = row("gate", 300, 200, { stone, f }), g = drawn(b, true), out = { x: 0, y: 0, a: 0 };
      const [px, py] = f % 2 ? [300 + s * 2.4, 200.6] : [300.6, 200 + s * 2.4];
      expect(workStand(px, py, "fang-vampire", b, true, out)).toBe(WORK_CONTACT);
      expect(gap(g, b, out, WORK_REACH["fang-vampire"])).toBeLessThanOrEqual(0.2);
    }
  });
  it("a unit works on the building its heading points at, the damaged one of two", () => {
    const a = row("wall", 300, 230, { hp: 60 }), b = row("wall", 304, 230);
    expect(workBuilding([a, b], 302, 228.5, 143, false)).toBe(a);
    expect(workBuilding([a, b], 302, 228.5, 37, false)).toBe(b);
    const inner = row("torch", 299, 230); // two in line: the damaged one, not the nearer whole one
    expect(workBuilding([inner, row("torch", 297, 230, { hp: 60 })], 301, 230, 180, false)?.hp).toBe(60);
    expect(workBuilding([a, b], 320, 228.5, 180, false)).toBeNull();
    expect(workBuilding([a, row("gate", 308, 230)], 306, 228.5, 40, true)?.kind).toBe("gate");
  });
  it("the scene: the blow on the clip's own frames, tear-end only once it gave way, the night's slower hammer", () => {
    const s = src("./fangScene.ts");
    expect(s).toContain("if ((u.state === STATE.repairing || u.state === STATE.forging) && a.work) this.blows(a, u.uid);");
    expect(s).toContain('now - w.torn < 1500 && a.clips.has("tear-end") ? 0 : 1');
    expect(s).toContain('(clip === "repair" || clip === "build") && this.nightWork ? REPAIR_NIGHT : 1');
    expect(s).toContain("u.state === STATE.repairing && a.work ? mendClip(a.work.b) : clipFor(u.kind, u.state)");
  });
});
