/** A game's friendly URL name, the same rule as the matchmaker's `registry.slugify` ('Castle Squabble' ->
 * 'castle-squabble'). Pure, no imports: the build's link preview pages use it too (src/build/ogPages.ts). The
 * matchmaker may add '-2' when two live games share a name; share links only use the slug cosmetically (S7, L5c). */
export const SLUG_MAX = 64
export const SLUG_RE = /^[a-z0-9-]{1,64}$/
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/

export function slugify(name: string): string {
  const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX).replace(/^-+|-+$/g, '') || 'game'
  return UUID.test(slug) ? `game-${slug}`.slice(0, SLUG_MAX) : slug
}

/** A slug safe to put in a share path: the matchmaker's own if it fits the rule, else one made from the name. */
export function shareSlug(slug: string | null | undefined, name: string): string {
  return slug && SLUG_RE.test(slug) ? slug : slugify(name)
}
