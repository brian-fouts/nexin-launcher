// The ground on Nexin Tanks' screen: pieces of 8 x 8 tiles (tanksTerrain.ts) baked in a worker at the screen's own scale, nearest
// first and one ring ahead of what shows, with the lava's melt drifting behind the pieces that have holes for it.
import { artUrl } from "../artVersion";
import type { TankMap } from "../games/tanksDrive";
import mapFile from "../games/tanksMap.json";
import { loadImage, loadJson } from "./tanksArt";
import { Baker, FILES, P, Terrain, type Info, type Pics } from "./tanksTerrain";

interface Piece { image: ImageBitmap | HTMLCanvasElement; lava: boolean; size: number; used: number }
type Done = { x: number; y: number; size: number; lava: boolean; image: ImageBitmap | HTMLCanvasElement; ms: number };
const DIR = "/art-textures/tanks/", EARTH = "#45413d";
/** The pieces a view needs, nearest its middle first: the ones it shows, then `ring` more all round. Px, `size` px a piece. */
export function wanted(ox: number, oy: number, W: number, H: number, size: number, ring: number): { x: number; y: number; shown: boolean }[] {
  const x0 = Math.floor(ox / size), y0 = Math.floor(oy / size), x1 = Math.floor((ox + W - 1) / size), y1 = Math.floor((oy + H - 1) / size), out: { x: number; y: number; shown: boolean; d: number }[] = [];
  for (let y = y0 - ring; y <= y1 + ring; y++) for (let x = x0 - ring; x <= x1 + ring; x++) {
    const shown = x >= x0 && x <= x1 && y >= y0 && y <= y1;
    out.push({ x, y, shown, d: (shown ? 0 : 1e6) + Math.hypot((x + 0.5) * size - ox - W / 2, (y + 0.5) * size - oy - H / 2) });
  }
  return out.sort((a, b) => a.d - b.d);
}

export class TanksGround {
  /** How long the last pieces took to bake (ms), for the play test. */
  readonly bakes: number[] = [];
  private pieces = new Map<string, Piece>(); private busy = new Set<string>(); private melt: CanvasPattern[] = []; private meltSize = 0; private frame = 0; private home: [number, number] | null = null;
  private constructor(private meltPic: HTMLImageElement, private bake: (x: number, y: number, size: number) => void, private stop: () => void) {}

  static async load(map: TankMap): Promise<TanksGround> {
    const [info, melt] = await Promise.all([loadJson<Info>("terrain.json"), loadImage("lava-melt.webp")]);
    const data = { size: map.size, tiles: map.tiles, roads: mapFile.roads }, files = info as unknown as Record<string, { file: string }>;
    if (typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap !== "undefined") {
      const w = new Worker(new URL("./tanksTerrain.worker.ts", import.meta.url), { type: "module" });
      try {
        await new Promise<void>((ok, bad) => {
          w.onmessage = (e) => (e.data.error ? bad(new Error(e.data.error)) : ok()); w.onerror = (e) => bad(new Error(e.message || "the ground's worker won't start"));
          w.postMessage({ start: { map: data, info, urls: Object.fromEntries(FILES.map((f) => [f, new URL(artUrl(DIR + files[f].file), location.href).href])) } });
        });
        const g = new TanksGround(melt, (x, y, size) => w.postMessage({ bake: { x, y, size } }), () => w.terminate());
        w.onmessage = (e) => { if (e.data.error) console.error("Nexin Tanks: a piece of ground failed", e.data.error); else g.done(e.data); };
        return g;
      } catch (e) { w.terminate(); console.warn("Nexin Tanks: the ground is made on the page", e); }
    }
    // no worker here (or no canvas in one): the page bakes, one piece at a time between frames
    const pics = Object.fromEntries(await Promise.all(FILES.map(async (f) => [f, await loadImage(files[f].file)]))) as unknown as Pics;
    const make = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
    const baker = new Baker(new Terrain(data, info), info, pics, make); let off = false;
    const g: TanksGround = new TanksGround(melt, (x, y, size) => { setTimeout(() => {
      if (off) return; const t0 = performance.now(), r = baker.piece(x, y), image = make(size, size), q = image.getContext("2d")!;
      q.imageSmoothingQuality = "high"; q.drawImage(r.canvas, 0, 0, size, size); g.done({ x, y, size, lava: r.lava, image, ms: performance.now() - t0 });
    }, 0); }, () => { off = true; });
    return g;
  }

  private done(r: Done) {
    const k = `${r.x},${r.y}`; this.busy.delete(k); this.drop(k);
    this.pieces.set(k, { image: r.image, lava: r.lava, size: r.size, used: this.frame }); this.bakes.push(r.ms); if (this.bakes.length > 200) this.bakes.shift();
  }
  private drop(k: string) { const p = this.pieces.get(k); if (!p) return; if ("close" in p.image) p.image.close(); else p.image.width = 0; this.pieces.delete(k); }

  /** You may soon stand at (x, y) without driving there: has the ground there ready. */
  soon(x: number, y: number) { this.home = [x, y]; }

  /** Draws the view whose upper left is (ox, oy) px from the map's; `size` px a piece must be a whole number. True when nothing is missing. */
  draw(g: CanvasRenderingContext2D, ox: number, oy: number, W: number, H: number, ppt: number, t: number): boolean {
    const size = Math.round(ppt * P), here = wanted(ox, oy, W, H, size, 1), ask = this.home ? [...here, ...wanted(Math.round(this.home[0] * ppt - W / 2), Math.round(this.home[1] * ppt - H / 2), W, H, size, 0)] : here;
    this.home = null; this.frame++;
    for (const w of ask) {
      const k = `${w.x},${w.y}`, p = this.pieces.get(k); if (p) p.used = this.frame;
      if ((!p || p.size !== size) && this.busy.size < 2 && !this.busy.has(k)) { this.busy.add(k); this.bake(w.x, w.y, size); }
    }
    let all = true; const shown = here.filter((w) => w.shown).map((w) => { const p = this.pieces.get(`${w.x},${w.y}`); if (!p) all = false; return { p, x: w.x * size - ox, y: w.y * size - oy }; });
    if (!all) { g.fillStyle = EARTH; for (const s of shown) if (!s.p) g.fillRect(s.x, s.y, size, size); } // else the last picture would stay there, from wherever you were
    if (shown.some((s) => s.p?.lava)) {
      this.warm(g, size);
      const layer = (i: number, vx: number, vy: number, alpha: number) => {
        const n = i ? Math.round(size * 1.4) : size, dx = (vx * t * ppt - ox) % n, dy = (vy * t * ppt - oy) % n; // the pattern moves, the crust doesn't
        g.setTransform(1, 0, 0, 1, dx, dy); g.globalAlpha = alpha; g.fillStyle = this.melt[i];
        for (const s of shown) if (s.p?.lava) g.fillRect(s.x - dx, s.y - dy, size, size);
      };
      g.fillStyle = "#1d0a05"; for (const s of shown) if (s.p?.lava) g.fillRect(s.x, s.y, size, size);
      layer(0, 0.13, 0.075, 0.925 + 0.075 * Math.sin((t / 6) * 2 * Math.PI)); layer(1, -0.06, 0.08, 0.5 + 0.06 * Math.sin((t / 6) * 2 * Math.PI + 2)); // it breathes, slowly
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    }
    g.imageSmoothingEnabled = true;
    for (const s of shown) if (s.p) g.drawImage(s.p.image, s.x, s.y, size, size);
    const most = ask.length + 12; // some of what you drove past stays, the rest goes, longest unseen first
    if (this.pieces.size > most) for (const [k] of [...this.pieces].sort((a, b) => a[1].used - b[1].used).slice(0, this.pieces.size - most)) this.drop(k);
    return all;
  }
  /** The melt at the screen's scale: as painted, and swapped over 1.4 times larger, so the two never repeat together. */
  private warm(g: CanvasRenderingContext2D, size: number) {
    if (this.meltSize === size) return; this.meltSize = size;
    this.melt = [false, true].map((swap) => {
      const c = document.createElement("canvas"), n = c.width = c.height = swap ? Math.round(size * 1.4) : size, q = c.getContext("2d")!, k = n / this.meltPic.width;
      q.imageSmoothingQuality = "high"; q.setTransform(swap ? 0 : k, swap ? k : 0, swap ? k : 0, swap ? 0 : k, 0, 0); q.drawImage(this.meltPic, 0, 0);
      return g.createPattern(c, "repeat")!;
    });
  }
  destroy() { this.stop(); for (const k of [...this.pieces.keys()]) this.drop(k); this.melt = []; }
}
