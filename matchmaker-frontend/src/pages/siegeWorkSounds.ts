// The sounds of The Diggings' ground, nests and generator in the Menagerie (docs/art/nexin-siege.md "Bug Hunt", "Sounds"):
// the CC0 recordings the game will play. Nothing sounds before a button was pressed. Two loops at most: the generator
// within 15 m, and the digging that grows for 15 seconds.
import { soundUrl } from './soundsLogic'
import type { NestEvent } from './siegeNestWorks'

export const WORK_CLIPS = { soft: ['nb_soft1', 'nb_soft2', 'nb_soft3', 'nb_soft4'], firm: ['ns_dirt1', 'ns_dirt2', 'ns_dirt3', 'ns_dirt4'], metal: ['ns_steel1', 'ns_steel2', 'ns_steel3', 'ns_steel4'], trickle: ['nb_stones1', 'nb_stones2'], slide: ['nb_slide1', 'nb_slide2'], crack: ['nb_crack1', 'nb_crack2'], burst: ['nb_burst'], ram: ['nb_ram'], down: ['nb_gdown'] } as const
export type WorkSound = keyof typeof WORK_CLIPS
export const WORK_LOOPS = ['nb_diesel', 'nb_rough', 'nb_stumble', 'nb_dig'] as const
export const WORK_VOL: Record<WorkSound, number> = { soft: 0.3, firm: 0.34, metal: 0.34, trickle: 0.4, slide: 0.6, crack: 0.55, burst: 0.7, ram: 0.65, down: 0.7 }
/** what each thing that happens sounds like; what isn't here is silent */
export const WORK_EVENT: Partial<Record<NestEvent, WorkSound>> = { trickle: 'trickle', slide: 'slide', crack: 'crack', spread: 'slide', burst: 'burst', bitten: 'crack', blast: 'down', heave: 'slide', open: 'slide', rammed: 'ram' }
/** m: the generator is heard this far */
export const ENGINE_M = 15
/** which loop the generator runs at a step (none when it is destroyed), and how loud at `d` metres */
export const engineAt = (step: number, d: number): { file: (typeof WORK_LOOPS)[number]; gain: number } | null => (step > 2 || d >= ENGINE_M ? null : { file: WORK_LOOPS[step], gain: 0.42 * (1 - d / ENGINE_M) ** 1.3 })
/** each file's version, as in sounds.json (tested) */
export const WORK_HASH: Record<string, string> = { nb_soft1: '83fed686', nb_soft2: 'eae8709b', nb_soft3: '52400a60', nb_soft4: '13e1eb04', nb_diesel: 'd41ad8bb', nb_rough: 'f2b377f5', nb_stumble: 'ed512141', nb_gdown: '4a09a7c0', nb_slide1: 'b41ca334', nb_slide2: 'a89d1673', nb_crack1: '204ca64c', nb_crack2: 'f5357aba', nb_burst: '3a54515b', nb_ram: 'ee0d3dd3', nb_dig: '9a90a32c', ns_steel1: 'db171543', ns_steel2: '9c24747a', ns_steel3: '74f6379d', ns_steel4: '7c0f5ae8', ns_dirt1: '90a1e32e', ns_dirt2: 'abed3b30', ns_dirt3: 'ea46aaf1', ns_dirt4: 'bf69efb0', nb_stones1: '812143fb', nb_stones2: 'f62f0dba' }

export class WorkSounds {
  private on = false; private files = new Map<string, HTMLAudioElement>(); private loops = new Map<string, { a: HTMLAudioElement; want: number; now: number }>(); private playing: HTMLAudioElement[] = []; private n = 0
  /** call it in a button's click: browsers allow sound from then on */
  wake(): void {
    if (this.on || typeof Audio === 'undefined') return
    this.on = true; const get = (f: string) => { const a = new Audio(soundUrl({ host: 'arcade', file: f, hash: WORK_HASH[f] }, window.location)); a.preload = 'auto'; return a }
    for (const f of Object.values(WORK_CLIPS).flat()) this.files.set(f, get(f))
    for (const f of WORK_LOOPS) { const a = get(f); a.loop = true; a.volume = 0; this.loops.set(f, { a, want: 0, now: 0 }) }
  }
  event(w: NestEvent, dx: number, dz: number): void { const k = WORK_EVENT[w]; if (k) this.play(k, dx, dz) }
  boot(on: 'soft' | 'firm' | 'metal', dx: number, dz: number): void { this.play(on, dx, dz) }
  engine(step: number, d: number): void { const e = engineAt(step, d); for (const f of ['nb_diesel', 'nb_rough', 'nb_stumble']) { const l = this.loops.get(f); if (l) l.want = e?.file === f ? e.gain : 0 } }
  /** `k` 0 to 1: how far the hole is dug */
  dig(k: number, d: number): void { const l = this.loops.get('nb_dig'); if (l) l.want = k > 0 ? (0.06 + 0.5 * k * k) * Math.max(0, 1 - d / 24) : 0 }
  update(dt: number): void {
    for (const l of this.loops.values()) {
      l.now += (l.want - l.now) * Math.min(1, dt * 4); const v = document.hidden ? 0 : l.now
      if (v > 0.004) { l.a.volume = Math.min(1, v); if (l.a.paused) void l.a.play()?.catch(() => undefined) } else if (!l.a.paused) l.a.pause()
    }
  }
  private play(k: WorkSound, dx: number, dz: number): void {
    if (!this.on || document.hidden) return
    const names = WORK_CLIPS[k], f = this.files.get(names[this.n++ % names.length]); this.playing = this.playing.filter((a) => !a.ended && !a.paused); if (!f || this.playing.length >= 6) return
    const a = f.cloneNode() as HTMLAudioElement; a.volume = Math.min(1, WORK_VOL[k] * Math.max(0, 1 - Math.hypot(dx, dz) / 24)); a.playbackRate = 0.95 + 0.08 * ((this.n * 0.618) % 1); a.preservesPitch = false; this.playing.push(a); void a.play()?.catch(() => undefined)
  }
  dispose(): void { for (const a of this.playing) a.pause(); for (const l of this.loops.values()) l.a.pause(); this.loops.clear(); this.files.clear(); this.playing = []; this.on = false }
}
