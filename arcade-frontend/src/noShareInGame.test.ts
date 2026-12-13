import { beforeAll, describe, expect, it } from "vitest";
import { joinNote } from "./lobby";

// Owner rule (2026-12-13, matchmaker-spec principles): multiplayer is resolved in the lobby, and no game has a
// share/invite button. Ever. Sharing lives in the launcher only. The lobby is built inline in main.ts
// (renderLobby), so this guards its source and every non-test module.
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
  it("the lobby (renderLobby in main.ts) renders no share or invite control", () => {
    const main = src("./main.ts");
    const lobby = main.slice(main.indexOf("function renderLobby"), main.indexOf("function renderEnd"));
    expect(lobby.length).toBeGreaterThan(100);
    expect(lobby).not.toMatch(SHARE);
  });
  it("no module in the game uses the share sheet, the clipboard or an Invite button", () => {
    for (const s of sources(new URL("./", import.meta.url))) {
      expect(s).not.toMatch(/navigator\.share|navigator\.clipboard|Invite friends/);
    }
    expect(fs.existsSync(new URL("./share.ts", import.meta.url))).toBe(false);
  });
  it("the lobby footer sends friends to the launcher", () => {
    expect(joinNote({ late: true })).toMatch(/^Friends join this game from the launcher\./);
    expect(joinNote({ late: false })).toMatch(/^Friends join this game from the launcher\./);
  });
});
