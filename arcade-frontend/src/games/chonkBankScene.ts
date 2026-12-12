// The Chonk bank preview's made-up motion (chonkBankPreview.ts), pure so it can be tested: a hook thrown across the
// river and back, an ally walking a slow loop on the enemy bank, a placeholder Flare.

export const FLARE = { x: 1270, y: 190, r: 200, secs: 10 };
export const HOOK = { from: [330, 250], to: [1420, 300], out: 0.9, hold: 0.15, back: 1.1, rest: 0.6 };
export const LOOP = { cx: 1330, cy: 300, rx: 130, ry: 110, period: 14 };

/** Where the hook is at scene time t (s), or null while it rests in the thrower's hand. */
export function hookAt(t: number): [number, number] | null {
  const T = HOOK.out + HOOK.hold + HOOK.back + HOOK.rest, u = t % T;
  const [x0, y0] = HOOK.from, [x1, y1] = HOOK.to;
  const f = u < HOOK.out ? u / HOOK.out : u < HOOK.out + HOOK.hold ? 1 : u < HOOK.out + HOOK.hold + HOOK.back ? 1 - (u - HOOK.out - HOOK.hold) / HOOK.back : -1;
  return f < 0 ? null : [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
}

/** The walking ally's place and heading at scene time t. */
export function walkerAt(t: number): [number, number, number] {
  const a = (t / LOOP.period) * Math.PI * 2;
  return [LOOP.cx + Math.cos(a) * LOOP.rx, LOOP.cy + Math.sin(a) * LOOP.ry, a + Math.PI / 2];
}

