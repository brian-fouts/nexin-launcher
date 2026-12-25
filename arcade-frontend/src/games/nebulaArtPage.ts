// Nexin Nebula's art page (/nexin-nebula?art, no server): every finished piece at game size through the game camera, for
// the art-director's review and scripts/nebula-shots.mjs. Pieces are listed in VIEWS; ?view=<name> picks one, &bare
// hides the picker, &t=<seconds> holds a moment still, &zoom=<n> looks closer (review only).
import { NoToneMapping, Scene, SRGBColorSpace, WebGLRenderer } from "three";
import { canvasSize, watchCanvasSize } from "./types";
import { NebulaFx } from "../art/nebulaFx";
import { NEBULA_TEAMS, teamColor } from "../art/nebulaMaterial";
import { ARM_ANGLES, lightScene, loadModels, ScoutModel, StationModel, STATION, topCamera, viewSize, type ArmState, type StationLook } from "../art/nebulaModels";
import { NebulaSpace } from "../art/nebulaSpace";

interface Pose { x: number; y: number; a: number; px: number; py: number }
interface Actor { team: number; at: (t: number) => Pose; hurt?: boolean; fires?: { from: number; to: number; every: number }; shield?: boolean }
const SHOT = { speed: 620, range: 420 }, ARM_SHOT = { speed: 500, range: 320, every: 0.62 };
const wave = (t: number, period: number, k = 0) => Math.sin((t / period + k) * Math.PI * 2);

/** A small attack on a station Orange holds: Blue's two Scouts come in from the left, two defenders sit on the deck. */
function fight(): { actors: Actor[]; me: number; station: StationLook } {
  const face = (x: number, y: number, tx: number, ty: number) => Math.atan2(ty - y, tx - x);
  const me = (t: number): Pose => { const x = -262 + 26 * wave(t, 7), y = 62 + 60 * wave(t, 9, 0.1); return { x, y, a: face(x, y, -60, -20 + 40 * wave(t, 5)), px: 0.85, py: 0.5 * wave(t, 9, 0.35) }; };
  const mate = (t: number): Pose => { const x = -120 + 90 * wave(t, 11, 0.3), y = -196 + 16 * wave(t, 6); return { x, y, a: face(x, y, 40, -40), px: wave(t, 11, 0.55), py: 0 }; };
  const def1 = (t: number): Pose => { const x = -64 + 42 * wave(t, 8, 0.2), y = -34 + 46 * wave(t, 10, 0.4), m = me(t); return { x, y, a: face(x, y, m.x, m.y), px: 0, py: wave(t, 10, 0.65) }; };
  const def2 = (t: number): Pose => { const x = 78 + 30 * wave(t, 9, 0.7), y = 66 + 26 * wave(t, 7, 0.3), m = mate(t); return { x, y, a: face(x, y, m.x, m.y), px: wave(t, 9, 0.95), py: 0 }; };
  const far = (t: number): Pose => { const a = t * 0.5; return { x: 318 + 50 * Math.cos(a), y: -70 + 90 * Math.sin(a), a: a + Math.PI / 2, px: -Math.sin(a), py: Math.cos(a) }; };
  return { me: 0, actors: [
    { team: 0, at: me, fires: { from: 0, to: 9, every: 0.125 } }, { team: 0, at: mate, hurt: true, fires: { from: 0, to: 9, every: 0.125 } },
    { team: 1, at: def1, fires: { from: 0, to: 9, every: 0.125 } }, { team: 1, at: def2 }, { team: 1, at: far }],
    station: { team: 1, arms: ["whole", "whole", "hurt", "whole"], orb: "whole", open: 0, burnt: 0, aim: [...ARM_ANGLES] } };
}

const look = (o: Partial<StationLook>): StationLook => ({ team: 1, arms: ["whole", "whole", "whole", "whole"], orb: "whole", open: 0, burnt: 0, aim: [...ARM_ANGLES], ...o });
interface View { name: string; make: () => { actors: Actor[]; me: number; station?: StationLook; cam?: [number, number] } }
export const VIEWS: Record<string, View> = {
  fight: { name: "Attack on the station", make: fight },
  scouts: { name: "Scout, 4 teams, 8 headings", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].flatMap((team) => Array.from({ length: 8 }, (_, i) => {
    const a = i * Math.PI / 4; return { team, at: () => ({ x: (i - 3.5) * 72, y: (team - 1.5) * 92, a, px: Math.cos(a), py: Math.sin(a) }) }; })) }) },
  turning: { name: "Scout turning", make: () => ({ me: -1, cam: [0, 0], actors: [0, 1, 2, 3].map((team) => ({ team, at: (t: number) => ({ x: (team - 1.5) * 90, y: 0, a: t * 0.9, px: Math.cos(t * 0.5), py: Math.sin(t * 0.5) }) })) }) },
  held: { name: "Station, whole", make: () => ({ me: -1, cam: [0, 0], actors: [], station: look({}) }) },
};

export async function nebulaArtPage(app: HTMLElement) {
  document.title = "Nexin Nebula art";
  const q = new URLSearchParams(location.search), name = q.get("view") && VIEWS[q.get("view")!] ? q.get("view")! : "fight";
  const bare = q.has("bare"), hold = q.has("t") ? Number(q.get("t")) : null, zoom = Math.max(1, Number(q.get("zoom")) || 1), team = q.has("team") ? Number(q.get("team")) : null;
  const stage = document.createElement("div"), canvas = document.createElement("canvas"); stage.className = "stage"; stage.append(canvas);
  if (!bare) {
    const bar = document.createElement("div"); bar.className = "top";
    const brand = document.createElement("div"); brand.className = "brand"; brand.textContent = "Nexin Nebula"; bar.append(brand);
    for (const [k, v] of Object.entries(VIEWS)) { const a = document.createElement("a"); a.href = `?art&view=${k}`; a.textContent = v.name; bar.append(a); }
    app.append(bar);
  }
  app.append(stage); watchCanvasSize(canvas);
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.outputColorSpace = SRGBColorSpace; renderer.toneMapping = NoToneMapping; renderer.info.autoReset = false; renderer.setClearColor(0x05040d);
  const scene = new Scene(), cam = topCamera();
  const [models, space, fx] = await Promise.all([loadModels(), NebulaSpace.load(), NebulaFx.load()]);
  lightScene(scene, renderer);
  const v = VIEWS[name].make();
  if (v.station && team !== null) v.station.team = team;
  const ships = v.actors.map((o) => new ScoutModel(models, o.team)), station = v.station ? new StationModel(models) : null;
  scene.add(space.group, fx.under.mesh, fx.over.mesh, ...ships.map((s) => s.group)); if (station) scene.add(station.group);
  const p = { x: 0, y: 0, a: 0 }, state = { ready: false, calls: 0, triangles: 0, frames: 0 };
  (window as unknown as { __nebula: typeof state }).__nebula = state;

  const draw = (now: number) => {
    const t = hold ?? now / 1000, [w, h] = canvasSize(canvas), dpr = Math.min(2, devicePixelRatio || 1);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    const vs = viewSize(w, h), hw = vs.w / 2 / zoom, hh = vs.h / 2 / zoom;
    cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh; cam.updateProjectionMatrix();
    const poses = v.actors.map((o) => o.at(t)), c = v.cam ?? [poses[v.me].x, poses[v.me].y], cx = c[0], cy = c[1];
    space.update(cx, cy, hw, hh, dpr); fx.begin();
    if (station && v.station) {
      const s = v.station; station.place(-cx, -cy);
      const foes = v.actors.map((o, i) => ({ o, i })).filter(({ o }) => o.team !== s.team);
      const aim = ARM_ANGLES.map((a, i) => {
        const gx = Math.cos(a) * STATION.gunAt, gy = Math.sin(a) * STATION.gunAt; let best = 1e9, out = a + 0.5 * wave(t, 9, i / 4);
        for (const { i: k } of foes) { const d = Math.hypot(poses[k].x - gx, poses[k].y - gy); if (d < best && d < ARM_SHOT.range + 60) { best = d; out = Math.atan2(poses[k].y - gy, poses[k].x - gx); } }
        return { a: out, live: best < 1e9, gx, gy };
      });
      station.look({ ...s, aim: aim.map((x) => x.a) }, t);
      s.arms.forEach((st: ArmState, i) => {
        const g = aim[i];
        if (st === "hurt") { const u = STATION.deckR + 22, ca = Math.cos(ARM_ANGLES[i]), sa = Math.sin(ARM_ANGLES[i]); fx.burn(ca * u - sa * 11 - cx, sa * u + ca * 11 - cy, 19, t, 2); }
        if (!g.live || (st !== "whole" && st !== "hurt")) return;
        for (let k = 0; k < 3; k++) { // its shots in flight (aimed where the target is now: a review loop, not the game)
          const age = (t + i * 0.17) % ARM_SHOT.every + k * ARM_SHOT.every, d = 24 + age * ARM_SHOT.speed; if (d > ARM_SHOT.range) continue;
          const side = k % 2 ? 5 : -5, x = g.gx + Math.cos(g.a) * d - Math.sin(g.a) * side - cx, y = g.gy + Math.sin(g.a) * d + Math.cos(g.a) * side - cy;
          fx.shell(x, y, g.a, teamColor(s.team)); if (age < 0.06) fx.muzzle(g.gx + Math.cos(g.a) * 23 - Math.sin(g.a) * side - cx, g.gy + Math.sin(g.a) * 23 + Math.cos(g.a) * side - cy, g.a, teamColor(s.team), 26, age / 0.06);
        }
      });
    }
    v.actors.forEach((o, i) => {
      const q0 = poses[i], s = ships[i], x = q0.x - cx, y = q0.y - cy;
      s.place(x, y, q0.a, i === v.me ? 50 : i); s.look({ hurt: o.hurt, shield: o.shield ? 1 : 0, t }); s.thrust(fx, q0.px, q0.py, t);
      if (v.station && StationModel.covers(q0.x, q0.y, v.station.arms)) fx.shipShadow(x, y, q0.a, 60, 9);
      if (o.hurt) { const m = s.point("mount_shield_2", p); fx.burn(m.x, m.y, 9, t, i); }
      if (!o.fires) return;
      const every = o.fires.every, color = NEBULA_TEAMS[o.team].color, first = Math.floor(t / every);
      for (let k = 0; k < 8; k++) {
        const born = (first - k) * every, age = t - born, d = age * SHOT.speed, was = o.at(born); s.place(was.x - cx, was.y - cy, was.a, i === v.me ? 50 : i);
        const m = s.point((first - k) % 2 ? "muzzle_l" : "muzzle_r", p), ex = m.x + Math.cos(was.a) * d, ey = m.y + Math.sin(was.a) * d;
        if (age < 0.05) fx.muzzle(m.x, m.y, was.a, color, 17, age / 0.05);
        // Blue's shots end on the deck's edge or an arm; Orange's fly through its own station and out to their range
        const stop = v.station && o.team !== v.station.team ? hitAt(m.x + cx, m.y + cy, was.a, v.station.arms) : SHOT.range;
        if (d < Math.min(stop, SHOT.range)) fx.slug(ex, ey, was.a, color);
        else if (stop < SHOT.range && (d - stop) / SHOT.speed < 0.22) fx.impact(m.x + Math.cos(was.a) * stop, m.y + Math.sin(was.a) * stop, was.a + Math.PI, color, 19, (d - stop) / SHOT.speed / 0.22, (first - k) % 97);
      }
      s.place(x, y, q0.a, i === v.me ? 50 : i);
    });
    fx.end(); renderer.info.reset(); renderer.render(scene, cam);
    state.calls = renderer.info.render.calls; state.triangles = renderer.info.render.triangles; state.frames++; state.ready = state.frames > 2;
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

/** How far a shot from (x, y) flies along `a` before it meets the station's hit shapes. */
function hitAt(x: number, y: number, a: number, arms: readonly ArmState[]) {
  for (let d = 0; d < SHOT.range; d += 2) if (StationModel.covers(x + Math.cos(a) * d, y + Math.sin(a) * d, arms)) return d;
  return SHOT.range;
}
