// ST step 33, the pure half (docs/arcade "Numbers (ST)" item 6, art brief of-fire-and-fang-village.md).
// @ts-ignore: a Node builtin (vitest runs in Node)
import { existsSync, readFileSync } from "node:fs";
// @ts-ignore
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { noKeys } from "./fangHud";
import { uprightTip } from "./fangTopBar";
import { villageOf } from "./fangVillage";
import { BUTTON_CROP, BUTTON_FRAME, EDGE_PX, FOOT_PX, HEAD_PX, REASONS, ROWS, ROW_PX, TargetLines, Targets, VILLAGE_TIP, editLine, nextOf, panelShape, tipDue, waitLine } from "./fangTargets";

const known = (o: { r?: number[]; vc?: number[]; towers?: number } = {}) => ({ v: villageOf(o.r ?? [90, 90, 200, 20, 5, 12, 0, 0, 6]), vc: o.vc ?? [5, 3, 0, 0, 2, 5], towers: o.towers ?? 0 });
const K = Object.fromEntries(ROWS.map((r, k) => [r.key, k])) as Record<(typeof ROWS)[number]["key"], number>;
const set = (tg: number[], vc = [5, 3, 0, 0, 2, 5]) => { const t = new Targets(); t.take({ tg, vc }, true); return t; };

describe("the ten rows", () => {
  it("stand in the order they are filled in, with the picture the brief names", () => {
    expect(ROWS.map((r) => r.label)).toEqual(["Lights", "Bows", "Swords", "Axes", "Pikes", "Food", "Water", "Wood", "Stone", "Village size"]);
    expect(ROWS.map((r) => r.frame)).toEqual(["brazier", "arm-bow", "arm-sword", "arm-axe", "arm-pike", "food", "water", "fang-wood", "fang-stone", "portrait-worker"]);
  });
  it("the first press asks for what makes sense at once", () => {
    const o = known({ towers: 5 }), first = (k: number, x = o) => nextOf(k, 0, 1, x);
    expect(first(K.lights)).toBe(1);
    expect(first(K.bow)).toBe(5); expect(first(K.bow, known())).toBe(4); // every tower, else one more than there are
    expect(first(K.sword)).toBe(1); expect(first(K.pike)).toBe(3);
    const people = o.v!.people ?? 0, dawn = Math.max(20, Math.ceil((people * 2) / 20) * 20);
    expect(first(K.food)).toBe(dawn); expect(first(K.water)).toBe(dawn); expect(first(K.wood)).toBe(60); expect(first(K.stone)).toBe(20);
    expect(first(K.size)).toBe(o.v!.alive + o.v!.settlers + 1);
  });
  it("steps by the kind, stops at the cap, and under the lowest step it is off", () => {
    const o = known(), cap = o.v!.cap;
    expect(nextOf(K.bow, 4, 1, o)).toBe(5); expect(nextOf(K.bow, 1, -1, o)).toBe(0); expect(nextOf(K.bow, 0, -1, o)).toBe(0); expect(nextOf(K.bow, cap, 1, o)).toBe(cap);
    expect(nextOf(K.food, 380, 1, o)).toBe(400); expect(nextOf(K.food, 400, 1, o)).toBe(400); expect(nextOf(K.food, 20, -1, o)).toBe(0);
    expect(nextOf(K.stone, 190, 1, o)).toBe(200); expect(nextOf(K.stone, 200, 1, o)).toBe(200); expect(nextOf(K.stone, 20, -1, o)).toBe(10);
    expect(nextOf(K.size, cap, 1, o)).toBe(cap);
  });
  it("off: a dash and a live plus; set: there are and wanted, soldiers and lights from vc, the rest from r", () => {
    const o = known(), t = set([]), off = t.row(K.bow, o);
    expect(t.none).toBe(true); ROWS.forEach((_, k) => expect(t.row(k, o)).toMatchObject({ on: false, now: "", want: "–", minus: false, plus: true }));
    expect(off).toEqual({ on: false, now: "", want: "–", why: "3 now", calm: true, minus: false, plus: true });
    expect(ROWS.map((_, k) => t.row(k, o).why)).toEqual(["", "3 now", "0 now", "0 now", "2 now", ...[o.v!.stock.food, o.v!.stock.water, o.v!.stock.wood, o.v!.stock.stone, o.v!.alive + o.v!.settlers].map((n) => `${n} now`)]);
    const all = set(ROWS.flatMap((_, k) => [k, k === 0 ? 1 : 10, 0]));
    const says = (k: number) => { const r = all.row(k, o); return r.now + r.want; };
    expect(says(K.lights)).toBe("5 lit"); expect(says(K.bow)).toBe("3 of 10"); expect(says(K.pike)).toBe("2 of 10");
    expect(says(K.food)).toBe(`${o.v!.stock.food} of 10`); expect(says(K.stone)).toBe(`${o.v!.stock.stone} of 10`); expect(says(K.size)).toBe(`${o.v!.alive + o.v!.settlers} of 10`);
    expect(set([K.food, 400, 0]).row(K.food, o)).toMatchObject({ minus: true, plus: false }); // at the most
  });
  it("a short row says why in the plan's words; a met one nothing; the calm ones are not brass", () => {
    const file = "../docs/arcade/of-fire-and-fang.md", plan = existsSync(file) ? readFileSync(file, "utf8") : null; // Docker mounts this folder only
    const o = known({ vc: [0, 3, 0, 0, 2, 5] });
    for (let c = 1; c < 16; c++) {
      if (plan) expect(plan).toContain(`"${REASONS[c]}"`);
      const r = set([K.sword, 2, c]).row(K.sword, o);
      expect(r.why).toBe(REASONS[c]); expect(r.calm).toBe([1, 6, 11, 15].includes(c));
    }
    expect(set([K.pike, 2, 0]).row(K.pike, o).why).toBe(""); expect(set([K.pike, 2, 1]).row(K.pike, o).why).toBe(""); // there already: the code is a second late
    expect(set([K.lights, 1, 6]).row(K.lights, o).why).toBe("waits for dawn");
  });
});

describe("the presses", () => {
  const o = known();
  const run = () => { const sent: any[] = [], t = set([]); return { t, sent, send: (m: any) => sent.push(m) }; };
  it("one act a run, 0.4 s after the last press", () => {
    const { t, sent, send } = run();
    for (let i = 0; i < 5; i++) { t.press(K.sword, 1, o, i * 200); t.step(i * 200 + 199, send); }
    expect(sent).toEqual([]); expect(t.row(K.sword, o).want).toBe("5"); t.step(1199, send); expect(sent).toEqual([]);
    t.step(1200, send); t.step(1201, send); expect(sent).toEqual([{ t: "target", k: K.sword, n: 5 }]);
  });
  it("closing sends what waits; back where it was sends nothing", () => {
    const { t, sent, send } = run();
    t.press(K.wood, 1, o, 0); t.flush(); t.step(1, send); expect(sent).toEqual([{ t: "target", k: K.wood, n: 60 }]);
    t.press(K.bow, 1, o, 10); t.press(K.bow, -1, o, 20); while (t.wanted(K.bow)) t.press(K.bow, -1, o, 30);
    t.flush(); t.step(2000, send); expect(sent).toHaveLength(1); expect(t.busy).toBe(false);
  });
  it("many rows at once leave 300 ms apart: the server takes four orders a second", () => {
    const { t, sent, send } = run(), at: number[] = [];
    ROWS.forEach((_, k) => t.press(k, 1, o, 0)); t.flush();
    for (let now = 1; now < 4000; now += 16) { const n = sent.length; t.step(now, send); if (sent.length > n) at.push(now); }
    expect(sent.map((m) => m.k).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); // each once, with its number
    at.slice(1).forEach((x, i) => expect(x - at[i]).toBeGreaterThanOrEqual(300));
  });
  it("another's number shows at once, but not over an own press that waits; unanswered it gives way", () => {
    const { t, send } = run();
    t.take({ tg: [K.axe, 7, 2] }, true); expect(t.wanted(K.axe)).toBe(7);
    t.press(K.axe, 1, o, 0); t.take({ tg: [K.axe, 3, 2] }, true); expect(t.wanted(K.axe)).toBe(8);
    t.step(400, send); t.take({ tg: [K.axe, 8, 2] }, true); expect(t.busy).toBe(false); t.take({ tg: [K.axe, 2, 2] }, true); expect(t.wanted(K.axe)).toBe(2);
    t.press(K.axe, 1, o, 1000); t.step(1400, send); t.step(2899, send); expect(t.wanted(K.axe)).toBe(3); t.step(2900, send); expect(t.wanted(K.axe)).toBe(2);
  });
  it("back to the old number right after a send goes out too: the server's last word is older than what was sent", () => {
    const { t, sent, send } = run(), tg = (n: number) => t.take({ tg: [K.bow, n, 2] }, true); tg(4);
    t.press(K.bow, 1, o, 0); t.step(400, send); t.press(K.bow, -1, o, 500); t.step(899, send); expect(sent).toHaveLength(1);
    t.step(900, send); expect(sent.map((m) => m.n)).toEqual([5, 4]); tg(5); expect(t.wanted(K.bow)).toBe(4); tg(4); expect(t.wanted(K.bow)).toBe(4); expect(t.busy).toBe(false);
    t.press(K.bow, 1, o, 2000); t.step(2400, send); t.press(K.bow, 1, o, 2450); t.press(K.bow, -1, o, 2500); t.step(2900, send); expect(sent.map((m) => m.n)).toEqual([5, 4, 5]); // there and back to what was sent
    t.step(3900, send); t.press(K.bow, 1, o, 4000); t.press(K.bow, -1, o, 4100); t.step(4500, send); expect(sent).toHaveLength(3); expect(t.wanted(K.bow)).toBe(4); // never answered: the server's word counts again
  });
  it("Lights is a switch", () => {
    const { t } = run(); t.press(K.lights, 1, o, 0); expect(t.wanted(K.lights)).toBe(1); t.press(K.lights, 1, o, 1); expect(t.wanted(K.lights)).toBe(0);
  });
  it("a vampire or a watcher keeps nothing, whatever the view holds; a view without tg changes nothing", () => {
    const t = new Targets(); t.take({ tg: [1, 4, 2], vc: [1, 1, 1, 1, 1, 1] }, false); expect(t.tg).toBeNull(); expect(t.vc).toBeNull();
    t.take({ vc: [1, 1, 1, 1, 1, 1] }, true); expect(t.tg).toBeNull(); t.take({ tg: [1, 4, 2] }, true); t.take({}, true); expect(t.wanted(1)).toBe(4); t.take({ tg: [] }, true); expect(t.none).toBe(true);
  });
});

describe("the lines", () => {
  it("say who changed what, and why one waits", () => {
    expect(editLine({ n: "Ana", i: K.bow, a: 4, b: 6 })).toBe("Ana set bows 4 → 6"); expect(editLine({ n: "Ana", i: K.bow, a: 0, b: 3 })).toBe("Ana set bows to 3");
    expect(editLine({ n: "Ana", i: K.bow, a: 3, b: 0 })).toBe("Ana stopped bows"); expect(editLine({ n: "Ana", i: K.lights, a: 0, b: 1 })).toBe("Ana set lights to on"); expect(editLine({ n: "Ana", i: 12, a: 0, b: 1 })).toBeNull();
    expect(waitLine({ i: 1, a: 1, b: 2, c: 99 })).toBeNull();
  });
  it("say what to do about it, each reason its own, upright without a key's letter", () => {
    const says = (c: number, on: number[] = [], i: number = K.bow) => waitLine({ i, a: 3, b: 4, c }, (k) => on.includes(k));
    const all: [string | null, string][] = [
      [says(2), "Bows 3 of 4: no free villager. Pick one you gave a job, then Free (Z)."], [says(2, [K.bow]), "Bows 3 of 4: no free villager. Pick one you gave a job, then Free (Z)."], [says(2, [K.bow, K.wood]), "Bows 3 of 4: no free villager. Set another target lower."],
      [says(3), "Bows 3 of 4: no wood to spare. Set Wood to get more."], [says(3, [K.wood]), "Bows 3 of 4: no wood to spare. Set Wood higher."],
      [says(4), "Bows 3 of 4: no stone to spare. Set Stone to get more."], [says(4, [K.stone]), "Bows 3 of 4: no stone to spare. Set Stone higher."],
      [says(5), "Bows 3 of 4: food and water come first. Send more for food or water."], [says(5, [], K.food), "Food 3 of 4: water comes first. Send more for water."], [says(5, [], K.water), "Water 3 of 4: food comes first. Send more for food."],
      [says(7), "Bows 3 of 4: too few gatherers left. Set Village size higher."], [says(9), "Bows 3 of 4: no storehouse. Build one (B)."],
      [says(12, [], K.size), "Village size 3 of 4: too little water comes in. Send more for water."], [says(13, [], K.size), "Village size 3 of 4: too little food comes in. Send more for food."],
      [says(14, [], K.size), "Village size 3 of 4: the land feeds no more"],
      [says(16, [], K.size), "Village size 3 of 4: saving food for a settler"], [says(17, [], K.size), "Village size 3 of 4: saving water for a settler"], [says(18, [], K.size), "Village size 3 of 4: keeping food for dawn"],
      [says(10, [], K.food), "Food 3 of 4: nothing left to gather. The berries grow back at dawn."], [says(10, [], K.stone), "Stone 3 of 4: nothing left to gather"],
    ];
    for (const [got, want] of all) { expect(got).toBe(want); expect(noKeys(got!)).not.toMatch(/\b[A-Z]\b|\(/); }
    expect(noKeys(says(2)!)).toBe("Bows 3 of 4: no free villager. Pick one you gave a job, then Free."); expect(noKeys(uprightTip(VILLAGE_TIP))).toBe("Build, then Village: set a number, the village keeps it.");
  });
  it("the row's words by kind, whoever could be spared; every one fits a row at 360 px", () => {
    const why = (k: number, c: number, free: number) => { const vc = [free, 0, 0, 0, 0, 0]; return set([k, 400, c], vc).row(k, known({ vc })).why; };
    expect([why(K.bow, 2, 0), why(K.bow, 2, 5)]).toEqual(["no free villager", "no free villager"]);
    expect([K.food, K.water, K.wood, K.size].map((k) => why(k, 5, 0))).toEqual(["water comes first", "food comes first", "food and water come first", "food and water come first"]);
    for (const t of REASONS) expect(t.length, t).toBeLessThanOrEqual(28); // 184 px of 12 px letters (measured in the shots)
    for (const c of [16, 17, 18]) expect(set([K.size, 400, c]).row(K.size, known({})).calm).toBe(true);
  });
  it("a server without the words for a full store says none of them; a code nobody knows yet leaves the row wordless, and it plays on", () => {
    const o = known({}), row = set([K.size, 400, 19]).row(K.size, o);
    expect(row).toMatchObject({ on: true, why: "", minus: true }); expect(waitLine({ i: K.size, a: 3, b: 4, c: 19 })).toBeNull(); expect(REASONS).toHaveLength(19);
  });
  it("come one after the other, the last of a player and kind only, and wait for other news", () => {
    const l = new TargetLines(); l.add("a", "1", 1800); l.add("b", "2", 1800); l.add("a", "3", 1800); l.add("x", null, 1800);
    expect(l.next(0, true)).toBeNull(); expect(l.next(0, false)).toBe("2"); expect(l.next(1799, false)).toBeNull(); expect(l.next(1800, false)).toBe("3"); expect(l.waiting).toBe(false);
  });
  it("no text words a job as somebody's own (owner)", () => {
    for (const t of [...REASONS, ...ROWS.map((r) => r.label), VILLAGE_TIP]) expect(t).not.toMatch(/smith|archer|soldier|guard|carrier|woodcutter|hunter|worker/i);
  });
});

it("the tip: the second time by hand from day 2, at the latest a minute into day 3", () => {
  const h = { acts: 0, day: 1, phase: "day", sinceDawn: 0, f: 1 };
  expect(tipDue({ ...h, acts: 5 })).toBe(false); expect(tipDue({ ...h, day: 2, acts: 1 })).toBe(false); expect(tipDue({ ...h, day: 2, acts: 2 })).toBe(true);
  expect(tipDue({ ...h, day: 3, sinceDawn: 59 })).toBe(false); expect(tipDue({ ...h, day: 3, sinceDawn: 60 })).toBe(true); expect(tipDue({ ...h, day: 3, sinceDawn: 60, f: 2 })).toBe(false); expect(tipDue({ ...h, day: 3, phase: "night", sinceDawn: 400 })).toBe(false); expect(tipDue({ ...h, day: 4 })).toBe(true);
});

describe("the shape", () => {
  it.each([[1280, 560, 194, 2, 640, null], [390, 580, 194, 1, 370, null], [360, 540, 194, 1, 348, null], [360, 500, 194, 1, 348, 374]])("%i x %i over %i: %i columns, %i wide", (w, h, b, cols, width, list) => {
    const s = panelShape(w, h, b); expect(s).toMatchObject({ cols, width, low: false, bottom: b + 8, list });
    expect(s.bottom - b + (s.list ?? (10 / cols) * ROW_PX) + HEAD_PX + (cols === 1 ? 2 : 0) + FOOT_PX + EDGE_PX).toBeLessThanOrEqual(h); // under the top bar
  });
  it.each([[844, 390 - 40 - 194], [740, 360 - 40 - 194]])("%i wide and low: on the window's edge, beside the message column, under the top bar", (w, h) => {
    const s = panelShape(w, h, 194); expect(s).toMatchObject({ cols: 2, low: true });
    expect(6 + s.width).toBeLessThanOrEqual(10 + Math.min(260, w - 590) + 10 + 450 + 10);
    expect(s.bottom + (s.list ?? 5 * ROW_PX) + ROW_PX + 4).toBeLessThanOrEqual(h + 194);
  });
  it("where the list scrolls it is cut in the middle of a row", () => { const s = panelShape(390, 470, 194); expect((s.list! / ROW_PX) % 1).toBe(0.5); });
});

it("each picture is whole: its crop is what the atlas frame holds", () => {
  const dir = "public/sprites/of-fire-and-fang-build/", atlas = JSON.parse(readFileSync(dir + "shop.json", "utf8")), b = readFileSync(dir + atlas.image), v = new DataView(b.buffer, b.byteOffset, b.length);
  const w = v.getUint32(16), h = v.getUint32(20), dat: any[] = [];
  expect([b[24], b[25], b[28]]).toEqual([8, 6, 0]); // 8 bit RGBA
  for (let p = 8; p < b.length;) { const n = v.getUint32(p); if (String.fromCharCode(...b.subarray(p + 4, p + 8)) === "IDAT") dat.push(b.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const len = dat.reduce((s, d) => s + d.length, 0), z = new Uint8Array(len); let at = 0; for (const d of dat) { z.set(d, at); at += d.length; }
  const raw = inflateSync(z), S = w * 4, px = new Uint8Array(S * h);
  for (let y = 0; y < h; y++) for (let i = 0, f = raw[y * (S + 1)]; i < S; i++) {
    const a = i > 3 ? px[y * S + i - 4] : 0, u = y ? px[(y - 1) * S + i] : 0, c = y && i > 3 ? px[(y - 1) * S + i - 4] : 0, q = a + u - c, [pa, pb, pc] = [Math.abs(q - a), Math.abs(q - u), Math.abs(q - c)];
    px[y * S + i] = raw[y * (S + 1) + 1 + i] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0);
  }
  for (const [frame, crop] of [...ROWS.map((r) => [r.frame, r.crop] as const), [BUTTON_FRAME, BUTTON_CROP] as const]) {
    const f = atlas.frames[frame]; expect(f, frame).toBeTruthy();
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (px[(f.y + y) * S + (f.x + x) * 4 + 3] > 24) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    expect([x0, y0, x1 - x0 + 1, y1 - y0 + 1], frame).toEqual([...crop]);
  }
});
