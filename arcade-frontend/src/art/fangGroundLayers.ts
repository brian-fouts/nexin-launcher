/**
 * Of Fire and Fang ground variety (art brief 13.2): the trodden-dirt path and the rocky gravel layers, painted on top
 * of the meadow / forest floor / mud blend. The terrain's vertices are 2.5 m apart, too coarse for a 1.5-2.5 m path,
 * so the two layers come from a mask texture over the play rectangle (0.5 m a texel): R = path, G = gravel.
 *
 * Everything comes from the map (FM4: no client scatter): the map's `paths` ([{pts: [[x, y]...], w}], the
 * level-designer's path data), the quarry zones, the scenery outcrops and the steep slopes. Edges are ragged by a
 * seeded value noise of the map position (no straight edges, brief 13.2), the same on every client.
 */
import * as THREE from 'three'
import { noise2, smoothstep } from './terrainLogic'
import { SCENERY_KINDS, type SceneryRow } from './fangScenery'

export const LAYER_RES = 0.5 // metres a texel
export const LAYER_MAX_PX = 1024
/** A slope steeper than this (rise over run) starts to show gravel, fully by GRAVEL_SLOPE[1]. */
export const GRAVEL_SLOPE = [0.42, 0.7] as const
/** Gravel round an outcrop at most this strong: the meadow shows through it. */
export const OUTCROP_GRAVEL = 0.75
export const PATH_EDGE = 0.55 // m of ragged edge each side of a path
export type GroundLayers = { tex: THREE.DataTexture; rect: [number, number, number, number]; path: Float32Array; gravel: Float32Array; w: number; h: number }

const segDist = (px: number, py: number, ax: number, ay: number, bx: number, by: number) => {
  const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L2))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

/** The path weight at a map point for one path (0..1): full inside half its width, ragged edge outside. */
export function pathWeight(x: number, y: number, pts: [number, number][], w: number): number {
  let d = 1e9
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]))
  const rag = (noise2(x * 0.45, y * 0.45, 31) - 0.5) * 0.9 + (noise2(x * 1.7, y * 1.7, 37) - 0.5) * 0.3
  const edge = w / 2 + rag
  return 1 - smoothstep(edge - PATH_EDGE * 0.5, edge + PATH_EDGE * 0.5, d)
}

export function groundLayers(map: any, ground: (x: number, y: number) => number): GroundLayers {
  const [x0, y0, x1, y1] = map.play as [number, number, number, number]
  const res = Math.max(LAYER_RES, Math.max(x1 - x0, y1 - y0) / LAYER_MAX_PX)
  const w = Math.ceil((x1 - x0) / res), h = Math.ceil((y1 - y0) / res)
  const path = new Float32Array(w * h), gravel = new Float32Array(w * h)
  const paths = ((map.paths ?? []) as { pts: [number, number][]; w: number }[])
  const quarries = ((map.zones ?? []) as any[]).filter((z) => z.kind === 'quarry')
  const outcrops = ((map.scenery ?? []) as SceneryRow[]).filter((r) => r[0] === 'outcrop')
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + (i + 0.5) * res, y = y0 + (j + 0.5) * res, k = j * w + i
    let p = 0
    for (const pa of paths) {
      // cheap reject: the path's bounding box grown by its width
      p = Math.max(p, pathWeight(x, y, pa.pts, pa.w))
      if (p >= 1) break
    }
    const n = noise2(x * 0.3, y * 0.3, 41)
    let g = 0
    for (const z of quarries) g = Math.max(g, 1 - smoothstep(z.r * 0.55, z.r * 0.95, Math.hypot(x - z.x, y - z.y) + (n - 0.5) * 6))
    for (const o of outcrops) {
      const [, ox, oy, v, yaw, s] = o
      const [hl, hw] = SCENERY_KINDS.outcrop.half![v]
      // round an outcrop: its own footprint (yaw = the length's bearing), the edge torn by two octaves of noise and
      // grass left in it: no ring past the slab's narrow sides
      const ya = (yaw * Math.PI) / 180, dx = x - ox, dy = y - oy
      const d = Math.hypot((dx * Math.sin(ya) + dy * Math.cos(ya)) / (hl * s), (dx * Math.cos(ya) - dy * Math.sin(ya)) / (hw * s))
      const n2 = noise2(x * 1.3, y * 1.3, 47)
      g = Math.max(g, OUTCROP_GRAVEL * (1 - smoothstep(0.45, 1.15, d + (n - 0.5) * 0.7 + (n2 - 0.5) * 0.55)))
    }
    const e = 0.6
    const slope = Math.hypot(ground(x + e, y) - ground(x - e, y), ground(x, y + e) - ground(x, y - e)) / (2 * e)
    g = Math.max(g, smoothstep(GRAVEL_SLOPE[0], GRAVEL_SLOPE[1], slope + (n - 0.5) * 0.15))
    path[k] = p
    gravel[k] = g * (1 - p) // a path over gravel stays a path
  }
  const data = new Uint8Array(w * h * 4)
  for (let k = 0; k < w * h; k++) { data[k * 4] = Math.round(path[k] * 255); data[k * 4 + 1] = Math.round(gravel[k] * 255); data[k * 4 + 3] = 255 }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return { tex, rect: [x0, y0, x0 + w * res, y0 + h * res], path, gravel, w, h }
}
