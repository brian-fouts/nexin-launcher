export interface GameCtx {
  canvas: HTMLCanvasElement;
  g2: CanvasRenderingContext2D;
  hud: HTMLElement; // a DOM layer over the canvas for menus/shops (cleared on destroy)
  send: (msg: Record<string, unknown>) => void; // sends {type: "input", ...msg}
  meId: string;
  role: string; // player | watcher
  /** A notice for the player: main.ts passes it to the game's HUD message line (GameClient.notice), never over the
   *  play view (owner 2026-12-13). `color`: a HUD kind ("warn", "good") or a legacy hex colour (mapped to a kind). */
  toast: (text: string, color?: string) => void;
}

export interface GameClient {
  state(g: any, fx: any[], stat: any | undefined, now: number): void;
  frame(now: number): void;
  destroy(): void;
  /** True while the game shows a loading screen (e.g. building a level's board). */
  busy?(): boolean;
  /** A game that keeps the loading card up over a running match until its own files are in: null once they are, else a
   *  line for the card ("" = nothing special). Games without it play as soon as the match does. */
  loadNote?(): string | null;
  /** How to play this very match, where the game has more than one kind (Nexin Siege); null: as info.ts says. */
  guide?(): { controls: string[]; fun: string } | null;
  /** Every arcade notice (the game's own toasts, server errors) goes to the game's HUD message line (Hud.notice);
   *  there is no overlay to fall back to (owner 2026-12-13: nothing over the play area). */
  notice?(text: string, opts?: NoticeOpts): boolean;
}

/** A notice's colour, and a `key` that replaces the earlier notice with that key (a line that updates in place); empty text with a key clears that line. */
export interface NoticeOpts { color?: string; key?: string }

export type GameFactory = (c: GameCtx) => GameClient;

// The game canvas's CSS size, kept by one ResizeObserver (main.ts watchCanvasSize) so frames never read layout
// (clientWidth/clientHeight force a style + layout flush after hud.fit() writes; CTO D7). Unwatched canvases (tests,
// previews) fall back to reading it.
const sizes = new WeakMap<Element, [number, number]>();

/** Starts caching `c`'s CSS size (one ResizeObserver); returns the stop function. */
export function watchCanvasSize(c: HTMLElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  sizes.set(c, [c.clientWidth, c.clientHeight]);
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) sizes.set(e.target, [Math.round(e.contentRect.width), Math.round(e.contentRect.height)]);
  });
  ro.observe(c);
  return () => { ro.disconnect(); sizes.delete(c); };
}

/** The canvas's CSS [width, height]: the cached tuple (no layout read, no allocation) when watched. Don't mutate it. */
export function canvasSize(c: HTMLElement): readonly [number, number] {
  return sizes.get(c) ?? [c.clientWidth, c.clientHeight];
}

/** Size the canvas backing store to its CSS size * devicePixelRatio; returns CSS width/height. */
export function sizeCanvas(c: HTMLCanvasElement, g2: CanvasRenderingContext2D): [number, number] {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const [w, h] = canvasSize(c);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [w, h];
}

/** Floating text / flash effects in world space. */
export interface Fx { x: number; y: number; t0: number; life: number; text?: string; color: string; r?: number; kind: string; x2?: number; y2?: number; size?: number /* text: screen px, default 14 */; w?: number /* line: width, default 2 */; font?: string /* text: font family, default system-ui */ }

export function drawFx(g2: CanvasRenderingContext2D, list: Fx[], now: number, s: number) {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    const raw = (now - f.t0) / f.life;
    if (raw >= 1) { list.splice(i, 1); continue; }
    // t0 may come from performance.now() and be later than the frame timestamp: clamp so arcs never go negative.
    const p = Math.min(1, Math.max(0, raw));
    g2.save();
    g2.globalAlpha = 1 - p;
    if (f.kind === "text" && f.text) {
      g2.fillStyle = f.color;
      g2.font = `bold ${Math.round((f.size ?? 14) / Math.max(s, 0.4))}px ${f.font ?? "system-ui, sans-serif"}`;
      g2.textAlign = "center";
      g2.strokeStyle = "rgba(0,0,0,.7)";
      g2.lineWidth = 3 / s;
      g2.strokeText(f.text, f.x, f.y - 20 - p * 30);
      g2.fillText(f.text, f.x, f.y - 20 - p * 30);
    } else if (f.kind === "ring") {
      g2.strokeStyle = f.color;
      g2.lineWidth = 3;
      g2.beginPath();
      g2.arc(f.x, f.y, Math.max(0, (f.r ?? 20) * (0.3 + p)), 0, Math.PI * 2);
      g2.stroke();
    } else if (f.kind === "burst") {
      g2.fillStyle = f.color;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        g2.beginPath();
        g2.arc(f.x + Math.cos(a) * 30 * p, f.y + Math.sin(a) * 30 * p, Math.max(0, 4 * (1 - p) + 1), 0, Math.PI * 2);
        g2.fill();
      }
    } else if (f.kind === "line" && f.x2 !== undefined && f.y2 !== undefined) {
      g2.strokeStyle = f.color;
      g2.lineWidth = f.w ?? 2;
      g2.beginPath();
      g2.moveTo(f.x, f.y);
      g2.lineTo(f.x2, f.y2);
      g2.stroke();
    }
    g2.restore();
  }
}

export function bar(g2: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, frac: number, color: string) {
  g2.fillStyle = "rgba(0,0,0,.55)";
  g2.fillRect(x - w / 2, y, w, h);
  g2.fillStyle = color;
  g2.fillRect(x - w / 2, y, w * Math.max(0, Math.min(1, frac)), h);
}

export function label(g2: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, color = "#fff", align: CanvasTextAlign = "center", outline = true) {
  g2.font = `600 ${px}px system-ui, sans-serif`;
  g2.textAlign = align;
  if (outline) {
    g2.lineWidth = Math.max(2, px / 5);
    g2.strokeStyle = "rgba(0,0,0,.75)";
    g2.strokeText(text, x, y);
  }
  g2.fillStyle = color;
  g2.fillText(text, x, y);
}
