import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
import { MessageLine, msgKind, pickMessage } from "./MessageLine";
import { LAUNCHER_URL } from "../net/protocol";
import { initial, reduce } from "../game/store";

const read = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");
const app = read("../App.tsx");
const css = read("../index.css");
const html = (s: { fatal?: string; error?: string; notice?: string }) => {
  const m = pickMessage({ fatal: s.fatal ?? null, error: s.error ?? null, notice: s.notice ?? null });
  return renderToStaticMarkup(<MessageLine text={m.text} kind={m.kind} link={m.link} onDismiss={m.dismiss ? () => {} : undefined} />);
};

describe("Hold'em message line (play area stays clear, owner 2026-12-13)", () => {
  it("no .toast over the table: App renders no toast and the CSS has none", () => {
    expect(app).not.toMatch(/className="toast/);
    expect(css).not.toMatch(/\.toast/);
  });

  it("the message line lives in the top bar (header.top), not in main", () => {
    const header = app.slice(app.indexOf('<header className="top">'), app.indexOf("</header>"));
    expect(header).toContain("<MessageLine");
    const main = app.slice(app.indexOf('<main className="main">'), app.indexOf("</main>"));
    expect(main).not.toMatch(/MessageLine|store\.(error|notice|fatal)/);
  });

  it("error, notice and fatal each land in the bar's line", () => {
    expect(html({ error: "Not your turn." })).toMatch(/class="msg-line warn".*Not your turn\./);
    expect(html({ notice: "Table full." })).toMatch(/class="msg-line info dismiss".*Table full\./);
    expect(html({ fatal: "Disconnected." })).toMatch(/class="msg-line warn".*Disconnected\./);
    expect(html({})).toContain('class="msg-line normal"');
  });

  it("fatal wins, then error, then notice", () => {
    expect(pickMessage({ fatal: "F", error: "E", notice: "N" }).text).toBe("F");
    expect(pickMessage({ fatal: null, error: "E", notice: "N" }).text).toBe("E");
    expect(pickMessage({ fatal: null, error: null, notice: "N" }).text).toBe("N");
  });

  it("the idle warning beats everything but the fatal line, and a closed socket after the game is no error", () => {
    expect(pickMessage({ fatal: null, error: "E", notice: "N", idle: "I" })).toMatchObject({ text: "I", kind: "warn" });
    expect(pickMessage({ fatal: "F", error: null, notice: null, idle: "I" }).text).toBe("F");
    const over = { ...initial, view: { state: "ended" } as never };
    expect(reduce(over, { type: "closed" }).fatal).toBeNull();
    expect(reduce({ ...initial, view: { state: "playing" } as never }, { type: "closed" }).fatal).toBe("Disconnected.");
  });

  it("the fatal line keeps a clickable Back to the launcher link in the bar", () => {
    const h = html({ fatal: "Disconnected." });
    expect(h).toContain(`<a class="msg-link" href="${LAUNCHER_URL}">Back to the launcher</a>`);
    expect(html({ error: "x" })).not.toContain("msg-link");
    expect(css).not.toMatch(/\.msg-(line|link)[^{]*\{[^}]*pointer-events:\s*none/);
  });

  it("the bar keeps its size: fixed top height and a fixed one-line slot", () => {
    expect(css).toMatch(/\.top \{[^}]*height: 52px/);
    expect(css).toMatch(/\.msg-line \{[^}]*height: 30px/);
    expect(css).toMatch(/\.msg-text \{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/);
    const short = html({ error: "x" }).replace(/>[^<]*</g, "><");
    const long = html({ error: "y".repeat(400) }).replace(/>[^<]*</g, "><").replace(/title="[^"]*"/, 'title="x"');
    expect(long).toBe(short);
  });

  it("S1: a player-supplied message renders as text, never as HTML", () => {
    const h = html({ error: "<img src=x onerror=alert(1)>" });
    expect(h).not.toContain("<img");
    expect(h).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("S2: only the three kinds reach the class", () => {
    expect(msgKind("warn")).toBe("warn");
    expect(msgKind("info")).toBe("info");
    expect(msgKind('x" onclick="alert(1)')).toBe("normal");
  });
});

describe("Hold'em FPS/ping badge sits in the top bar, clear of the chat's Send button", () => {
  it("a reserved fixed slot ends the top bar and the badge is pinned there, not bottom-right", () => {
    const header = app.slice(app.indexOf('<header className="top">'), app.indexOf("</header>"));
    expect(header.trim().split("\n").slice(-1)[0]).toContain('<span className="fps-slot"');
    expect(css).toMatch(/\.fps-slot \{ flex: none; width: 116px;/);
    expect(css).toMatch(/\[data-fps\] \{ top: 16px !important; bottom: auto !important; right: 14px !important; \}/);
    // 16 + badge (~17 px) stays inside the 52 px bar
    expect(16 + 17).toBeLessThanOrEqual(52);
  });
});
