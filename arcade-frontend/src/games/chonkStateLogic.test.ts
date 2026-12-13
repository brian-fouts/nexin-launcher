import { describe, expect, it } from "vitest";
import { boardRows, keepBlocks } from "./chonkStateLogic";
import { shieldLeft } from "./chonkShieldLogic";

// shapes copied from chonk.py view(): the first message has everything, later ones only what changed (tech C3)
const full = () => ({
  bv: [1, 3], w: 1628, h: 612, river: [540, 1088], rocks: [], fountain: [814, 306, 45], limit: 20, score: [1, 0],
  roster: [["a", "Alice", 0, 4], ["bot-1", "Rusty (bot)", 1, 2]],
  board: [["a", 1, 0, 1, 2], ["bot-1", 0, 1, 0, 0]],
  chonks: [{ id: "a", tm: 0, x: 10, y: 20, a: 0, r: 25, hp: 90, mhp: 100, lv: 1, sh: 2.5, q: [[30, 40]] },
    { id: "bot-1", tm: 1, x: 900, y: 300, a: 1, r: 22, hp: 100, mhp: 100 }],
  hooks: [], snack: null, me: { id: "a", tm: 0, alive: true },
});
const steady = (): any => ({ bv: [1, 3], score: [1, 0], chonks: [{ id: "a", tm: 0, x: 12, y: 22, a: 0, r: 25, hp: 90, mhp: 100 },
  { id: "bot-1", tm: 1, x: 901, y: 300, a: 1, r: 22, hp: 100, mhp: 100 }], hooks: [], snack: null });

describe("Chonk Sticks state blocks kept on the client (tech C3)", () => {
  it("the first message becomes full board rows and named chonks", () => {
    const g = keepBlocks(full(), null);
    expect(g.board).toEqual([{ id: "a", n: "Alice", tm: 0, k: 1, d: 0, lv: 1, b: 2, c: 4 },
      { id: "bot-1", n: "Rusty (bot)", tm: 1, k: 0, d: 1, lv: 0, b: 0, c: 2 }]);
    expect(g.chonks[0].n).toBe("Alice");
    expect(g.chonks[1].c).toBe(2);
  });

  it("a message without roster, board and map renders from the last ones (same board object, no rebuild)", () => {
    const first = keepBlocks(full(), null);
    const g = keepBlocks(steady(), first);
    for (const k of ["w", "h", "river", "rocks", "fountain", "limit"]) expect(g[k]).toEqual(first[k]);
    expect(g.fountain).toEqual([814, 306, 45]);
    expect(g.board).toBe(first.board);
    expect(g.chonks.map((c: any) => c.n)).toEqual(["Alice", "Rusty (bot)"]);
  });

  it("left-out row fields read as their defaults in the drawing code", () => {
    const g = keepBlocks(steady(), keepBlocks(full(), null));
    const ch = g.chonks[1];
    expect(shieldLeft(ch.sh)).toBe(0); // no shield ring
    expect(!!ch.dr).toBe(false);
    expect(ch.bf?.length ?? 0).toBe(0);
    expect(ch.lv ? "★" : "").toBe(""); // no level stars
    expect(ch.q?.length ?? 0).toBe(0); // no queue path
  });

  it("a new board alone (a kill) updates the scores and keeps the roster", () => {
    const first = keepBlocks(full(), null);
    const g = keepBlocks({ ...steady(), bv: [1, 4], board: [["a", 2, 0, 2, 2], ["bot-1", 0, 2, 0, 0]] }, first);
    expect(g.board[0]).toMatchObject({ n: "Alice", k: 2, lv: 2 });
    expect(g.board[1]).toMatchObject({ n: "Rusty (bot)", d: 2 });
    const later = keepBlocks(steady(), g); // and it stays after that
    expect(later.board[0].k).toBe(2);
  });

  it("a roster row without a score yet reads 0s", () => {
    expect(boardRows([["x", "X", 1, 0]], [])).toEqual([{ id: "x", n: "X", tm: 1, k: 0, d: 0, lv: 0, b: 0, c: 0 }]);
  });
});
