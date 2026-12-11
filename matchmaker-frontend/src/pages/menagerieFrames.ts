// Frame strips for motion reviews (plan docs/feedback-2026-12-11.md "Werewolf redo" step 2, CTO W6/W9):
// /menagerie?pick=<id>&frames=1 stops the scene and exposes window.__menagerieFrames, which scripts/art-frames.mjs
// drives to photograph each clip at exact clip times. The hook only pauses and seeks the mixer and places the camera:
// no eval, no file or network access, and it is ignored unless <id> names a character in the list.

export type FrameView = 'side' | 'game'
export const FRAME_VIEWS: readonly FrameView[] = ['side', 'game']
/** Radians from straight down: the arcade's tilted game camera (arcade-frontend iceBoardCamera.ts TILT). */
export const GAME_TILT = 0.6
/** Camera distance per metre of character height: the whole body plus a die or pounce that carries it ~1 body away. */
export const SIDE_DISTANCE = 3.6
export const GAME_DISTANCE = 3.4

export type FramesHook = {
  clips: { name: string; seconds: number }[]
  /** Poses `clip` at clip time `t` seen from `view` and renders it; false (and nothing changes) for a bad request. */
  show: (clip: string, t: number, view: FrameView) => boolean
}

/** ?frames=1&pick=<id>: the id when it names a character (a model entry) in `list`, else null (W9). */
export function framesRequest(search: string, list: readonly { id: string; model?: string }[]): string | null {
  const q = new URLSearchParams(search)
  if (q.get('frames') !== '1') return null
  const c = list.find((x) => x.id === q.get('pick'))
  return c?.model ? c.id : null
}

type V3 = [number, number, number]
/**
 * The camera for one view of a character `size` metres tall standing at `at`, facing +z. side: level, from its left
 * (+x), aimed at mid-height; game: from in front and above, tilted GAME_TILT from vertical like the games' camera.
 */
export function frameCamera(view: FrameView, at: V3, size: number): { position: V3; target: V3 } {
  if (view === 'side') {
    const target: V3 = [at[0], at[1] + size * 0.5, at[2]]
    return { target, position: [target[0] + size * SIDE_DISTANCE, target[1], target[2]] }
  }
  const target: V3 = [at[0], at[1] + size * 0.4, at[2]], d = size * GAME_DISTANCE
  return { target, position: [target[0], target[1] + d * Math.cos(GAME_TILT), target[2] + d * Math.sin(GAME_TILT)] }
}

/** A request the hook accepts: a clip it has, a finite time within the clip, a known view (W9: nothing else passes). */
export function validSeek(clips: readonly { name: string; seconds: number }[], clip: unknown, t: unknown, view: unknown): boolean {
  const c = typeof clip === 'string' ? clips.find((x) => x.name === clip) : undefined
  return !!c && typeof t === 'number' && Number.isFinite(t) && t >= 0 && t <= c.seconds + 1e-6 && FRAME_VIEWS.includes(view as FrameView)
}
