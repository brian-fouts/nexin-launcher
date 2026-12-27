// Of Fire and Fang's bench scene (?bench=1, no server; cto B1): the real client fed a synthetic worst case at 10 Hz:
// night (or &t=<match seconds>), 32 torches round the village, 24 palisade runs, 6 vampires, 30 deer, you at the
// storehouse. &side=1 shows the vampires' night vision. The frame's renderer.info is window.__fangInfo; frame times
// go to window.__fangFrames. Driven by scripts/fang-bench.mjs (headless Chrome, muted, under scripts/harness.sh).
import fang from "./fang";
import { unlock } from "../audio";
import { DAY_S } from "./fangSun";
import { MAP } from "./fangScene";
import { forgeStand } from "./fangVillage";
import { STATE, VAMPIRE_S3_CODE, WEAPONS, WEAPON_CODE } from "./fangLogic";
import { LIGHT_KEYS } from "../art/fangLogic";
import { CROWN_FLOOR, SHADE_FLOOR } from "../art/fangMaterials";

export function benchPage(app: HTMLElement) {
  document.title = "Of Fire and Fang bench";
  const q = new URLSearchParams(location.search);
  const side = Number(q.get("side") ?? 0);
  const hidden = q.get("hidden") === "1"; // &hidden=1: the own vampire's hidden look (art 1.4b)
  const villagers = Number(q.get("villagers") ?? 0); // &villagers=n: n villagers round you (art review shots)
  // &huddle=n: n villagers standing at the village centre as at night, and one more alone 3.2 m east of you (CAST_MAX shots)
  const crowd = huddle(Number(q.get("huddle") ?? 0));
  const people = Number(q.get("crowd") ?? 0); // &crowd=48 (docs/tech CR, fang-bench.mjs --crowd): the whole village round you
  const vamps = Number(q.get("vamps") ?? 6);
  // &burn=n (step 11 tasks 4 and 8): the first n vampires stand in the sun on a 6 m ring round you, burning (s grows
  // from 0, so the column builds to full in BURN.fullS), the rest keep the 18 m ring
  const burnN = Number(q.get("burn") ?? 0); // &vamps=0: no enemy vampires sent (a hidden one is never in a human's view)
  // &s3=n (cto W4 WC3): the first n vampires at level 7 (row code VAMPIRE_S3_CODE, the winged S3 look), the wings on
  const s3 = Number(q.get("s3") ?? 0);
  // &drainAt=k (AS6 re-review): the villagers lie drained from view k on (10 a second): programs must not grow there
  const drainAt = Number(q.get("drainAt") ?? Infinity);
  // &feedUntil=k (AS6 round 3): vampire 70 feeds on body 71 until view k, then stands idle; its FSM is logged
  // (window.__fangAnimLog: [ms, state, clip, have, clip time, timeScale, weight] a frame); &feedCode=13: in the S3 look
  const feedUntil = Number(q.get("feedUntil") ?? 0), feedCode = Number(q.get("feedCode") ?? 1);
  const beasts = Number(q.get("beasts") ?? 0); // &beasts=n: n creatures (bear, boar, wolf) roaming 8-40 m round you (RV4 B1)
  const phase = q.get("phase") ?? "night";
  const [ox, oy] = (q.get("at") ?? "0,-6").split(",").map(Number); // &at=dx,dy: you, from the village centre (m)
  const heading = Number(q.get("heading") ?? 90), turn = Number(q.get("turn") ?? 0); // &heading=deg, &turn=s: +45 deg every s (canopy-cut review, art 13.10)
  // &walk=dx,dy: you walk from `at` to at + (dx, dy) at 1.4 m/s and back, facing the way you go (canopy-cut motion
  // review, art 13.10 round 2)
  const [wx, wy] = (q.get("walk") ?? "0,0").split(",").map(Number);
  const walkLen = Math.hypot(wx, wy);
  let t = Number(q.get("t") ?? DAY_S + 60);
  const canvas = document.createElement("canvas");
  const hud = document.createElement("div"); hud.className = "hud";
  const stage = document.createElement("div"); stage.className = "stage";
  stage.append(canvas, hud);
  app.append(stage);
  const g2 = canvas.getContext("2d")!;
  // &sfx=1 (step 11 task 3, scripts/fang-sound-log.mjs): audio on (the harness Chrome is muted), the sound log in
  // window.__fangSfx, and a scripted round of events near you and far off screen (sfxRound below)
  const sfx = q.get("sfx") === "1";
  if (sfx) { (window as any).__fangSfx = []; unlock(); }
  // art 20 tuning (bench only): &floorK=k the ground's shade floor (SHADE_FLOOR.k); &sunK=f &skyK=f scale the day key's
  // sun and sky fill, &sunC=hex &skyC=hex set their colours (the noon light, solved here, then written into the key)
  if (q.get("floorK")) SHADE_FLOOR.k = Number(q.get("floorK"));
  // moon crowns (art 20 round 2): &crownK=k the crowns' moon floor, &crownW=a,b its N.L wrap
  if (q.get("crownK")) CROWN_FLOOR.k = Number(q.get("crownK"));
  if (q.get("crownW")) CROWN_FLOOR.wrap = q.get("crownW")!.split(",").map(Number) as [number, number];
  const dk = LIGHT_KEYS.day;
  if (q.get("sunK")) dk.sun.intensity *= Number(q.get("sunK"));
  if (q.get("skyK")) dk.hemi.intensity *= Number(q.get("skyK"));
  if (q.get("sunC")) dk.sun.color = "#" + q.get("sunC");
  if (q.get("skyC")) dk.hemi.sky = "#" + q.get("skyC");
  const client = fang({ canvas, g2, hud, send: () => {}, meId: "p0", role: "player", toast: () => {} } as any);
  const vx = MAP.village.x as number, vy = MAP.village.y as number;
  const nl = Number(q.get("torches") ?? 32); // &torches=n: n torches round the village (1: a single pool to measure)
  // step 5 shape: lights [x, y, r, lit]; buildings [bid, kind, x0, y0, x1, y1, stone, stage, hp%] (fangVillage.KINDS):
  // n torches round the village, a ring of 40 wall segments (every 3rd stone) with 2 gates, 4 watchtowers, a storehouse,
  // 2 braziers and the bell (cto B1: night, the village, 12 actors with &villagers=12, ~40 walls)
  // &ringR=m: the torches' ring radius (default 22; 11.2 = the 1v1 starter ring, audit item 7 with &torches=4&lightAt=0,0)
  const ringR = Number(q.get("ringR") ?? 22), ringA = q.get("ringR") ? 0.5 : 0; // the starter ring's half-step offset
  const lights = Array.from({ length: nl }, (_, i) => [vx + Math.cos((i + ringA) / nl * 6.283) * ringR, vy + Math.sin((i + ringA) / nl * 6.283) * ringR, 10, 1]);
  // &gap=m: a twin of torch 0 m metres east of it (two pools overlapping, art-director 6a); &poolActors=1: a villager at
  // torch 0's post and an enemy vampire 9.6 m west of it (lit by the pool's falloff). window.__fangPoolProbe() gives the
  // canvas pixels of ground points round torch 0 at d / R (scripts/fang-bench.mjs --pools measures them).
  const gap = Number(q.get("gap") ?? 0), poolActors = q.get("poolActors") === "1";
  if (gap > 0) lights.push([lights[0][0] + gap, lights[0][1], 10, 1]);
  // &lightAt=dx,dy: one more torch at the village centre + (dx, dy) m (art 15: a building inside a torch pool)
  const la = q.get("lightAt")?.split(",").map(Number);
  if (la) lights.push([vx + la[0], vy + la[1], 10, 1]);
  (window as any).__fangPoolProbe = () => {
    const [tx, ty, r] = lights[0], out: [number, number, number, number][] = [];
    for (const x of [0.1, 0.15, 0.3, 0.5, 0.7, 0.8, 0.9, 0.95, 0.98, 1.03, 1.08]) for (let a = 0; a < 360; a += 15) {
      const rad = (a * Math.PI) / 180, px = tx + Math.cos(rad) * x * r, py = ty + Math.sin(rad) * x * r;
      const s = (window as any).__fangScreen?.(px, py);
      if (s) out.push([x, a, s[0], s[1]]);
    }
    return { dpr: devicePixelRatio, pts: out };
  };
  // step 11 task 1 review: every pool's centre and its rim points R east and R north on the canvas (fang-bench.mjs --marks)
  (window as any).__fangPoolMarks = () => lights.map(([x, y, r]) => [(window as any).__fangScreen?.(x, y), (window as any).__fangScreen?.(x + r, y), (window as any).__fangScreen?.(x, y + r)]);
  const buildings: number[][] = lights.map(([x, y], i) => [100 + i, 3, x - 1, y - 1, x + 1, y + 1, 0, 3, 100]);
  for (let i = 0; i < 42; i++) {
    const a = i / 42 * 6.283, x = Math.round((vx + Math.cos(a) * 26) / 2) * 2, y = Math.round((vy + Math.sin(a) * 26) / 2) * 2;
    const kind = i === 10 || i === 31 ? 1 : 0; // two of them gates
    buildings.push(Math.abs(Math.cos(a)) > 0.7 ? [i, kind, x - 1, y - 2, x + 1, y + 2, i % 3 === 0 ? 1 : 0, 3, 100] : [i, kind, x - 2, y - 1, x + 2, y + 1, i % 3 === 0 ? 1 : 0, 3, 100]);
  }
  buildings.push([61, 4, vx + 5, vy - 1, vx + 7, vy + 1, 0, 3, 100], [62, 4, vx - 7, vy - 1, vx - 5, vy + 1, 0, 3, 100], [63, 5, vx - 1, vy + 6, vx + 1, vy + 8, 0, 3, 100]);
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.4, x = Math.round((vx + Math.cos(a) * 32) / 2) * 2, y = Math.round((vy + Math.sin(a) * 32) / 2) * 2; buildings.push([50 + i, 2, x - 2, y - 2, x + 2, y + 2, 0, 3, 100]); }
  buildings.push([60, 6, vx - 3, vy - 12, vx + 3, vy - 8, 0, 3, 100]);
  // the server's prices (fang_village COST, UPGRADE, SETTLER): the Build popover's tiles as in a match (fang-shop-check)
  const cost = { wall: { wood: 10 }, gate: { wood: 25 }, tower: { wood: 30, stone: 10 }, torch: { wood: 3 }, brazier: { wood: 8, stone: 4 },
    bell: { wood: 15, stone: 5 }, storehouse: { wood: 20 } };
  // &hurt=1 (RP step 13): the worst village the plan allows for: 40 damaged buildings (half battered, half wrecked) and 10
  // sabotaged (8 gates, 2 braziers), 10 villagers mending the walls and 2 vampires tearing; by you, gate 70 is torn at
  // for 3 s, breaks, lies broken for 5 s and is mended, every 12 s. &act=1: the own vampire is the one tearing.
  // &hurt=0: the same buildings and people with every building whole (what the damage itself costs).
  const hurt = q.get("hurt") !== null, whole = q.get("hurt") === "0", ownAct = q.get("act") === "1", workers: number[][] = [];
  const g0 = [Math.round((vx + ox) / 2) * 2, Math.round((vy + oy) / 2) * 2 + 4];
  if (hurt) {
    let n = 0;
    for (const b of buildings) {
      if (b[0] < 42 && b[0] % 7 === 3) b[1] = 1; // six more gates (10 and 31 are two of the eight)
      const sab = b[1] === 1 || b[1] === 4;
      if (b[1] !== 3) { b[8] = sab ? 100 : n++ % 2 ? 30 : 75; b.push(0, 0, 1, sab ? 1 : 0); }
      const cx = (b[2] + b[4]) / 2, cy = (b[3] + b[5]) / 2, a = Math.atan2(vy - cy, vx - cx), side = b[4] - b[2] < b[5] - b[3];
      if (b[1] === 0 && b[0] % 4 === 0) workers.push([cx + (side ? Math.sign(Math.cos(a)) * 1.5 : 0.5), cy + (side ? 0.5 : Math.sign(Math.sin(a)) * 1.5), cx, cy]);
    }
    for (let i = n; i < 40; i++) { const x = vx - 12 + (i % 6) * 5, y = vy + 12; buildings.push([80 + i, 0, x - 2, y - 1, x + 2, y + 1, 0, 3, i % 2 ? 30 : 75, 0, 0, 1, 0]); }
    buildings.push([70, 1, g0[0] - 2, g0[1] - 1, g0[0] + 2, g0[1] + 1, 0, 3, 100, 0, 0, 1, 0]);
    buildings.push([71, 7, g0[0] + 4, g0[1] - 2, g0[0] + 8, g0[1] + 2, 0, 3, 100, 0, 0, 1, 0]); // VS: a forge with its smith, and a title on every villager
    if (whole) for (const b of buildings) { b[8] = 100; if (b.length > 12) b[12] = 0; }
    (window as any).__fangHurt = { hurt: buildings.filter((b) => b[8] < 100).length, sab: buildings.filter((b) => b[12]).length };
  }
  // &plan=0|1|2 (TP step 28): a town plan in force, on the bench's own made-up town (its ring of wall runs, towers and braziers, not a
  // real layout), &done=k the first k pieces standing; &vote=<s>: a vote open for so long, &by=1 proposed by p1; &event=1: the vote's
  // end names the plan (none in force yet); &danger=1: a danger line now and then. &wood=n: the stock's wood. &keep=1: the
  // bench's village stays as it is and no piece stands: the whole plan's ghosts on top of the `&hurt=1` worst case (R5).
  const planP = q.get("plan") === null ? -1 : Number(q.get("plan")), voteS = Number(q.get("vote") ?? 0), built = Number(q.get("built") ?? 6);
  const votes = q.get("votes") === "0" ? 0 : 1; // &votes=0: nobody voted yet
  const pieces: number[][] = [];
  if (planP >= 0) {
    const cx = Math.round((vx + ox) / 2) * 2, cy = Math.round((vy + oy) / 2) * 2, L = 5; // a square of 5 runs a side round you
    for (let i = 0; i < L; i++) {
      const o = -8 + 4 * i;
      pieces.push([i === 2 ? 1 : 0, cx + o, cy + 9, 2], [0, cx + o, cy - 9, 0], [0, cx - 11, cy + o, 1], [0, cx + 11, cy + o, 3]);
    }
    if (planP === 1) for (const [a, b] of [[-8, -6], [8, -6], [-8, 6], [8, 6]]) pieces.unshift([4, cx + a, cy + b, 0]);
    if (planP === 2) pieces.unshift([2, cx - 16, cy + 2, 1]);
    pieces.push([2, cx + 6, cy + 2, 0], [5, cx - 3, cy + 4, 0], [3, cx + 1, cy + 5, 0]);
    const keep = q.get("keep") === "1";
    for (let i = buildings.length - 1; i >= 0; i--) if (!keep && Math.abs((buildings[i][2] + buildings[i][4]) / 2 - cx) < 20 && Math.abs((buildings[i][3] + buildings[i][5]) / 2 - cy) < 14) buildings.splice(i, 1);
    if (!keep) pieces.slice(0, built).forEach(([k, x, y, f], i) => { const h = k > 1 && k !== 2 ? [1, 1] : k === 2 ? [2, 2] : f % 2 ? [1, 2] : [2, 1]; buildings.push([800 + i, k, x - h[0], y - h[1], x + h[0], y + h[1], 0, 3, 100, f, 0, 1, 0]); });
    if (q.get("store") === "1") buildings.push([850, 6, cx - 3, cy + 1, cx + 3, cy + 5, 0, 3, 100, 0, 0, 1, 0]); // a storehouse at your side: "Change plan"
  }
  const stat = { map_id: MAP.id, ...(planP >= 0 && !q.get("event") ? { plan: [planP, 1, pieces], offer: [[0, 1], [1, planP === 1 ? 0 : 2], [2, 0]], ring_n: 20 } : {}), teams: ["Humans", "Vampires"], speed: "normal", lights, buildings, torch_r: 10,
    cost, upgrade: { wall: [15, 900], gate: [30, 1200] }, settler: { food: 20, water: 10 }, players: [[1, "p0", side, side === 0 ? 0 : 1], [20, "p1", 0, 0], [21, "p2", 0, 0]], ...(s3 > 0 || feedCode === 13 ? { wings: 1 } : {}) };
  // &drag=<kind>: F6, a vampire ~10 m from you dragging a body of that kind (&dragUid=<uid>: the worker man / girl by
  // uid parity) round a 14 s script: 5 s backward at 1.0 m/s turning 90 degrees, 2 s hold, 1.5 s turning on the spot,
  // then the let-go (cover, or a drop on odd cycles) and 3.5 s lying before it starts again (G8 CA8 + the review).
  const dragKind = q.get("drag") === null ? -1 : Number(q.get("drag")), dragUid = Number(q.get("dragUid") ?? 92);
  const dragRows = (sec: number, mx: number, my: number): { u: number[]; dr: number[][] } => {
    const cyc = Math.floor(sec / 14), c = sec % 14, drop = cyc % 2 === 1;
    let x = mx + 4, y = my + 9, a = 90, st = 31, sp = 0;
    const leg = Math.min(c, 5);
    a = 90 + 18 * leg; // turning 90 degrees over the 5 s
    for (let i = 0; i < Math.round(leg * 10); i++) { const r = ((90 + 1.8 * i) * Math.PI) / 180; x -= Math.cos(r) * 0.1; y -= Math.sin(r) * 0.1; }
    if (c < 5) sp = 10;
    else if (c >= 7 && c < 8.5) a = 180 + 60 * (c - 7);
    else if (c >= 8.5) { a = 270; st = c < 11 && !drop ? 32 : 0; }
    const r = (a * Math.PI) / 180, bx = x + 0.9 * Math.cos(r), by = y + 0.9 * Math.sin(r);
    const held = c < 8.5;
    const u = [90, 1, Math.round(x * 10), Math.round(y * 10), Math.round(a) % 360, st, 100,
      dragUid, dragKind, Math.round(bx * 10), Math.round(by * 10), Math.round(a + 180) % 360, !held && st === 32 ? 36 : 4, 0];
    return { u, dr: held ? [[90, dragUid, sp]] : [] };
  };
  // &done=1: the end of a job, every 10 s: the man and the girl at a battered brazier and a vampire tearing at another
  // for 3 s, 3.5 s standing, then each walks off its own way.
  const done = q.get("done") !== null, D0 = [Math.round(vx + ox) - 3, Math.round(vy + oy) + 4];
  if (done) buildings.push([90, 4, D0[0] - 1, D0[1] - 1, D0[0] + 1, D0[1] + 1, 0, 3, 60, 0, 0, 1, 0], [91, 4, D0[0] + 6, D0[1] - 1, D0[0] + 8, D0[1] + 1, 0, 3, 100, 0, 0, 1, 0]);
  const doneRows = (sec: number): number[] => {
    const c = sec % 10, out: number[] = [], go = Math.max(0, c - 6.5) * 3;
    for (const [uid, kind, x, y, cx, to, st] of [[600, 2, D0[0] - 1.5, D0[1] - 0.5, D0[0], 200, 5], [601, 2, D0[0] + 1.5, D0[1] - 1.5, D0[0], 0, 5], [602, 1, D0[0] + 6.5, D0[1] - 1.5, D0[0] + 7, 270, 6]]) {
      const r = (to * Math.PI) / 180, a = go ? to : (Math.atan2(D0[1] - y, cx - x) * 180) / Math.PI + 360;
      out.push(uid, kind, Math.round((x + Math.cos(r) * go) * 10), Math.round((y + Math.sin(r) * go) * 10), Math.round(a) % 360, c < 3 ? st : go ? 1 : 0, 100);
    }
    return out;
  };
  let k = 0;
  const push = () => {
    const w = walkPos(k / 10, walkLen);
    const mx = vx + ox + (walkLen ? (wx * w.f) : 0), my = vy + oy + (walkLen ? (wy * w.f) : 0);
    const face = walkLen ? (Math.atan2(wy * w.dir, wx * w.dir) * 180) / Math.PI + 360 : heading + (turn > 0 ? 45 * Math.floor(k / (turn * 10)) : 0);
    const u: number[] = [1, side === 0 ? 0 : 1, Math.round(mx * 10), Math.round(my * 10), Math.round(face) % 360, 1, 100];
    for (let i = 0; i < vamps; i++) {
      const a = k / 30 + i, near = i < burnN, b = (i / Math.max(1, burnN)) * 6.283 + 0.6;
      const x = near ? mx + Math.cos(b) * 6 : vx + Math.cos(a) * 18, y = near ? my + Math.sin(b) * 6 : vy + Math.sin(a) * 18;
      u.push(10 + i, i < s3 ? VAMPIRE_S3_CODE : 1, Math.round(x * 10), Math.round(y * 10), near ? 270 : (a * 57) % 360 | 0, 1, 100);
    }
    const sun: number[] = [];
    for (let i = 0; i < Math.min(burnN, vamps); i++) sun.push(10 + i, k);
    for (let i = 0; i < 2; i++) u.push(20 + i, 0, Math.round((mx + 3 + i * 2) * 10), Math.round((my + 2) * 10), 90, i, 100); // two more heroes (player colours)
    if (feedUntil > 0) { // AS6 round 3: a vampire feeding 2.5 m from you, still, then idle at view feedUntil (the server's rows)
      const fed = k >= feedUntil;
      u.push(70, feedCode, Math.round((mx + 2.5) * 10), Math.round((my + 3) * 10), 90, fed ? 0 : 30, 100);
      u.push(71, 2, Math.round((mx + 3.6) * 10), Math.round((my + 3) * 10), 0, fed ? 35 : 4, 100);
    }
    if (poolActors) {
      u.push(30, 2, Math.round((lights[0][0] - 0.9) * 10), Math.round((lights[0][1] - 0.4) * 10), 0, 1, 100); // a villager at the post
      u.push(31, 1, Math.round((lights[0][0] - 9.6) * 10), Math.round(lights[0][1] * 10), 90, 1, 100); // a vampire at 9.6 m
    }
    for (let i = 0; i < villagers; i++) { const a = i / villagers * 6.283 + k / 200; u.push(40 + i, 2, Math.round((mx + Math.cos(a) * 5) * 10), Math.round((my + Math.sin(a) * 5) * 10), (a * 57 + 90) % 360 | 0, k >= drainAt ? 35 : 1, 100); }
    if (people) u.push(...crowdRows(people, mx, my));
    crowd.forEach(([x, y, d], i) => u.push(300 + i, 2, Math.round((vx + ox + x) * 10), Math.round((vy + oy + y) * 10), d, 0, 100));
    for (let i = 0; i < 30; i++) { const hx = MAP.herds[i % 3].x, hy = MAP.herds[i % 3].y; u.push(100 + i, 4 + (i % 2), Math.round((hx + (i % 5) * 2.5) * 10), Math.round((hy + Math.floor(i / 5) * 2) * 10), (i * 40) % 360, i % 3 === 0 ? 1 : 3, 100); }
    for (let i = 0; i < beasts; i++) { const a = i / beasts * 6.283 + k / 150, r = 8 + (i * 7) % 33; u.push(200 + i, 7 + (i % 3), Math.round((mx + Math.cos(a) * r) * 10), Math.round((my + Math.sin(a) * r) * 10), (a * 57 + 90) % 360 | 0, 1, 100); }
    if (hurt) { const s = forgeStand(g0[0] + 6, g0[1], 0); u.push(700, 2, Math.round(s.x * 10), Math.round(s.y * 10), 48, 25, 100); }
    const titled: number[] = [];
    if (hurt) for (const id of [700, ...workers.map((_, i) => 500 + i), ...Array.from({ length: villagers }, (_, i) => 40 + i)]) titled.push(id, 1 + (id % 9) + (id % 2) * 10);
    const hurtFx: any[] = [], c = k % 120; let newStat = false;
    if (hurt) {
      workers.forEach(([x, y, cx, cy], i) => u.push(500 + i, 2, Math.round(x * 10), Math.round(y * 10), Math.round((Math.atan2(cy - y, cx - x) * 180) / Math.PI + 360) % 360, 5, 100));
      const tear = c >= 10 && c < 40, x = g0[0] + 0.5, y = g0[1] - 1.5; // at gate 70, from the side the camera sees
      if (ownAct && side === 1) { u[2] = Math.round(x * 10); u[3] = Math.round(y * 10); u[4] = 90; u[5] = tear ? 6 : 0; }
      else u.push(520, 1, Math.round(x * 10), Math.round(y * 10), 90, tear ? 6 : 0, 100);
      if (!whole && (c === 40 || c === 90)) { buildings.find((b) => b[0] === 70)![12] = c === 40 ? 1 : 0; newStat = true; }
      if (!whole && c === 40) hurtFx.push({ k: "sab", b: 70, kd: "gate" });
    }
    if (done) u.push(...doneRows(k / 10));
    const dragged = dragKind >= 0 ? dragRows(k / 10, mx, my) : null;
    if (dragged) u.push(...dragged.u);
    const fx = sfx ? sfxRound(k, mx, my, u) : hurtFx;
    if (q.get("event") && k === Math.round(voteS * 10)) fx.push({ k: "plan", p: Math.max(0, planP), h: 1 });
    if (q.get("danger") && k % 40 === 5) fx.push({ k: "taken", n: "Ada", at: "at the north gate" });
    client.state({ ...(dragged ? { dr: dragged.dr } : {}), ...(sun.length ? { sun } : {}), ...(hurt && side === 0 ? { rep: 50, mend: workers.map((_, i) => 500 + i), ti: titled, fo: [2, 1, 0, 2, 0, 2, 2, 40, 700], r: [40, 40, 60, 20, 12, 20, 0, 0, 0] } : {}), ...(planP >= 0 || voteS ? { pb: q.get("pb") ? [40, 41] : [], r: [40, 40, Number(q.get("wood") ?? 160), 20, 12, 20, 0, 0, 12] } : {}),
      ...(voteS && k / 10 < voteS ? { pv: [1, Math.round((Number(q.get("t") ?? 0) + voteS) * 10), 1, q.get("by") ? 20 : 0, q.get("by") ? 0 : -1, votes ? 2 : -1, [0, q.get("by") ? 1 : 0, 0], [1, votes, q.get("short") ? 2 : 0], [2, votes, 0]] } : {}), phase, clock: t, day: 1, u, me: { id: "p0", u: 1, side, hp: 80, max: 80, alive: true, ...(side === 1 ? { hidden, ...(ownAct && c >= 10 && c < 40 ? { act: "sabotage" } : {}) } : {}) } }, fx, k === 0 || newStat ? { ...stat, buildings: buildings.map((b) => [...b]) } : undefined, performance.now());
    k++; t += 0.1;
  };
  if (feedUntil > 0) (window as any).__fangLogAnim?.(70);
  push();
  setInterval(push, 100);
  const frames: number[] = ((window as any).__fangFrames = []);
  let last = performance.now();
  const frame = (now: number) => { frames.push(now - last); if (frames.length > 1200) frames.shift(); last = now; client.frame(now); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}

/** &sfx=1: an 8 s round (k = views at 10 Hz) of sound events, adding its units to the rows `u`. Near you, on screen: a
 *  villager swinging (300), a worker chopping (303), an archer (302) shooting at a vampire (10) and at the ground, the
 *  bell. Far off screen (120 m east): a villager swinging (301) and an arrow from an archer this view does not hold
 *  (999). From k 0, so the first 2 s show nothing plays then but the ambience. */
export function sfxRound(k: number, mx: number, my: number, u: number[]): any[] {
  const c = k % 80, fx: any[] = [];
  const swing = c >= 10 && c < 16 ? 9 : 0;
  u.push(300, 2, Math.round((mx + 4) * 10), Math.round((my + 2) * 10), 180, swing, 100);
  u.push(301, 2, Math.round((mx + 120) * 10), Math.round(my * 10), 180, swing, 100);
  u.push(302, 6, Math.round((mx - 5) * 10), Math.round((my + 3) * 10), 0, c >= 30 && c < 51 ? 8 : 0, 100);
  u.push(303, 2, Math.round((mx - 3) * 10), Math.round((my + 6) * 10), 90, 20, 100);
  if (c === 30) fx.push({ k: "arrow", a: 302, x0: mx - 5, y0: my + 3, x1: mx + 6, y1: my + 9, tg: 10, h: 0, fl: 0.4, lo: 1430, tw: 0 });
  if (c === 55) fx.push({ k: "arrow", a: 999, x0: mx + 120, y0: my, x1: mx + 125, y1: my + 4, tg: 301, h: 1, fl: 0.2, lo: 1430, tw: 0 });
  if (c === 60) fx.push({ k: "bell", b: 63 });
  if (k === 5) fx.push({ k: "bell", b: 63 }); // in the first 2 s: must not play
  return fx;
}

/** &crowd=n: n people round (mx, my), nobody nearer than 1.5 m, the furthest 10.5 m out at 48: every third a soldier, the
 *  four weapons in turn, the others villagers standing, walking and mending. */
export function crowdRows(n: number, mx: number, my: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const r = 1.5 + 1.32 * Math.sqrt(i), a = i * 2.39996, armed = i % 3 === 2;
    out.push(400 + i, armed ? WEAPON_CODE[WEAPONS[Math.floor(i / 3) % 4]] : 2, Math.round((mx + r * Math.cos(a)) * 10), Math.round((my + r * Math.sin(a) * 0.8) * 10), (i * 137) % 360,
      armed ? STATE.idle : [STATE.idle, STATE.moving, STATE.repairing][i % 4 % 3], 100);
  }
  return out;
}

/** &huddle=n: [x, y, heading] of n villagers standing in a loose crowd west of your start (about 1.4 m apart, nobody
 *  within 1.1 m of the line you walk) and, last, one alone in the open to the east. */
export function huddle(n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; out.length < n; i++) {
    const r = 0.9 * Math.sqrt(i + 0.5), a = i * 2.39996, x = -4.5 + r * Math.cos(a), y = r * Math.sin(a);
    if (Math.abs(y) > 0.6 && Math.hypot(x, y) > 1.1) out.push([x, y, (i * 137) % 360]);
  }
  if (n) out.push([3.2, 0.4, 200]);
  return out;
}

/** The bench's &walk: at `sec` seconds, how far along the leg (0 .. 1) you are and which way you go (1 out, -1 back),
 *  walking `len` m at 1.4 m/s there and back. */
export function walkPos(sec: number, len: number): { f: number; dir: 1 | -1 } {
  if (!len) return { f: 0, dir: 1 };
  const leg = len / 1.4, c = sec % (2 * leg);
  return c < leg ? { f: c / leg, dir: 1 } : { f: 2 - c / leg, dir: -1 };
}
