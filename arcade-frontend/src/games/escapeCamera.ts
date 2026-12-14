// The escape games' camera (owner: big maps scroll left, right, up and down; two modes: follow the player, or manual
// with the arrow keys; the mode itself lives in the shared HUD, hud.ts). Pure (tested); escape.ts and bling.ts use it.
import type { Fit } from "../util";

/** Tiles across the screen when the map is bigger than the screen (a tile is never drawn smaller than MIN_TILE px). */
export const VIEW_TILES = 32;
export const MIN_TILE = 30;
/** Manual camera speed (world units a second) and how fast follow catches up (per second). */
export const PAN_SPEED = 900;
export const FOLLOW_RATE = 6;
/** Manual camera speed per escape game (by theme), set once per game, never branched on in the frame loop. Shroom
 *  World pans at half speed (feedback 4bb34057, plan docs/feedback-2026-12-13.md step 2); Ice and Polar unchanged. */
export const PAN_SPEEDS = { ice: PAN_SPEED, polar: PAN_SPEED, sugar: 450 } as const;
/** A re-centre is done when the camera is this close (world units) to where it is heading. */
export const RECENTRE_DONE = 1;

export type { CameraMode } from "./hudLogic";

/**
 * The drawing scale for a `vw` x `vh` px view of a `W` x `H` map (units) with `T`-unit tiles: the whole map when it
 * fits at a comfortable size, otherwise VIEW_TILES tiles across (and never under MIN_TILE px a tile).
 */
export function cameraScale(vw: number, vh: number, W: number, H: number, T: number): number {
  const whole = Math.min(vw / W, vh / H);
  if (whole * T >= MIN_TILE) return whole;
  return Math.max(MIN_TILE / T, Math.min(vw / (VIEW_TILES * T), vh / (VIEW_TILES * 0.6 * T)));
}

/**
 * The least tiles of unwalkable landscape drawn round every escape map (plan docs/feedback-2026-12-13.md step 11; owner: the
 * follow camera never clamps at the edges, an unreachable landscape buffer means the world edge never shows). At
 * least half the view (halfViewTiles) at every supported window: 16:9 up to 21:9 desktops, laptops, tablets, phones.
 * Shroom World: patchwork + giant mushrooms; Ice/Polar: snow drifts on the 3D board, the bank tiles on the flat one.
 */
export const BUFFER_TILES = 24;

/** Half the view in tiles [across, down] at drawing scale `s` (px per unit), `T`-unit tiles. */
export function halfViewTiles(vw: number, vh: number, s: number, T: number): [number, number] {
  return [vw / s / T / 2, vh / s / T / 2];
}

/** The play-view sizes (CSS px) the landscape buffer is sized for: laptops to 3440x1440 ultrawide, tablets, phones. */
export const SUPPORTED_VIEWS: readonly [number, number][] = [[1280, 660], [1366, 708], [1440, 820], [1920, 1020], [1920, 1080],
  [2560, 1380], [2560, 1080], [3440, 1440], [1024, 700], [810, 1000], [390, 760], [760, 390]];

/**
 * Tiles of landscape round a `cols` x `rows` map: BUFFER_TILES, or more for a small map shown whole (the camera
 * always centres the hero, so a hero in a corner shows half a view of buffer on two sides): at least half the view
 * at every SUPPORTED_VIEWS size. Ice Shenanigans and Shroom World maps: 24; Polar Pickup's first levels: more.
 */
export function bufferTiles(cols: number, rows: number, T = 32): number {
  let b = BUFFER_TILES;
  for (const [vw, vh] of SUPPORTED_VIEWS) {
    const [hx, hy] = halfViewTiles(vw, vh, cameraScale(vw, vh, cols * T, rows * T, T), T);
    b = Math.max(b, Math.ceil(hx), Math.ceil(hy));
  }
  return b;
}

/** The manual camera's only bound: its centre stays over the map, so the map is always on screen (never empty space;
 *  the buffer is at least half a view wide). */
export function panBound(cx: number, cy: number, W: number, H: number): [number, number] {
  return [Math.min(W, Math.max(0, cx)), Math.min(H, Math.max(0, cy))];
}

/** The world rectangle the whole view shows (not cut to the map), grown by `pad` units: [x0, y0, x1, y1]. */
export function screenRect(f: Fit, vw: number, vh: number, top: number, pad = 0): [number, number, number, number] {
  return [-f.ox / f.s - pad, (top - f.oy) / f.s - pad, (vw - f.ox) / f.s + pad, (top + vh - f.oy) / f.s + pad];
}

/** Keeps the view inside the map (centred on an axis where the map is smaller than the view). Not for the escape
 *  games any more (step 11: they never clamp); bling.ts and Castle Squabble still use it. */
export function clampCenter(cx: number, cy: number, vw: number, vh: number, W: number, H: number, s: number): [number, number] {
  const hw = vw / s / 2, hh = vh / s / 2;
  const x = W <= hw * 2 ? W / 2 : Math.min(W - hw, Math.max(hw, cx));
  const y = H <= hh * 2 ? H / 2 : Math.min(H - hh, Math.max(hh, cy));
  return [x, y];
}

/** The screen transform for a view of `vw` x `vh` px whose top edge is at `top` px, centred on (cx, cy). */
export function cameraFit(cx: number, cy: number, vw: number, vh: number, top: number, s: number): Fit {
  return { s, ox: vw / 2 - cx * s, oy: top + vh / 2 - cy * s };
}

/** Follow: ease toward the target, frame-rate independent. */
export function follow(c: number, target: number, dt: number): number {
  return target + (c - target) * Math.exp(-FOLLOW_RATE * dt);
}

/** Manual: arrow keys pan the camera at `speed` world units a second. */
export function pan(keys: Set<string>, dt: number, speed: number = PAN_SPEED): [number, number] {
  const d = speed * dt;
  return [((keys.has("arrowright") ? 1 : 0) - (keys.has("arrowleft") ? 1 : 0)) * d,
    ((keys.has("arrowdown") ? 1 : 0) - (keys.has("arrowup") ? 1 : 0)) * d];
}

/** True once when my player goes from down to alive (respawn, revive, team respawn); never while staying alive, and
 *  not when I first appear (undefined -> alive). */
export function recentreOnRespawn(prevAlive: boolean | undefined, alive: boolean | undefined): boolean {
  return prevAlive === false && alive === true;
}

/**
 * Manual camera re-centre on respawn (feedback 724f8c29): when my player comes back in Manual, the camera eases onto
 * them once and stays Manual. Pressing an arrow takes the camera back at once.
 */
export class RespawnRecentre {
  private prev: boolean | undefined = undefined;
  /** Easing toward my player right now. */
  active = false;
  /** Re-centres started (tests). */
  started = 0;

  /** Once a frame: my player's alive flag (undefined when I'm not playing) and whether the camera is Manual. */
  watch(alive: boolean | undefined, manual: boolean) {
    if (recentreOnRespawn(this.prev, alive) && manual) { this.active = true; this.started++; }
    if (!manual) this.active = false;
    this.prev = alive;
  }

  /** The manual camera's next centre: eases to `goal` (my player itself: never clamped) while re-centring,
   *  else pans with the arrows at `speed`; `s` px per world unit. */
  step(cam: readonly [number, number], goal: readonly [number, number], keys: Set<string>, dt: number, speed: number, s: number): [number, number] {
    const [dx, dy] = pan(keys, dt, speed);
    if (this.active && (dx || dy)) this.active = false; // the player takes the camera back
    if (!this.active) return [cam[0] + dx / s, cam[1] + dy / s];
    const x = follow(cam[0], goal[0], dt), y = follow(cam[1], goal[1], dt);
    if (Math.hypot(x - goal[0], y - goal[1]) < RECENTRE_DONE) this.active = false;
    return [x, y];
  }
}

/** The world rectangle a fit shows in a `vw` x `vh` px view below `top` px, cut to the map: [x0, y0, x1, y1]. */
export function visibleRect(f: Fit, vw: number, vh: number, top: number, W: number, H: number): [number, number, number, number] {
  const x0 = Math.max(0, (0 - f.ox) / f.s), y0 = Math.max(0, (top - f.oy) / f.s);
  const x1 = Math.min(W, (vw - f.ox) / f.s), y1 = Math.min(H, (top + vh - f.oy) / f.s);
  return [x0, y0, Math.max(x0 + 1, x1), Math.max(y0 + 1, y1)];
}

/** Steering keys only (WASD): the arrow keys belong to the manual camera. */
export const steerKeys = (keys: Set<string>) => new Set([...keys].filter((k) => !k.startsWith("arrow")));
