// Listing picture 12 (docs/art/game-listing.md): Skimmer Skirmish, the space ship. Drawn with the game's own 2D art
// code, read in place from arcade-frontend/src/games/skimmerArt (the red ship's generator, its laser, the platform
// deck and the parallax galaxy), so the picture is the game's finished ship and not a copy. Top-down as in the game,
// its key light already upper left (px.ts LIGHT) like the set's rig. No three.js here: a plain canvas at the bake size.
import {
  bakeArena, buildFxAtlas, buildGalaxyLayers, buildPlatformArt, buildShipAtlas, drawLaser, drawShip, newPose, type Cam,
} from '../../../arcade-frontend/src/games/skimmerArt/atlas'

type Pic = { seed: number; [k: string]: unknown }

/** The picture at N x N: the galaxy, the platform's edge lower left, the red ship banked toward the upper right with
 *  its thruster lit, one laser leaving the hull toward the right. Spec numbers in world px (the game's units). */
export function arcPicture(pic: Pic, N: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  const [cx, cy, view] = pic.view as number[] // world centre and the world width the picture shows
  const k = N / view
  const cam: Cam = { k, ox: N / 2 - cx * k, oy: N / 2 - cy * k }
  // the galaxy: the game's 3 layers, each a repeating pattern, drawn at the game's on-screen size (`starScale` x)
  const layers = buildGalaxyLayers(g)
  const ss = pic.starScale as number
  for (const l of layers) {
    if (!l.pat) continue
    g.save(); g.scale(ss, ss)
    g.translate(-cx * l.f, -cy * l.f) // parallax: the layers slide at their factors
    g.fillStyle = l.pat
    g.fillRect(cx * l.f, cy * l.f, N / ss, N / ss)
    g.restore()
  }
  // the platform: a corner of deck with its rim over space (the game's bake, at this zoom)
  const plat = buildPlatformArt()
  const grid = pic.grid as string[], T = 32
  g.save(); g.setTransform(k, 0, 0, k, cam.ox, cam.oy)
  bakeArena(g, { x: 0, y: 0, w: grid[0].length * T, h: grid.length * T }, { grid, tile: T, stands: [], neutral: null, capture_r: 0 }, plat)
  g.restore()
  // the shot first (under the hull's rim), then the ship
  const fx = buildFxAtlas([0])
  const ships = buildShipAtlas([0])
  const [sx, sy, move, aim, flown] = pic.ship as number[]
  const head = 12 + flown
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy)
  drawLaser(g, fx, 0, sx + Math.cos(aim) * head, sy + Math.sin(aim) * head, aim, flown, cam)
  const p = newPose(0)
  Object.assign(p, { x: sx, y: sy, t: 0.37, move, fire: 0, aim, shadow: !!pic.shipShadow })
  drawShip(g, ships, p, cam, fx, plat)
  g.setTransform(1, 0, 0, 1, 0, 0)
  return c
}
