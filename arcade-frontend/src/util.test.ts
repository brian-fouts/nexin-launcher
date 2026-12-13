import { describe, expect, it } from "vitest";
import { blendById, blendRows, RowBlender, color, COLORS, fit, fmtTime, lerpAngle, moveVector, parseLaunch, Snapshots, toWorld, wsUrl } from "./util";
import { joinNote, keptLobby, launcherUrl, lobbyModel, openSeats, startButton, startClick } from "./lobby";
import { GAMES } from "./info";

describe("launch + urls", () => {
  it("parses the slug and ticket", () => {
    const l = parseLaunch("/chonk-sticks", "?ticket=abc&session_id=s1");
    expect(l).toEqual({ slug: "chonk-sticks", ticket: "abc", sessionId: "s1", release: "" });
    expect(wsUrl({ protocol: "https:", host: "arcade.x.com" }, l)).toBe("wss://arcade.x.com/ws/arcade/chonk-sticks/?ticket=abc&session_id=s1");
  });
  it("routes the socket to the release that holds the session (?r=<tag>, step 16)", () => {
    const l = parseLaunch("/castle-squabble", "?ticket=abc&session_id=s1&r=0123456789ab");
    expect(l.release).toBe("0123456789ab");
    expect(wsUrl({ protocol: "https:", host: "arcade.x.com" }, l))
      .toBe("wss://arcade.x.com/r/0123456789ab/ws/arcade/castle-squabble/?ticket=abc&session_id=s1");
  });
  it("ignores a release that isn't an image tag", () => {
    for (const r of ["../internal", "ABC123DEF456", "12", "0123456789ab/x"]) {
      const l = parseLaunch("/chonk-sticks", `?ticket=t&session_id=s&r=${encodeURIComponent(r)}`);
      expect(l.release).toBe("");
      expect(wsUrl({ protocol: "http:", host: "h" }, l)).toBe("ws://h/ws/arcade/chonk-sticks/?ticket=t&session_id=s");
    }
    expect(wsUrl({ protocol: "http:", host: "h" }, { slug: "x", ticket: "t", sessionId: "s", release: "../x" }))
      .toBe("ws://h/ws/arcade/x/?ticket=t&session_id=s");
  });
  it("finds the launcher", () => {
    expect(launcherUrl("arcade.loki-console.com")).toBe("https://matchmaker.loki-console.com/");
    expect(launcherUrl("localhost:5300")).toBe("https://matchmaker.loki-console.com/");
  });
  it("every game has fun text", () => {
    expect(GAMES).toHaveLength(9);
    for (const g of GAMES) expect(g.fun.length).toBeGreaterThan(40);
  });
});

describe("player palette (docs/art/castle-buildings.md, owner 2026-12-09)", () => {
  /** sRGB hex -> CIELAB (D65). */
  const lab = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const xyz = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883];
    const f = xyz.map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
    return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
  };
  it("is the brief's 10 colours in seat order", () => {
    expect(COLORS).toEqual(["#d62828", "#2f6fdf", "#1f8a3c", "#f2c230", "#f07a1a", "#7b3fc4", "#22b8cf", "#e0469b", "#efe9da", "#a4d11f"]);
    expect(color(10)).toBe(COLORS[0]);
  });
  it("10 distinct colours: every pair at least 25 apart (CIE76 dE), none near black or the stone grey", () => {
    let min = Infinity;
    for (let i = 0; i < COLORS.length; i++) for (let j = i + 1; j < COLORS.length; j++) {
      const a = lab(COLORS[i]), b = lab(COLORS[j]);
      min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    }
    expect(min).toBeGreaterThanOrEqual(25);
    const stone = lab("#7a7a7a"); // the stone shader's mid grey
    for (const c of COLORS) {
      const l = lab(c);
      expect(l[0], c).toBeGreaterThan(30); // not near black
      expect(Math.hypot(l[0] - stone[0], l[1] - stone[1], l[2] - stone[2]), c).toBeGreaterThan(25);
    }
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
  it("pairInto gives what pair gives, written into one reused object", () => {
    const s = new Snapshots<any>(100);
    const out = { a: undefined as any, b: undefined as any, t: 0, bt: 0 };
    expect(s.pairInto(0, out)).toBe(false);
    s.push("x", 0);
    s.push("y", 100);
    s.push("z", 200);
    for (const now of [50, 150, 250, 400]) {
      expect(s.pairInto(now, out)).toBe(true);
      const [a, b, t] = s.pair(now)!;
      expect([out.a, out.b]).toEqual([a, b]);
      expect(out.t).toBeCloseTo(t);
      expect(out.bt).toBe(s.buf.find((e) => e.v === b)!.t);
    }
  });
  it("blends rows", () => {
    expect(blendRows([[1, "k", 0, 0]], [[1, "k", 10, 10]], 0.5, 2, 3)[0]).toEqual([1, "k", 5, 5]);
  });
  it("RowBlender blends like blendRows and reuses its rows and list (no per-frame garbage)", () => {
    const a = [[1, "k", 0, 0], [2, "k", 4, 4]], b = [[1, "k", 10, 10], [3, "k", 7, 7], [2, "k", 8, 0]];
    const r = new RowBlender();
    const one = r.blend(a, b, 0.5, 2, 3);
    expect(one).toEqual(blendRows(a, b, 0.5, 2, 3));
    const rows = [...one];
    const two = r.blend(a, b, 0.25, 2, 3);
    expect(two).toBe(one); // the same list
    expect(two[0]).toBe(rows[0]); // the same row objects
    expect(two).toEqual(blendRows(a, b, 0.25, 2, 3));
    expect(b[0]).toEqual([1, "k", 10, 10]); // the snapshot is never changed
    const c = [[1, "k", 20, 20]];
    expect(r.blend(b, c, 0.5, 2, 3)).toEqual([[1, "k", 15, 15]]); // a new snapshot pair
  });
});

describe("lobby", () => {
  it("the footer says whether late arrivals play or watch, per game (server lobby.late)", () => {
    expect(joinNote({ late: false })).toMatch(/arrives later watches/);
    expect(joinNote({ late: false })).not.toMatch(/drop in/);
    expect(joinNote({ late: true })).toMatch(/drop in after the start/);
  });
  it("drops the launcher sentence when the lobby has Invite friends (spec §10)", () => {
    expect(joinNote({ late: true })).toMatch(/from the launcher/);
    expect(joinNote({ late: true }, true)).not.toMatch(/launcher/);
    expect(joinNote({ late: false }, true)).toMatch(/arrives later watches/);
  });
  it("keeps the last lobby when a playing state leaves it out (room.py lobby_sent)", () => {
    const l1 = { players: [], host: "a", bots: 0 };
    expect(keptLobby({ lobby: l1 }, null)).toBe(l1);
    expect(keptLobby({}, l1)).toBe(l1);
    const l2 = { ...l1, bots: 1 };
    expect(keptLobby({ lobby: l2 }, l1)).toBe(l2);
  });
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

describe("host Start button (owner 2026-12-09: the host starts AFTER the right people are in the right seats)", () => {
  const players = [{ id: "a", name: "A", connected: true, host: true }];
  const lobby = { players, host: "a", bots: 0, max_bots: 0, watchers: [], start_in: 3, sides: { n: 2, per: [2, 2], of: { a: 0 } } };
  const m = lobbyModel(lobby, "a", "player");
  const mouse = { detail: 1 }, key = { detail: 0 };
  it("a click as the lobby appears does nothing (the grace)", () => {
    const b = startButton(m, 1700, false);
    expect(b.enabled).toBe(false);
    expect(b.label).toBe("Start game (2)");
    expect(startClick(b, mouse)).toBe("ignore");
  });
  it("with empty seats the first click only asks; the second starts", () => {
    expect(openSeats(m)).toBe(3);
    const first = startButton(m, 0, false);
    expect(startClick(first, mouse)).toBe("confirm");
    const second = startButton(m, 0, true);
    expect(second.label).toBe("Yes, start with 3 bots");
    expect(startClick(second, mouse)).toBe("send");
  });
  it("Enter/Space on a focused Start button never starts", () => {
    expect(startClick(startButton(m, 0, true), key)).toBe("ignore");
  });
  it("all seats taken: one click starts", () => {
    const full = lobbyModel({ ...lobby, players: [...players, { id: "b", name: "B", connected: true, host: false }],
      sides: { n: 2, per: [1, 1], of: { a: 0, b: 1 } } }, "a", "player");
    expect(startClick(startButton(full, 0, false), mouse)).toBe("send");
  });
});

describe("lobby seat grid (owner 2026-12-11, Flintlock Flags: sit, stand up, the host seats bots, host starts)", () => {
  const players = [{ id: "a", name: "A", connected: true, host: true }, { id: "b", name: "B", connected: true, host: false },
    { id: "c", name: "C", connected: true, host: false }];
  const empty = { players, host: "a", bots: 0, max_bots: 0, watchers: [], sides: null,
    grid: { teams: ["Red", "Green"], seats: [[null, null, null], [null, null, null]] } };
  it("starts empty: everyone stands, any player may sit anywhere, only the host may add bots", () => {
    const m = lobbyModel(empty, "b", "player");
    expect(m.grid!.teams.map((t) => t.name)).toEqual(["Red", "Green"]);
    expect(m.grid!.standing.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(m.grid!.teams.flatMap((t) => t.seats.map((s) => [s.kind, s.canSit, s.canBot]))).toEqual(Array(6).fill(["open", true, false]));
    expect(lobbyModel(empty, "a", "player").grid!.teams[0].seats[0].canBot).toBe(true);
    expect(lobbyModel(empty, "w", "watcher").grid!.teams[0].seats[0].canSit).toBe(false);
    expect(lobbyModel(empty, "b", "player").sides).toBeNull();
  });
  it("shows who sits where, bots the host can take out, and who still stands", () => {
    const lobby = { ...empty, grid: { teams: ["Red", "Green"], seats: [[{ id: "b" }, { bot: true }, null], [null, null, { id: "a" }]] } };
    const host = lobbyModel(lobby, "a", "player").grid!;
    expect(host.teams[0].seats.map((s) => [s.kind, s.player?.id ?? null, s.canBot])).toEqual(
      [["player", "b", false], ["bot", null, true], ["open", null, true]]);
    expect(host.standing.map((p) => p.id)).toEqual(["c"]);
    expect(host.seated && host.filled === 3).toBe(true);
    const b = lobbyModel(lobby, "b", "player");
    expect(b.grid!.teams[0].seats[1].canBot).toBe(false);
    expect(b.grid!.teams[0].seats[0].player!.you).toBe(true);
  });
  it("Start: greyed out while every seat is empty, never a bot-fill confirm, standing players are told they watch", () => {
    const m0 = lobbyModel(empty, "a", "player");
    expect(startButton(m0, 0, false).enabled).toBe(false);
    const lobby = { ...empty, grid: { teams: ["Red", "Green"], seats: [[{ id: "a" }, null, null], [{ bot: true }, null, null]] } };
    const m = lobbyModel(lobby, "a", "player");
    const sb = startButton(m, 0, false);
    expect(sb.enabled && !sb.confirm).toBe(true);
    expect(sb.note).toContain("2 standing players will watch");
    expect(startClick(sb, { detail: 1 })).toBe("send");
    expect(startButton(m, 1500, false).enabled).toBe(false);
  });
});
