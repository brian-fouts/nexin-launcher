import { beforeAll, describe, expect, it } from "vitest";

// Owner rule (2026-12-13, matchmaker-spec principles): multiplayer is resolved in the lobby, and no game has a
// share/invite button. Ever. Sharing lives in the launcher only, and so does the lobby (spec §13): the game has
// no lobby screen, only "Starting..." (renderStarting in main.ts) while the lineup connects.
let fs: any;
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  fs = await import("node:fs");
});
const src = (rel: string): string => fs.readFileSync(new URL(rel, import.meta.url), "utf8") as string;

function sources(dir: URL): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }) as { name: string; isDirectory(): boolean }[]) {
    const u = new URL(e.name + (e.isDirectory() ? "/" : ""), dir);
    if (e.isDirectory()) out.push(...sources(u));
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(src(u.href));
  }
  return out;
}

const SHARE = /invite|navigator\.share|clipboard|copy link|link copied/i;

describe("no share/invite in the game (owner rule)", () => {
  it("there is no in-game lobby: no lobby module, no renderLobby, no seat/bot/start messages", () => {
    const main = src("./main.ts");
    expect(fs.existsSync(new URL("./lobby.ts", import.meta.url))).toBe(false);
    expect(main).not.toMatch(/renderLobby|type: "(start|sit|stand|bot_seat|bots|side)"/);
  });
  it("Starting... (renderStarting in main.ts) has no share, invite or any button", () => {
    const main = src("./main.ts");
    const starting = main.slice(main.indexOf("function renderStarting"), main.indexOf("function renderEnd"));
    expect(starting.length).toBeGreaterThan(100);
    expect(starting).not.toMatch(SHARE);
    expect(starting).not.toMatch(/"button"|"btn"/);
  });
  it("no module in the game uses the share sheet, the clipboard or an Invite button", () => {
    for (const s of sources(new URL("./", import.meta.url))) {
      expect(s).not.toMatch(/navigator\.share|navigator\.clipboard|Invite friends/);
    }
    expect(fs.existsSync(new URL("./share.ts", import.meta.url))).toBe(false);
  });
});
