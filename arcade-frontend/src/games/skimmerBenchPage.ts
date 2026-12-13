// The bench page (?bench=1; v2 step 5, tech B2/V6): Skimmer Skirmish's real client fed a synthetic 12-ship match on
// the Ley Crossing grid at 15 Hz, no server, with window.__skimPerf on. Driven by scripts/skimmer-bench.mjs (headless
// Chrome, muted, 4x CPU throttle). &me=x,y parks your ship there (a look at the platform edge).
import skimmer from "./skimmer";
import trace from "./skimmerTrace.fixture.json";

const T = 32;
export function benchPage(app: HTMLElement) {
  document.title = "Skimmer Skirmish bench";
  const q = new URLSearchParams(location.search);
  const rp = q.get("replay");
  if (rp) { void replayPage(app, rp); return; }
  const park = q.get("me")?.split(",").map(Number);
  const grid: string[] = trace.pieces.grid;
  const find = (ch: string) => { for (let y = 0; y < grid.length; y++) { const x = grid[y].indexOf(ch); if (x >= 0) return [x * T + T / 2, y * T + T / 2]; } return [0, 0]; };
  const W = grid[0].length * T, H = grid.length * T;
  const stat = { arena: "Bench", tile: T, grid, w: W, h: H, stands: [find("1"), find("2")], base_zone: 6, capture_r: 48,
    teams: ["Ember", "Verdigris"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5,
    causes: { bolt: { name: "laser", counter: "Strafe across its line" } },
    special_ids: ["ricochet", "seeker", "grenade"],
    specials: Object.fromEntries(["ricochet", "seeker", "grenade"].map((id) => [id, { name: id, cd: 0.6, regen: 9, max: 3, strength: "Placeholder.", weak: "placeholder." }])) };
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  const client = skimmer({ canvas, g2, hud, send: () => {}, meId: "p0", role: "player", toast: () => {} } as any);
  let k = 0;
  const ships = () => Array.from({ length: 12 }, (_, i) => {
    const a = k / 15 * 0.6 + i * 0.52, r = 120 + (i % 4) * 60;
    const x = i === 0 && park ? park[0] : W / 2 + Math.cos(a) * r * 1.6, y = i === 0 && park ? park[1] : H / 2 + Math.sin(a) * r * 0.7;
    return { id: `p${i}`, tm: i % 2, x, y, vx: -Math.sin(a) * 200, vy: Math.cos(a) * 90, hd: 0, a: a + 1.57, hp: 60 + (i * 7) % 40 };
  });
  const push = () => {
    const s = ships(), me = s[0];
    const b = s.slice(0, 8).map((p, i) => [100 + i + k * 8, p.x + 30, p.y, 600 * Math.cos(p.a), 600 * Math.sin(p.a), p.tm]);
    // specials in flight: ricochets, missiles and grenades (owner rules 14-16)
    const r = s.slice(0, 6).map((p, i) => [300 + i + k * 6, p.x - 30, p.y + 10, 800 * Math.sin(p.a), -800 * Math.cos(p.a), p.tm]);
    const w = s.slice(6, 10).map((p, i) => [500 + i + k * 4, p.x, p.y - 30, p.a, p.tm]);
    const gr = s.slice(10, 12).map((p, i) => [700 + i + k * 2, p.x + 20, p.y + 20, 400, 0, p.tm]);
    const view = { t: 600 - k / 15, sd: false, score: [1, 0], mercy: 3, s, b, r, w, g: gr,
      fl: [{ tm: 0, st: "home", x: stat.stands[0][0], y: stat.stands[0][1], w: 0 }, { tm: 1, st: "home", x: stat.stands[1][0], y: stat.stands[1][1], w: 0 }],
      board: s.map((p) => ({ id: p.id, n: p.id, tm: p.tm, k: 0, d: 0, c: 0, bot: true })), ev: [], bv: 1,
      me: { id: "p0", tm: 0, alive: true, rs: 0, hp: me.hp, mana: 70, k: 0, d: 0, c: 0, fl: -1, seq: 0, vx: 0, vy: 0, x: me.x, y: me.y, base: false, sh: 0, sp: "seeker", ch: [2, 1, 0], rf: [0, 0.4, 0.7] } };
    const ev: any[] = k % 45 === 1 ? [{ k: "kill", x: me.x, y: me.y, tm: 1, v: "p3", by: "p2", bt: 0, w: "bolt" }] : [];
    if (k % 15 === 7) ev.push({ k: "burst", x: me.x + 90, y: me.y, tm: 1, a: 0.3, r: Array.from({ length: 16 }, (_, i) => 60 + (i * 37) % 80) });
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
