// Keyboard + mouse for the arena games: held movement keys, aim at the mouse (world coords), one-shot actions.
import { moveVector, toWorld, type Fit } from "../util";

/** The packet spacing (ms). Feedback 30c1ef55 BH3: a change of the move vector (keydown, keyup, blur) goes at once,
 *  unless the last change went less than INPUT_EVERY ago or any packet less than MIN_GAP ago (then it waits for the
 *  rest); the timer sends INPUT_EVERY after the last packet when the aim or keys differ from what was sent (and at least
 *  every KEEPALIVE). So a key no longer waits 0-50 ms for the timer, and nothing but one-shot actions goes more often
 *  than every MIN_GAP: <= 25 msg/s while mashing keys (the server's limiter allows 30). */
export const INPUT_EVERY = 50;
export const MIN_GAP = 40;
export const KEEPALIVE = 250;

export interface ArenaInput { keys: Set<string>; mouse: { x: number; y: number }; act(a: string): void; destroy(): void }

export interface ArenaInputOpts {
  /** Number every packet (`seq`, 1, 2, ...) for the server to echo back (Bounty's prediction, BH5). */
  seq?: boolean;
  /** Told about every packet sent and when (the `now()` clock). */
  onSend?: (m: any, t: number) => void;
  /** More fields for a packet that carries an action (Bounty's `vt` on a stab); undefined adds none. */
  extra?: (act: string) => Record<string, unknown> | undefined;
  /** The clock (ms); performance.now by default, the same as the frame clock. */
  now?: () => number;
}

export function arenaInput(canvas: HTMLCanvasElement, getFit: () => Fit | null, send: (m: any) => void,
  keyActs: Record<string, string>, clickAct: string, opts: ArenaInputOpts = {}): ArenaInput {
  const keys = new Set<string>();
  const mouse = { x: 0, y: 0 };
  const now = opts.now ?? (() => performance.now());
  let seq = 0, lastChange = -Infinity, lastAny = -Infinity, sentMx = 0, sentMy = 0, sentAx = 0, sentAy = 0;
  let pending: ReturnType<typeof setTimeout> | null = null;
  // the timer keeps the aim (and held keys) fresh, INPUT_EVERY after the last packet (every packet restarts it)
  let beat: ReturnType<typeof setTimeout> | null = null, dead = false;
  const rebeat = () => { if (beat) clearTimeout(beat); beat = dead ? null : setTimeout(onBeat, INPUT_EVERY); };
  const onBeat = () => {
    beat = null;
    const [mx, my] = moveVector(keys), a = aim();
    if (mx !== sentMx || my !== sentMy || Math.round(a.x) !== sentAx || Math.round(a.y) !== sentAy || now() - lastAny >= KEEPALIVE) packet();
    else rebeat();
  };
  const aim = () => {
    const f = getFit();
    return f ? toWorld(f, mouse.x, mouse.y) : { x: 0, y: 0 };
  };
  const out = (m: any) => {
    if (opts.seq) m.seq = seq = seq >= 2 ** 31 - 1 ? seq : seq + 1;
    const t = now();
    if (m.mx !== sentMx || m.my !== sentMy) lastChange = t;
    sentMx = m.mx; sentMy = m.my; sentAx = m.ax; sentAy = m.ay; lastAny = t;
    rebeat();
    send(m);
    opts.onSend?.(m, t);
  };
  const packet = (act?: string) => {
    const [mx, my] = moveVector(keys);
    const a = aim();
    out({ mx, my, ax: Math.round(a.x), ay: Math.round(a.y), ...(act ? { act, ...opts.extra?.(act) } : {}) });
  };
  /** The move vector differs from the last one sent: send now, or when the spacing allows. */
  const changed = () => {
    const [mx, my] = moveVector(keys);
    if (mx === sentMx && my === sentMy) return;
    const t = now(), wait = Math.max(INPUT_EVERY - (t - lastChange), MIN_GAP - (t - lastAny));
    if (wait <= 0) packet();
    else if (!pending) pending = setTimeout(() => { pending = null; changed(); }, wait);
  };
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    const fresh = !keys.has(k);
    if (fresh && keyActs[k]) packet(keyActs[k]);
    keys.add(k);
    if (fresh) changed();
  };
  const ku = (e: KeyboardEvent) => { if (keys.delete(e.key.toLowerCase())) changed(); };
  const mm = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left;
    mouse.y = e.clientY - r.top;
  };
  // left click: the action; right click: walk there (shift: after the moves already ordered; WASD overrides)
  const md = (e: PointerEvent) => {
    mm(e);
    if (e.button === 0) packet(clickAct);
    else if (e.button === 2) {
      const [mx, my] = moveVector(keys), a = aim();
      out({ mx, my, ax: Math.round(a.x), ay: Math.round(a.y), gx: Math.round(a.x), gy: Math.round(a.y), queue: e.shiftKey });
    }
  };
  const cm = (e: Event) => e.preventDefault();
  const blur = () => { keys.clear(); changed(); };
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  window.addEventListener("blur", blur);
  canvas.addEventListener("pointermove", mm);
  canvas.addEventListener("pointerdown", md);
  canvas.addEventListener("contextmenu", cm);
  rebeat();
  return {
    keys, mouse,
    act: (a: string) => packet(a), // a one-shot action with the current move + aim (e.g. the HUD's Stop)
    destroy() {
      dead = true;
      if (beat) clearTimeout(beat);
      if (pending) clearTimeout(pending);
      beat = pending = null;
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      canvas.removeEventListener("pointermove", mm);
      canvas.removeEventListener("pointerdown", md);
      canvas.removeEventListener("contextmenu", cm);
    },
  };
}
