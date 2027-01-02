// The sounds of The Diggings' creatures in the Menagerie (docs/art/nexin-siege.md "Bug Hunt", "Sounds"): the same CC0
// recordings the game will play, fetched from the arcade's own address as the Sounds page does. Nothing sounds before a button was
// pressed. A whole pack is one patter, never one sound a leg, and small creatures share at most six voices.
import { soundUrl } from './soundsLogic'

export const NEST_CLIPS = { earth: ['nb_patter1', 'nb_patter2', 'nb_patter3'], steel: ['nb_steel1', 'nb_steel2', 'nb_steel3'], bite: ['nb_bite1', 'nb_bite2'], gnaw: ['nb_gnaw1', 'nb_gnaw2'], die: ['nb_die1', 'nb_die2'], stones: ['nb_stones1', 'nb_stones2'], heave: ['nb_heave1', 'nb_heave2'], splat: ['nb_splat1', 'nb_splat2', 'nb_splat3'], bulge: ['nb_bulge1', 'nb_bulge2'], breach: ['nb_breach1', 'nb_breach2'], scoop: ['nb_scoop1', 'nb_scoop2'], scrape: ['nb_scrape1', 'nb_scrape2'], hoof: ['nb_hoof1', 'nb_hoof2', 'nb_hoof3'], boom: ['nb_boom1', 'nb_boom2'] } as const
/** each file's version, as in sounds.json (tested) */
export const NEST_HASH: Record<string, string> = { nb_patter1: 'ebdef259', nb_patter2: '12a50402', nb_patter3: '02852bb6', nb_steel1: 'ea33f856', nb_steel2: 'fe0ad7c1', nb_steel3: '35b7a1c9', nb_bite1: '2b4645a9', nb_bite2: 'e803856e', nb_gnaw1: 'f77d6678', nb_gnaw2: '870f8109', nb_die1: '84a1b98b', nb_die2: '67a6888c', nb_stones1: '812143fb', nb_stones2: 'f62f0dba', nb_heave1: '51b52e4f', nb_heave2: 'd69e0942', nb_splat1: 'dba703de', nb_splat2: '35e451e4', nb_splat3: '485ca608', nb_bulge1: '63e08222', nb_bulge2: 'c3fde9e5', nb_breach1: '5208f0fe', nb_breach2: 'df872fc2', nb_scoop1: 'f28bedd3', nb_scoop2: '2974eff9', nb_scrape1: '310d4372', nb_scrape2: '094fbfe1', nb_hoof1: 'c6ba7efd', nb_hoof2: 'c68aff9a', nb_hoof3: '64e361bb', nb_boom1: '2a7377d0', nb_boom2: '222127bf' }
export type NestSound = keyof typeof NEST_CLIPS
export const NEST_VOL: Record<NestSound, number> = { earth: 0.34, steel: 0.30, bite: 0.55, gnaw: 0.42, die: 0.55, stones: 0.45, heave: 0.42, splat: 0.55, bulge: 0.62, breach: 0.7, scoop: 0.42, scrape: 0.62, hoof: 0.5, boom: 0.72 }
/** voices small creatures share; s: the patter starts anew no faster than this, however many run */
export const VOICES = 6, PATTER_S = 0.3

/** which patter plays now: pure, tested. Answers when one may start */
export class Patter {
  private wait = 0; private near = { earth: 0, steel: 0 }
  /** feet came down `d` metres from the middle of the view */
  step(steel: boolean, d: number, speed: number): void { const k = Math.max(0, 1 - d / 14) * Math.min(1, 0.35 + speed / 8), n = steel ? 'steel' : 'earth'; this.near[n] = Math.max(this.near[n], k) }
  update(dt: number): { kind: 'earth' | 'steel'; gain: number } | null {
    this.wait -= dt
    const { earth, steel } = this.near
    if (this.wait > 0 || Math.max(earth, steel) <= 0.02) return null
    this.wait = PATTER_S; this.near.earth = this.near.steel = 0
    return steel > earth ? { kind: 'steel', gain: steel } : { kind: 'earth', gain: earth }
  }
}

export class NestSounds {
  private on = false; private files = new Map<string, HTMLAudioElement>(); private playing: HTMLAudioElement[] = []; private n = 0
  readonly patter = new Patter()
  /** call it in a button's click: browsers allow sound from then on */
  wake(): void {
    if (this.on || typeof Audio === 'undefined') return
    this.on = true
    for (const f of Object.values(NEST_CLIPS).flat()) { const a = new Audio(soundUrl({ host: 'arcade', file: f, hash: NEST_HASH[f] }, window.location)); a.preload = 'auto'; this.files.set(f, a) }
  }
  step(dx: number, dz: number, steel: boolean, speed: number): void { this.patter.step(steel, Math.hypot(dx, dz), speed) }
  bite(dx: number, dz: number): void { this.play('bite', dx, dz) }
  gnaw(dx: number, dz: number): void { this.play('gnaw', dx, dz) }
  die(dx: number, dz: number): void { this.play('die', dx, dz) }
  stones(dx: number, dz: number): void { this.play('stones', dx, dz) }
  heave(dx: number, dz: number): void { this.play('heave', dx, dz) }
  splat(dx: number, dz: number): void { this.play('splat', dx, dz) }
  /** the earth over a Moundjaw: it lifts, breaks, is dug up (SiegeMounds.onEvent) */
  mound(what: 'rumble' | 'burst' | 'dig', dx: number, dz: number): void { this.play(what === 'rumble' ? 'bulge' : what === 'burst' ? 'breach' : 'scoop', dx, dz) }
  /** a Plateback: its warning, its plate against a wall; `heavy` turns every patter into its feet */
  warn(dx: number, dz: number): void { this.play('scrape', dx, dz) }
  boom(dx: number, dz: number): void { this.play('boom', dx, dz) }
  heavy = false
  update(dt: number): void { const p = this.patter.update(dt); if (p) this.play(this.heavy ? 'hoof' : p.kind, 0, 0, p.gain) }
  private play(k: NestSound, dx: number, dz: number, gain = 1): void {
    if (!this.on || document.hidden) return
    const names = NEST_CLIPS[k], f = this.files.get(names[this.n++ % names.length])
    this.playing = this.playing.filter((a) => !a.ended && !a.paused)
    if (!f || this.playing.length >= VOICES) return
    const a = f.cloneNode() as HTMLAudioElement; a.volume = Math.min(1, NEST_VOL[k] * gain * Math.max(0, 1 - Math.hypot(dx, dz) / 20)); a.playbackRate = k === 'bulge' || k === 'scrape' ? 1 : 0.94 + 0.1 * ((this.n * 0.618) % 1); a.preservesPitch = false
    this.playing.push(a); void a.play()?.catch(() => undefined) // no sound server beside a local page: silent
  }
  dispose(): void { for (const a of this.playing) a.pause(); this.playing = []; this.files.clear(); this.on = false }
}
