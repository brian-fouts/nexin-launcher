// The review r1 check "no pose holds > 0.1 s": steps each walking kind's VatHorde under Node through march, the
// server's instant brake (positions per 20 Hz tick, drawn interpolated), unit speed and a fight, and reports the longest
// run of frames in which the shown pose barely moves (its clips advance under 1/4 of real time, weighted by the blend).
// Usage (arcade-frontend container): npx vite-node tools/march-review/hold-check.ts [kinds]
import { serveArt } from "./node-art";
import { VatHorde } from "../../src/games/castleVat";
import { UnitLists } from "../../src/games/castleUnitLists";
import { CASTLE_ROSTER, MARCH, MARCH_STRIDE, UNIT_SPEED } from "../../src/games/castleUnitsLogic";
import { modelUrl } from "../../src/td/render/horde";

serveArt(new URL("./.out/art", import.meta.url).pathname);
const DT = 1 / 60, TICK = 1 / 20, MARCH_END = 0.9, CONTACT = 1.7;
for (const kind of (process.argv[2] ?? Object.keys(MARCH_STRIDE).join(",")).split(",")) {
  const h = new VatHorde(kind, 8, CASTLE_ROSTER);
  await h.load("http://x" + modelUrl(CASTLE_ROSTER[kind].model));
  const L = new UnitLists([kind]);
  const speedAt = (t: number) => (t < MARCH_END ? MARCH[kind] : t >= CONTACT ? 0 : UNIT_SPEED[kind]);
  const xAt = (t: number) => { let x = 1000, s = -0.5; const k = Math.floor((t - s) / TICK); for (let i = 0; i < k; i++, s += TICK) x += speedAt(s) * TICK; return x + speedAt(s) * (t - s); };
  const view = { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 };
  const clips = (h as any).baked.clips as { duration: number }[];
  let last: { a: number; b: number; ca: number; cb: number } | null = null, run = 0, worst = 0, worstAt = 0, log: string[] = [];
  for (let t = -0.4; t < 2.4; t += DT) {
    L.build([{ id: 1, kind, tm: 0, x: xAt(t), y: 500, fight: t >= CONTACT, hp: 1, col: "#d62828", ax: xAt(CONTACT) + 40, ay: 500 }], DT);
    h.update(L.byKind.get(kind)!.items, DT, view as any, 100);
    const u = [...(h as any).book.live.values()][0];
    const now = { a: u.a.t, b: u.b.t, ca: u.a.clip, cb: u.b.clip };
    if (last && t > 0.3) {
      const d = (cl: number, x: number, y: number) => Math.min(Math.abs(x - y), clips[cl].duration - Math.abs(x - y)) / (0.25 * DT) * 0.004; // clip seconds: a hold = under a quarter of real time
      const move = u.w * (now.cb === last.cb ? d(now.cb, now.b, last.b) : 1) + (1 - u.w) * (now.ca === last.ca ? d(now.ca, now.a, last.a) : 1);
      if (move < 0.004) { run++; if (run > worst) { worst = run; worstAt = t; } } else run = 0;
      if (t > MARCH_END - 0.05 && t < MARCH_END + 0.35 && Math.round(t * 60) % 3 === 0) log.push(`${t.toFixed(2)}:${u.b.clip}@${u.b.rate.toFixed(2)}w${u.w.toFixed(2)}`);
    }
    last = now;
  }
  console.log(`${kind}: longest hold ${(worst * DT).toFixed(3)} s (ending ${worstAt.toFixed(2)} s)  brake: ${log.join(" ")}`);
}
