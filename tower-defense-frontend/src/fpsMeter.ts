// Every game shows its framerate at all times (owner, 2026-12-07: "all games must show the framerate at all times"),
// and its ping right next to it (owner, 2026-12-13: "just put ping next to framerate on the hud. do this in every
// game"; no lag banners or lag popups). A small fixed badge in the bottom-right corner: "60 FPS · 42 ms". The same file
// is copied into every game frontend (scripts/tests/test_shared_art.sh keeps the copies identical).

/** The framerate of the slowest frame of the last `windowMs` ms, never above the average (owner 8872185d: "it feels like
 *  the game is hitching but it says 60 fps": one 100 ms freeze in a second still averaged 55). */
export class FpsCounter {
  private frames: { end: number; ms: number }[] = [];
  private last: number | null = null;
  constructor(private readonly windowMs = 1000) {}

  /** Call once per frame with the frame's timestamp (ms). */
  tick(now: number) {
    if (this.last !== null && now > this.last) this.frames.push({ end: now, ms: now - this.last });
    this.last = now;
    while (this.frames.length && now - this.frames[0].end >= this.windowMs) this.frames.shift();
  }

  get fps(): number {
    let longest = 0;
    for (const f of this.frames) longest = Math.max(longest, f.ms);
    return longest > 0 ? 1000 / longest : 0;
  }
}

/** The badge's text, and its colour: green when smooth, amber when choppy, red when struggling. */
export function fpsLabel(fps: number): { text: string; color: string } {
  const v = Math.round(fps);
  return { text: `${v} FPS`, color: v >= 50 ? "#69db7c" : v >= 30 ? "#ffd43b" : "#ff6b6b" };
}

/** The ping's text and colour: green under 80 ms, amber under 160 ms, red above; grey "ping …" before the first pong. */
export function pingLabel(ms: number | null): { text: string; color: string } {
  if (ms === null) return { text: "ping …", color: "#9aa0b8" };
  const v = Math.round(ms);
  return { text: `${v} ms`, color: v < 80 ? "#69db7c" : v < 160 ? "#ffd43b" : "#ff6b6b" };
}

/** Smoothed round trip from {type: "ping", t} / {type: "pong", t} pairs (pure logic, unit-tested). */
export class PingMeter {
  ping: number | null = null;
  private sent = new Map<number, number>(); // ping id -> time it went out
  private nextId = 1;

  /** A new ping to send; returns its id (the `t` field). */
  nextPing(now: number): number {
    const id = this.nextId++;
    this.sent.set(id, now);
    for (const [k, t] of this.sent) if (now - t > 30000) this.sent.delete(k); // never answered
    return id;
  }

  /** A pong arrived: unknown ids are ignored. */
  pong(id: unknown, now: number) {
    const t0 = typeof id === "number" ? this.sent.get(id) : undefined;
    if (t0 === undefined) return;
    this.sent.delete(id as number);
    const rtt = Math.max(0, now - t0);
    this.ping = this.ping === null ? rtt : this.ping + 0.3 * (rtt - this.ping);
  }
}

export const PING_EVERY = 1000;

// the badge's ping: undefined = this page measures none (no game socket), null = waiting for the first pong
let shownPing: number | null | undefined;

/** The page's ping (ms), or null while waiting for the first answer. The badge shows it from its next update. */
export function setPing(ms: number | null) {
  shownPing = ms;
}

const PONG = /^\{\s*"type"\s*:\s*"pong"/;

/** Pings the game server over `ws` every second and shows the round trip on the badge. The server answers
 *  {type: "ping", t} with {type: "pong", t} at once. Returns a function that stops it. */
export function watchPing(ws: WebSocket): () => void {
  const meter = new PingMeter();
  setPing(null);
  const onMessage = (e: MessageEvent) => {
    if (typeof e.data !== "string" || !PONG.test(e.data.slice(0, 24))) return; // never parse a big snapshot
    try {
      const m = JSON.parse(e.data);
      if (m?.type === "pong") { meter.pong(m.t, performance.now()); setPing(meter.ping); }
    } catch { /* not ours */ }
  };
  ws.addEventListener("message", onMessage);
  const timer = setInterval(() => {
    if (ws.readyState === 1) ws.send( // 1: WebSocket.OPEN
      JSON.stringify({ type: "ping", t: meter.nextPing(performance.now()) }));
  }, PING_EVERY);
  return () => { clearInterval(timer); ws.removeEventListener("message", onMessage); };
}

/** Puts the badge on the page and keeps it updated (4 times a second). Returns a function that removes it. */
export function mountFps(parent: HTMLElement = document.body): () => void {
  const el = document.createElement("div");
  el.setAttribute("data-fps", "");
  el.title = "Framerate (slowest frame of the last second) · round trip to the game server (ping)";
  el.style.cssText = "position:fixed;right:6px;bottom:6px;z-index:2147483647;pointer-events:none;display:flex;gap:6px;" +
    "font:600 11px/1 ui-monospace,Menlo,Consolas,monospace;padding:3px 6px;border-radius:4px;background:rgba(0,0,0,.55);" +
    "white-space:nowrap";
  const fpsEl = document.createElement("span");
  fpsEl.style.cssText = "display:inline-block;width:7ch;text-align:right"; // fixed widths: the badge never resizes
  const pingEl = document.createElement("span");
  pingEl.setAttribute("data-ping", "");
  pingEl.style.cssText = "display:none;width:7ch;text-align:right";
  el.append(fpsEl, pingEl);
  parent.append(el);
  const counter = new FpsCounter();
  let shown = 0, raf = 0;
  const loop = (now: number) => {
    counter.tick(now);
    if (now - shown > 250) {
      shown = now;
      const f = fpsLabel(counter.fps);
      fpsEl.textContent = f.text;
      fpsEl.style.color = f.color;
      if (shownPing !== undefined) {
        const p = pingLabel(shownPing);
        pingEl.style.display = "inline-block";
        pingEl.textContent = p.text;
        pingEl.style.color = p.color;
      }
    }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); el.remove(); };
}
