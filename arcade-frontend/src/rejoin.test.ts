// Rejoin standard item 9 (docs/tech/rejoin.md R3, R5): reload with a used ticket -> exactly one hop; no `ticket` in the
// URL after hello but `session_id` kept; the guard blocks a second hop within 30 s; the notice lands in the HUD status
// slot, nothing over the play area; nginx sends Referrer-Policy.
import { beforeAll, describe, expect, it } from "vitest";
import { miniDom } from "./games/miniDom.fixture";
import {
  REJOINS, freeSeatOnLeave,
  BACK_LINK, ENDED_TEXT, HOP_FAILED_TEXT, HOP_GUARD_MS, LAUNCHER_LINK, LOST_TEXT, ROSTER_LOCKED, afterNoTicket, backUrl, dropTicket, hopAllowed,
  hopUrl, isEnded, stripTicket, statusNotice,
} from "./rejoin";
import { launcherUrl } from "./roomState";
import { parseLaunch } from "./util";

let fs: any;
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  fs = await import("node:fs");
});
const read = (rel: string): string => fs.readFileSync(new URL(rel, import.meta.url), "utf8") as string;

const SID = "0b6f3c1e-8a2d-4f5e-9c7b-1d2e3f4a5b6c";
const LAUNCHER = launcherUrl("arcade.loki-console.com");

class Store {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe("R3: the ticket leaves the URL on hello, session_id stays", () => {
  it("stripTicket keeps the path, session_id and p", () => {
    const to = stripTicket(`https://arcade.loki-console.com/chonk-sticks?ticket=abc.def&session_id=${SID}&p=10-42-1-5`);
    expect(to).toBe(`/chonk-sticks?session_id=${SID}&p=10-42-1-5`);
    expect(to).not.toContain("ticket");
    expect(parseLaunch("/chonk-sticks", to!.slice(to!.indexOf("?"))).sessionId).toBe(SID);
  });

  it("a URL without a ticket is left alone", () => {
    expect(stripTicket(`https://arcade.loki-console.com/chonk-sticks?session_id=${SID}`)).toBeNull();
  });

  it("dropTicket calls history.replaceState once with the stripped URL", () => {
    const calls: unknown[][] = [];
    const hist = { replaceState: (...a: unknown[]) => { calls.push(a); } };
    expect(dropTicket({ href: `https://arcade.loki-console.com/castle-squabble?ticket=t&session_id=${SID}` }, hist)).toBe(true);
    expect(calls).toEqual([[null, "", `/castle-squabble?session_id=${SID}`]]);
    expect(dropTicket({ href: `https://arcade.loki-console.com/castle-squabble?session_id=${SID}` }, hist)).toBe(false);
    expect(calls.length).toBe(1);
  });

  it("main.ts drops the ticket first thing on hello", () => {
    const main = read("./main.ts");
    const hello = main.slice(main.indexOf('m.type === "hello"'));
    expect(hello.split("\n")[1].trim().startsWith("dropTicket()")).toBe(true);
  });
});

describe("R5: one hop to the launcher's /rejoin/<id>, guarded", () => {
  it("the hop URL is the launcher origin + /rejoin/ + a UUID, nothing else", () => {
    expect(hopUrl(LAUNCHER, SID)).toBe(`https://matchmaker.loki-console.com/rejoin/${SID}`);
    for (const bad of ["", "abc", `${SID}/../x`, "https://evil.com", SID.toUpperCase(), `${SID}?x=1`]) {
      expect(hopUrl(LAUNCHER, bad)).toBeNull();
    }
  });

  it("reload with a used ticket -> exactly one hop; a second within 30 s -> the notice", () => {
    const s = new Store();
    const first = afterNoTicket("chonk-sticks", SID, "Ticket already used.", LAUNCHER, s, 1_000_000);
    expect(first).toEqual({ kind: "hop", url: `https://matchmaker.loki-console.com/rejoin/${SID}` });
    expect(s.getItem(`rejoin:${SID}`)).toBe("1000000");
    const second = afterNoTicket("chonk-sticks", SID, "Ticket already used.", LAUNCHER, s, 1_000_000 + HOP_GUARD_MS - 1);
    expect(second).toEqual({ kind: "notice", text: HOP_FAILED_TEXT, back: hopUrl(LAUNCHER, SID) + "#click" });
    expect(afterNoTicket("chonk-sticks", SID, "", LAUNCHER, s, 1_000_000 + HOP_GUARD_MS).kind).toBe("hop");
  });

  it("a load with session_id and no ticket hops once too", () => {
    const s = new Store();
    expect(afterNoTicket("bling-my-grunt", SID, "", LAUNCHER, s, 5).kind).toBe("hop");
    expect(afterNoTicket("bling-my-grunt", SID, "", LAUNCHER, s, 6)).toEqual({ kind: "notice", text: HOP_FAILED_TEXT, back: hopUrl(LAUNCHER, SID) + "#click" });
  });

  it("a browser that keeps nothing never hops: nothing would end a loop", () => {
    const none = { getItem: () => null, setItem: () => {} };
    for (const refusal of ["", "Ticket expired."]) expect(afterNoTicket("chonk-sticks", SID, refusal, LAUNCHER, none, 1_000_000)).toEqual({ kind: "notice", text: HOP_FAILED_TEXT, back: hopUrl(LAUNCHER, SID) + "#click" });
  });

  it("the guard is per session", () => {
    const s = new Store();
    afterNoTicket("chonk-sticks", SID, "", LAUNCHER, s, 5);
    expect(hopAllowed(s, SID, 6)).toBe(false);
    expect(hopAllowed(s, SID.replace(/^0/, "1"), 6)).toBe(true);
  });

  it("an ended game never hops", () => {
    const s = new Store();
    for (const m of ["This session is over.", "This game is gone.", "This game has ended."]) {
      expect(isEnded(m)).toBe(true);
      expect(afterNoTicket("castle-squabble", SID, m, LAUNCHER, s, 5)).toEqual({ kind: "notice", text: ENDED_TEXT });
    }
    expect(s.m.size).toBe(0);
  });

  it("a non-UUID session_id or a game without a fixed roster never hops", () => {
    const s = new Store();
    expect(afterNoTicket("chonk-sticks", "nope", "", LAUNCHER, s, 5)).toEqual({ kind: "none" });
    expect(afterNoTicket("bounty-hunters", SID, "", LAUNCHER, s, 5)).toEqual({ kind: "none" });
    expect(afterNoTicket("bounty-hunters", SID, "Ticket expired.", LAUNCHER, s, 5)).toEqual({ kind: "notice", text: "Ticket expired." });
    expect(s.m.size).toBe(0);
  });

  it("Nexin Nebula hops too, though a leaver's seat frees up", () => {
    const s = new Store();
    expect(ROSTER_LOCKED.has("nexin-nebula")).toBe(false);
    expect(afterNoTicket("nexin-nebula", SID, "", LAUNCHER, s, 5)).toEqual({ kind: "hop", url: hopUrl(LAUNCHER, SID) });
    expect(afterNoTicket("nexin-nebula", SID, "", LAUNCHER, s, 6)).toEqual({ kind: "notice", text: HOP_FAILED_TEXT, back: hopUrl(LAUNCHER, SID) + "#click" });
    expect([...REJOINS].filter((g) => !ROSTER_LOCKED.has(g))).toEqual(["nexin-nebula", "nexin-tanks", "nexin-siege"]);
  });

  it("the roster-locked games are the ones that hop", () => {
    expect([...ROSTER_LOCKED].sort()).toEqual(["bling-my-grunt", "capture-the-flag", "castle-squabble", "chonk-sticks", "een", "of-fire-and-fang", "skimmer-skirmish"]);
  });
});

describe("leaving the page closes its line at once (Nexin Nebula: the seat frees up; the others: the launcher offers Rejoin)", () => {
  it("closes the socket on the way out, and loads anew when the back button shows the kept page again", () => {
    const on: Record<string, (e: any) => void> = {}, did: string[] = [];
    freeSeatOnLeave({ addEventListener: (k: string, f: any) => { on[k] = f; } } as any, () => did.push("close"), () => did.push("reload"));
    on.pageshow({ persisted: false }); // the page's first showing
    expect(did).toEqual([]);
    on.pagehide({ persisted: true });
    expect(did).toEqual(["close"]);
    on.pageshow({ persisted: true });
    expect(did).toEqual(["close", "reload"]);
  });

  it("every game you can go back into does it, only Nebula gives the seat up, and the reload asks nothing", () => {
    const lines = read("./main.ts").split("\n").filter((l: string) => l.includes("freeSeatOnLeave("));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/if \(REJOINS\.has\(gi\.slug\)\).*if \(leaving && !ROSTER_LOCKED\.has\(gi\.slug\)\) sendRaw\(\{ type: "input", act: "leave" \}\); ws\.close\(\).*guard\.leave\(\); location\.reload\(\)/);
  });
});

describe("the notice lands in the HUD status slot, nothing over the play area", () => {
  it("statusNotice writes text + a launcher link into the status element", () => {
    const dom = miniDom();
    const status = dom.document.createElement("span");
    status.className = "status";
    statusNotice(status as any, HOP_FAILED_TEXT, LAUNCHER, undefined, dom.document as any);
    expect(status.children.map((c) => c.tagName)).toEqual(["SPAN", "A"]);
    expect(status.children[0].textContent).toBe(HOP_FAILED_TEXT + " ");
    expect(status.children[1].attrs.href).toBe(LAUNCHER);
    expect(status.children[1].textContent).toBe(LAUNCHER_LINK);
    expect(dom.hud.children.some((c) => /overlay|card/.test(c.className))).toBe(false);
  });

  it("where the way back is open the link goes to that match, for a click: nothing follows it by itself", () => {
    const dom = miniDom(), status = dom.document.createElement("span");
    statusNotice(status as any, HOP_FAILED_TEXT, LAUNCHER, backUrl(LAUNCHER, "een", SID), dom.document as any);
    expect(status.children[1].attrs.href).toBe(`https://matchmaker.loki-console.com/rejoin/${SID}#click`);
    expect(status.children[1].textContent).toBe(BACK_LINK);
    const main = read("./main.ts"); // both places pass it on, and only a hop moves the page
    expect(main).toContain("statusNotice(status, next.text, LAUNCHER, next.back)");
    expect(main).toContain("landing(next.text, next.back)");
    expect(main.match(/location\.(replace|assign|href\s*=)[^;]*next[^;]*/g)).toEqual(["location.replace(next.url)", "location.replace(next.url)"]);
    for (const line of main.split("\n").filter((l: string) => l.includes("location.replace(next.url)"))) expect(line).toContain('if (next.kind === "hop")');
  });

  it("the mark of a click: only on the link, only where the way back is open, (the launcher knows the same mark: scripts/tests/test_rejoin_games.sh)", () => {
    for (const slug of REJOINS) expect(backUrl(LAUNCHER, slug, SID)).toBe(hopUrl(LAUNCHER, SID) + "#click");
    for (const slug of ["bounty-hunters", "shroom-world"]) expect(backUrl(LAUNCHER, slug, SID)).toBeUndefined(); // the launcher itself
    for (const bad of ["", "x", SID + "/.."]) expect(backUrl(LAUNCHER, "een", bad)).toBeUndefined();
    expect(afterNoTicket("een", SID, "", LAUNCHER, new Store(), 5)).toEqual({ kind: "hop", url: hopUrl(LAUNCHER, SID) }); // no mark: it counts as automatic
  });

  it("untrusted server text stays text", () => {
    const dom = miniDom();
    const status = dom.document.createElement("span");
    statusNotice(status as any, "<img src=x onerror=alert(1)>", LAUNCHER, undefined, dom.document as any);
    expect(status.children[0].textContent).toContain("<img");
    expect(status.children[0].innerHTML).toBe("");
  });

  it("main.ts puts refusals and a lost connection in the status slot, not the overlay; no Rejoin/Resume in the game", () => {
    const main = read("./main.ts");
    expect(main).not.toContain("showMessage");
    expect(main).not.toMatch(/Resume|"Rejoin/);
    expect(main).toContain('statusNotice(status, LOST_TEXT, LAUNCHER, backUrl(LAUNCHER, gi.slug, launch.sessionId ?? ""))');
    const at = main.indexOf("function refused(");
    const refusedFn = main.slice(at, main.indexOf("\n  }\n", at));
    expect(refusedFn).toContain("statusNotice(status");
    expect(refusedFn).not.toContain("overlay");
    expect(LOST_TEXT).toBe("Connection lost.");
    // opened again elsewhere: this page stops and says so, and never asks its way back in (the two would throw each other out for ever)
    expect(main).toMatch(/m\.type === "replaced"\) \{[^}]*?fatal = true;[^}]*statusNotice\(status, REPLACED_TEXT, LAUNCHER\);\n/);
  });
});

describe("R3: no ticket in a Referer", () => {
  it("every nginx location sends Referrer-Policy strict-origin-when-cross-origin", () => {
    const conf = read("../nginx.conf");
    const blocks = conf.split(/\n\s*location\s/).slice(1);
    expect(blocks.length).toBeGreaterThanOrEqual(9);
    for (const b of blocks) {
      expect(b.slice(0, b.indexOf("\n    }"))).toContain('add_header Referrer-Policy "strict-origin-when-cross-origin" always;');
    }
  });

  it("index.html sets the same policy", () => {
    expect(read("../index.html")).toContain('<meta name="referrer" content="strict-origin-when-cross-origin" />');
  });
});
