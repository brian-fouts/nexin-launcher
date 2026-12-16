// Shroom World's inventory and timers (plan docs/feedback-2026-12-13.md step 5; tech SW10, art A9). The tiles, timers,
// warning, first-eat tip and death message live in the HUD containers only (owner 2026-12-13: play area stays clear).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import {
  BAD_TRIP_LINE, BAD_TRIP_WHY, BRANCH_NEAR, EAT_TEXT, INV_SLOTS, SHROOM_SVG, ShroomSlots, ShroomTeach, TEACH_ORDER, WARN_TEXT, deathText, eatSlot, nearBranch,
  shroomTiles, slotLook, timersText, tripStrength,
} from "./shroomInventory";
import { pickupText, readyText, reviveTip } from "./escapeRace";

const src = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8") as string;

describe("shroom inventory logic", () => {
  it("keys 1-6 eat slots 0-5; WASD and others eat nothing", () => {
    expect(["1", "2", "3", "4", "5", "6"].map(eatSlot)).toEqual([0, 1, 2, 3, 4, 5]);
    for (const k of ["w", "a", "s", "d", "0", "7", " ", "c"]) expect(eatSlot(k)).toBeNull();
  });

  it("trip strength follows the active count (0, 2, 4), capped below the bad trip", () => {
    expect([0, 1, 2, 3, 9, -1].map(tripStrength)).toEqual([0, 2, 4, 4, 4, 0]);
  });

  it("the death line names the bad trip", () => {
    expect(deathText("Ann", BAD_TRIP_WHY)).toBe("Bad trip (3 shrooms): Ann");
    expect(deathText("Ann", "a mutant")).toBe("Ann was caught by a mutant");
    expect(deathText("Ann", "fell off the road")).toBe("Ann fell off the road");
  });

  it("the bad-trip line fits the top bar's message line in full at the standard 1280 px window (the HUD never resizes)", () => {
    // .hud-msg: clamp(200px, 100vw - 1080px, 380px) wide, 10 px padding each side, Georgia 13 px. 6.6 px a character
    // is generous for 13 px Georgia (lowercase averages about 6.3 px)
    const css = readFileSync(new URL("./hud.css", import.meta.url), "utf8") as string;
    expect(css).toMatch(/\.hud-msg \{ --hud-msg-w: clamp\(200px, calc\(100vw - 1080px\), 380px\)/);
    expect(css).toMatch(/font-family: var\(--hud-serif\); font-size: 13px;/);
    const room = (win: number) => Math.min(380, Math.max(200, win - 1080)) - 2 * 10, charW = 6.6;
    for (const name of ["alice", "Bench", "Ann"]) { // the verifier's names; a longer name is what gets cut, never the cause
      const line = deathText(name, BAD_TRIP_WHY);
      expect(line.length * charW, line).toBeLessThanOrEqual(room(1280));
      expect(line.length * charW, line).toBeLessThanOrEqual(room(1920));
    }
    expect(BAD_TRIP_LINE.trim().length * charW).toBeLessThanOrEqual(room(1280) / 1.2); // the cause shows even beside a long name
    expect(deathText("averyveryverylongname", BAD_TRIP_WHY).startsWith("Bad trip (3 shrooms)")).toBe(true);
  });

  it("timers: whole seconds, soonest first; empty with nothing active", () => {
    expect(timersText([41, 12.4])).toBe("Tripping: 12s · 41s");
    expect(timersText([])).toBe("");
    expect(timersText(undefined)).toBe("");
  });

  it("slot looks: empty past the inventory, held, warning at two active", () => {
    expect([0, 1, 2, 3, 4, 5].map((k) => slotLook(k, 2, 0))).toEqual(["held", "held", "empty", "empty", "empty", "empty"]);
    expect(slotLook(0, 2, 1)).toBe("held");
    expect(slotLook(0, 2, 2)).toBe("warn");
    expect(slotLook(3, 2, 2)).toBe("empty");
  });

  it("six tiles on keys 1-6, the game's own shroom drawn as SVG (no emoji)", () => {
    const sent: number[] = [];
    const tiles = shroomTiles((k) => sent.push(k));
    expect(tiles).toHaveLength(INV_SLOTS);
    expect(tiles.map((t) => t.hot)).toEqual(["1", "2", "3", "4", "5", "6"]);
    tiles[3].onClick();
    expect(sent).toEqual([3]);
    expect(SHROOM_SVG).toMatch(/^<svg/);
    expect(SHROOM_SVG).toMatch(/shroom-cap/);
    expect(SHROOM_SVG).toMatch(/shroom-spot/);
    for (const t of tiles) expect(t.icon + t.label).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe("L1 teaching: one tip at a time, in order", () => {
  const m = (o: Partial<Parameters<ShroomTeach["next"]>[0]> = {}) => ({ inv: 0, eaten: false, active: 0, ...o });

  it("branch, then eat, then the warning, then the checkpoint", () => {
    expect(TEACH_ORDER).toEqual(["branch", "eat", "warn", "checkpoint"]);
    const t = new ShroomTeach();
    expect(t.next(m())).toBeNull();
    expect(t.next(m({ branch: true }))?.text).toBe("a side path: a shroom");
    t.shown("branch");
    expect(t.next(m({ branch: true }))).toBeNull(); // done: never again
    expect(t.next(m({ inv: 1 }))?.text).toBe(EAT_TEXT);
    expect(EAT_TEXT).toBe("press 1 to eat");
    t.shown("eat");
    expect(t.next(m({ inv: 1, eaten: true, active: 2 }))?.text).toBe(WARN_TEXT);
    t.shown("warn");
    expect(t.next(m({ checkpoint: "Checkpoint 1/3: no way back" }))?.text).toBe("Checkpoint 1/3: no way back");
    t.shown("checkpoint");
    expect(t.done).toBe(true);
  });

  it("a later tip whose moment comes first skips the earlier ones (the order never goes back)", () => {
    const t = new ShroomTeach();
    expect(t.next(m({ inv: 1 }))?.id).toBe("eat"); // no side path wired yet (step 6): eating comes first
    t.shown("eat");
    expect(t.next(m({ branch: true }))).toBeNull();
  });

  it("the side-path tip's moment: within BRANCH_NEAR tiles of a branch junction (step 6)", () => {
    const T = 32, br: [number, number][] = [[20, 10]];
    const at = (c: number, r: number) => nearBranch(br, (c + 0.5) * T, (r + 0.5) * T, T);
    expect(BRANCH_NEAR).toBe(4);
    expect(at(20, 10)).toBe(true);
    expect(at(24, 6)).toBe(true);
    expect(at(25, 10)).toBe(false);
    expect(nearBranch(undefined, 0, 0, T)).toBe(false);
    expect(nearBranch([], 0, 0, T)).toBe(false);
  });

  it("the eat tip waits for a shroom in the bag and stops once you have eaten", () => {
    const t = new ShroomTeach();
    expect(t.next(m({ inv: 0 }))).toBeNull();
    expect(t.next(m({ inv: 2, eaten: true }))).toBeNull();
  });
});

describe("the tiles and timers in the real HUD (SW10)", () => {
  let dom: MiniDom, hud: any, clock: number;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };

  beforeEach(async () => {
    dom = miniDom();
    clock = 1000;
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => clock });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any,
      { game: "sugar-rush", camera: "follow", onStop: () => {} });
    hud.setTiles(shroomTiles(() => {}));
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("six fixed tiles inside .hud-bottom; looks are class swaps written only when a count changes", () => {
    const tiles = dom.hud.all("cmdtile");
    expect(tiles).toHaveLength(INV_SLOTS + 1); // + Stop
    for (const t of tiles) expect(within(t, "hud-bottom")).toBe(true);
    const box = { top: dom.canvas.style.top, height: dom.canvas.style.height, bar: hud.bar.el.style.height };
    const slots = new ShroomSlots(hud.bar);
    slots.update(2, 0);
    const first = slots.writes;
    expect(first).toBe(INV_SLOTS);
    for (let i = 0; i < 100; i++) slots.update(2, 0); // 100 steady frames: nothing written
    expect(slots.writes).toBe(first);
    expect(tiles.slice(0, 6).map((t) => t.classList.contains("shroom-empty"))).toEqual([false, false, true, true, true, true]);
    slots.update(2, 2); // two active: the held tiles turn to the warning look
    expect(slots.writes).toBe(first + 2);
    expect(tiles.slice(0, 2).every((t) => t.classList.contains("shroom-warn"))).toBe(true);
    expect(tiles[2].classList.contains("shroom-warn")).toBe(false);
    hud.fit();
    expect({ top: dom.canvas.style.top, height: dom.canvas.style.height, bar: hud.bar.el.style.height }).toEqual(box); // never resizes
  });

  it("timers: in the status box (.hud-bottom), at most 2 writes a second per timer over 10 s at 30 Hz", () => {
    const status0 = hud.writes.status;
    for (let k = 0; k <= 300; k++) { // the server rounds to whole seconds: 30 views a second
      const t = k / 30, act = [Math.round(45 - t), Math.round(20 - t)];
      hud.select({ title: "Ann", banner: timersText(act) || undefined, rows: [["Falls", "0"], ["Saves", "0"]] });
      clock += 33;
      hud.fit();
    }
    expect(hud.writes.status - status0).toBeLessThanOrEqual(2 * 10 * 2);
    const st = dom.hud.all("cmdbar-status")[0];
    expect(within(st, "hud-bottom")).toBe(true);
    expect(st.innerHTML).toContain("Tripping: 10s · 35s");
  });

  it("the warning and the first-eat tip in the hint row, the death line in the top bar's message line", () => {
    hud.hint(WARN_TEXT);
    const hint = dom.hud.all("hud-hint")[0];
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(hint.textContent).toBe("a 3rd shroom is a bad trip");
    hud.showTip(EAT_TEXT, "shroom-eat");
    expect(hint.textContent).toBe("press 1 to eat");
    hud.message(deathText("Ann", BAD_TRIP_WHY), "warn");
    const msg = dom.hud.all("hud-msg")[0];
    expect(within(msg, "hud-top")).toBe(true);
    const texts = (e: MiniEl): string[] => [e.textContent, e.innerHTML, ...e.children.flatMap(texts)];
    const line = dom.hud.all("hud-msg-line").find((l) => l.classList.contains("on"))!;
    expect(within(line, "hud-top")).toBe(true);
    expect(texts(line).join(" ")).toContain("Bad trip (3 shrooms): Ann");
    // nothing else on the stage: the HUD has exactly its two bars, no overlay over the canvas
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]);
    expect(dom.stage.children.filter((c) => c !== dom.canvas && c !== dom.hud)).toEqual([]);
  });

  it("your respawn countdown (Ready… / GO!) sits in the hint row (.hud-bottom), not over the canvas", () => {
    const hint = dom.hud.all("hud-hint")[0];
    for (const [rd, want] of [[0.9, "Ready…"], [0.3, "GO!"]] as const) {
      hud.hint(readyText(rd));
      expect(within(hint, "hud-bottom")).toBe(true);
      expect(hint.textContent).toBe(want);
    }
    expect(dom.stage.children.filter((c) => c !== dom.canvas && c !== dom.hud)).toEqual([]);
  });

  it("the revive tip sits in the hint row (.hud-bottom), not over the canvas", () => {
    hud.hint(reviveTip({ mode: "co-op", rules: { touch: true } }, { id: "p1", tm: 0, al: true },
      [{ id: "p1", n: "Me", tm: 0, al: true }, { id: "p2", n: "Ann", tm: 0, al: false }]));
    const hint = dom.hud.all("hud-hint")[0];
    expect(within(hint, "hud-bottom")).toBe(true);
    expect(hint.textContent).toBe("Touch Ann to revive");
    expect(dom.stage.children.filter((c) => c !== dom.canvas && c !== dom.hud)).toEqual([]);
  });

  it("Ice/Polar pickups (skates, boots): the text lands in the top bar's message line as good news, nothing over the canvas", () => {
    const texts = (e: MiniEl): string[] => [e.textContent, e.innerHTML, ...e.children.flatMap(texts)];
    for (const [k, want] of [["skates", "Skates on (yours for good)"], ["boots", "Boots on"]] as const) {
      hud.message(pickupText(k, "Ann", true), "good", "pickup");
      const line = dom.hud.all("hud-msg-line").find((l) => l.classList.contains("on"))!;
      expect(within(line, "hud-top")).toBe(true);
      expect(texts(line).join(" ")).toContain(want);
      expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]);
      expect(dom.stage.children.filter((c) => c !== dom.canvas && c !== dom.hud)).toEqual([]);
    }
  });
});

describe("grep: the old trip meter is gone", () => {
  it("no trip bar under the heroes, no 'Trip x/5' tip, no TRIP_DEATH, no emoji death toast", () => {
    const escape = src("escape.ts");
    expect(escape).not.toMatch(/p\.su \/ 5|fillRect\(p\.x - 12, p\.y \+ 13/);
    expect(escape).not.toMatch(/Trip \$\{/);
    expect(escape).not.toMatch(/TRIP_DEATH|BAD TRIP 🍄/);
    expect(escape).not.toMatch(/text: "\+10"/); // the +10 shows in the score, not floating over the world
    expect(escape).toMatch(/hud\.log\(deathText\(e\.who, e\.why\), e\.who === myName\(g\) \? "warn" : "normal"\)/); // the log: yours rust
  });

  it("no text on the canvas in any escape game (Shroom, Ice, Polar share escape.ts): pickups go to the HUD", () => {
    const escape = src("escape.ts");
    expect(escape).not.toMatch(/kind: "text"/); // no floating canvas text fx at all
    expect(escape).not.toMatch(/SKATES ON|BOOTS ON/);
    expect(escape).not.toMatch(/touch to revive|reach a checkpoint\)|starting over\)/); // the downed marker: name only
    expect(escape).toMatch(/label\(g2, p\.n, p\.b\[0\], p\.b\[1\] - 18/);
    expect(escape).toMatch(/reviveTip\(g, me, g\.pl\)/);
    expect(escape).not.toMatch(/"ready…"|"GO!"/); // the respawn countdown left the canvas
    expect(escape).toMatch(/if \(me\?\.al && me\.rd > 0\) tip = readyText\(me\.rd\)/);
    expect(escape).toMatch(/hud\.log\(pickupText\(e\.k, e\.who, .*\), "good"\)/); // the bottom panel's log
  });
});
