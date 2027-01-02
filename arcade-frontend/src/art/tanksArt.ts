// Nexin Tanks' pictures (docs/art/nexin-tanks.md): loads the sheets, gives each team its colour once, and draws a thing at a
// place on the canvas. 64 px a tile; the caller's transform turns tiles into screen px, so everything here is in tiles.
import { artUrl } from "../artVersion";
import { heading, TEAM_HEX, trackFrame } from "../games/tanksLogic";
import type { Building, Kind, Placed } from "../games/tanksCity";

export const MASTER = 64;
export interface Sheet { emblem?: [number, number][]; smoke?: [number, number][]; at?: number[]; fall?: number[]; file: string; w: number; h: number; frames: number; cols: number; ax: number; ay: number; /** where a frame has a pivot of its own */ pivots?: [number, number][] }
type Pic = CanvasImageSource & { width: number; height: number };
const DIR = "/art-textures/tanks/";
/** Sheets with a layer of paint that takes the team's colour. */
export const PAINTED = ["tank-hull", "tank-turret", "tank-barrel", "mayor-hull", "mayor-turret", "mayor-barrel", "driver", "cell-gate"] as const;
export const PLAIN = ["tank-track", "tank-shadow", "mayor-shadow", "tank-wreck", "emblems", "fx-muzzle", "fx-hit", "fx-explosion"] as const;
/** The same for cities (city.json): buildings, turrets, walls, and what lies about. */
export const CITY_PAINTED = ["b-command", "b-house", "b-research", "b-factory", "b-hospital", "turret-base", "turret-head", "turret-off", "wall", "shot-laser"] as const;
export const CITY_PLAIN = ["b-command-dark", "b-house-dark", "b-research-dark", "b-factory-dark", "b-hospital-dark", "b-rubble", "emblems-roof", "emblems-command", "items-roof", "items-bay", "mine", "dfg", "bomb",
  "turret-barrel", "turret-barrel-shadow", "roof-bits", "roof-grime", "shot-turret", "fx-laser-hit", "fx-dfg", "fx-chimney", "fx-damage", "fx-building"] as const;
/** The orb, rockets and the way to rival cities (orbs.json). */
export const ORB_PAINTED = ["pointers"] as const;
export const ORB_PLAIN = ["orb", "orb-carried", "blast-city", "shot-rocket", "fx-rocket-hit"] as const;
const SHEET_OF: Record<Kind, string> = { centre: "b-command", house: "b-house", research: "b-research", factory: "b-factory", hospital: "b-hospital" };
/** The game's items in the order of the items sheets. */
const ITEM_FRAMES = ["laser", "medkit", "dfg", "bomb", "orb", "rocket", "base", "plasma", "sleeper", "wall", "mine"];
/** The same number for the same place, so a building always looks the same: 0 to 1. */
const spin = (x: number, y: number, k = 0) => { const s = Math.sin(x * 12.9898 + y * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
const PIVOT = -0.1; // the turret's ring, in tiles ahead of the tank's middle
const SHADE = { hull: 14 / MASTER, barrel: 5 / MASTER }; // which way shadows fall: the same on the screen at any heading

export const loadImage = (file: string): Promise<HTMLImageElement> => new Promise((ok, bad) => {
  const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error(`${file} didn't load`)); i.src = artUrl(DIR + file);
});
export const loadJson = async <T>(file: string): Promise<T> => { const r = await fetch(artUrl(DIR + file)); if (!r.ok) throw new Error(`${file}: ${r.status}`); return r.json() as Promise<T>; };

/** The grey picture with its paint in the team's colour. */
export function painted(base: Pic, paint: Pic, hex: string): HTMLCanvasElement {
  const layer = document.createElement("canvas"), out = document.createElement("canvas");
  layer.width = out.width = base.width; layer.height = out.height = base.height;
  const l = layer.getContext("2d")!, o = out.getContext("2d")!;
  l.drawImage(paint, 0, 0); l.globalCompositeOperation = "multiply"; l.fillStyle = hex; l.fillRect(0, 0, layer.width, layer.height);
  l.globalCompositeOperation = "destination-in"; l.drawImage(paint, 0, 0);
  o.drawImage(base, 0, 0); o.drawImage(layer, 0, 0);
  layer.width = layer.height = 0; // its memory goes now, not when the browser gets to it
  return out;
}

/** How a tank stands: `gun` is how far its barrel is pushed back (tiles), `lean` how far the body sits off its tracks. */
export interface TankLook { x: number; y: number; a: number; turret: number; team: number; /** the mayor's own model */ mayor: boolean; left: number; right: number; speed: number; gun: number; lean: number }

export class TanksArt {
  private teams = new Map<string, Pic>();
  private constructor(private data: Record<string, Sheet>, private pics: Map<string, Pic>) {}

  static async load(): Promise<TanksArt> {
    const [mine, city, orbs] = await Promise.all([loadJson<Record<string, Sheet>>("tanks.json"), loadJson<Record<string, Sheet>>("city.json"), loadJson<Record<string, Sheet>>("orbs.json")]), data = { ...mine, ...city, ...orbs }, pics = new Map<string, Pic>();
    await Promise.all([...PAINTED, ...PLAIN, ...CITY_PAINTED, ...CITY_PLAIN, ...ORB_PAINTED, ...ORB_PLAIN].map(async (n) => { pics.set(n, await loadImage(data[n].file)); }));
    await Promise.all([...PAINTED, ...CITY_PAINTED, ...ORB_PAINTED].map(async (n) => { pics.set(`${n}-paint`, await loadImage(data[n].file.replace(/\.webp$/, "-paint.webp"))); }));
    return new TanksArt(data, pics);
  }

  /** Gives a team its sheets, so none has to be made in the middle of a fight. */
  ready(team: number) { for (const n of [...PAINTED, ...ORB_PAINTED]) this.of(n, team); }
  private soon: [string, number][] = []; private asked = new Set<number>();
  /** A team has a city: its buildings get their colour, one sheet a frame (`warm`). */
  city(team: number) { if (team < 0 || this.asked.has(team)) return; this.asked.add(team); for (const n of CITY_PAINTED) this.soon.push([n, team]); }
  warm() { const s = this.soon.shift(); if (s) this.of(s[0], s[1]); }
  private of(name: string, team: number): Pic {
    if (team < 0) return this.pics.get(name)!;
    const k = `${name}/${team}`; let p = this.teams.get(k);
    if (!p) this.teams.set(k, p = painted(this.pics.get(name)!, this.pics.get(`${name}-paint`)!, TEAM_HEX[team]));
    return p;
  }

  /** One frame, its pivot at (x, y), turned by `a`. */
  put(g: CanvasRenderingContext2D, name: string, frame: number, x: number, y: number, a = 0, team = -1, flip = false, scale = 1) {
    const s = this.data[name], p = this.of(name, team), i = Math.max(0, Math.min(s.frames - 1, frame)), [ax, ay] = s.pivots?.[i] ?? [s.ax, s.ay];
    g.save(); g.translate(x, y); if (a) g.rotate(a); g.scale(scale / MASTER, ((flip ? -1 : 1) * scale) / MASTER);
    g.drawImage(p, (i % s.cols) * s.w, Math.floor(i / s.cols) * s.h, s.w, s.h, -ax, -ay, s.w, s.h);
    g.restore();
  }

  tank(g: CanvasRenderingContext2D, t: TankLook) {
    const kind = t.mayor ? "mayor" : "tank";
    const c = Math.cos(t.a), s = Math.sin(t.a), side = 0.72; // the middle of a track, from the tank's
    const at = (f: number, r: number): [number, number] => [t.x + c * f - s * r, t.y + s * f + c * r];
    this.put(g, `${kind}-shadow`, 0, t.x + SHADE.hull, t.y + SHADE.hull, t.a);
    this.put(g, "tank-track", trackFrame(t.left, t.speed), ...at(0, -side), t.a);
    this.put(g, "tank-track", trackFrame(t.right, t.speed), ...at(0, side), t.a, -1, true);
    const [hx, hy] = at(t.lean, 0), [hi, hr] = heading(t.a, this.data[`${kind}-hull`].frames);
    this.put(g, `${kind}-hull`, hi, hx, hy, hr, t.team);
    const [px, py] = at(PIVOT + t.lean, 0), [ti, tr] = heading(t.turret, this.data[`${kind}-turret`].frames);
    const gx = px - Math.cos(t.turret) * t.gun, gy = py - Math.sin(t.turret) * t.gun;
    this.put(g, `${kind}-shadow`, 2, gx + SHADE.barrel, gy + SHADE.barrel, t.turret);
    this.put(g, `${kind}-barrel`, 0, gx, gy, t.turret, t.team);
    this.put(g, `${kind}-turret`, ti, px, py, tr, t.team);
    const back = 0.2; // the emblem lies on the rear half of the roof
    this.put(g, "emblems", t.team, px - Math.cos(t.turret) * back, py - Math.sin(t.turret) * back, t.turret);
  }

  /** The orb on the rear deck of the tank that carries it. */
  carried(g: CanvasRenderingContext2D, x: number, y: number, a: number, t: number) { this.put(g, "orb-carried", Math.floor(t * 8) % 12, x - Math.cos(a) * 0.62, y - Math.sin(a) * 0.62, a); }
  /** At the screen's edge, the way to a city: a plaque that points there, its emblem upright. */
  pointer(g: CanvasRenderingContext2D, x: number, y: number, a: number, team: number) { this.put(g, "pointers", 0, x, y, a, team); this.put(g, "emblems", team, x, y); }

  driver(g: CanvasRenderingContext2D, x: number, y: number, a: number, team: number, frame: number) {
    const [i, rest] = heading(a, 8); this.put(g, "driver", i * 12 + frame, x, y, rest, team);
  }

  // ---------------------------------------------------------------------------------------- cities
  /** One item, `size` tiles wide, its middle at (x, y); also for the panels, where a tile is a picture's px. */
  item(g: CanvasRenderingContext2D, item: string, x: number, y: number, size: number) {
    const s = this.data["items-roof"], i = ITEM_FRAMES.indexOf(item); if (i < 0) return;
    g.drawImage(this.pics.get("items-roof")!, (i % s.cols) * s.w, Math.floor(i / s.cols) * s.h, s.w, s.h, x - (s.ax / 144) * size, y - (s.ay / 144) * size, (s.w / 144) * size, (s.h / 144) * size);
  }
  building(g: CanvasRenderingContext2D, b: Building, on: boolean, t: number) {
    const n = SHEET_OF[b.kind], s = this.data[n], x = b.x + 3, y = b.y + 3, look = Math.floor(spin(b.x, b.y) * s.frames), px = 1 / MASTER;
    this.put(g, n, look, x, y, 0, b.team);
    const grime = spin(b.x, b.y, 1); // wear that differs by place, so a town isn't a sheet of stamps
    g.globalAlpha = 0.5; this.put(g, "roof-grime", Math.floor(grime * 4), x - 1.6 + grime * 3.2, y - 1.4 + spin(b.x, b.y, 2) * 1.2, spin(b.x, b.y, 3) * 6.28); g.globalAlpha = 1;
    const e = s.emblem?.[look] ?? s.emblem?.[0]; if (e) this.put(g, b.kind === "centre" ? "emblems-command" : "emblems-roof", b.team, x + e[0] * px, y + e[1] * px);
    if (b.item) this.item(g, b.item, x, y - 1, 2.25);
    if (b.item === "orb" && b.kind === "factory" && b.stock) this.put(g, "orb", Math.floor(t * 8) % 12, x, y + 2);
    else if (b.kind === "factory" && b.stock) { const k = Math.min(8, b.stock); for (let i = 0; i < k; i++) this.put(g, "items-bay", ITEM_FRAMES.indexOf(b.item!), x + (i - (k - 1) / 2) * 0.68, y + 2 + (spin(b.x, i) - 0.5) * 0.3); }
    if (!on) this.put(g, `${n}-dark`, look, x, y);
    else if (b.kind === "factory" && s.smoke) { const c = s.smoke[look]; this.put(g, "fx-chimney", Math.floor(t * 10 + b.id * 7) % 24, x + c[0] * px, y + c[1] * px); }
    // shot at: it burns in one place, then in three, before it falls
    const fires = b.hurt ? (b.hurt > 1 ? 3 : 1) : 0;
    for (let i = 0; i < fires; i++) this.put(g, "fx-damage", Math.floor(t * 12 + b.id * 5 + i * 7) % 24, x + [-1.5, 1.6, 0.2][i], y + [-1.5, -0.6, 0.7][i]);
  }
  /** A turret's foot; its head goes over the tanks beside it. */
  foot(g: CanvasRenderingContext2D, p: Placed) { this.put(g, "turret-base", p.type, p.x, p.y, 0, p.team); }
  head(g: CanvasRenderingContext2D, p: Placed, a: number, since: number, t: number) {
    if (!p.works) { this.put(g, "turret-off", p.type, p.x, p.y, 0, p.team); return; }
    const back = since < 0.03 ? since / 0.03 : since < 0.2 ? 1 - (since - 0.03) / 0.17 : 0, c = Math.cos(a), s = Math.sin(a), k = back * 0.12, fall = this.data["turret-barrel-shadow"].fall![p.type] / MASTER, [i, rest] = heading(a, 16);
    this.put(g, "turret-barrel-shadow", p.type, p.x - c * k + fall, p.y - s * k + fall, a);
    this.put(g, "turret-barrel", p.type * 2 + (since < 0.12 ? 1 : 0), p.x - c * k, p.y - s * k, a);
    this.put(g, "turret-head", p.type * 16 + i, p.x, p.y, rest, p.team);
    if (p.hurt > 1) this.put(g, "fx-damage", Math.floor(t * 12 + p.id * 5) % 24, p.x, p.y);
  }
  wall(g: CanvasRenderingContext2D, p: Placed) { this.put(g, "wall", p.hurt, p.x, p.y, 0, p.team); }
  /** A mine, DFG or bomb on the ground; `age`: seconds a bomb has been there. */
  lying(g: CanvasRenderingContext2D, p: Placed, age: number) {
    if (p.kind !== "bomb") { this.put(g, p.kind, p.works ? 0 : 1, p.x, p.y); return; }
    const at = this.data.bomb.at!; let i = at.length - 1; while (i > 0 && at[i] > age) i--;
    this.put(g, "bomb", i === at.length - 1 ? 8 + (Math.floor((age - at[i]) * 10) % 2) : i, p.x, p.y);
  }
  /** A building's picture for the panels, `px` high, in a team's colour. */
  portrait(kind: Kind, item: string | null, team: number, px: number): HTMLCanvasElement {
    const c = document.createElement("canvas"); c.width = c.height = px; const g = c.getContext("2d")!; g.imageSmoothingQuality = "high";
    if (item) { this.item(g, item, px / 2, px / 2, px * 0.92); return c; }
    g.scale(px / 6.6, px / 6.6); this.building(g, { id: 0, kind, item: null, x: 0.2, y: 0.2, team, housed: true, done: false, stock: 0 }, true, 0); return c;
  }

  wreck(g: CanvasRenderingContext2D, x: number, y: number, a: number) {
    const [i, rest] = heading(a, this.data["tank-wreck"].frames); this.put(g, "tank-wreck", i, x, y, rest);
  }
}
