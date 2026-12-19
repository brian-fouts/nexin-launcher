// Art-director 3f round 2 (docs/arcade/chonk-sticks.md "3f fog edge fix"): an enemy's hook at the viewer's fog edge.
// The server (HC7) sends a chain only up to where it enters the fog, and no row at all once the head is in it. On
// screen: the chain past an unseen thrower's cut is drawn (faded in at the cut); the head fades to alpha 0 over the soft
// edge (FOG_FEATHER) as it reaches the fog, whatever the ground; and when its row stops coming, the hook flies on for
// LINGER_S while it all fades out: nothing in the fog, nothing pops.
import { describe, expect, it } from "vitest";
import { CHAIN_FADE, ChainBatch, chainFade, type ChainCtx } from "./chonkChain";
import { FOG_FEATHER, revealSet, seenDepth } from "./chonkBankLogic";
import { HOME_R, HookMotion, LINGER_S } from "./chonkHookMotion";

const RIVER = [540, 1088]; // the server's RIVER_L, RIVER_R
/** Bo (bank 1, the right) watching Ana's (bank 0) hook: the fog_fade recording's rows (msgs 50-53, 80-83). */
const ana = { id: "a", x: 120, y: 300, tm: 0 }, bo = { id: "b", x: 1250, y: 520, tm: 1 };
const snap = (hook: any, chonks: any[]) => ({ chonks, hooks: hook ? [hook] : [] });
const enemy = (o: any) => o === "a";

class Rec {
  pieces: { pts: number[][]; fin: boolean; alpha: number }[] = [];
  start(x: number, y: number, fadeIn = false, alpha = 1) { this.pieces.push({ pts: [[x, y]], fin: fadeIn, alpha }); }
  add(x: number, y: number) { this.pieces[this.pieces.length - 1].pts.push([x, y]); }
  fadeEnd() {}
}

describe("3f round 2: an unseen thrower's chain", () => {
  it("is drawn from the server's cut point over the river, faded in there (it vanished at f53)", () => {
    const m = new HookMotion();
    const rows = [
      { o: "a", x: 1611.1, y: 40.7, r: 18, b: [540, 227], bg: [0] },
      { o: "a", x: 1609.5, y: 34.7, r: 18, b: [540, 227, 1628, 38], bg: [0] },
      { o: "a", x: 1574.5, y: 28.6, r: 18, b: [540, 227, 1628, 38], bg: [0] },
    ];
    for (let k = 0; k + 1 < rows.length; k++) {
      for (const t of [0, 0.5]) {
        m.update(snap(rows[k], [bo]), snap(rows[k + 1], [bo]), t, 1 / 60, enemy);
        const r = new Rec();
        m.emit(r as unknown as ChainBatch, new Map([["b", bo]]));
        expect(r.pieces.length).toBe(1);
        const p = r.pieces[0];
        expect(p.pts[0]).toEqual([540, 227]); // starts at the cut, never in the fog (x < 540)
        expect(p.fin).toBe(true);
        for (const [x] of p.pts) expect(x).toBeGreaterThanOrEqual(540);
      }
    }
  });
});

describe("3f round 2: the thrower goes out of sight (msg 50 -> 51)", () => {
  it("the old chain is not pulled across the fog (no reshape): from msg 51 on nothing is drawn left of the cut", () => {
    const m = new HookMotion();
    const s = [
      snap({ o: "a", x: 1576.1, y: 46.8, r: 18, b: [278, 273, 540, 227], bg: [1] }, [ana, bo]),
      snap({ o: "a", x: 1611.1, y: 40.7, r: 18, b: [540, 227], bg: [0] }, [bo]),
      snap({ o: "a", x: 1609.5, y: 34.7, r: 18, b: [540, 227, 1628, 38], bg: [0] }, [bo]),
      snap({ o: "a", x: 1574.5, y: 28.6, r: 18, b: [540, 227, 1628, 38], bg: [0] }, [bo]),
      snap({ o: "a", x: 1539.5, y: 22.5, r: 18, b: [540, 227, 1628, 38], bg: [0] }, [bo]),
    ];
    m.update(s[0], s[0], 0, 1 / 60, enemy);
    for (let k = 0; k + 1 < s.length; k++) for (let i = 0; i < 3; i++) {
      m.update(s[k], s[k + 1], i / 3, 1 / 60, enemy);
      const r = new Rec();
      m.emit(r as unknown as ChainBatch, new Map([["b", bo]]));
      expect(m.tracks.get("a")!.k).toBe(1); // no reshape
      for (const p of r.pieces) for (const [x] of p.pts) expect(x).toBeGreaterThanOrEqual(540);
    }
  });
});

describe("3f round 2: an enemy head at the fog's edge", () => {
  const rs = revealSet();
  it("seenDepth: positive over the river and own bank, 0 at the server's edge, negative in the fog; reveals count", () => {
    expect(seenDepth(600, 100, 1, RIVER, rs)).toBe(60);
    expect(seenDepth(540, 100, 1, RIVER, rs)).toBe(0);
    expect(seenDepth(500, 100, 1, RIVER, rs)).toBe(-40);
    expect(seenDepth(1100, 100, 0, RIVER, rs)).toBe(-12);
    rs.moving[0] = { x: 200, y: 300, r: 160, a: 1 }; rs.nm = 1;
    expect(seenDepth(200, 300, 1, RIVER, rs)).toBe(160);
    expect(seenDepth(200, 450, 1, RIVER, rs)).toBeCloseTo(10);
    rs.nm = 0;
  });
  it("its alpha goes 1 -> 0 over the soft edge (FOG_FEATHER) and is 0 from the edge on, whatever the ground", () => {
    expect(CHAIN_FADE).toBe(FOG_FEATHER);
    let last = 1;
    for (let x = 600; x >= 500; x -= 1) {
      const al = chainFade(seenDepth(x, 140, 1, RIVER, rs));
      expect(al).toBeLessThanOrEqual(last + 1e-12); // never brightens on the way in
      if (x <= 540) expect(al).toBe(0);
      if (x >= 540 + FOG_FEATHER) expect(al).toBe(1);
      last = al;
    }
  });

  /** The head flying into Ana's bank (msgs 79-82, then no row: it is in the fog), 60 fps, snapshots every 50 ms. */
  function flight(who: string, enemyOf: (o: any) => boolean, rows: any[], chonks: any[]) {
    const m = new HookMotion(), out: { x: number; al: number; fa: number; chain: number }[] = [];
    const s = [...rows.map((r) => snap(r, chonks)), ...Array.from({ length: 6 }, () => snap(null, chonks))];
    for (let k = 0; k + 1 < s.length; k++) {
      for (let i = 0; i < 3; i++) {
        m.update(s[k], s[k + 1], i / 3, 1 / 60, enemyOf);
        const b = new ChainBatch();
        m.emit(b, new Map(chonks.map((c) => [c.id, c])));
        (b as any).endChain();
        const row = m.list.find((r) => r.o === who);
        out.push(row ? { x: row.x, al: row.fa * chainFade(seenDepth(row.x, row.y, 1, RIVER, rs)), fa: row.fa, chain: b.chains ? b.alphas[0] : 0 }
          : { x: NaN, al: 0, fa: 0, chain: 0 });
      }
    }
    return out;
  }
  const rows = [595.4, 560.4].map((x, i) => ({ o: "a", x, y: 141.8 + 6.1 * i, r: 18, b: [540, 227, 1628, 38, 1411, 0], bg: [0] }));
  const lead = [{ o: "a", x: 665.3, y: 129.7, r: 18, b: [540, 227, 1628, 38, 1411, 0], bg: [0] }, { o: "a", x: 630.4, y: 135.8, r: 18, b: [540, 227, 1628, 38, 1411, 0], bg: [0] }];

  it("when its row stops coming it flies on and fades out: no frame shows it in the fog, nothing pops", () => {
    const f = flight("a", enemy, [...lead, ...rows], [bo]);
    for (const fr of f) if (fr.al > 0) expect(fr.x).toBeGreaterThan(540); // never drawn in the fog
    for (let i = 1; i < f.length; i++) {
      expect(f[i - 1].al - f[i].al).toBeLessThan(0.7); // a head fades over frames (a pop is 1 -> 0)
      expect(f[i - 1].chain - f[i].chain).toBeLessThan(0.5); // so does its chain
    }
    expect(f.some((fr) => fr.al > 0 && fr.al < 1)).toBe(true);
    expect(f.some((fr) => fr.chain > 0 && fr.chain < 1)).toBe(true);
    const lastSeen = f.map((fr) => fr.fa > 0).lastIndexOf(true);
    expect(lastSeen).toBeLessThan(f.length - 1); // then it is gone (after LINGER_S)
    expect((lastSeen + 1 - 9) / 60).toBeLessThanOrEqual(LINGER_S + 1 / 60); // (frame 9: the first without its row)
  });
  it("my own team's hook coming home doesn't linger, nor an enemy's that reached its thrower", () => {
    const own = flight("a", () => false, [...lead, ...rows], [bo]);
    expect(own.slice(9, 10).concat(own.slice(-9)).every((fr) => fr.fa === 0)).toBe(true);
    const near = { ...ana, x: 560.4 + HOME_R / 2, y: 148 };
    const home = flight("a", enemy, [...lead, ...rows], [bo, near]);
    expect(home.slice(9, 10).concat(home.slice(-9)).every((fr) => fr.fa === 0)).toBe(true);
  });
});

describe("3f round 2: an enemy hook coming back out of the fog (msg 114: its row returns)", () => {
  it("its chain over the river fades in over LINGER_S instead of appearing whole in one frame", () => {
    const m = new HookMotion(), chain: number[] = [];
    const b = [540, 227, 1628, 38, 1411, 0, 530, 151, 530, 340]; // (step 18: back beside the throw point, not through it: that would be a loop, cut)
    const s = [snap(null, [bo]), ...[559.6, 594.6, 629.6, 664.6, 699.6, 734.6].map((x, i) => snap({ o: "a", x, y: 342.5 + 3 * i, r: 18, b, bg: [0, 4] }, [bo]))];
    for (let k = 0; k + 1 < s.length; k++) for (let i = 0; i < 3; i++) {
      m.update(s[k], s[k + 1], i / 3, 1 / 60, enemy);
      const cb = new ChainBatch();
      m.emit(cb, new Map([["b", bo]]));
      (cb as any).endChain();
      chain.push(cb.chains ? cb.alphas[0] : 0);
    }
    for (let i = 1; i < chain.length; i++) expect(chain[i] - chain[i - 1]).toBeLessThan(0.5);
    expect(chain[chain.length - 1]).toBe(1);
    expect(chain.filter((a) => a > 0 && a < 1).length).toBeGreaterThanOrEqual(LINGER_S * 60 - 2);
  });
});

describe("3f round 2: a chain's whole alpha", () => {
  it("draws every link at it (in its alpha step), none at full", () => {
    const g: ChainCtx & { alphas: number[] } = { alphas: [], strokeStyle: "", lineWidth: 1, lineCap: "butt", globalAlpha: 1,
      beginPath() {}, moveTo() {}, lineTo() {}, stroke() { this.alphas.push(this.globalAlpha); } } as any;
    const b = new ChainBatch();
    b.start(100, 100, false, 0.6); b.add(500, 100);
    b.draw(g, [0, 0, 1000, 600]);
    expect(b.links).toBeGreaterThan(20);
    expect(b.faded).toBe(b.links);
    expect(Math.max(...g.alphas.filter((a) => a < 1))).toBeLessThanOrEqual(0.6);
    expect(g.globalAlpha).toBe(1);
  });
});
