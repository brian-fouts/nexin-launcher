// Keyboard + mouse for the arena games: held movement keys, aim at the mouse (world coords), one-shot actions.
import { moveVector, toWorld, type Fit } from "../util";

/** How often (ms) the held keys + aim go to the server; a move key waits up to this long today (latencyBudget.ts). */
export const INPUT_EVERY = 50;

export interface ArenaInput { keys: Set<string>; mouse: { x: number; y: number }; act(a: string): void; destroy(): void }

export function arenaInput(canvas: HTMLCanvasElement, getFit: () => Fit | null, send: (m: any) => void,
  keyActs: Record<string, string>, clickAct: string): ArenaInput {
  const keys = new Set<string>();
  const mouse = { x: 0, y: 0 };
  const aim = () => {
    const f = getFit();
    return f ? toWorld(f, mouse.x, mouse.y) : { x: 0, y: 0 };
  };
  const packet = (act?: string) => {
    const [mx, my] = moveVector(keys);
    const a = aim();
    send({ mx, my, ax: Math.round(a.x), ay: Math.round(a.y), ...(act ? { act } : {}) });
  };
  const kd = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    const k = e.key.toLowerCase();
    if (k === " " || k.startsWith("arrow")) e.preventDefault();
    if (!keys.has(k) && keyActs[k]) packet(keyActs[k]);
    keys.add(k);
  };
  const ku = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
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
      send({ mx, my, ax: Math.round(a.x), ay: Math.round(a.y), gx: Math.round(a.x), gy: Math.round(a.y), queue: e.shiftKey });
    }
  };
  const cm = (e: Event) => e.preventDefault();
  const blur = () => keys.clear();
  window.addEventListener("keydown", kd);
  window.addEventListener("keyup", ku);
  window.addEventListener("blur", blur);
  canvas.addEventListener("pointermove", mm);
  canvas.addEventListener("pointerdown", md);
  canvas.addEventListener("contextmenu", cm);
  const timer = setInterval(() => packet(), INPUT_EVERY);
  return {
    keys, mouse,
    act: (a: string) => packet(a), // a one-shot action with the current move + aim (e.g. the HUD's Stop)
    destroy() {
      clearInterval(timer);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("blur", blur);
      canvas.removeEventListener("pointermove", mm);
      canvas.removeEventListener("pointerdown", md);
      canvas.removeEventListener("contextmenu", cm);
    },
  };
}
