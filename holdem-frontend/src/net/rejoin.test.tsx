// @vitest-environment jsdom
// Rejoin standard item 9 for Hold'em (docs/tech/rejoin.md R3, R5): reload with a used ticket -> exactly one hop; no
// `ticket` in the URL after hello but `session_id` kept (and the socket stays open); the guard blocks a second hop
// within 30 s; notices land in the top bar's message line, nothing over the table; nginx sends Referrer-Policy.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
import App from "../App";
import { mountApp, type Mounted } from "../testkit/mountApp";
import { hello, state, table } from "../testkit/fixtures";
import { LAUNCHER_URL } from "./protocol";
import {
  ENDED_TEXT, HOP_FAILED_TEXT, HOP_GUARD_MS, afterNoTicket, bootRejoin, dropTicket, hopUrl, isEnded, nav, stripTicket,
} from "./rejoin";

const SID = "0b6f3c1e-8a2d-4f5e-9c7b-1d2e3f4a5b6c";
const HOP = `https://matchmaker.loki-console.com/rejoin/${SID}`;
const read = (rel: string): string => readFileSync(rel, "utf8"); // vitest runs in holdem-frontend

class Store {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

let hops: string[];
beforeEach(() => {
  hops = [];
  vi.spyOn(nav, "replace").mockImplementation((u: string) => { hops.push(u); });
  sessionStorage.clear();
});
afterEach(() => { vi.restoreAllMocks(); });

describe("R3: the ticket leaves the URL on hello, session_id stays", () => {
  it("stripTicket keeps the path and session_id", () => {
    expect(stripTicket(`https://holdem.loki-console.com/?ticket=abc.def&session_id=${SID}`)).toBe(`/?session_id=${SID}`);
    expect(stripTicket(`https://holdem.loki-console.com/?session_id=${SID}`)).toBeNull();
  });

  it("dropTicket calls history.replaceState once with the stripped URL", () => {
    const calls: unknown[][] = [];
    const hist = { replaceState: (...a: unknown[]) => { calls.push(a); } };
    expect(dropTicket({ href: `https://holdem.loki-console.com/?ticket=t&session_id=${SID}` }, hist)).toBe(true);
    expect(dropTicket({ href: `https://holdem.loki-console.com/?session_id=${SID}` }, hist)).toBe(false);
    expect(calls).toEqual([[null, "", `/?session_id=${SID}`]]);
  });

  it("the game page drops the ticket on hello and keeps its socket", () => {
    const m: Mounted = mountApp(`/?ticket=abc&session_id=${SID}`);
    expect(m.ws.url).toContain("ticket=abc");
    m.emit(hello(), state(1, table({ players: 2 })));
    expect(window.location.search).toBe(`?session_id=${SID}`);
    expect(m.ws.readyState).toBe(1); // the URL change didn't close it
    expect(m.$("main.main")).not.toBeNull();
    expect(hops).toEqual([]);
    m.unmount();
  });

  it("App.tsx drops the ticket first thing on hello", () => {
    const app = read("src/App.tsx");
    const at = app.indexOf('if (m.type === "hello") {');
    expect(app.slice(at).split("\n")[1].trim().startsWith("dropTicket()")).toBe(true);
    expect(at).toBeLessThan(app.indexOf("dispatch(m)"));
  });
});

describe("R5: one hop to the launcher's /rejoin/<id>, guarded", () => {
  it("the hop URL is the launcher origin + /rejoin/ + a UUID, nothing else", () => {
    expect(hopUrl(LAUNCHER_URL, SID)).toBe(HOP);
    for (const bad of ["", "abc", `${SID}/../x`, "https://evil.com", SID.toUpperCase(), `${SID}?x=1`]) {
      expect(hopUrl(LAUNCHER_URL, bad)).toBeNull();
    }
  });

  it("reload with a used ticket -> exactly one hop; a second within 30 s -> the notice", () => {
    const s = new Store();
    expect(afterNoTicket(SID, "Ticket already used.", LAUNCHER_URL, s, 1_000_000)).toEqual({ kind: "hop", url: HOP });
    expect(afterNoTicket(SID, "Ticket already used.", LAUNCHER_URL, s, 1_000_000 + HOP_GUARD_MS - 1))
      .toEqual({ kind: "notice", text: HOP_FAILED_TEXT });
    expect(afterNoTicket(SID, "", LAUNCHER_URL, s, 1_000_000 + HOP_GUARD_MS).kind).toBe("hop");
  });

  it("a load with session_id and no ticket hops once (main.tsx), with a ticket it doesn't", () => {
    const s = new Store();
    expect(bootRejoin(`?ticket=t&session_id=${SID}`, LAUNCHER_URL, s, 5)).toEqual({ kind: "none" });
    expect(bootRejoin("", LAUNCHER_URL, s, 5)).toEqual({ kind: "none" });
    expect(bootRejoin(`?session_id=${SID}`, LAUNCHER_URL, s, 5)).toEqual({ kind: "hop", url: HOP });
    expect(bootRejoin(`?session_id=${SID}`, LAUNCHER_URL, s, 6)).toEqual({ kind: "notice", text: HOP_FAILED_TEXT });
    expect(bootRejoin("?session_id=https://evil.com", LAUNCHER_URL, s, 5)).toEqual({ kind: "none" });
    const main = read("src/main.tsx");
    expect(main).toContain("bootRejoin(window.location.search, LAUNCHER_URL, sessionStorage, Date.now())");
    expect(main).toContain('if (boot.kind === "hop") nav.replace(boot.url);');
  });

  it("an ended game never hops", () => {
    const s = new Store();
    for (const msg of ["This session is over.", "This game is gone.", "This game has ended."]) {
      expect(isEnded(msg)).toBe(true);
      expect(afterNoTicket(SID, msg, LAUNCHER_URL, s, 5)).toEqual({ kind: "notice", text: ENDED_TEXT });
    }
    expect(s.m.size).toBe(0);
  });

  it("the page: a refused ticket hops once; the second refusal shows the notice in place of the table", () => {
    const m1 = mountApp(`/?ticket=used&session_id=${SID}`);
    m1.emit({ type: "error", message: "Ticket already used.", fatal: true });
    expect(hops).toEqual([HOP]);
    m1.unmount();
    const m2 = mountApp(`/?ticket=used&session_id=${SID}`);
    m2.emit({ type: "error", message: "Ticket already used.", fatal: true });
    expect(hops).toEqual([HOP]); // still one
    expect(m2.el.textContent).toContain(HOP_FAILED_TEXT);
    expect(m2.el.querySelector(`a[href="${LAUNCHER_URL}"]`)).not.toBeNull();
    m2.unmount();
  });

  it("the page: an ended game says so, no hop; a fatal error after hello never hops", () => {
    const m1 = mountApp(`/?ticket=t&session_id=${SID}`);
    m1.emit({ type: "error", message: "This session is over.", fatal: true });
    expect(hops).toEqual([]);
    expect(m1.el.textContent).toContain(ENDED_TEXT);
    m1.unmount();
    const m2 = mountApp(`/?ticket=t&session_id=${SID}`);
    m2.emit(hello(), state(1, table({ players: 2 })));
    m2.emit({ type: "error", message: "Something broke.", fatal: true });
    expect(hops).toEqual([]);
    expect(m2.$("header.top .msg-line")!.textContent).toContain("Something broke."); // the HUD's message line
    expect(m2.$("main.main")!.textContent).not.toContain("Something broke.");
    m2.unmount();
  });

  it("a load that didn't hop shows why, with the launcher link", () => {
    const el = document.createElement("div");
    document.body.append(el);
    const root = createRoot(el);
    act(() => root.render(<App notice={HOP_FAILED_TEXT} />));
    expect(el.textContent).toContain(HOP_FAILED_TEXT);
    expect(el.querySelector(`a[href="${LAUNCHER_URL}"]`)).not.toBeNull();
    act(() => root.unmount());
    el.remove();
  });
});

describe("R3: no ticket in a Referer", () => {
  it("every nginx location sends Referrer-Policy strict-origin-when-cross-origin", () => {
    const blocks = read("nginx.conf").split(/\n\s*location\s/).slice(1);
    expect(blocks.length).toBeGreaterThanOrEqual(6);
    for (const b of blocks) {
      expect(b.slice(0, b.indexOf("\n    }"))).toContain('add_header Referrer-Policy "strict-origin-when-cross-origin" always;');
    }
  });

  it("index.html sets the same policy", () => {
    expect(read("index.html")).toContain('<meta name="referrer" content="strict-origin-when-cross-origin" />');
  });
});
