// Chonk Sticks seat grid with even teams (owner 2026-12-12: "teams must always be an even number of players"; plan step 4,
// tech C20, game-designer D5). The server refuses the same starts (room.py start_refusal).
import { describe, expect, it } from "vitest";
import { lobbyModel, startButton, startClick, teamHint } from "./lobby";

const players = [{ id: "a", name: "A", connected: true, host: true }, { id: "b", name: "B", connected: true, host: false },
  { id: "c", name: "C", connected: true, host: false }, { id: "d", name: "D", connected: false, host: false }];
const open5 = () => [null, null, null, null, null] as any[];
function lobby(left: any[], right: any[], even = true, fill = false) {
  const pad = (r: any[]) => [...r, ...open5()].slice(0, 5);
  return { players, host: "a", bots: 0, max_bots: 0, watchers: [], sides: null,
    grid: { teams: ["Left bank", "Right bank"], seats: [pad(left), pad(right)], ...(even ? { even: true } : {}), ...(fill ? { fill: true } : {}) } };
}
const P = (id: string) => ({ id });
const BOT = { bot: true };

describe("Chonk Sticks even teams: Start", () => {
  it("is greyed out with the team to fill named while the filled seats differ", () => {
    const m = lobbyModel(lobby([P("a"), P("b")], [BOT]), "a", "player");
    expect(m.grid!.even).toBe(true);
    expect(m.grid!.counts).toEqual([2, 1]);
    const sb = startButton(m, 0, false);
    expect(sb.enabled).toBe(false);
    expect(sb.label).toBe("Teams must be even: add a bot to Right bank");
    expect(startClick(sb, { detail: 1 })).toBe("ignore");
  });
  it("needs at least one seat on each bank", () => {
    const sb = startButton(lobbyModel(lobby([P("a")], []), "a", "player"), 0, false);
    expect(sb.enabled).toBe(false);
    expect(sb.label).toContain("Right bank");
  });
  it("starts with every equal mix 1-5 vs 1-5 and only then", () => {
    for (let l = 1; l <= 5; l++) for (let r = 1; r <= 5; r++) {
      const m = lobbyModel(lobby([P("a"), ...Array(l - 1).fill(BOT)], Array(r).fill(BOT)), "a", "player");
      expect(startButton(m, 0, false).enabled).toBe(l === r);
    }
  });
  it("a seated player who is not connected doesn't count", () => {
    const m = lobbyModel(lobby([P("a"), P("d")], [BOT, BOT]), "a", "player");
    expect(m.grid!.counts).toEqual([1, 2]);
    expect(startButton(m, 0, false).enabled).toBe(false);
  });
  it("a grid with no even flag starts uneven", () => {
    const m = lobbyModel(lobby([P("a"), BOT], [], false), "a", "player");
    expect(m.grid!.even).toBe(false);
    expect(startButton(m, 0, false).enabled).toBe(true);
  });
});

// owner 2026-12-12: "ctf should always have balanced teams. if the teams are un-balanced, the start button should say
// 'fill with bots' which will just make sure that both teams have the same minimum number of players by filling with bots"
describe("Flintlock Flags: Fill with bots", () => {
  const flags = (l: any[], r: any[]) => lobbyModel(lobby(l, r, true, true), "a", "player");
  it("uneven teams: the button says Fill with bots, is enabled, and one click sends start", () => {
    const m = flags([P("a"), BOT, BOT], []);
    expect(m.grid!.fill).toBe(true);
    const sb = startButton(m, 0, false);
    expect(sb).toMatchObject({ enabled: true, label: "Fill with bots", confirm: false });
    expect(sb.note).toContain("3 bots fill the smaller team to 3 each");
    expect(startClick(sb, { detail: 1 })).toBe("send");
  });
  it("even teams: plain Start game", () => {
    expect(startButton(flags([P("a"), BOT], [BOT, BOT]), 0, false).label).toBe("Start game");
  });
  it("still waits out the start grace, and needs someone seated", () => {
    expect(startButton(flags([P("a")], []), 3000, false).enabled).toBe(false);
    expect(startButton(flags([], []), 0, false).enabled).toBe(false);
  });
  it("Chonk (even, no fill) keeps its greyed-out button", () => {
    expect(startButton(lobbyModel(lobby([P("a")], []), "a", "player"), 0, false).label).toContain("Teams must be even");
  });
});

describe("Chonk Sticks even teams: human-count hint (game-designer D5, never blocks Start)", () => {
  it("names the bots' side when one bank has no humans", () => {
    const m = lobbyModel(lobby([P("a"), P("b"), P("c")], [BOT, BOT, BOT]), "a", "player");
    const sb = startButton(m, 0, false);
    expect(sb.enabled).toBe(true);
    expect(sb.note).toBe("3 humans vs 0: the bots' side is weaker. 1 standing player will watch.");
  });
  it("names the bank with more bots otherwise, and says nothing when the humans match", () => {
    const m = lobbyModel(lobby([P("a"), BOT], [P("b"), P("c")]), "a", "player");
    expect(teamHint(m.grid!)).toBe("1 human vs 2: Left bank (more bots) is weaker.");
    const even = lobbyModel(lobby([P("a"), BOT], [P("b"), BOT]), "a", "player");
    expect(teamHint(even.grid!)).toBe("");
    expect(startButton(even, 0, false).note).toBe("2 standing players will watch.");
  });
});
