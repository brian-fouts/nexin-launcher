// The rune skiff in the Menagerie (docs/art/skimmer-skirmish.md step 4): a 2D canvas drawn by the game's own code
// (src/skimmer = arcade-frontend's skiffGen*), on a limestone floor beside rampart, water and chasm swatches, with a
// row of all four team dyes at game zoom. Time comes from requestAnimationFrame / performance.now (art-motion.py fakes
// both). The swatches are Menagerie context only (step 5 makes the arena tiles).
import { buildSkiffAtlas, drawSkiffBit, drawSkiffSprite, drawSkiffWreck, loadSkiffTextures, type SkiffAtlas, type SkiffCam } from '../skimmer/skiffGen'
import { SKIFF_LOOK, newPose, newState, skiffPose, wreckPiece } from '../skimmer/skiffGenLogic'
import {
  ACTION_TIME, BOLT_TIMES, CHASM_X, CLOSE_ZOOM, FALL, GAME_ZOOM, SKIFF_ACTIONS, SKIFF_GAITS, newMoment, stageMoment, skiffView,
  type SkiffAction, type SkiffGait, type SkiffView,
} from './menagerieSkiffLogic'

type Puff = { x: number; y: number; t0: number; on: boolean; vx: number; vy: number; rot: number; life: number }
const pool = (n: number): Puff[] => Array.from({ length: n }, () => ({ x: 0, y: 0, t0: 0, on: false, vx: 0, vy: 0, rot: 0, life: 1 }))
const FLOOR_UNITS = 160 // one floor texture repeat in world units (about five flagstones)
const RAMPART = { y0: -170, y1: -138, x0: -1400, x1: 1400 } // a 1-tile wall north of the loop
const WATER = { y0: 118, y1: 150, x0: -1400, x1: CHASM_X } // a 1-tile ley current south of it, pushing east
const CHASM = { x0: CHASM_X, x1: 1400, y0: -138, y1: 150 }

export class SkiffStage {
  readonly canvas = document.createElement('canvas')
  private g = this.canvas.getContext('2d')!
  private atlas: SkiffAtlas | null = null
  private floor: HTMLImageElement | null = null
  private rampart: HTMLImageElement | null = null
  private raf = 0
  team = 0
  view: SkiffView
  gait: SkiffGait = 'move'
  acting: SkiffAction | null = null
  dead = false
  private gaitT0 = performance.now()
  private actT0 = 0
  private actDone: ((r: string) => void) | null = null
  private moment = newMoment()
  private pose = newPose()
  private rowState = newState()
  private cam: SkiffCam = { k: 1, ox: 0, oy: 0 }
  private wake = pool(90)
  private bits = pool(40) // splinters, mist puffs
  private lastWake = { x: 0, y: 0, d: 0 }
  private fired = 0
  private bolts = pool(6)
  private deadAt = { x: 0, y: 0, hd: 0 }
  onState: () => void = () => {}
  buildMs = 0

  constructor(private host: HTMLElement, review: string | null) {
    this.view = skiffView(review)
    host.prepend(this.canvas)
  }

  async load(): Promise<void> {
    const img = (src: string) => new Promise<HTMLImageElement>((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src })
    const [tex, floor, rampart] = await Promise.all([loadSkiffTextures(SKIFF_LOOK), img('/art-textures/skimmer/floor_flagstone_512.jpg'), img('/art-textures/skimmer/rampart_stone_512.jpg')])
    this.atlas = buildSkiffAtlas(SKIFF_LOOK, SKIFF_LOOK.dyes, tex)
    this.buildMs = this.atlas.ms
    ;(window as unknown as { __skiffAtlas?: { ms: number; w: number; h: number } }).__skiffAtlas = { ms: this.atlas.ms, w: this.atlas.canvas.width, h: this.atlas.canvas.height }
    this.floor = floor
    this.rampart = rampart
    this.loop()
  }

  /** What the page's buttons and caption need (the Menagerie treats it like an actor). */
  actor() {
    const a = this.atlas!
    return { gaits: SKIFF_GAITS.filter((g) => g !== 'idle') as string[], actions: [...SKIFF_ACTIONS] as string[], gears: {} as Record<string, number>,
      stats: { vertices: 0, bones: 0 },
      note: `generated in ${Math.round(this.buildMs)} ms · atlas ${a.canvas.width}x${a.canvas.height} · ${this.view === 'game' ? 'game zoom' : '3x game zoom'}` }
  }

  setTeam(i: number) { this.team = Math.max(0, Math.min(3, i)) }
  setView(v: SkiffView) { this.view = v }

  setGait(g: string) {
    if (!(SKIFF_GAITS as readonly string[]).includes(g)) g = 'idle'
    this.gait = g as SkiffGait
    this.gaitT0 = performance.now()
    this.dead = false
    this.onState()
  }

  act(verb: string): Promise<string> {
    if (!(SKIFF_ACTIONS as readonly string[]).includes(verb)) return Promise.resolve('refused')
    if (this.dead && verb !== 'die') { this.dead = false }
    this.actDone?.('interrupted')
    this.acting = verb as SkiffAction
    this.actT0 = performance.now()
    this.fired = 0
    if (verb === 'die') { this.deadAt.x = this.moment.x; this.deadAt.y = this.moment.y; this.deadAt.hd = this.moment.st.heading }
    this.onState()
    return new Promise((ok) => { this.actDone = ok })
  }

  get state() { return { gait: this.gait, acting: this.acting, dead: this.dead } }

  private puff(list: Puff[], x: number, y: number, vx: number, vy: number, life: number, now: number) {
    for (const p of list) if (!p.on) { p.on = true; p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.t0 = now; p.life = life; p.rot = Math.random() * 6.28; return }
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    this.frame(performance.now())
  }

  frame(now: number) {
    const at = this.atlas
    if (!at || !this.floor || !this.rampart) return
    const cv = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
    const g = this.g
    const t = (now - this.gaitT0) / 1000
    let a = this.acting ? (now - this.actT0) / 1000 : 0
    if (this.acting && a >= ACTION_TIME[this.acting]) {
      const was = this.acting
      this.acting = null
      if (was === 'die') this.dead = true
      const done = this.actDone; this.actDone = null
      this.onState()
      done?.('done')
      a = 0
    }
    // the main skiff: gait + action
    const m = stageMoment(this.gait, t, this.dead ? null : this.acting, a, 0.13, this.moment)
    if (this.dead) { m.hidden = true; m.wreckT = 99 }
    if (this.acting === 'die' || this.dead) { m.x = this.deadAt.x; m.y = this.deadAt.y }
    // camera: locked on the skiff (the chasm and the respawn keep their own spots)
    const z = this.view === 'game' ? GAME_ZOOM : CLOSE_ZOOM
    const rowH = Math.round(GAME_ZOOM * 44)
    const viewH = h - rowH
    const k = dpr * z
    this.cam.k = k
    this.cam.ox = (w / 2) * dpr - m.x * k
    this.cam.oy = (viewH / 2) * dpr - m.y * k
    const vx0 = m.x - w / 2 / z, vy0 = m.y - viewH / 2 / z, vx1 = m.x + w / 2 / z, vy1 = m.y + viewH / 2 / z
    g.setTransform(k, 0, 0, k, this.cam.ox, this.cam.oy)
    this.drawWorld(g, vx0, vy0, vx1, vy1, now)
    // the wake: motes left along the velocity (the game's rule: one per 9 px travelled)
    const st = m.st
    if (!m.hidden && st.fallT < 0 && (st.vx || st.vy)) { // no wake once it is falling
      const d = Math.hypot(m.x - this.lastWake.x, m.y - this.lastWake.y)
      if (d > 40) { this.lastWake.x = m.x; this.lastWake.y = m.y } // a jump (loop restart): no streak
      else if (d > 9) {
        const bx = m.x - Math.cos(st.heading) * 13, by = m.y - Math.sin(st.heading) * 13
        this.puff(this.wake, bx, by, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, 0.5, now)
        this.lastWake.x = m.x; this.lastWake.y = m.y
      }
    }
    for (const p of this.wake) {
      if (!p.on) continue
      const q = (now - p.t0) / 1000 / p.life
      if (q >= 1) { p.on = false; continue }
      drawSkiffBit(g, at, 'mote', p.x + p.vx * q * p.life, p.y + p.vy * q * p.life, 0, 0.8 + 0.6 * q, 0.55 * (1 - q), this.cam)
    }
    // the skiff
    if (!m.hidden) {
      skiffPose(SKIFF_LOOK, st, t, this.pose)
      if (m.rise < 1) { // the respawn: up out of the mist, inside the ward
        this.pose.sx *= 0.55 + 0.45 * m.rise; this.pose.sy *= 0.55 + 0.45 * m.rise; this.pose.scale *= 0.55 + 0.45 * m.rise
        this.pose.alpha = Math.min(1, m.rise * 1.6); this.pose.glow *= m.rise; this.pose.shadowAlpha *= m.rise
      }
      drawSkiffSprite(g, at, this.team, this.pose, m.x, m.y, this.cam)
      if (st.carry) this.drawBanner(g, m.x, m.y, st.heading, st.vx, st.vy, now)
    }
    this.actionFx(g, at, m, a, now)
    // splinters and mist
    for (const p of this.bits) {
      if (!p.on) continue
      const q = (now - p.t0) / 1000 / p.life
      if (q >= 1) { p.on = false; continue }
      if (p.life < 0.8) drawSkiffBit(g, at, 'splinter', p.x + p.vx * q * p.life, p.y + p.vy * q * p.life, p.rot + q * 6, 1, 1 - q * q, this.cam)
      else drawSkiffBit(g, at, 'mist', p.x + p.vx * q, p.y + p.vy * q, p.rot, 0.7 + 1.1 * q, 0.75 * (1 - q), this.cam)
    }
    // the four dyes at game zoom, side by side, idling out of phase
    this.drawRow(g, at, w, h, rowH, dpr, t)
  }

  private drawWorld(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, now: number) {
    const F = FLOOR_UNITS
    for (let ty = Math.floor(y0 / F) * F; ty < y1; ty += F) for (let tx = Math.floor(x0 / F) * F; tx < x1; tx += F) g.drawImage(this.floor!, tx, ty, F, F)
    // the rampart: a lit top face, a darker side face to the down-right, a contact shadow on the floor
    const r = RAMPART, lift = 0.4 * 32
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(r.x0 + 6, r.y0 + 8, r.x1 - r.x0, r.y1 - r.y0 + lift * 0.6)
    g.fillStyle = '#4a4740'; g.fillRect(r.x0, r.y1 - 2, r.x1 - r.x0, lift)
    g.save(); g.beginPath(); g.rect(r.x0, r.y0 - lift + 2, r.x1 - r.x0, r.y1 - r.y0); g.clip()
    for (let tx = r.x0; tx < r.x1; tx += 96) g.drawImage(this.rampart!, 0, 0, 512, 170, tx, r.y0 - lift + 2, 96, 32)
    g.fillStyle = 'rgba(255,250,235,.12)'; g.fillRect(r.x0, r.y0 - lift + 2, r.x1 - r.x0, r.y1 - r.y0)
    g.restore()
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(r.x0, r.y0 - lift + 2, r.x1 - r.x0, 1.2)
    // the ley current: a stone channel with luminous water and foam streaks moving at the push speed (400 px/s)
    const wv = WATER
    g.fillStyle = 'rgba(20,28,30,.55)'; g.fillRect(wv.x0, wv.y0 - 2, wv.x1 - wv.x0, wv.y1 - wv.y0 + 4)
    g.fillStyle = 'rgba(70,140,150,.55)'; g.fillRect(wv.x0, wv.y0 + 2, wv.x1 - wv.x0, wv.y1 - wv.y0 - 4)
    g.fillStyle = 'rgba(207,239,255,.25)'
    const shift = ((now / 1000) * 400) % 60
    for (let sx = wv.x0 - 60 + shift; sx < wv.x1; sx += 60) for (let lane = 0; lane < 3; lane++) {
      const yy = wv.y0 + 7 + lane * 9, off = (lane * 23) % 60
      if (sx + off < wv.x1) g.fillRect(sx + off, yy, 18, 1.6)
    }
    g.strokeStyle = 'rgba(15,22,25,.45)'; g.lineWidth = 2
    for (let cx = wv.x0 + 20; cx < wv.x1; cx += 48) { g.beginPath(); g.moveTo(cx, wv.y0 + 7); g.lineTo(cx + 8, (wv.y0 + wv.y1) / 2); g.lineTo(cx, wv.y1 - 7); g.stroke() }
    // the chasm: a crumbling lip, blue-grey depth, drifting mist
    const c = CHASM
    const grd = g.createLinearGradient(c.x0, 0, c.x0 + 160, 0)
    grd.addColorStop(0, '#2b3442'); grd.addColorStop(1, '#141a24')
    g.fillStyle = grd; g.fillRect(c.x0, c.y0, c.x1 - c.x0, c.y1 - c.y0)
    g.fillStyle = 'rgba(205,215,228,.08)'
    for (let i = 0; i < 5; i++) {
      const mx = c.x0 + 40 + ((now / 1000) * 9 + i * 53) % (c.x1 - c.x0 - 60), my = c.y0 + 20 + i * 44
      g.beginPath(); g.ellipse(mx, my, 50, 16, 0, 0, Math.PI * 2); g.fill()
    }
    g.fillStyle = '#6f6a60'
    for (let y = c.y0; y < c.y1; y += 9) { const d = 3 + ((y * 7919) % 11 + 11) % 11 * 0.6; g.fillRect(c.x0 - 1, y, d, 8) }
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(c.x0 + 4, c.y0, 6, c.y1 - c.y0)
  }

  private drawBanner(g: CanvasRenderingContext2D, x: number, y: number, hd: number, vx: number, vy: number, now: number) {
    // the enemy banner on a stern pole, streaming behind the velocity (step 5 replaces it with generated cloth)
    const bx = x - Math.cos(hd) * 16, by = y - Math.sin(hd) * 16
    const va = Math.atan2(-vy, -vx), wave = Math.sin(now / 110) * 1.6
    g.strokeStyle = '#3a2e22'; g.lineWidth = 1.6
    g.beginPath(); g.moveTo(bx, by); g.lineTo(bx, by - 15); g.stroke()
    g.fillStyle = SKIFF_LOOK.dyes[(this.team + 1) % 4]
    g.beginPath(); g.moveTo(bx, by - 15)
    g.lineTo(bx + Math.cos(va) * 13, by - 13 + Math.sin(va) * 13 + wave); g.lineTo(bx + Math.cos(va) * 2, by - 7 + Math.sin(va) * 2); g.closePath(); g.fill()
  }

  private actionFx(g: CanvasRenderingContext2D, at: SkiffAtlas, m: ReturnType<typeof newMoment>, a: number, now: number) {
    const st = m.st
    if (this.acting === 'attack') {
      while (this.fired < BOLT_TIMES.length && a >= BOLT_TIMES[this.fired]) {
        const cx = m.x + Math.cos(st.heading) * SKIFF_LOOK.hull.crystalAt, cy = m.y + Math.sin(st.heading) * SKIFF_LOOK.hull.crystalAt
        this.puff(this.bolts, cx, cy, Math.cos(st.aim) * 600 + st.vx, Math.sin(st.aim) * 600 + st.vy, 0.6, now)
        this.fired++
      }
    }
    for (const b of this.bolts) {
      if (!b.on) continue
      const q = (now - b.t0) / 1000
      if (q >= b.life) { b.on = false; continue }
      const x = b.x + b.vx * q, y = b.y + b.vy * q, sp = Math.hypot(b.vx, b.vy) || 1
      const tx = x - (b.vx / sp) * 16, ty = y - (b.vy / sp) * 16
      g.lineCap = 'round'
      g.strokeStyle = SKIFF_LOOK.dyes[this.team]; g.globalAlpha = 0.7; g.lineWidth = 4
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke()
      g.strokeStyle = '#f4fbff'; g.globalAlpha = 1; g.lineWidth = 1.6
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(x, y); g.stroke()
    }
    if (this.acting === 'hit' && this.fired === 0 && a >= 0.1) { // 3-5 wood splinters off the struck side
      this.fired = 1
      const n = 3 + Math.floor(Math.random() * 3), d = st.hitDir + Math.PI
      for (let i = 0; i < n; i++) {
        const ang = d + (Math.random() - 0.5) * 1.6, s = 40 + Math.random() * 50
        this.puff(this.bits, m.x + Math.cos(d) * 7, m.y + Math.sin(d) * 7, Math.cos(ang) * s, Math.sin(ang) * s, 0.45 + Math.random() * 0.2, now)
      }
    }
    if (this.acting === 'fall') {
      if (this.fired === 0 && a >= FALL.slide) { this.fired = 1; this.puff(this.bits, CHASM_X + 4, m.y, 0, -12, 1.2, now) } // mist at the edge
      if (this.fired === 1 && a >= FALL.slide + FALL.drop + FALL.wait) { this.fired = 2; this.puff(this.bits, 0, 0, 0, -6, 1.1, now); this.puff(this.bits, 6, 4, 8, 4, 1.0, now) }
    }
    if (this.acting === 'die' || this.dead) {
      const wt = this.dead ? 99 : a, x = this.deadAt.x, y = this.deadAt.y, hd = this.deadAt.hd
      if (this.fired === 0 && !this.dead) { this.fired = 1; this.puff(this.bits, x, y, 0, -10, 1.3, now) }
      // the scorch decal under the wreck (10 s in the game), then the pieces with small fires on the planks
      drawSkiffBit(g, at, 'scorch', x, y, hd, 1, Math.min(1, wt * 3) * 0.8, this.cam)
      drawSkiffWreck(g, at, this.team, Math.min(wt, SKIFF_LOOK.wreck.time), x, y, hd, this.cam)
      if (wt < 1.5) {
        const o = { x: 0, y: 0, rot: 0, alpha: 1, scale: 1 }
        for (let i = 0; i < 2; i++) {
          wreckPiece(SKIFF_LOOK, i, wt, o)
          for (let j = 0; j < 4; j++) {
            const fx = (i === 0 ? 3 : -5) + (j - 1.5) * 2.5, fy = ((j * 37) % 7) - 3, fl = 0.5 + 0.5 * Math.sin(now / 45 + j * 2 + i)
            const ch = Math.cos(hd), sh = Math.sin(hd), px = o.x + fx, py = o.y + fy
            drawSkiffBit(g, at, 'ember', x + ch * px - sh * py, y + sh * px + ch * py - fl * 2, 0, 0.8 + fl * 0.7, (1 - wt / 1.5) * (0.6 + 0.4 * fl), this.cam)
          }
        }
      }
    }
  }

  private drawRow(g: CanvasRenderingContext2D, at: SkiffAtlas, w: number, h: number, rowH: number, dpr: number, t: number) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalAlpha = 1
    const top = h - rowH
    g.save(); g.beginPath(); g.rect(0, top, w, rowH); g.clip()
    const F = FLOOR_UNITS * GAME_ZOOM
    for (let x = 0; x < w; x += F) g.drawImage(this.floor!, x, top - 20, F, F)
    g.restore()
    g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(0, top, w, 1)
    const gap = Math.min(150, w / 5)
    const cam: SkiffCam = { k: dpr * GAME_ZOOM, ox: 0, oy: 0 }
    g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'left'
    for (let i = 0; i < 4; i++) {
      const cx = w / 2 + (i - 1.5) * gap, cy = top + rowH / 2
      cam.ox = cx * dpr; cam.oy = cy * dpr
      const s = this.rowState
      Object.assign(s, newState()); s.phase = i * 0.27; s.sailPhase = t * SKIFF_LOOK.motion.sailRate + i
      skiffPose(SKIFF_LOOK, s, t, this.pose)
      drawSkiffSprite(g, at, i, this.pose, 0, 0, cam)
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.fillStyle = '#efe8d8'; g.fillText(SKIFF_LOOK.dyeNames[i], cx + 26, cy + 4)
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.actDone?.('interrupted')
    this.canvas.remove()
  }
}
