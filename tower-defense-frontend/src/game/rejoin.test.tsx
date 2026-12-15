// Rejoin standard item 9 for Tower Defense (docs/tech/rejoin.md R3, R5): reload with a used ticket -> exactly one hop;
// no `ticket` in the URL after hello but `session_id` (and ?q=low) kept: TD used to strip session_id too; the guard
// blocks a second hop within 30 s; a lost connection is a line in the HUD's message slot, nothing over the map; nginx
// sends Referrer-Policy.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
import { LAUNCHER_URL } from "./protocol";
import {
  ENDED_TEXT, HOP_FAILED_TEXT, HOP_GUARD_MS, LAUNCHER_LINK, LOST_TEXT, afterNoTicket, bootRejoin, dropTicket, hopUrl,
  isEnded, stripTicket,
} from "./rejoin";
import { MessageLine, messageNow } from "../ui/bars";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8") as string;
const SID = "0b6f3c1e-8a2d-4f5e-9c7b-1d2e3f4a5b6c";
const HOP = `https://matchmaker.loki-console.com/rejoin/${SID}`;

class Store {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
}

describe("R3: the ticket leaves the URL on hello, session_id stays", () => {
  it("stripTicket keeps the path, session_id and q=low", () => {
    expect(stripTicket(`https://towerdefense.loki-console.com/?ticket=abc.def&session_id=${SID}&q=low`))
      .toBe(`/?session_id=${SID}&q=low`);
    expect(stripTicket(`https://towerdefense.loki-console.com/?session_id=${SID}`)).toBeNull();
  });

  it("dropTicket calls history.replaceState once with the stripped URL", () => {
    const calls: unknown[][] = [];
    const hist = { replaceState: (...a: unknown[]) => { calls.push(a); } };
    expect(dropTicket({ href: `https://towerdefense.loki-console.com/?ticket=t&session_id=${SID}` }, hist)).toBe(true);
    expect(dropTicket({ href: `https://towerdefense.loki-console.com/?session_id=${SID}` }, hist)).toBe(false);
    expect(calls).toEqual([[null, "", `/?session_id=${SID}`]]);
  });

  it("App.tsx drops the ticket first thing on hello and no longer strips session_id", () => {
    const app = read("../App.tsx");
    const at = app.indexOf('if (msg.type === "hello") {');
    expect(app.slice(at).split("\n")[1].trim().startsWith("dropTicket()")).toBe(true);
    expect(app).not.toContain("window.history.replaceState");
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

  it("a load with session_id and no ticket hops once (main.tsx); with a ticket or a bad id it does not", () => {
    const s = new Store();
    expect(bootRejoin(`?ticket=t&session_id=${SID}`, LAUNCHER_URL, s, 5)).toEqual({ kind: "none" });
    expect(bootRejoin("?q=low", LAUNCHER_URL, s, 5)).toEqual({ kind: "none" });
    expect(bootRejoin("?session_id=https://evil.com", LAUNCHER_URL, s, 5)).toEqual({ kind: "none" });
    expect(bootRejoin(`?session_id=${SID}&q=low`, LAUNCHER_URL, s, 5)).toEqual({ kind: "hop", url: HOP });
    expect(bootRejoin(`?session_id=${SID}`, LAUNCHER_URL, s, 6)).toEqual({ kind: "notice", text: HOP_FAILED_TEXT });
    const main = read("../main.tsx");
    expect(main).toContain("bootRejoin(window.location.search, LAUNCHER_URL, sessionStorage, Date.now())");
    expect(main).toContain('if (boot.kind === "hop") nav.replace(boot.url);');
  });

  it("an ended game never hops", () => {
    const s = new Store();
    for (const m of ["This session is over.", "This game is gone.", "This game has ended."]) {
      expect(isEnded(m)).toBe(true);
      expect(afterNoTicket(SID, m, LAUNCHER_URL, s, 5)).toEqual({ kind: "notice", text: ENDED_TEXT });
    }
    expect(s.m.size).toBe(0);
  });

  it("only an error before hello is a refused ticket", () => {
    const app = read("../App.tsx");
    expect(app).toContain('} else if (msg.type === "error" && !welcomed) {');
    expect(app).toContain("afterNoTicket(sessionId, msg.message, LAUNCHER_URL, sessionStorage, Date.now())");
  });
});

describe("a lost connection lands in the HUD's message line, nothing over the map", () => {
  it("messageNow puts the lost line first, over toasts and banners", () => {
    expect(messageNow({ toast: "x", count: 2, countWave: "Wave 2", banner: { title: "B", sub: "" }, lost: LOST_TEXT }))
      .toEqual({ text: LOST_TEXT, kind: "warn" });
    expect(messageNow({ toast: null, count: null, countWave: "", banner: null, lost: null }).text).toBe("");
  });

  it("the message line shows the text and a launcher link (text only)", () => {
    const html = renderToStaticMarkup(<MessageLine text={LOST_TEXT} kind="warn" link={LAUNCHER_URL} />);
    expect(html).toContain('class="td-msg warn"');
    expect(html).toContain(`<span>${LOST_TEXT}</span>`);
    expect(html).toContain(`<a class="td-msg-link" href="${LAUNCHER_URL}">${LAUNCHER_LINK}</a>`);
    expect(renderToStaticMarkup(<MessageLine text="x" kind="normal" />)).not.toContain("<a");
  });

  it("App.tsx: the lost line goes to the top bar's MessageLine; no connection-lost screen, no Resume-from-launcher", () => {
    const app = read("../App.tsx");
    expect(app).toContain('const lost = conn === "closed" && snap?.phase !== "over";');
    expect(app).toContain("<MessageLine text={msgNow.text} kind={msgNow.kind} link={lost ? LAUNCHER_URL : undefined} />");
    expect(app).not.toMatch(/Connection lost<|Resume it from the launcher/);
    const top = app.slice(app.indexOf('<div className="topbar"'), app.indexOf("</div>", app.indexOf('<div className="topbar"')));
    expect(top).toContain("<MessageLine");
  });
});

describe("R3: no ticket in a Referer", () => {
  it("every nginx location sends Referrer-Policy strict-origin-when-cross-origin", () => {
    const blocks = read("../../nginx.conf").split(/\n\s*location\s/).slice(1);
    expect(blocks.length).toBeGreaterThanOrEqual(7);
    for (const b of blocks) {
      expect(b.slice(0, b.indexOf("\n    }"))).toContain('add_header Referrer-Policy "strict-origin-when-cross-origin" always;');
    }
  });

  it("index.html sets the same policy", () => {
    expect(read("../../index.html")).toContain('<meta name="referrer" content="strict-origin-when-cross-origin" />');
  });
});
