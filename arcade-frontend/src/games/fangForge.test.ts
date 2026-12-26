// Of Fire and Fang, the forge's numbers on both sides (VS-R14, R15): fangForge.fixture.json is written by arcade-backend
// test_fang_forge from the server's own tables.
import { describe, expect, it } from "vitest";
import { FANG_BOXES, SERVER_KINDS, SHADOW_MODE } from "../art/fangBuildings";
import { KIT_KIND } from "./fangBuildings";
import { STATE } from "./fangLogic";
import { BOX, FOOT, KINDS, forgeStand } from "./fangVillage";
import server from "./fangForge.fixture.json";

describe("the forge as the server has it", () => {
  it("is the last building kind, with the server's cells and shade box, and casts by the box", () => {
    expect([...KINDS]).toEqual(server.kinds);
    expect(SERVER_KINDS).toEqual(KINDS.map((k) => KIT_KIND[k]));
    expect(FOOT.forge).toEqual(server.foot);
    expect(BOX.forge).toEqual(server.box);
    const [w, d, h] = server.box;
    expect(FANG_BOXES.forge).toEqual({ w, d, h });
    expect(SHADOW_MODE.forge).toBe("proxy");
  });
  it("puts the smith on the server's spot at every facing, in the cell in front of the footprint", () => {
    server.stand.forEach(([dx, dy, a], f) => {
      const s = forgeStand(100, 60, f);
      expect(s.x).toBeCloseTo(100 + dx, 9); expect(s.y).toBeCloseTo(60 + dy, 9); expect(s.a).toBe(a);
      expect(Math.max(Math.abs(dx), Math.abs(dy))).toBeGreaterThan(server.foot[0]); // outside the 4 x 4 m
    });
    expect(server.stand).toHaveLength(4);
  });
  it("knows the smith's state", () => expect(STATE.forging).toBe(server.state));
});
