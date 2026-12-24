/**
 * The feedback queue on the Feedback page (feedback d63a2560): everything players sent that isn't done yet, from
 * `GET /api/v2/feedback/queue`. Every field is player-written or derived from it, so it is only ever rendered as React
 * text (escaped: no tags are created), and anything malformed is dropped here.
 */
export type QueueStatus = 'pending' | 'accepted'
export interface QueueItem {
  kind: 'platform' | 'game' | 'pitch' | 'art'
  status: QueueStatus
  target: string; game_name: string; title: string
  art_page: string; art_item: string
  headline: string; name: string; body: string
  created_at: string
}
export interface QueuePage { total: number; offset: number; limit: number; items: QueueItem[] }

export const QUEUE_PAGE = 20
/** Longer texts show this many characters until "Show all" is pressed. */
export const PREVIEW_CHARS = 280

const KINDS = new Set(['platform', 'game', 'pitch', 'art'])
const STRINGS = ['target', 'game_name', 'title', 'art_page', 'art_item', 'headline', 'name', 'body', 'created_at'] as const
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function isItem(x: unknown): x is QueueItem {
  if (!x || typeof x !== 'object') return false
  const o = x as Record<string, unknown>
  return KINDS.has(o.kind as string) && (o.status === 'pending' || o.status === 'accepted')
    && STRINGS.every((k) => typeof o[k] === 'string') && ISO_DATE.test(o.created_at as string)
}

/** The server's page, or null when it isn't one. Unknown keys are dropped, so nothing extra reaches the page. */
export function parseQueue(raw: unknown): QueuePage | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  if (!Array.isArray(o.items) || typeof o.total !== 'number' || typeof o.offset !== 'number') return null
  const items = o.items.filter(isItem).map((i): QueueItem => ({
    kind: i.kind, status: i.status, target: i.target, game_name: i.game_name, title: i.title, art_page: i.art_page,
    art_item: i.art_item, headline: i.headline, name: i.name, body: i.body, created_at: i.created_at,
  }))
  return { total: o.total, offset: o.offset, limit: typeof o.limit === 'number' ? o.limit : QUEUE_PAGE, items }
}

const ART_PAGES: Record<string, string> = {
  menagerie: 'Menagerie', crowd: 'Crowd', terrain: 'Terrain', stronghold: 'Stronghold', effects: 'Effects', sounds: 'Sounds',
}

/** What it is about: the game, Nexin, a pitched game, or an art page and item. */
export function queueTarget(i: QueueItem): string {
  if (i.kind === 'pitch') return i.title ? `New game: ${i.title}` : 'New game'
  if (i.kind === 'art') {
    const page = ART_PAGES[i.art_page] ?? 'Art'
    return i.art_item ? `${page}: ${i.art_item}` : page
  }
  if (i.kind === 'game') return i.game_name || i.target || 'A game'
  return i.target || 'Nexin'
}

export function queueStatusLabel(s: QueueStatus): string {
  return s === 'accepted' ? 'Planned' : 'Waiting for review'
}

/** The first PREVIEW_CHARS characters (whole code points), cut at a space when one is near, with an ellipsis. */
export function preview(text: string, max = PREVIEW_CHARS): { text: string; cut: boolean } {
  const chars = Array.from(text)
  if (chars.length <= max) return { text, cut: false }
  let head = chars.slice(0, max).join('')
  const space = head.lastIndexOf(' ')
  if (space > max * 0.7) head = head.slice(0, space)
  return { text: head.trimEnd() + '…', cut: true }
}
