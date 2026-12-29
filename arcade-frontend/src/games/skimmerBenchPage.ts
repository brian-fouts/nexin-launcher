// The bench page (?bench=1; v2 step 5, tech B2/V6): Skimmer Skirmish's real client fed a synthetic 12-ship match on
// the Ley Crossing grid at 15 Hz, no server, with window.__skimPerf on. Driven by scripts/skimmer-bench.mjs (headless
// Chrome, muted, 4x CPU throttle). &me=x,y parks your ship there (a look at the platform edge). &power=1 (tech PW26):
// the power-ups mode at its fullest, 24 ships with 4 gas clouds and 4 wells on the screen.
import skimmer from "./skimmer";
import { DT, PHYS, TileGrid, moveSkiff } from "./skimmerLogic";
import trace from "./skimmerTrace.fixture.json";

const T = 32;
/** The mode's keys of `static` (skimmer.py POWER) and of view `k` round (cx, cy): new clouds and wells all the time (each
 *  lives 5 s, so their wall-cut shapes are made during the run), shots, canisters, bursts and pick-ups. */
export const BENCH_POWER = { spots: [[0, 0, 24], [0, 0, 24]], ids: ["speed", "armor", "health", "emp", "gas", "gravity"],
  n: { speed: { time: 900, factor: 1.6 }, armor: { time: 900, hull: 50 }, health: { time: 900, hull: 50 }, emp: { time: 900, max: 1, off: 150, speed: 400 },
    gas: { time: 900, max: 2, life: 150 }, gravity: { time: 900, max: 2, life: 90 } } };
export function benchPower(k: number, cx: number, cy: number) {
  const zone = (i: number, life: number) => { const at = k + i * 19, n = Math.floor(at / 75), age = (at % 75) * 2; return { id: 9000 + n * 8 + i, left: Math.max(1, life - age), n }; };
  const at = (i: number, n: number, r: number) => [Math.round(cx + Math.cos(i * 1.57 + n) * r * 1.5), Math.round(cy + Math.sin(i * 1.57 + n) * r * 0.7)];
  const gz = [0, 1, 2, 3].map((i) => { const z = zone(i, 150), [x, y] = at(i, z.n, 130); return [z.id, x, y, i % 2, z.left]; });
  const gw = [4, 5, 6, 7].map((i) => { const z = zone(i, 150), [x, y] = at(i, z.n, 90); return [z.id, x, y, i % 2, z.left > 142 ? z.left - 142 : 0, Math.min(90, z.left)]; });
  const em = [0, 1, 2, 3].map((i) => [600 + i, cx - 200 + ((k * 27 + i * 90) % 400), cy - 60 + i * 40, 0, i % 2]);
  const cn = [0, 1, 2, 3].map((i) => { const f = (k + i * 4) % 15, n = Math.floor((k + i * 4) / 15), y = cy - 90 + i * 60; return [20000 + n * 4 + i, cx - 180 + f * 16, y, 240, 0, i % 2, cx + 60, y, i % 2]; });
  const ev: any[] = [];
  if (k % 10 === 3) ev.push({ k: "emph", pid: "p1", x: Math.round(cx - 60), y: Math.round(cy + 30), tm: 1 });
  if (k % 30 === 5) ev.push({ k: "pick", pid: "p2", x: Math.round(cx + 80), y: Math.round(cy - 40) });
  const w = 900 - k % 890;
  return { view: { pw: [[0, 3], [1, 4]], em, cn, gz, gw }, ev, me: { b: w, a: [50, w], h: [30, w], w: [[3, 1, 0, w], [4, 1, (k % 100) / 100, w], [5, 2, 0, w]] } };
}
export function benchPage(app: HTMLElement) {
  document.title = "Skimmer Skirmish bench";
  const q = new URLSearchParams(location.search);
  const rp = q.get("replay");
  if (rp) { void replayPage(app, rp); return; }
  if (q.get("hitch")) { hitchPage(app, q); return; }
  const park = q.get("me")?.split(",").map(Number);
  const grid: string[] = trace.pieces.grid;
  const find = (ch: string) => { for (let y = 0; y < grid.length; y++) { const x = grid[y].indexOf(ch); if (x >= 0) return [x * T + T / 2, y * T + T / 2]; } return [0, 0]; };
  const W = grid[0].length * T, H = grid.length * T;
  const stat = { arena: "Bench", tile: T, grid, w: W, h: H, stands: [find("1"), find("2")], base_zone: 6, capture_r: 48,
    teams: ["Ember", "Verdigris"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5,
    causes: { bolt: { name: "laser", counter: "Strafe across its line" } },
    special_ids: ["ricochet", "seeker", "grenade"],
    specials: Object.fromEntries(["ricochet", "seeker", "grenade"].map((id) => [id, { name: id, cd: 0.6, regen: 9, max: 3, strength: "Placeholder.", weak: "placeholder." }])) };
  const power = !!q.get("power"), n = power ? 24 : 12;
  if (power) Object.assign(stat, { pw: { ...BENCH_POWER, spots: [[W / 2 + 120, H / 2 - 60, 24], [W / 2 - 120, H / 2 + 60, 24]] } });
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  const client = skimmer({ canvas, g2, hud, send: () => {}, meId: "p0", role: "player", toast: () => {} } as any);
  let k = 0;
  const ships = () => Array.from({ length: n }, (_, i) => {
    const a = k / 15 * 0.6 + i * 0.52, r = power ? (i ? 60 + (i % 4) * 35 : 0) : 120 + (i % 4) * 60; // power: all on your screen, you in the middle
    const x = i === 0 && park ? park[0] : W / 2 + Math.cos(a) * r * 1.6, y = i === 0 && park ? park[1] : H / 2 + Math.sin(a) * r * 0.7;
    return { id: `p${i}`, tm: i % 2, x, y, vx: -Math.sin(a) * 200, vy: Math.cos(a) * 90, hd: 0, a: a + 1.57, hp: 60 + (i * 7) % 40,
      ...(power && i % 3 === 0 ? { ar: 1 } : {}), ...(power && i % 5 === 1 ? { ds: 1 } : {}) };
  });
  const push = () => {
    const s = ships(), me = s[0];
    const b = s.slice(0, 8).map((p, i) => [100 + i + k * 8, p.x + 30, p.y, 600 * Math.cos(p.a), 600 * Math.sin(p.a), p.tm]);
    // specials in flight: ricochets, missiles and grenades (owner rules 14-16)
    const r = s.slice(0, 6).map((p, i) => [300 + i + k * 6, p.x - 30, p.y + 10, 800 * Math.sin(p.a), -800 * Math.cos(p.a), p.tm]);
    const w = s.slice(6, 10).map((p, i) => [500 + i + k * 4, p.x, p.y - 30, p.a, p.tm]);
    const gr = s.slice(10, 12).map((p, i) => [700 + i + k * 2, p.x + 20, p.y + 20, 400, 0, p.tm]);
    const view = { t: 600 - k / 15, score: [1, 0], s, b, r, w, g: gr,
      fl: [{ tm: 0, st: "home", x: stat.stands[0][0], y: stat.stands[0][1], w: 0 }, { tm: 1, st: "home", x: stat.stands[1][0], y: stat.stands[1][1], w: 0 }],
      board: s.map((p) => ({ id: p.id, n: p.id, tm: p.tm, k: 0, d: 0, c: 0, bot: true })), ev: [], bv: 1,
      me: { id: "p0", tm: 0, alive: true, rs: 0, hp: me.hp, mana: 70, k: 0, d: 0, c: 0, fl: -1, seq: 0, vx: 0, vy: 0, x: me.x, y: me.y, base: false, sh: 0, sp: "seeker", ch: [2, 1, 0], rf: [0, 0.4, 0.7] } };
    const ev: any[] = k % 45 === 1 ? [{ k: "kill", x: me.x, y: me.y, tm: 1, v: "p3", by: "p2", bt: 0, w: "bolt" }] : [];
    if (k % 15 === 7) ev.push({ k: "burst", x: me.x + 90, y: me.y, tm: 1, a: 0.3, r: Array.from({ length: 16 }, (_, i) => 60 + (i * 37) % 80) });
    const pw = power ? benchPower(k, me.x, me.y) : null;
    if (pw) { Object.assign(view, pw.view); Object.assign(view.me, { pw: pw.me }); ev.push(...pw.ev); }
    client.state({ ...view, ev }, [], k === 0 ? stat : undefined, performance.now());
    k++;
  };
  push();
  setInterval(push, 1000 / 15);
  const frame = (now: number) => { client.frame(now); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}

/** &replay=<url> (art reviews): a recorded server match ({me, static, frames: views at 15 Hz} from the real Game with
 *  bots) played through the real client as that player's screen, looping. */
async function replayPage(app: HTMLElement, url: string) {
  const data = await (await fetch(url)).json();
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const client = skimmer({ canvas, g2: canvas.getContext("2d")!, hud, send: () => {}, meId: data.me, role: "spectator", toast: () => {} } as any);
  let i = 0;
  setInterval(() => {
    client.state(data.frames[i % data.frames.length], [], i === 0 ? data.static : undefined, performance.now());
    i++;
  }, 1000 / 15);
  const frame = (now: number) => { client.frame(now); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}

/** What the hitch run measures (scripts/skimmer-hitch.mjs prints it), one entry per frame once play is steady. */
export interface HitchLog {
  /** frame time (ms) */ dt: number[];
  /** your own ship: px the camera moved this frame, less what full speed covers in that time */ own: number[];
  /** another ship flying straight at the same speed: px it moved on the map this frame */ other: number[];
  /** how late each view was when the page got to it (ms; a busy page) */ wait: number[];
  /** the longest frame before that: the arena and its art are built once, at the start (ms) */ load: number;
  done: boolean;
}

/** &hitch=1&rtt=100&jitter=0&late=0&s=20 (owner 8872185d: "it feels like the game is hitching but it says 60 fps"): the
 *  real client against the real movement rules on a made-up network, flying straight right for `s` seconds with D held.
 *  `rtt`: round trip (ms); `jitter`: each packet up to this much later (ms); `late`: every 30th view this much later
 *  (ms). Packets never overtake each other. The server is worked out from the clock, so a slow page doesn't slow it. */
function hitchPage(app: HTMLElement, q: URLSearchParams) {
  const num = (k: string, d: number) => { const v = Number(q.get(k) ?? d); return Number.isFinite(v) ? v : d; };
  const rtt = num("rtt", 100), jitter = num("jitter", 0), late = num("late", 0), secs = num("s", 20);
  const cols = Math.ceil((PHYS.speed * (secs + 12) + 1200) / T), rows = 26;
  const grid = Array.from({ length: rows }, (_, y) => (y % (rows - 1) ? "#" + ".".repeat(cols - 2) + "#" : "#".repeat(cols)));
  const tiles = new TileGrid(grid), w = cols * T, h = rows * T;
  const stat = { arena: "Hitch", tile: T, grid, w, h, stands: [[80, 80], [w - 80, h - 80]], base_zone: 6, capture_r: 48,
    teams: ["Red", "Green"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, causes: {}, special_ids: [], specials: {} };
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  const text = g2.fillText.bind(g2);
  let otherX = NaN; // where the other ship's name (so the ship) was drawn this frame
  g2.fillText = (t: string, x: number, y: number) => { if (t === "p1") otherX = x; text(t, x, y); };
  let seed = 7;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const t0 = performance.now();
  const up: { at: number; m: any }[] = [], down: { at: number; v: any }[] = [];
  let upAt = 0, downAt = 0, fed = false, start = 0;
  const send = (m: any) => {
    upAt = Math.max(upAt, performance.now() + rtt / 2 + rnd() * jitter);
    up.push({ at: upAt, m });
  };
  const client = skimmer({ canvas, g2, hud, send, meId: "p0", role: "player", toast: () => {} } as any);
  const srv = { x: 500, y: h / 2, vx: 0, vy: 0 }, bot = { x: 560, y: h / 2 - 90, vx: 0, vy: 0 };
  let seq = 0, mx = 0, my = 0, tick = 0, views = 0;
  const log: HitchLog = { dt: [], own: [], other: [], wait: [], load: 0, done: false };
  (window as any).__hitch = log;
  const row = (id: string, tm: number, b: typeof srv) => ({ id, tm, x: Math.round(b.x), y: Math.round(b.y), vx: Math.round(b.vx), vy: Math.round(b.vy), hd: 0 });
  const board = ["p0", "p1"].map((id, i) => ({ id, n: id, tm: i, k: 0, d: 0, c: 0 }));
  const fl = [0, 1].map((t) => ({ tm: t, st: "home", x: stat.stands[t][0], y: stat.stands[t][1], w: 0 }));
  const serve = () => {
    const now = performance.now();
    for (; t0 + tick * DT * 1000 <= now; tick++) {
      const at = t0 + tick * DT * 1000;
      while (up.length && up[0].at <= at) { const { m } = up.shift()!; seq = m.seq; mx = m.mx; my = m.my; }
      moveSkiff(srv, mx, my, PHYS.speed, tiles);
      moveSkiff(bot, 1, 0, PHYS.speed, tiles);
      if (tick % 2) continue; // views at 15 Hz
      const v = { t: 600, score: [0, 0], s: [{ ...row("p0", 0, srv), hp: 100 }, { ...row("p1", 1, bot), hl: 4 }], b: [], r: [], w: [], g: [], d: [],
        fl, board, ev: [], bv: 1,
        me: { id: "p0", tm: 0, alive: true, rs: 0, hp: 100, mana: 100, k: 0, d: 0, c: 0, fl: -1, seq, vx: srv.vx, vy: srv.vy, x: Math.round(srv.x * 10) / 10, y: Math.round(srv.y * 10) / 10, base: false, sh: 0, sp: "", ch: [], rf: [] } };
      views++;
      downAt = Math.max(downAt, at + rtt / 2 + rnd() * jitter + (late && views % 30 === 0 ? late : 0));
      down.push({ at: downAt, v });
    }
    while (down.length && down[0].at <= now) {
      const d = down.shift()!;
      if (start && now > start) log.wait.push(now - d.at);
      client.state(d.v, [], fed ? undefined : stat, now);
      fed = true;
    }
  };
  setInterval(serve, 4);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "d", code: "KeyD" }));
  const perf = (window as any).__skimPerf;
  let last = 0, cx = NaN, ox = NaN, frames = 0;
  const frame = (now: number) => {
    client.frame(now);
    const dt = now - last, x = perf.cam.x;
    if (fed && ++frames === 60) start = now + 2000; // loaded and drawing: two more seconds to settle
    if (start && now >= start + secs * 1000) log.done = true;
    else if (!start || now <= start) { if (last) log.load = Math.max(log.load, dt); }
    else { log.dt.push(dt); log.own.push(x - cx - (PHYS.speed * dt) / 1000); log.other.push(otherX - ox); }
    last = now; cx = x; ox = otherX;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
