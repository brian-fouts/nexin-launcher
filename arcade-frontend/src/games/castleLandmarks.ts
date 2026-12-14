// Castle Squabble's landmarks beside the long lane (art step 6): the baked sprite atlas (tools/landmark-bake, the
// buildings' bake rig) drawn on the 2D ground layer after the grass and paving, before the castles, buildings and
// units. No 3D: 0 triangles, one drawImage per visible landmark (culled by castleLandmarksLogic.visibleRange, no
// per-frame allocation). Smaller copies of the atlas (1/2, 1/4) are used when zoomed out so the map view doesn't shimmer.
import { ALL_LANDMARKS, backToFront, drawRects, visibleRange, type AtlasEntry } from "./castleLandmarksLogic";
import { artUrl } from "../artVersion";

export const LANDMARKS_URL = "/art-textures/castle-landmarks/landmarks.png";
export const LANDMARKS_JSON = "/art-textures/castle-landmarks/landmarks.json";

/** The mip level for a draw: the largest copy whose px a game unit is at least the screen's (0 full, 1 half, 2 quarter). */
export function mipLevel(ppu: number, screenPpu: number, levels = 3): number {
  let l = 0;
  while (l < levels - 1 && ppu / 2 ** (l + 1) >= screenPpu) l++;
  return l;
}

export class CastleLandmarks {
  private mips: CanvasImageSource[] = [];
  private rects: Float32Array | null = null;
  private src: Float32Array | null = null; // per landmark: atlas x, y, w, h (level 0 px)
  private ppu = 1;
  private readonly vis: number[] = [];
  /** Landmarks drawn last frame (bench). */
  drawn = 0;
  /** Off for the bench's "landmarks off" rows. */
  enabled = true;

  constructor() {
    const img = new Image();
    img.decoding = "async";
    img.src = artUrl(LANDMARKS_URL);
    Promise.all([fetch(artUrl(LANDMARKS_JSON)).then((r) => r.json() as Promise<Record<string, AtlasEntry>>), img.decode().then(() => img)])
      .then(([atlas, im]) => this.ready(atlas, im))
      .catch(() => { /* no landmarks: the ground stays bare */ });
  }

  private ready(atlas: Record<string, AtlasEntry>, img: HTMLImageElement) {
    this.mips = [img];
    let prev: CanvasImageSource = img, w = img.naturalWidth, h = img.naturalHeight;
    for (let l = 1; l < 3; l++) { // halved in steps (each from the last): a box filter, no shimmer
      w = Math.max(1, Math.ceil(w / 2)); h = Math.max(1, Math.ceil(h / 2));
      const cv = document.createElement("canvas");
      cv.width = w; cv.height = h;
      const g = cv.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(prev, 0, 0, w, h);
      this.mips.push(cv);
      prev = cv;
    }
    this.rects = drawRects(atlas, ALL_LANDMARKS); // the lane's table and the landscape border past both ends
    this.src = new Float32Array(ALL_LANDMARKS.length * 4);
    ALL_LANDMARKS.forEach((l, i) => { const a = atlas[l.id]; if (a) this.src!.set([a.x, a.y, a.w, a.h], i * 4); });
    this.ppu = Math.min(...Object.values(atlas).map((a) => a.ppu)); // (one px a unit for all: pack.py)
  }

  /** Draws the landmarks overlapping world x0..x1, y0..y1 into `g` (already in world units); `screenPpu` is device px
   *  a game unit (picks the mip). */
  draw(g: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number, screenPpu: number) {
    this.drawn = 0;
    const rects = this.rects, src = this.src;
    if (!this.enabled || !rects || !src) return;
    const l = mipLevel(this.ppu, screenPpu, this.mips.length), img = this.mips[l], k = 1 / 2 ** l;
    const vis = backToFront(visibleRange(rects, x0, x1, y0, y1, this.vis), ALL_LANDMARKS); // overlapping set pieces: far first
    for (let j = 0; j < vis.length; j++) {
      const i = vis[j] * 4;
      g.drawImage(img, src[i] * k, src[i + 1] * k, src[i + 2] * k, src[i + 3] * k, rects[i], rects[i + 1], rects[i + 2], rects[i + 3]);
    }
    this.drawn = vis.length;
  }
}
