import { describe, expect, it, vi } from "vitest";
import { FpsCounter, PING_EVERY, PingMeter, fpsLabel, pingLabel, watchPing } from "./fpsMeter";

describe("framerate badge (owner: every game shows its framerate at all times)", () => {
  it("counts frames over the last second", () => {
    const c = new FpsCounter();
    for (let i = 0; i <= 60; i++) c.tick(i * (1000 / 60));
    expect(c.fps).toBeCloseTo(60, 0);
    for (let i = 1; i <= 30; i++) c.tick(1000 + i * (1000 / 30)); // drops to 30
    expect(c.fps).toBeLessThan(45);
  });

  it("reads green, amber or red", () => {
    expect(fpsLabel(59.6)).toEqual({ text: "60 FPS", color: "#69db7c" });
    expect(fpsLabel(40).color).toBe("#ffd43b");
    expect(fpsLabel(12).color).toBe("#ff6b6b");
  });
});

describe("ping next to the framerate (owner 2026-12-13: ping next to framerate in every game)", () => {
  it("reads 'ping …' before the first answer, then ms in green, amber or red", () => {
    expect(pingLabel(null).text).toBe("ping …");
    expect(pingLabel(41.6)).toEqual({ text: "42 ms", color: "#69db7c" });
    expect(pingLabel(120).color).toBe("#ffd43b");
    expect(pingLabel(250).color).toBe("#ff6b6b");
  });

  it("measures the round trip from its own pings, smoothed, and ignores unknown pongs", () => {
    const m = new PingMeter();
    const a = m.nextPing(1000);
    m.pong(999, 1100); // not ours
    expect(m.ping).toBeNull();
    m.pong(a, 1200);
    expect(m.ping).toBe(200);
    m.pong(a, 1300); // answered already
    expect(m.ping).toBe(200);
    const b = m.nextPing(2000);
    m.pong(b, 2050);
    expect(m.ping).toBeCloseTo(200 + 0.3 * (50 - 200));
  });
});

describe("watchPing: any game socket", () => {
  it("sends {type: ping, t} every second while open, reads the pong, and stops when told", () => {
    vi.useFakeTimers();
    const sent: any[] = [];
    let onMessage: ((e: any) => void) | null = null;
    const ws: any = { readyState: 1, send: (s: string) => sent.push(JSON.parse(s)),
      addEventListener: (_k: string, f: any) => { onMessage = f; }, removeEventListener: () => { onMessage = null; } };
    const stop = watchPing(ws);
    vi.advanceTimersByTime(PING_EVERY);
    expect(sent).toEqual([{ type: "ping", t: 1 }]);
    onMessage!({ data: JSON.stringify({ type: "pong", t: 1 }) });
    onMessage!({ data: '{"type": "pong" broken' }); // ignored, no throw
    onMessage!({ data: JSON.stringify({ type: "snap", note: "pong" }) }); // a snapshot is never parsed for a pong
    ws.readyState = 3; // closed: nothing sent
    vi.advanceTimersByTime(PING_EVERY);
    expect(sent).toHaveLength(1);
    stop();
    expect(onMessage).toBeNull();
    vi.useRealTimers();
  });
});
