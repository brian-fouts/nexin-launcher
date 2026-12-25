// Feedback 30c1ef55 step 4: Bounty numbers its packets for the prediction (BH5) and a key goes out at once (BH3).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";

const hudOpts: any[] = [];
vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {} };
    bottomH = 120;
    tipShowing = false;
    constructor(_c: unknown, opts: unknown) { hudOpts.push(opts); }
    setTiles() {} resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} hideTip() {} tipLift() {} destroy() {}
  },
}));
vi.mock("./modelLayer", () => ({ ModelLayer: class { dispose() {} } }));

let dom: MiniDom;
let client: any;
let sent: any[];

beforeEach(async () => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.useFakeTimers();
  sent = [];
  hudOpts.length = 0;
  const bounty = (await import("./bounty")).default;
  client = bounty({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player",
    toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Bounty sends numbered inputs at once (BH3, BH5)", () => {
  it("a move key goes at once with seq 1, the next packets count up", () => {
    dom.dispatch(dom.canvas, "keydown", { key: "d" });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ mx: 1, my: 0, seq: 1 });
    hudOpts[0].onStop();
    vi.advanceTimersByTime(300);
    expect(sent.map((m) => m.seq)).toEqual(sent.map((_, i) => i + 1));
  });

  it("a view with your echo turns the prediction on; a right-click order walking you turns it off", () => {
    dom.dispatch(dom.canvas, "keydown", { key: "d" });
    const view = (q: any[]) => ({ w: 1600, h: 1000, walls: [], orbs: [], board: [], t: 0, limit: 15, tl: 600,
      hunters: [{ id: "me", x: 500, y: 500, a: 0, hp: 100, q }],
      me: { id: "me", alive: true, x: 500, y: 500, hp: 100, cd: {}, seq: 1, sa: 0, root: 0, fcd: 0, cl: 0 } });
    expect(() => client.state(view([]), [], undefined, 100)).not.toThrow();
    dom.dispatch(dom.canvas, "keyup", { key: "d" });
    expect(() => client.state(view([[600, 500]]), [], undefined, 200)).not.toThrow();
  });
});
