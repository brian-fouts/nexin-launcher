// The ice games load everything before showing anything (owner: no partly loaded state before the graphics kick in;
// "it should just say loading with a progress bar", and nothing loads bit by bit once the game is on). The 3D board's
// code and the landscape's textures start loading as soon as the page opens (in the lobby); the game screen says
// Loading with a bar until they, the level's landscape and every monster are ready.

const TEX = "/art-textures/ice/";
/** Every texture the ice landscape uses (src/art/iceLand.ts). */
export const ICE_TEXTURES = ["snow_color.jpg", "snow_normal.jpg", "packed_color.jpg", "packed_normal.jpg", "ice_color.jpg",
  "ice_normal.jpg", "ice2_color.jpg", "ice2_normal.jpg", "grass_color.jpg", "grass_normal.jpg", "rock_color.jpg", "rock_normal.jpg"];

export type Steps = { done: number; total: number };

/** Overall progress 0..1 from the parts' steps (an empty part counts as done). */
export function progress(...parts: Steps[]): number {
  const total = parts.reduce((s, p) => s + p.total, 0);
  return total ? Math.min(1, parts.reduce((s, p) => s + Math.min(p.done, p.total), 0) / total) : 1;
}

type BoardModule = typeof import("./iceBoard");

/** The page-wide preload (one per page): textures into the browser cache, and the board's code. */
class Preload {
  readonly files: Steps = { done: 0, total: ICE_TEXTURES.length + 1 };
  module: Promise<BoardModule> | null = null;
  start() {
    if (this.module) return this;
    for (const f of ICE_TEXTURES) {
      const img = new Image();
      const done = () => { this.files.done++; };
      img.onload = done;
      img.onerror = done; // a missing texture mustn't hang the loading screen
      img.src = TEX + f;
    }
    this.module = import("./iceBoard");
    this.module.then(() => { this.files.done++; }, () => { this.files.done++; });
    return this;
  }
  get ready() { return this.files.done >= this.files.total; }
}

export const icePreload = new Preload();

/** The loading screen: dark, "Loading…", a bar. */
export function drawLoading(g2: CanvasRenderingContext2D, w: number, h: number, p: number) {
  g2.fillStyle = "#0b1118";
  g2.fillRect(0, 0, w, h);
  const bw = Math.min(420, w * 0.6), bh = 12, x = (w - bw) / 2, y = h / 2 + 8;
  g2.fillStyle = "#e9f2fb"; g2.font = "600 22px system-ui"; g2.textAlign = "center";
  g2.fillText("Loading…", w / 2, h / 2 - 16);
  g2.fillStyle = "#1d2a36"; g2.fillRect(x, y, bw, bh);
  g2.fillStyle = "#8fd3f4"; g2.fillRect(x, y, bw * p, bh);
  g2.fillStyle = "#9fb3c8"; g2.font = "13px system-ui";
  g2.fillText(`${Math.round(p * 100)}%`, w / 2, y + bh + 22);
}
