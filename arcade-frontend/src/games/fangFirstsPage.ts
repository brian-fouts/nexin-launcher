// Of Fire and Fang's first-sight check (?firsts=1, no server; scripts/fang-firsts.mjs): the real client on an empty
// village; once it says it has loaded, everything a match can show comes into view for the first time, one thing a step.
// Every shader program has to be there before that (cto R4): one built later stops the picture until the graphics driver
// is done with it, 3.1 s in the owner's Firefox on Windows (feedback 6660c761). The script counts the programs per step.
import fang from "./fang";
import { DAY_S } from "./fangSun";
import { MAP } from "./fangScene";
import { CARRYING, STATE, VAMPIRE_S3_CODE, WEAPONS, WEAPON_CODE, WORKING } from "./fangLogic";
import { FOOT, KINDS } from "./fangVillage";

/** What a step changes: `u` unit rows beside you, `b` the building rows, `fx` events, `x` fields of the view, `st` of the static. */
export interface First { name: string; u?: number[][]; b?: number[]; fx?: Record<string, unknown>[]; x?: Record<string, unknown>; st?: Record<string, unknown>; night?: boolean; ghost?: string }
type Spot = (i: number) => [number, number];

/** Everything that can come into view, in an order in which no step hides behind an earlier one. */
export function firsts(side: number, near: Spot): First[] {
  const row = (uid: number, code: number, st: number): number[] => { const [x, y] = near(uid); return [uid, code, Math.round(x * 10), Math.round(y * 10), 90, st, 100]; };
  const house = (kind: number, stone: number, stage: number, hp: number, sab = 0): number[] => {
    const [w, d] = FOOT[KINDS[kind]], [x, y] = near(kind + 3).map((v) => Math.round(v / 2) * 2);
    return [900 + kind, kind, x - w, y - d, x + w, y + d, stone, stage, hp, 0, 0, 1, sab];
  };
  const out: First[] = [];
  for (const night of [false, true]) {
    const when = night ? "night" : "day", add = (f: First) => out.push({ ...f, name: `${when}: ${f.name}`, night });
    add({ name: "the light" });
    for (let k = 0; k < KINDS.length; k++) {
      for (const stage of [0, 1, 2]) add({ name: `${KINDS[k]} site ${stage}`, b: house(k, 0, stage, 100) });
      for (const stone of k < 2 ? [0, 1] : [0]) for (const hp of [100, 75, 30]) add({ name: `${KINDS[k]}${stone ? " stone" : ""} at ${hp}%`, b: house(k, stone, 3, hp) });
      if (KINDS[k] === "gate" || KINDS[k] === "brazier") add({ name: `${KINDS[k]} sabotaged`, b: house(k, 0, 3, 100, 1), fx: [{ k: "sab", b: 900 + k, kd: KINDS[k] }] });
      if (KINDS[k] === "bell") add({ name: "bell rings", b: house(k, 0, 3, 100), fx: [{ k: "bell", b: 900 + k }] });
      add({ name: `${KINDS[k]} placement ghost`, ghost: KINDS[k] });
    }
    const people: [string, number, number][] = [["hero", 0, 90], ["villager (man)", 2, 91], ["villager (girl)", 2, 92], ...WEAPONS.map((w, i): [string, number, number] => [w, WEAPON_CODE[w], 93 + i])];
    for (const [who, code, uid] of people) {
      add({ name: who, u: [row(uid, code, STATE.idle)] });
      for (const [what, st] of [["dead", STATE.dead], ["drained", STATE.drained], ["sinking", STATE.sinkingDrained]] as const) add({ name: `${who} ${what}`, u: [row(uid, code, st)] });
    }
    for (let i = 0; i < 5; i++) add({ name: `villager carries ${i}, works ${i}`, u: [row(91, 2, CARRYING + i), row(92, 2, WORKING + i)] });
    for (const [who, code] of [["vampire", 1], ["winged vampire", VAMPIRE_S3_CODE]] as const) {
      add({ name: who, u: [row(97, code, STATE.idle)], ...(code === 1 ? {} : { st: { wings: 1 } }) });
      add({ name: `${who} burning`, u: [row(97, code, STATE.moving)], x: { sun: [97, 30] } });
      add({ name: `${who} feeding`, u: [row(97, code, STATE.feeding), row(91, 2, STATE.dead)] });
      add({ name: `${who} dragging`, u: [row(97, code, STATE.dragging), row(92, 2, STATE.dead)], x: { dr: [[97, 92, 10]] } });
      add({ name: `${who} dead`, u: [row(97, code, STATE.dead)] });
    }
    for (const [who, code] of [["stag", 4], ["hind", 5], ["bear", 7], ["boar", 8], ["wolf", 9]] as const) {
      add({ name: who, u: [row(110 + code, code, STATE.moving)] });
      add({ name: `${who} enchanted`, u: [row(110 + code, code, STATE.attacking)], x: { en: [110 + code] } });
      add({ name: `${who} dead`, u: [row(110 + code, code, STATE.dead)] });
      add({ name: `${who} drained`, u: [row(110 + code, code, STATE.drained)] });
    }
    add({ name: "an arrow", u: [row(93, 6, STATE.shooting)], fx: [{ k: "arrow", a: 93, x0: near(93)[0], y0: near(93)[1], x1: near(3)[0], y1: near(3)[1], tg: 91, h: 0, fl: 1.2, lo: 0, tw: 0 }] });
    const tw = KINDS.indexOf("tower"), t = house(tw, 0, 3, 100), up = row(93, WEAPON_CODE.bow, STATE.idle);
    up[2] = Math.round((t[2] + t[4]) * 5); up[3] = Math.round((t[3] + t[5]) * 5);
    add({ name: "an archer on the tower", b: t, u: [up] });
    if (side === 0) add({ name: "locked gates", b: house(KINDS.indexOf("gate"), 0, 3, 100), x: { lock: 1 } });
    if (side === 0) add({ name: "titles", u: [row(91, 2, STATE.idle)], x: { ti: [91, 3] } });
    if (side === 1) add({ name: "your vampire hidden", x: { hidden: 1 } });
    add({ name: "a plan", st: { plan: [0, 1, [[0, near(2)[0], near(2)[1], 0], [2, near(5)[0], near(5)[1], 0]]], offer: [[0, 1]], ring_n: 20 } });
  }
  return out;
}

export function firstsPage(app: HTMLElement) {
  document.title = "Of Fire and Fang first sights";
  const q = new URLSearchParams(location.search), side = Number(q.get("side") ?? 0), every = Number(q.get("every") ?? 2), W = window as any;
  const canvas = document.createElement("canvas"), hud = document.createElement("div"), stage = document.createElement("div");
  hud.className = "hud"; stage.className = "stage"; stage.append(canvas, hud); app.append(stage);
  const client = fang({ canvas, g2: canvas.getContext("2d")!, hud, send: () => {}, meId: "p0", role: "player", toast: () => {} } as any);
  const cx = (MAP.village.x as number), cy = (MAP.village.y as number) - 6;
  const near: Spot = (i) => { const a = i * 2.39996, r = 4 + (i % 3) * 1.5; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.7]; };
  const list = firsts(side, near);
  const base = { map_id: MAP.id, teams: ["Humans", "Vampires"], speed: "normal", lights: [] as number[][], buildings: [] as number[][], nodes: [["b", cx + 6, cy + 4]],
    cost: { wall: { wood: 10 } }, upgrade: { wall: [15, 900], gate: [30, 1200] }, settler: { food: 20, water: 10 }, players: [[1, "p0", side, side === 0 ? 0 : 1], [90, "p1", 0, 0]] };
  let k = 0, step = -1, sent = "", readyAt = -1;
  W.__fangSteps = list.map((f) => f.name); W.__fangStep = "loading";
  const push = () => {
    if (readyAt < 0 && !client.busy!()) readyAt = k; // the page says it has loaded
    const s = readyAt < 0 ? -1 : W.__fangHold ? list.findIndex((l) => l.name === W.__fangHold) : Math.floor((k - readyAt) / every), f = s >= 0 ? list[Math.min(s, list.length - 1)] : null, fresh = s !== step;
    if (fresh) { step = s; W.__fangStep = f && s < list.length ? f.name : "done"; W.__fangGhost?.(f?.ghost ?? null, ...near(4)); }
    const night = !!f?.night, buildings = f?.b ? [f.b] : [];
    const lit = f?.b && (f.b[1] === 3 || f.b[1] === 4) && f.b[7] === 3 && !f.b[12] ? [[(f.b[2] + f.b[4]) / 2, (f.b[3] + f.b[5]) / 2, f.b[1] === 3 ? 10 : 18, 1]] : [];
    const st = { ...base, ...(f?.st ?? {}), buildings, lights: lit }, key = JSON.stringify([buildings, lit, f?.st]);
    const { hidden, ...x } = f?.x ?? {};
    const u = [1, side === 0 ? 0 : 1, Math.round(cx * 10), Math.round(cy * 10), 90, 0, 100, ...(f?.u ?? []).flat()];
    client.state({ ...x, phase: night ? "night" : "day", clock: (night ? DAY_S + 60 : 150) + (k % 10) / 10, day: 1, u,
      me: { id: "p0", u: 1, side, hp: 80, max: 80, alive: true, hidden: !!hidden } } as any, fresh ? (f?.fx ?? []) as any : [], key !== sent ? st as any : undefined, performance.now());
    sent = key; k++;
  };
  push();
  setInterval(push, 100);
  const frames: [number, string][] = (W.__fangFrames = []);
  let last = performance.now();
  const frame = (now: number) => { frames.push([now - last, W.__fangStep]); last = now; client.frame(now); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
