// Step 3a (docs/arcade/chonk-sticks.md "Player feedback a3cf3d67, c99b14c3, 07d91207, 2da98ab9"; feedback c99b14c3
// "hooks veering off course"; CTO HC11/HC12): every reflector the server lists (chonk.py Game.reflectors(), the only
// source of reflections) is drawn where the server has it. The server's side writes chonkReflectors.fixture.json
// (arcade-backend test_chonk_reflectors.py checks it is current), so a reflector change without the client fails here.
import { describe, expect, it, vi } from "vitest";
import fixture from "./chonkReflectors.fixture.json";
import { CHONK_RULES_V, KEPT, keepBlocks, rulesNotice } from "./chonkStateLogic";
import { FOUNTAIN_R, contactPoint, fountainScale } from "./chonkFountainLogic";

vi.mock("../audio", () => ({ play: () => {} }));

/** How the client draws each kind of reflector. A kind missing here has no drawing: the server must not use it live. */
const DRAWN: Record<string, string> = {
  edges: "the map's bounds (w, h): the view never shows past them (chonkCamera)",
  fountain: "drawFountain at the static block's [x, y, r]",
};

/** A context that records the transform and the arcs drawn (radius in world units after scale()). */
function recorder() {
  let k = 1;
  const stack: number[] = [], arcs: number[] = [];
  const g: any = new Proxy({}, {
    get(t: any, p: string) {
      if (p in t) return t[p];
      if (p === "save") return () => stack.push(k);
      if (p === "restore") return () => { k = stack.pop() ?? 1; };
      if (p === "scale") return (sx: number) => { k *= sx; };
      if (p === "arc") return (_x: number, _y: number, r: number) => { arcs.push(r * k); };
      if (p.startsWith("create")) return () => ({ addColorStop() {} });
      if (p === "measureText") return () => ({ width: 1 });
      return () => {};
    },
    set(t: any, p: string, v: unknown) { t[p] = v; return true; },
  });
  return { g, arcs };
}

describe("step 3a: each server reflector has a drawn counterpart (HC11)", () => {
  it("every kind that can stand in a live match is drawn; Walls only while no live path places one", () => {
    const undrawn = fixture.kinds.filter((k) => !DRAWN[k]);
    // Walls come only from items: none live (bots don't use items, the client has no item shop). The day
    // fixture.walls_live turns true the client must draw them first: this fails until DRAWN has "wall".
    expect(undrawn).toEqual(fixture.walls_live ? [] : ["wall"]);
    for (const r of fixture.reflectors) expect(DRAWN[r[0] as string]).toBeTruthy();
  });

  it("the fountain is drawn at the server's r: the drawn waterline is the circle hooks reflect off", async () => {
    vi.stubGlobal("performance", { now: () => 0 });
    vi.stubGlobal("Image", class { complete = false; naturalWidth = 0; src = ""; });
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => recorder().g }) });
    const { drawFountain } = await import("./chonkFountain");
    const [x, y, r] = fixture.fountain as number[];
    const { g, arcs } = recorder();
    drawFountain(g, x, y, 0, r);
    expect(arcs.some((a) => Math.abs(a - r) < 1e-9)).toBe(true); // the waterline arc (FOUNTAIN_R in the art) is r
    expect(arcs.some((a) => Math.abs(a - FOUNTAIN_R) < 1e-9)).toBe(r === FOUNTAIN_R);
    expect(fountainScale(r) * FOUNTAIN_R).toBeCloseTo(r);
    vi.unstubAllGlobals();
  });

  it("a bounce's sparks start on the drawn stone (the server's r), not the art's design size", () => {
    const [x, y, r] = fixture.fountain as number[];
    const [cx, cy] = contactPoint(x + 100, y, x, y, r);
    expect(Math.hypot(cx - x, cy - y)).toBeCloseTo(r);
  });

  it("the map bounds the client draws are the server's edges", () => {
    const edges = fixture.reflectors.find((r) => r[0] === "edges")!;
    expect(edges.slice(1)).toEqual([0, 0, fixture.w, fixture.h]);
  });
});

describe("step 3a: rules_v (HC12)", () => {
  it("this client's rules are the server's (bump both, ship both in one deploy.sh call)", () => {
    expect(CHONK_RULES_V).toBe(fixture.rules_v);
  });
  it("an older client gets the reload notice; the same rules get none", () => {
    expect(rulesNotice(CHONK_RULES_V)).toBeNull();
    expect(rulesNotice(undefined)).toBeNull();
    expect(rulesNotice(CHONK_RULES_V + 1)).toMatch(/updated: reload/);
  });
  it("rules_v is kept between static blocks like the map", () => {
    expect(KEPT).toContain("rules_v");
    const first = keepBlocks({ rules_v: 1, chonks: [] }, null);
    expect(keepBlocks({ chonks: [] }, first).rules_v).toBe(1);
  });
});
