// Feedback 330f12c7 (owner: "when you hook a player, they must be attached to the very end of the hook. i saw someone
// attached to the chain upstream. this should never happen"). The dragged chonk is drawn on the drawn head (its curve
// centre: the server's tip, where the drawn chain ends), every frame: through server corrections (the tip eases, the
// head slides), a bend, and with another hook's tip close by (the row's `dr` names the hook it rides).
import { describe, expect, it } from "vitest";
import { HookMotion } from "./chonkHookMotion";

const me = { id: "me", x: 0, y: 0, r: 20, a: 0 };
const foe = (x: number, y: number, dr: any = "me") => ({ id: "foe", x, y, r: 20, a: 0, dr });
const snap = (hooks: any[], chonks: any[]) => ({ hooks, chonks: [me, { id: "ally", x: 900, y: 900, r: 20, a: 0 }, ...chonks] });
const hook = (x: number, y: number, b?: number[], o = "me") => ({ o, r: 20, x, y, ...(b ? { b } : {}) });

/** Plays snapshots (each 1/20 s) at 60 fps; per frame: the dragged chonk's drawn spot minus its hook's drawn head. */
function play(snaps: any[], extra?: (k: number) => void) {
  const m = new HookMotion(), gaps: number[] = [];
  let now = 1000;
  for (let k = 1; k < snaps.length; k++) {
    for (let f = 1; f <= 3; f++) {
      const t = f / 3, a = snaps[k - 1], b = snaps[k];
      m.update(a, b, t, 1 / 60);
      const drawn = b.chonks.map((c: any) => ({ ...c }));
      m.drags(a, b, t, 1 / 60, drawn, (now += 1000 / 60));
      const v = drawn.find((c: any) => c.id === "foe"), tr = m.tracks.get("me")!;
      if (v?.dr) gaps.push(Math.hypot(v.x - tr.row.hx, v.y - tr.row.hy));
      extra?.(k);
    }
  }
  return gaps;
}

describe("feedback 330f12c7: a catch hangs at the very end of the drawn hook", () => {
  it("a drag home round a bend: on the head every frame", () => {
    const snaps = [];
    for (let i = 0; i <= 20; i++) { // the tip comes home from (400, 300) via the bend at (400, 0)
      const s = 700 - 35 * i, x = s > 300 ? 400 : s, y = s > 300 ? s - 300 : 0;
      snaps.push(snap([hook(x, y, s > 300 ? [400, 0] : undefined)], [foe(x, y)]));
    }
    const gaps = play(snaps);
    expect(gaps.length).toBeGreaterThan(50);
    expect(Math.max(...gaps)).toBeLessThan(1e-6);
  });

  it("through a server correction (the tip jumps back up the chain: it eases, the head slides): never apart", () => {
    const snaps = [];
    for (let i = 0; i <= 12; i++) {
      const x = i === 6 ? 520 - 30 * i + 140 : 520 - 30 * i; // one snapshot puts the tip 140 u off its run
      snaps.push(snap([hook(x, 0)], [foe(x, 0)]));
    }
    const gaps = play(snaps);
    expect(Math.max(...gaps)).toBeLessThan(1e-6);
  });

  it("another hook's tip right by it: it rides the hook its row names, not the nearest", () => {
    const snaps = [];
    for (let i = 0; i <= 8; i++) {
      const x = 500 - 30 * i;
      // the ally's empty hook passes through the catch a little nearer its row than the dragging tip's
      snaps.push(snap([hook(x + 4, 0), hook(x, 2, undefined, "ally")], [foe(x + 1, 1)]));
    }
    const gaps = play(snaps);
    expect(gaps.length).toBeGreaterThan(20);
    expect(Math.max(...gaps)).toBeLessThan(4.5); // (the server's own 1-4 u offset, nothing more)
  });
});
