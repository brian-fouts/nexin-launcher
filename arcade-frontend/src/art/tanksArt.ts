// Nexin Tanks' pictures (docs/art/nexin-tanks.md): loads the sheets, gives each team its colour once, and draws a thing at a
// place on the canvas. 64 px a tile; the caller's transform turns tiles into screen px, so everything here is in tiles.
import { artUrl } from "../artVersion";
import { heading, TEAM_HEX, trackFrame } from "../games/tanksLogic";

export const MASTER = 64;
export interface Sheet { file: string; w: number; h: number; frames: number; cols: number; ax: number; ay: number; /** where a frame has a pivot of its own */ pivots?: [number, number][] }
type Pic = CanvasImageSource & { width: number; height: number };
const DIR = "/art-textures/tanks/";
/** Sheets with a layer of paint that takes the team's colour. */
export const PAINTED = ["tank-hull", "tank-turret", "tank-barrel", "shot-cannon", "driver", "cell", "cell-gate"] as const;
export const PLAIN = ["tank-track", "tank-shadow", "tank-wreck", "emblems", "fx-muzzle", "fx-hit", "fx-explosion"] as const;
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
export interface TankLook { x: number; y: number; a: number; turret: number; team: number; left: number; right: number; speed: number; gun: number; lean: number }

export class TanksArt {
  private teams = new Map<string, Pic>();
  private constructor(private data: Record<string, Sheet>, private pics: Map<string, Pic>) {}

  static async load(): Promise<TanksArt> {
    const data = await loadJson<Record<string, Sheet>>("tanks.json"), pics = new Map<string, Pic>();
    await Promise.all([...PAINTED, ...PLAIN].map(async (n) => { pics.set(n, await loadImage(data[n].file)); }));
    await Promise.all(PAINTED.map(async (n) => { pics.set(`${n}-paint`, await loadImage(data[n].file.replace(/\.webp$/, "-paint.webp"))); }));
    return new TanksArt(data, pics);
  }

  /** Gives a team its sheets, so none has to be made in the middle of a fight. */
  ready(team: number) { for (const n of PAINTED) this.of(n, team); }
  private of(name: string, team: number): Pic {
    if (team < 0) return this.pics.get(name)!;
    const k = `${name}/${team}`; let p = this.teams.get(k);
    if (!p) this.teams.set(k, p = painted(this.pics.get(name)!, this.pics.get(`${name}-paint`)!, TEAM_HEX[team]));
    return p;
  }

  /** One frame, its pivot at (x, y), turned by `a`. */
  put(g: CanvasRenderingContext2D, name: string, frame: number, x: number, y: number, a = 0, team = -1, flip = false) {
    const s = this.data[name], p = this.of(name, team), i = Math.max(0, Math.min(s.frames - 1, frame)), [ax, ay] = s.pivots?.[i] ?? [s.ax, s.ay];
    g.save(); g.translate(x, y); if (a) g.rotate(a); g.scale(1 / MASTER, (flip ? -1 : 1) / MASTER);
    g.drawImage(p, (i % s.cols) * s.w, Math.floor(i / s.cols) * s.h, s.w, s.h, -ax, -ay, s.w, s.h);
    g.restore();
  }

  tank(g: CanvasRenderingContext2D, t: TankLook) {
    const c = Math.cos(t.a), s = Math.sin(t.a), side = 0.72; // the middle of a track, from the tank's
    const at = (f: number, r: number): [number, number] => [t.x + c * f - s * r, t.y + s * f + c * r];
    this.put(g, "tank-shadow", 0, t.x + SHADE.hull, t.y + SHADE.hull, t.a);
    this.put(g, "tank-track", trackFrame(t.left, t.speed), ...at(0, -side), t.a);
    this.put(g, "tank-track", trackFrame(t.right, t.speed), ...at(0, side), t.a, -1, true);
    const [hx, hy] = at(t.lean, 0), [hi, hr] = heading(t.a, this.data["tank-hull"].frames);
    this.put(g, "tank-hull", hi, hx, hy, hr, t.team);
    const [px, py] = at(PIVOT + t.lean, 0), [ti, tr] = heading(t.turret, this.data["tank-turret"].frames);
    const gx = px - Math.cos(t.turret) * t.gun, gy = py - Math.sin(t.turret) * t.gun;
    this.put(g, "tank-shadow", 2, gx + SHADE.barrel, gy + SHADE.barrel, t.turret);
    this.put(g, "tank-barrel", 0, gx, gy, t.turret, t.team);
    this.put(g, "tank-turret", ti, px, py, tr, t.team);
    const back = 0.2; // the emblem lies on the rear half of the roof
    this.put(g, "emblems", t.team, px - Math.cos(t.turret) * back, py - Math.sin(t.turret) * back, t.turret);
  }

  driver(g: CanvasRenderingContext2D, x: number, y: number, a: number, team: number, frame: number) {
    const [i, rest] = heading(a, 8); this.put(g, "driver", i * 12 + frame, x, y, rest, team);
  }

  wreck(g: CanvasRenderingContext2D, x: number, y: number, a: number) {
    const [i, rest] = heading(a, this.data["tank-wreck"].frames); this.put(g, "tank-wreck", i, x, y, rest);
  }
}
