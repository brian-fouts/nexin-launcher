// Steps one kind's VatHorde through the review scene (march, brake, unit speed, fight) under Node and prints its
// animation state whenever a value is not finite, and a few samples. Usage: vite-node anim-check.ts kind
import { serveArt } from "./node-art";
import { VatHorde } from "../../src/games/castleVat";
import { UnitLists } from "../../src/games/castleUnitLists";
import { CASTLE_ROSTER, MARCH, UNIT_SPEED } from "../../src/games/castleUnitsLogic";
import { modelUrl } from "../../src/td/render/horde";

serveArt(new URL("./.out/art", import.meta.url).pathname);
const kind = process.argv[2] ?? "archer";
const h = new VatHorde(kind, 8, CASTLE_ROSTER);
await h.load("http://x" + modelUrl(CASTLE_ROSTER[kind].model));
const L = new UnitLists([kind]);
const DT = 1 / 60, view = { x0: -1e9, y0: -1e9, x1: 1e9, y1: 1e9 };
let x = 1000, printed = 0;
for (let t = -0.4; t < 2.4; t += DT) {
  const v = t < 0.9 ? MARCH[kind] : t < 1.25 ? MARCH[kind] + (UNIT_SPEED[kind] - MARCH[kind]) * (t - 0.9) / 0.35 : t >= 1.7 ? 0 : UNIT_SPEED[kind];
  x += v * DT;
  L.build([{ id: 1, kind, tm: 0, x, y: 500, fight: t >= 1.7, hp: 1, col: "#d62828" }], DT);
  h.update(L.byKind.get(kind)!.items, DT, view as any, 100);
  const u = [...(h as any).book.live.values()][0];
  const s = JSON.stringify(u, (_k, val) => (typeof val === "number" && !Number.isFinite(val) ? `!!${val}` : val));
  const a = (h as any).aAnim.array as Float32Array;
  const bad = [...a.slice(0, 4)].some((n) => !Number.isFinite(n)) || s.includes("!!");
  if (bad || Math.round(t * 60) % 30 === 0) { console.log(t.toFixed(3), "aAnim", [...a.slice(0, 4)].map((n) => n.toFixed(3)).join(","), "count", (h as any).mesh.count, "m", [...(h as any).mesh.instanceMatrix.array.slice(0, 16)].map((n: number) => n.toFixed(2)).join(","), bad ? s.slice(0, 600) : ""); if (bad && ++printed > 3) break; }
}
