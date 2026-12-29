// Skimmer Skirmish's ships and platform in the Menagerie (docs/art/skimmer-skirmish.md step 9; owner: new art is
// reviewed here). A 2D canvas drawn with the game's own art code (src/skimmer/art = arcade-frontend's skimmerArt): the
// eye ship or the geometric template ship close up (3x game zoom) on a showcase deck with the galaxy through its
// windows, all four teams at game zoom along the bottom; or the whole showcase deck at game zoom with ships idling.
// Time comes from requestAnimationFrame / performance.now (art-motion.py fakes both).
import {
  buildFxAtlasAsync, buildGalaxyLayersAsync, buildPlatformArtAsync, buildShipAtlasAsync, bakeArena, drawArenaLive,
  drawBounceBolt, drawBounceFlash, drawExplosion, drawGrenade, drawLaser, drawMissile, drawPuff, drawShip, drawShipDeath,
  drawStand, hpFromHullLevel, indexArena, newPose, shrapnelReach, NEUTRAL_FLAG, PUFF, type ArenaIndex, type ArenaMap, type Atlas, type Cam, type GalaxyLayer, type PlatformArt,
} from '../skimmer/art/atlas'
import { buildPowerArtAsync, drawCanister, drawEmpBurst, drawEmpShot, drawPowerUp, type PowerArt } from '../skimmer/art/powerDraw'
import { POWER_IDS, empReach } from '../skimmer/art/power'
import { TEAMS } from '../skimmer/art/ships'
import {
  ACTION_TIME, ARMOR_ON, CAPTURE_R, CLOSE_ZOOM, DECK_MAP, DECK_NEUTRAL, DECK_STANDS, FLIGHT, GAME_ZOOM, HOME, MOVING_ACTIONS, PADS, POWER_ACTIONS, POWER_LABELS, POWER_MAP, POWER_TIME, SKIMMER_ACTIONS,
  SKIMMER_GAITS, SKIMMER_LABELS, TILE, WEAPONS, ZONE_AT, damageLevel, movePath, panPath, sightOver, solidAt, teamFromAddress, wallBars,
  type PowerAction, type SkimmerAction, type SkimmerGait, type SkimmerView,
} from './menagerieSkimmerLogic'

const MAP: ArenaMap = { grid: DECK_MAP, tile: TILE, stands: DECK_STANDS, neutral: DECK_NEUTRAL, capture_r: CAPTURE_R }
const POWER_ARENA: ArenaMap = { grid: POWER_MAP, tile: TILE, stands: [], neutral: null, capture_r: CAPTURE_R, pads: PADS }
const BAKE = 4 // deck canvas px per world px (drawn up to 8.1 in the close-up)
const LASER_SPEED = 800 // px/s, lasers and missiles alike (rule 15)
const TARGET = { x: HOME.x + 60, y: HOME.y - 90 } // where the ship fires (upper right, open deck)
const GRENADE_AT = { x: 330, y: 175 } // beside the bounce block: its shrapnel stops at the block
/** The missile flies straight at a wall face (the bottom rail, down-right of home) and blows up there. */
const MISSILE_HIT = { x: 424, y: 256 }

export class SkimmerStage {
  readonly canvas = document.createElement('canvas')
  private g = this.canvas.getContext('2d')!
  private ships: Atlas | null = null
  private fx: Atlas | null = null
  private plat: PlatformArt | null = null
  private deck: HTMLCanvasElement | null = null
  private strip: HTMLCanvasElement | null = null // plain deck under the bottom row
  private galaxy: GalaxyLayer[] = []
  private power: PowerArt | null = null
  private sight = sightOver(wallBars(POWER_MAP))
  private empRays = empReach(ZONE_AT.x, ZONE_AT.y, this.sight)
  private map: ArenaMap
  private ix: ArenaIndex
  private raf = 0
  team: number
  gait: SkimmerGait = 'move'
  acting: SkimmerAction | PowerAction | null = null
  dead = false
  private gaitT0 = 0 // set in the constructor, from `clock`
  private actT0 = 0
  private actDone: ((r: string) => void) | null = null
  private pose = newPose()
  private cam: Cam = { k: 1, ox: 0, oy: 0 }
  private pos = { x: HOME.x, y: HOME.y, dir: 0 }
  private deadAt = { x: 0, y: 0 }
  onState: () => void = () => {}
  buildMs = 0
  mainMs = 0
  private weaponZoom = false // after a weapon button the view stays at game zoom
  private reach = shrapnelReach(GRENADE_AT.x, GRENADE_AT.y, 64, solidAt)
  private bounce = new Float32Array(8)

  /** Animation time in ms: the Menagerie's pause/play clock (menageriePause.ts), so Pause freezes the 2D view too. */
  private clock: () => number
  constructor(private host: HTMLElement, readonly view: SkimmerView, team = 0, clock: () => number = () => performance.now()) {
    this.clock = clock
    this.map = view === 'power' ? POWER_ARENA : MAP
    this.ix = indexArena(this.map)
    this.gaitT0 = clock()
    this.team = view === 'eye' ? 1 : teamFromAddress(window.location.search, team)
    host.prepend(this.canvas)
  }

  async load(): Promise<void> {
    await new Promise((ok) => setTimeout(ok, 0)) // let the page paint "loading" first
    const t0 = performance.now()
    // generated in the art worker (src/skimmer/art/worker.ts), all four sets at once: the page never stalls
    const [ships, fx, plat, galaxy, power] = await Promise.all([buildShipAtlasAsync([0, 1, 2, 3]), buildFxAtlasAsync([0, 1, 2, 3]), buildPlatformArtAsync(), buildGalaxyLayersAsync(this.g), this.view === 'platform' ? null : buildPowerArtAsync([0, 1, 2, 3])])
    this.ships = ships; this.fx = fx; this.plat = plat; this.galaxy = galaxy; this.power = power
    const tb = performance.now()
    const cols = this.map.grid[0].length, rows = this.map.grid.length
    const d = document.createElement('canvas')
    d.width = cols * TILE * BAKE; d.height = rows * TILE * BAKE
    const dg = d.getContext('2d')!
    dg.setTransform(BAKE, 0, 0, BAKE, 0, 0)
    bakeArena(dg, { x: 0, y: 0, w: cols * TILE, h: rows * TILE }, this.map, this.plat)
    this.deck = d
    const rows2 = ['~~~~~~~~~~~~~~~~', '................', '................', '................', '~~~~~~~~~~~~~~~~']
    const sp = document.createElement('canvas'), SW = 16 * TILE
    sp.width = SW * BAKE; sp.height = 3 * TILE * BAKE
    const sg = sp.getContext('2d')!
    sg.setTransform(BAKE, 0, 0, BAKE, 0, -TILE * BAKE)
    bakeArena(sg, { x: 0, y: TILE, w: SW, h: 3 * TILE }, { grid: rows2, tile: TILE, stands: [], neutral: null, capture_r: CAPTURE_R }, this.plat)
    this.strip = sp
    this.buildMs = performance.now() - t0
    this.mainMs = Math.max(ships.mainMs, fx.mainMs)
    ;(window as unknown as { __skimmerArt?: object }).__skimmerArt = {
      ms: Math.round(this.buildMs), ships: [ships.canvas.width, ships.canvas.height], fx: [fx.canvas.width, fx.canvas.height],
      shipMs: Math.round(ships.ms), fxMs: Math.round(fx.ms), platMs: Math.round(plat.ms), shipMainMs: Math.round(ships.mainMs),
      fxMainMs: Math.round(fx.mainMs), bakeMs: Math.round(performance.now() - tb),
    }
    this.loop()
  }

  /** What the page's buttons and caption need (the Menagerie treats it like an actor). */
  actor() {
    const s = this.ships!
    return {
      gaits: [...SKIMMER_GAITS] as string[],
      actions: this.view === 'platform' ? [] : this.view === 'power' ? [...POWER_ACTIONS] as string[] : [...SKIMMER_ACTIONS] as string[],
      labels: this.view === 'power' ? POWER_LABELS : SKIMMER_LABELS, gears: {} as Record<string, number>, stats: { vertices: 0, bones: 0 },
      note: `generated in ${Math.round(this.buildMs)} ms in a worker (main thread ${Math.round(this.mainMs)} ms) · ship atlas ${s.canvas.width}x${s.canvas.height} · ` +
        (this.view === 'power' ? 'game zoom; Close up glides past the six at 3x' : this.view === 'platform' ? 'game zoom (Move pans the camera)' : '3x game zoom (weapons at game zoom), game zoom along the bottom'),
    }
  }

  setTeam(i: number) { if (this.view === 'geo') this.team = i }

  setGait(g: string) {
    if (!(SKIMMER_GAITS as readonly string[]).includes(g)) g = 'idle'
    this.gait = g as SkimmerGait
    this.gaitT0 = this.clock()
    this.dead = false
    this.weaponZoom = false
    this.onState()
  }

  act(verb: string): Promise<string> {
    if (!((this.view === 'power' ? POWER_ACTIONS : SKIMMER_ACTIONS) as readonly string[]).includes(verb)) return Promise.resolve('refused')
    this.dead = false
    this.actDone?.('interrupted')
    this.acting = verb as SkimmerAction | PowerAction
    this.power?.zones.clear()
    this.actT0 = this.clock()
    this.weaponZoom = (WEAPONS as readonly string[]).includes(verb)
    if (this.weaponZoom) { this.pos.x = HOME.x; this.pos.y = HOME.y } // weapons fire from home: the same shot every time
    if (verb === 'die') { this.deadAt.x = this.pos.x; this.deadAt.y = this.pos.y }
    this.onState()
    return new Promise((ok) => { this.actDone = ok })
  }

  get state() { return { gait: this.gait, acting: this.acting, dead: this.dead } }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop)
    this.frame(this.clock())
  }

  frame(now: number) {
    const ships = this.ships, fx = this.fx, plat = this.plat, deck = this.deck
    if (!ships || !fx || !plat || !deck || !this.strip) return
    const cv = this.canvas, dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = this.host.clientWidth || 800, h = this.host.clientHeight || 500
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
    const g = this.g, t = (now - this.gaitT0) / 1000
    const a = this.acting ? (now - this.actT0) / 1000 : 0
    if (this.acting && a >= (this.view === 'power' ? POWER_TIME[this.acting as PowerAction] : ACTION_TIME[this.acting as SkimmerAction])) {
      const was = this.acting
      this.acting = null
      if (was === 'die') this.dead = true
      const done = this.actDone; this.actDone = null
      this.onState()
      done?.('done')
    }
    const T = now / 1000
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = '#05040d'; g.fillRect(0, 0, cv.width, cv.height)
    if (this.view === 'power') { this.drawPower(g, this.acting as PowerAction | null, a, t, T, w, h, dpr); return }
    if (this.view === 'platform') {
      let k = Math.min((w - 20) / (DECK_MAP[0].length * TILE), (h - 20) / (DECK_MAP.length * TILE), GAME_ZOOM) * dpr
      let ox = (cv.width - DECK_MAP[0].length * TILE * k) / 2, oy = (cv.height - DECK_MAP.length * TILE * k) / 2
      if (this.gait === 'move') { // pan at game zoom: deck and belts slide by, the galaxy moves slower behind the windows
        const c = panPath(t); k = GAME_ZOOM * dpr; ox = cv.width / 2 - c.x * k; oy = cv.height / 2 - c.y * k
      }
      this.drawWorld(g, k, ox, oy, T, cv.width, cv.height)
      const sh = [[HOME.x, HOME.y, 1], [5 * TILE, 5 * TILE, 0], [12.5 * TILE, 7 * TILE, 2], [14.5 * TILE, 4 * TILE, 3]]
      sh.forEach(([x, y, tm], i) => this.drawOne(g, tm, x, y, NaN, T, i * 0.31, 100, false, -1, k, ox, oy))
      return
    }
    // close-up: the ship by the window at 3x game zoom, the deck and galaxy behind
    const rowH = this.weaponZoom ? 0 : Math.min(150, h * 0.28) // weapons get the whole view
    const k = (this.weaponZoom ? GAME_ZOOM : CLOSE_ZOOM) * dpr
    const p = this.moving() ? movePath(t, this.pos) : this.pos
    if (this.gait !== 'move') { p.x = HOME.x; p.y = HOME.y }
    // the camera follows the ship, as in the game (owner rule 22); the dead ship's camera stays where it died
    const fx0 = this.acting === 'die' || this.dead ? this.deadAt : p
    const ox = cv.width / 2 - fx0.x * k, oy = (h - rowH) * dpr / 2 - fx0.y * k
    g.save(); g.beginPath(); g.rect(0, 0, cv.width, (h - rowH) * dpr); g.clip()
    this.drawWorld(g, k, ox, oy, T, cv.width, (h - rowH) * dpr)
    this.drawActing(g, a, T, k, ox, oy)
    g.restore()
    if (!rowH) return
    // the row: all four teams at game zoom on the deck
    g.setTransform(1, 0, 0, 1, 0, 0)
    const top = (h - rowH) * dpr, rk = GAME_ZOOM * dpr
    g.save(); g.beginPath(); g.rect(0, top, cv.width, rowH * dpr); g.clip()
    const strip = this.strip!, sw = strip.width / BAKE * rk, sh = strip.height / BAKE * rk
    for (let x = 0; x < cv.width; x += sw) g.drawImage(strip, x, top + (rowH * dpr - sh) / 2, sw, sh)
    g.restore()
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, top, cv.width, dpr)
    const gap = Math.min(170, w / 5)
    g.font = `600 ${11 * dpr}px system-ui, sans-serif`
    for (let i = 0; i < 4; i++) {
      const cx = (w / 2 + (i - 1.5) * gap) * dpr, cy = top + rowH * dpr / 2
      this.drawOne(g, i, 0, 0, NaN, T, i * 0.27, 100, false, -1, rk, cx, cy)
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.fillStyle = '#e8eef6'; g.fillText(TEAMS[i].name, cx + 22 * dpr, cy + 4 * dpr)
    }
  }

  /** Galaxy (parallax), the baked deck, its live parts. */
  private drawWorld(g: CanvasRenderingContext2D, k: number, ox: number, oy: number, T: number, cw: number, ch: number) {
    for (const l of this.galaxy) {
      if (!l.pat) continue
      const s = Math.max(1, k / CLOSE_ZOOM * 2) // space is far: barely scales with the zoom
      const px = ((ox * l.f) % (l.size * s)), py = ((oy * l.f) % (l.size * s))
      g.setTransform(s, 0, 0, s, px, py)
      g.fillStyle = l.pat; g.fillRect(-px / s, -py / s, cw / s, ch / s)
    }
    g.setTransform(1, 0, 0, 1, 0, 0)
    const deck = this.deck!
    g.imageSmoothingQuality = 'high'
    g.drawImage(deck, ox, oy, deck.width / BAKE * k, deck.height / BAKE * k)
    this.cam.k = k; this.cam.ox = ox; this.cam.oy = oy
    const vx0 = -ox / k, vy0 = -oy / k
    drawArenaLive(g, this.plat!, this.ix, TILE, T, vx0, vy0, vx0 + cw / k, vy0 + ch / k, this.cam)
    if (this.view === 'power') return
    DECK_STANDS.forEach(([x, y], tm) => drawStand(g, this.plat!, tm, x, y, true, T + tm, this.cam))
    drawStand(g, this.plat!, NEUTRAL_FLAG, DECK_NEUTRAL[0], DECK_NEUTRAL[1], true, T, this.cam)
  }

  private drawOne(g: CanvasRenderingContext2D, team: number, x: number, y: number, move: number, T: number, phase: number,
    hp: number, carry: boolean, fire: number, k: number, ox: number, oy: number, aim = 0, shield = 0, hitAge = 99, armor = -1, disabled = false) {
    const p = this.pose, c = this.cam
    c.k = k; c.ox = ox; c.oy = oy
    p.team = team; p.x = x; p.y = y; p.t = T; p.phase = phase; p.move = move; p.fire = fire; p.aim = aim
    p.shield = shield; p.hitAge = hitAge; p.hitDir = -0.4; p.hitTeam = team === 0 ? 1 : 0; p.hp = hp
    p.carry = carry ? (team === 0 ? 1 : 0) : -1; p.pen = false; p.shadow = true
    p.armor = armor >= 0 && armor < ARMOR_ON; p.armorOff = armor >= ARMOR_ON ? armor - ARMOR_ON : 99; p.disabled = disabled
    drawShip(g, this.ships!, p, c, this.fx!, this.plat!, this.power?.atlas)
  }

  /** The power-ups entry. Still: the six on their pads at game zoom; Move: the camera glides past them at 3x. A button
   *  throws its weapon from the left: you are green, red is the enemy, so a red cloud or well is one that hurts you. */
  private drawPower(g: CanvasRenderingContext2D, act: PowerAction | null, a: number, t: number, T: number, w: number, h: number, dpr: number) {
    const pw = this.power!, fx = this.fx!, cam = this.cam, Z = ZONE_AT, own = act === 'gasOwn' || act === 'wellOwn', tm = own || act === 'emp' ? 1 : 0
    const close = !act && this.gait === 'move', well = act === 'well' || act === 'wellOwn'
    const z = close ? CLOSE_ZOOM : Math.min(GAME_ZOOM, act ? (h - 16) / (well ? 330 : 170) : (w - 16) / (PADS[5][0] - PADS[0][0] + 48)), k = z * dpr
    const span = PADS[5][0] - PADS[0][0], cx = act ? Z.x : PADS[0][0] + span * (close ? 0.5 - 0.5 * Math.cos(t * 2 * Math.PI / 24) : 0.5), cy = act ? Z.y : PADS[0][1]
    const ox = w * dpr / 2 - cx * k, oy = h * dpr / 2 - cy * k
    this.drawWorld(g, k, ox, oy, T, w * dpr, h * dpr)
    const u = a - FLIGHT, mine = (s: number) => s === 1
    if (act && act !== 'emp') {
      const left = Math.round(u * 30)
      pw.zones.clouds(!well && u >= 0 && left < 150 ? [[1, Z.x, Z.y, tm, 150 - left]] : [], mine, this.sight, T)
      pw.zones.wells(well && u >= 0 && left < 98 ? [[1, Z.x, Z.y, tm, Math.max(0, 8 - left), Math.min(90, 98 - left)]] : [], mine, T)
      cam.k = k; cam.ox = ox; cam.oy = oy
      pw.zones.drawClouds(g, T, cam); pw.zones.drawWells(g, T, cam)
    }
    PADS.forEach(([x, y], i) => drawPowerUp(g, pw, fx, POWER_IDS[i], x, y, T, cam))
    if (!act) return
    const off = act === 'emp' && u >= 0
    this.drawOne(g, 1, Z.x + 34, Z.y - 26, NaN, T, 0, 100, false, -1, k, ox, oy)
    this.drawOne(g, 0, Z.x - 30, Z.y + 38, NaN, T, 0.3, 100, false, -1, k, ox, oy, 0, 0, 99, -1, off)
    if (act === 'emp') {
      if (u < 0) drawEmpShot(g, pw, fx, tm, Z.x + u * 260, Z.y, 0, T, cam)
      else drawEmpBurst(g, pw, fx, tm, Z.x, Z.y, u, this.empRays, cam)
    } else if (u < 0) drawCanister(g, pw, fx, well ? 1 : 0, tm, Z.x - 120, Z.y - 40, Z.x, Z.y, a / FLIGHT, T, cam)
  }

  /** The close-up ship and what its button is doing. */
  private drawActing(g: CanvasRenderingContext2D, a: number, T: number, k: number, ox: number, oy: number) {
    const fx = this.fx!, cam = this.cam, act = this.acting, tm = this.team, p = this.pos
    cam.k = k; cam.ox = ox; cam.oy = oy
    if (act === 'die' || this.dead) {
      if (act === 'die') drawShipDeath(g, this.ships!, fx, tm, this.deadAt.x, this.deadAt.y, a, cam)
      return
    }
    const moving = this.moving()
    const aim = act === 'seeker' ? Math.atan2(MISSILE_HIT.y - p.y, MISSILE_HIT.x - p.x) : act === 'ricochet' ? Math.atan2(HOME.y - 32 - p.y, 11 * TILE - p.x) : Math.atan2(TARGET.y - p.y, TARGET.x - p.x)
    let fire = -1
    if (act === 'attack' || act === 'ricochet' || act === 'seeker') { const f = a % 0.3; if (f < 0.07 && a < (act === 'attack' ? 0.9 : 0.1)) fire = f < 0.035 ? 0 : 1 }
    this.drawOne(g, tm, p.x, p.y, moving ? p.dir : NaN, T, 0, act === 'damaged' ? hpFromHullLevel(damageLevel(a)) : 100, act === 'carry', fire, k, ox, oy, aim,
      act === 'shield' ? ACTION_TIME.shield - a : 0, act === 'hit' ? a % 0.6 : 99, act === 'armor' ? a : -1, act === 'disabled') // two hits
    const sx = p.x + Math.cos(aim) * 13, sy = p.y + Math.sin(aim) * 13
    if (act === 'attack') for (let i = 0; i < 3; i++) { // three shots, 0.3 s apart
      const u = a - i * 0.3
      if (u < 0) continue
      const d = u * LASER_SPEED, L = Math.hypot(TARGET.x - sx, TARGET.y - sy)
      if (d < L + 200) drawLaser(g, fx, tm, sx + Math.cos(aim) * d, sy + Math.sin(aim) * d, aim, d, cam)
    }
    if (act === 'ricochet') { // the laser bolt itself, bouncing off the bounce block's face and away up the deck
      const P = this.bounce, bx = 11 * TILE, by = HOME.y - 32, ux = bx - p.x, uy = by - p.y, ul = Math.hypot(ux, uy) || 1
      P[0] = p.x + ux / ul * 13; P[1] = p.y + uy / ul * 13; P[2] = bx; P[3] = by; P[4] = bx - ux / ul * 240; P[5] = by + uy / ul * 240
      const v = LASER_SPEED * 0.5, d = a * v
      drawBounceBolt(g, fx, tm, P, 3, d, cam)
      drawBounceFlash(g, fx, bx, by, Math.PI / 2, a - (ul - 13) / v, cam)
    }
    if (act === 'seeker') { // straight at 800 px/s like a laser, a thick smoke trail, a small blast at the wall face
      const L = Math.hypot(MISSILE_HIT.x - sx, MISSILE_HIT.y - sy), fl = L / LASER_SPEED, u = Math.min(1, a / fl)
      const at = (v: number, o: number[]) => { o[0] = sx + (MISSILE_HIT.x - sx) * v; o[1] = sy + (MISSILE_HIT.y - sy) * v; return o }
      const q = [0, 0], dir = Math.atan2(MISSILE_HIT.y - sy, MISSILE_HIT.x - sx)
      for (let i = 0; i * PUFF.every < Math.min(a, fl); i++) { // one puff every 25 ms along the path, each aging
        const ti = i * PUFF.every; at(ti / fl, q)
        drawPuff(g, fx, q[0], q[1], a - ti, PUFF.life, i, cam)
      }
      if (a < fl) { at(u, q); drawMissile(g, fx, tm, q[0], q[1], dir, T, cam) }
      else drawExplosion(g, fx, MISSILE_HIT.x, MISSILE_HIT.y - 2, 24, a - fl, 4, cam)
    }
    if (act === 'grenade') {
      const fl = 0.8
      if (a < fl) drawGrenade(g, fx, sx, sy, GRENADE_AT.x, GRENADE_AT.y, a / fl, T, cam)
      else drawExplosion(g, fx, GRENADE_AT.x, GRENADE_AT.y, 64, a - fl, 7, cam, this.reach)
    }
  }
  private moving() { // damaged and carry are shown on the move (as players see them); hit and shield move if Move is on
    const act = this.acting
    return act === 'damaged' || act === 'carry' || (this.gait === 'move' && (!act || (MOVING_ACTIONS as readonly string[]).includes(act)))
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.actDone?.('interrupted')
    this.canvas.remove()
  }
}
