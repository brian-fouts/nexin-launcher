// What an art feedback is about (docs/matchmaker-spec.md §12b, tech/player-feedback.md AF3): the page, the item and
// one line of key=value pairs saying what was showing. Each art page's logic file builds its own with `artRef`;
// these helpers keep the shape the server accepts. Pure (tested). The result is only ever sent, never rendered as
// HTML or put in a link (AF8).

export const ART_PAGES = ['menagerie', 'crowd', 'terrain', 'stronghold', 'effects', 'sounds'] as const
export type ArtPage = (typeof ART_PAGES)[number]
export type ArtRef = { page: ArtPage; item: string; view: string }

export const ART_VIEW_MAX = 160
const ITEM_RE = /^[a-z0-9][a-z0-9._:-]{0,63}$/

/** An item id in the server's charset: lower case, other characters as '-', no '..', 1..64. */
export function artItem(id: string): string {
  let s = id.toLowerCase().replace(/[^a-z0-9._:-]/g, '-').replace(/\.{2,}/g, '.').replace(/^[^a-z0-9]+/, '').slice(0, 64)
  if (!ITEM_RE.test(s)) s = 'unknown'
  return s
}

/** A key=value value in the server's charset (`#d62828` -> `d62828`), at most 48 characters. */
const viewValue = (v: string) => v.replace(/[^A-Za-z0-9._:,+-]/g, '').slice(0, 48)

/**
 * The "showing" line: `[key, value, default]` triples, only those that differ from their default, joined by
 * single spaces and cut at whole pairs to 160 characters.
 */
export function artView(pairs: [string, string | number | boolean | null | undefined, (string | number | boolean | null)?][]): string {
  const out: string[] = []
  let len = 0
  for (const [k, v, d] of pairs) {
    if (v === null || v === undefined || v === d) continue
    const key = k.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16)
    const val = viewValue(typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v))
    if (!key || !val) continue
    const pair = `${key}=${val}`
    const next = len + (out.length ? 1 : 0) + pair.length
    if (next > ART_VIEW_MAX) break
    out.push(pair)
    len = next
  }
  return out.join(' ')
}
