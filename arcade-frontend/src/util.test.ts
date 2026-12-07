import { describe, expect, it } from "vitest";
import { blendById, blendRows, fit, fmtTime, lerpAngle, moveVector, parseLaunch, Snapshots, toWorld, wsUrl } from "./util";
import { launcherUrl, lobbyModel } from "./lobby";
import { GAMES } from "./info";

describe("launch + urls", () => {
  it("parses the slug and ticket", () => {
    const l = parseLaunch("/chonk-sticks", "?ticket=abc&session_id=s1");
    expect(l).toEqual({ slug: "chonk-sticks", ticket: "abc", sessionId: "s1" });
    expect(wsUrl({ protocol: "https:", host: "arcade.x.com" }, l)).toBe("wss://arcade.x.com/ws/arcade/chonk-sticks/?ticket=abc&session_id=s1");
  });
  it("finds the launcher", () => {
    expect(launcherUrl("arcade.loki-console.com")).toBe("https://matchmaker.loki-console.com/");
    expect(launcherUrl("localhost:5300")).toBe("https://matchmaker.loki-console.com/");
  });
  it("every game has fun text", () => {
    expect(GAMES).toHaveLength(7);
    for (const g of GAMES) expect(g.fun.length).toBeGreaterThan(40);
  });
});

describe("geometry", () => {
  it("fits and inverts", () => {
    const f = fit(1000, 500, 2000, 800, 0);
    expect(f.s).toBeCloseTo(0.5);
    const p = toWorld(f, f.ox + 100, f.oy + 50);
    expect(p.x).toBeCloseTo(200);
    expect(p.y).toBeCloseTo(100);
  });
  it("lerps angles the short way", () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
  });
  it("move vector", () => {
    expect(moveVector(new Set(["w", "d"]))).toEqual([1, -1]);
    expect(moveVector(new Set())).toEqual([0, 0]);
  });
  it("formats time", () => expect(fmtTime(125)).toBe("2:05"));
});

describe("interpolation", () => {
  it("blends snapshots by id", () => {
    const s = new Snapshots<any>(100);
    s.push({ e: [{ id: 1, x: 0, y: 0 }] }, 0);
    s.push({ e: [{ id: 1, x: 10, y: 20 }, { id: 2, x: 5, y: 5 }] }, 100);
    const [a, b, t] = s.pair(150)!;
    expect(t).toBeCloseTo(0.5);
    const out = blendById(a.e, b.e, t, (e: any) => e.id);
    expect(out[0]).toMatchObject({ x: 5, y: 10 });
    expect(out[1]).toMatchObject({ x: 5, y: 5 });
  });
  it("blends rows", () => {
    expect(blendRows([[1, "k", 0, 0]], [[1, "k", 10, 10]], 0.5, 2, 3)[0]).toEqual([1, "k", 5, 5]);
  });
});

describe("lobby", () => {
  const lobby = { players: [{ id: "a", name: "A", connected: true, host: true }, { id: "b", name: "B", connected: false, host: false }], host: "a", bots: 2, max_bots: 7, watchers: [] };
  it("host can start and edit bots", () => {
    const m = lobbyModel(lobby, "a", "player");
    expect(m.isHost && m.canEditBots).toBe(true);
    expect(m.players[0].you).toBe(true);
  });
  it("others can't; no bots in co-op games", () => {
    expect(lobbyModel(lobby, "b", "player").isHost).toBe(false);
    expect(lobbyModel({ ...lobby, max_bots: 0 }, "a", "player").canEditBots).toBe(false);
    expect(lobbyModel(lobby, "a", "watcher").isHost).toBe(false);
  });
});

describe("lobby sides (Castle Squabble: players pick a side, open seats are bots)", () => {
  it("shows each side's players and open seats, and where you may sit", () => {
    const lobby = { players: [{ id: "a", name: "A", connected: true, host: true }, { id: "b", name: "B", connected: true, host: false }],
      host: "a", bots: 0, max_bots: 0, watchers: [], sides: { n: 2, per: [2, 2], of: { a: 0, b: 1 } } };
    const m = lobbyModel(lobby, "a", "player");
    expect(m.sides!.map((s) => [s.players.map((p) => p.id), s.open, s.canSit])).toEqual([[["a"], 1, false], [["b"], 1, true]]);
    const full = lobbyModel({ ...lobby, sides: { n: 2, per: [1, 1], of: { a: 0, b: 1 } } }, "a", "player");
    expect(full.sides![1].canSit).toBe(false);
    expect(lobbyModel({ ...lobby, sides: null }, "a", "player").sides).toBeNull();
  });
});
