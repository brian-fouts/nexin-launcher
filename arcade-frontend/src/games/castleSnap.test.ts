import { describe, expect, it } from "vitest";
import { BuildingList, decodeUnits } from "./castleSnap";
import type { BuildingRow } from "./castleLayer";

const KINDS = ["footman", "raider", "knight", "archer", "bowman", "wizard", "catapult", "drake", "wyrm", "troll"];

/** castle.py `view` for one building state: the full list, or only bv + bh when the socket has the version. */
function serverView(list: { id: number; kind: string; tm: number; hp: number; mine: boolean }[], bv: number, since: number | null) {
  const g: any = { bv };
  if (since !== bv) g.b = list.map((b, i): BuildingRow => [b.id, b.kind, b.tm, b.tm, 100 + 75 * i, 75, b.hp, b.mine]);
  const bh = list.filter((b) => b.hp < 1).map((b) => [b.id, b.hp]);
  if (bh.length) g.bh = bh;
  return g;
}
const full = (list: Parameters<typeof serverView>[0]) => serverView(list, 0, null).b as BuildingRow[];

describe("snapshot buildings (U5)", () => {
  it("rebuilds the same list the server would send in full, through damage, builds and repairs", () => {
    let list = [{ id: 1, kind: "barracks", tm: 0, hp: 1, mine: true }, { id: 2, kind: "tower", tm: 1, hp: 1, mine: false }];
    const m = new BuildingList();
    let bv = 1, held: number | null = null;
    const step = () => { const g = serverView(list, bv, held); held = g.bv; return m.merge(g); };
    expect(step()).toEqual(full(list));
    list[1].hp = 0.4; // damage: no list change, only bh
    expect(step()).toEqual(full(list));
    list[1].hp = 0.2;
    expect(step()).toEqual(full(list));
    list = [...list, { id: 3, kind: "bank", tm: 0, hp: 1, mine: true }]; bv++; // a build
    expect(step()).toEqual(full(list));
    list = list.filter((b) => b.id !== 1); bv++; // a sale
    expect(step()).toEqual(full(list));
    list[0].hp = 1; // whole again: drops out of bh
    expect(step()).toEqual(full(list));
  });

  it("same snapshot state: the same array (per-list work runs only on a change)", () => {
    const list = [{ id: 1, kind: "barracks", tm: 0, hp: 0.5, mine: true }];
    const m = new BuildingList();
    const a = m.merge(serverView(list, 1, null));
    expect(m.merge(serverView(list, 1, 1))).toBe(a);
    list[0].hp = 0.25;
    const b = m.merge(serverView(list, 1, 1));
    expect(b).not.toBe(a);
    expect(b[0][6]).toBe(0.25);
    expect(a[0][6]).toBe(0.5); // rows are never changed in place
  });

  it("a reconnect or late join (a new client) gets the full list and needs nothing before it", () => {
    const list = [{ id: 5, kind: "roost", tm: 1, hp: 0.7, mine: false }, { id: 6, kind: "bank", tm: 0, hp: 1, mine: true }];
    const fresh = new BuildingList();
    expect(fresh.merge(serverView(list, 9, null))).toEqual(full(list)); // server: a new socket holds no version
  });
});

describe("snapshot units (U5)", () => {
  it("decodes castle.py wire_units: ids by difference, kind/level/team/fight/slowed in one code", () => {
    // (id 250010 footman W fighting 100% slowed) (id 250013 wyrm E lvl 3 45%) (id 250020 troll W lvl 10 0% slowed)
    const code = (k: number, lvl: number, tm: number, f: number, sl: number) => ((((lvl - 1) * KINDS.length + k) * 2 + tm) * 2 + f) * 2 + sl;
    const flat = [250010, code(0, 1, 0, 1, 1), 1200, 525, 100, 3, code(8, 3, 1, 0, 0), 3999, 40, 45, 7, code(9, 10, 0, 0, 1), 5050, 1050, 0];
    expect(decodeUnits(flat, KINDS)).toEqual([
      [250010, "footman", 0, 1200, 525, 1, 1, 1, 1],
      [250013, "wyrm", 1, 3999, 40, 0.45, 0, 3, 0],
      [250020, "troll", 0, 5050, 1050, 0, 0, 10, 1],
    ]);
    expect(code(9, 1, 1, 1, 0)).toBeLessThan(80); // a level-1 unit's code stays two digits (snapshot bytes)
  });

  it("rows already decoded (bench) and empty lists pass through", () => {
    const rows = [[1, "footman", 0, 1, 2, 1, 0]];
    expect(decodeUnits(rows, KINDS)).toBe(rows);
    expect(decodeUnits([], KINDS)).toEqual([]);
    expect(decodeUnits(undefined, KINDS)).toEqual([]);
  });
});
