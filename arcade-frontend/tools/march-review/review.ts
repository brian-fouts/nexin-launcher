// Castle Squabble art step 3 review (docs/art/castle-squabble.md "Step 3 brief: march gait"): one kind at a time
// (?kind=footman), drawn exactly as the game draws it (CastleUnits over the paving), the camera following the unit,
// stepped at a fixed 1/60 s: it marches at its MARCH speed, brakes to its unit speed, walks, meets a standing enemy and
// fights (fliers and the wagon: march, brake, cruise). Every frame at game zoom (~0.76 px a unit: 1050 tall on an
// ~800 px view) and at 2x, as JPEG data URLs in <pre id="out"> { "<zoom>/<frame>": url }; save.py writes them out.
//
// Run: copy the private game LODs to tools/march-review/.out/art/ (gitignored), start the arcade-frontend dev server,
// then save.py <base url> <out dir> <kinds>.
import * as THREE from "three";
import { CastleUnits } from "../../src/games/castleUnits";
import type { UnitDraw } from "../../src/games/castleUnitLists";
import { pavingFill, pavingReady, pavingTone } from "../../src/games/castleGround";
import { CASTLE_ROSTER, MARCH, PAD, UNIT_SPEED } from "../../src/games/castleUnitsLogic";
import { COLORS } from "../../src/util";

THREE.DefaultLoadingManager.setURLModifier((u) => u.replace(/^\/art\/characters\/game\//, "/tools/march-review/.out/art/"));

const q = new URLSearchParams(location.search);
const kind = q.get("kind") ?? "footman";
const fliers = new Set(["wyrm", "drake"]);
const walker = !fliers.has(kind) && kind !== "catapult";
const GAME = 0.76;
const ZOOMS: [string, number, number, number][] = [["game", GAME, 420, 300], ["2x", 2 * GAME, 260, 185]]; // name, px/u, view w, h
const DT = 1 / 60, T_END = 2.4, MARCH_END = walker ? 0.9 : 1.4, CONTACT = 1.7;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The unit's speed at time t (u/s): march, then the server's instant brake to its unit speed (castle.py: a march step
 *  ends at the brake line), then its unit speed; a walker stops at contact. Positions are integrated per server tick
 *  (TICK) and drawn interpolated between ticks, as castle.ts draws snapshots. */
function speedAt(t: number): number {
  const m = MARCH[kind], v = UNIT_SPEED[kind];
  if (t < MARCH_END) return m;
  return walker && t >= CONTACT ? 0 : v;
}
const TICK = 1 / 20;
/** Where the unit is drawn at time t: the server's positions every TICK, linear between them. */
function xAt(t: number): number {
  let x = 1000, s = -0.5;
  const k = Math.floor((t - s) / TICK);
  for (let i = 0; i < k; i++, s += TICK) x += speedAt(s) * TICK;
  return x + speedAt(s) * (t - s);
}

function label(g: CanvasRenderingContext2D, s: string, x: number, y: number) {
  g.font = "12px sans-serif"; g.fillStyle = "#fff"; g.strokeStyle = "#000"; g.lineWidth = 3; g.strokeText(s, x, y); g.fillText(s, x, y);
}

// the page's errors and warnings go into the output (meta/log): headless Chrome shows no console
const log: string[] = [];
for (const k of ["error", "warn"] as const) {
  const real = console[k].bind(console);
  console[k] = (...a: unknown[]) => { log.push(`${k}: ${a.map(String).join(" ")}`); real(...a); };
}
addEventListener("error", (e) => log.push(`onerror: ${e.message}`));
addEventListener("unhandledrejection", (e) => log.push(`rejection: ${String(e.reason?.stack ?? e.reason)}`));

async function run() {
  for (let i = 0; i < 600 && !pavingReady(); i++) await wait(50);
  const out: Record<string, string> = {};
  for (const [zname, S, VW, VH] of ZOOMS) {
    const units = new CastleUnits();
    for (let i = 0; i < 2400 && !(units.has(kind) && units.has("footman")); i++) await wait(50); // loads are slow under swiftshader
    log.push(`${zname}: has ${kind} ${units.has(kind)}, vatMB ${JSON.stringify(units.vatMB)}`);
    { // the baked positions in the browser: non-finite texels and the largest value per clip block (debugging aid)
      const h = (units as any).hordes.get(kind), img = h?.baked?.pos.image;
      if (img) {
        const d = img.data as Uint16Array, U = h.baked.verts; // packed: texel (vertex v, frame f) at index f x U + v
        for (const c of h.baked.clips) {
          let bad = 0, mx = 0;
          for (let i = c.start * U * 4; i < (c.start + c.frames + 1) * U * 4 && i < d.length; i++) {
            if ((i & 3) === 3) continue;
            const v = THREE.DataUtils.fromHalfFloat(d[i]);
            if (!Number.isFinite(v)) bad++; else mx = Math.max(mx, Math.abs(v));
          }
          log.push(`clip start ${c.start} frames ${c.frames}: bad ${bad} max ${mx.toFixed(2)}`);
        }
        log.push(`mats ${h.baked.draws.flatMap((dr: any) => dr.members).map((m: any) => `${m.name}:${m.type}:t${m.transparent}:o${m.opacity}:v${m.visible}`).join(" ")}`);
      }
    }
    const c = document.createElement("canvas");
    c.width = Math.round(VW * S); c.height = Math.round(VH * S);
    const g = c.getContext("2d")!;
    let t = -0.4, n = 0;
    const y = 500, enemyX = xAt(CONTACT) + 40; // the enemy stands 40 u in front of where it stops
    while (t < T_END) {
      const v = speedAt(t), x = xAt(t);
      const fight = walker && t >= CONTACT;
      const list: UnitDraw[] = [{ id: 1, kind, tm: 0, x, y, fight, hp: 1, col: COLORS[0], ax: fight ? enemyX : undefined, ay: fight ? y : undefined }];
      if (walker) list.push({ id: 2, kind: "footman", tm: 1, x: enemyX, y, fight: t >= CONTACT, hp: 1, col: COLORS[1], ax: x, ay: y });
      // a flier is drawn up the screen by its altitude (the tilted camera): the view follows it there
      const ox = x - VW / 2, oy = y - VH / 2 - (CASTLE_ROSTER[kind].altitude ?? 0) * 0.9;
      const img = units.render(list, [VW, VH], (VW + 2 * PAD) * S, (VH + 2 * PAD) * S, DT, [ox, oy]);
      if (n % 40 === 0 && t >= 0) { // the horde's state in the browser (debugging aid; cheap)
        const h = (units as any).hordes.get(kind);
        if (h?.baked) log.push(`${zname} t ${t.toFixed(2)} drawn ${h.drawn} aAnim ${[...h.aAnim.array.slice(0, 4)].map((x: number) => x.toFixed(2))} m ${[...h.mesh.instanceMatrix.array.slice(12, 15)].map((x: number) => x.toFixed(0))} vat ${h.baked.pos.image.width}x${h.baked.pos.image.height}`);
      }
      if (t >= 0) {
        g.save();
        g.setTransform(S, 0, 0, S, -ox * S, -oy * S);
        g.fillStyle = pavingFill(g, S); g.beginPath(); g.rect(ox, oy, VW, VH); g.fill(); pavingTone(g);
        if (img) g.drawImage(img, ox - PAD, oy - PAD, VW + 2 * PAD, VH + 2 * PAD);
        g.restore();
        const phase = t < MARCH_END ? "march" : t < MARCH_END + 0.25 ? "braked" : fight ? "fight" : walker && t >= CONTACT - 0.05 ? "contact" : "unit speed";
        label(g, `${kind} ${zname}  t ${t.toFixed(3)} s  ${v.toFixed(0)} u/s  ${phase}`, 6, 16);
        out[`${zname}/${String(n++).padStart(4, "0")}`] = c.toDataURL("image/jpeg", 0.88);
      }
      t += DT;
    }
    units.dispose();
  }
  out["meta/log"] = log.join("\n");
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = JSON.stringify(out);
  document.body.append(pre);
}
run().catch((e) => { document.body.append(`ERROR ${e}`); });
