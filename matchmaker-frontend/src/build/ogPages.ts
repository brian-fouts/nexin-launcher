/**
 * Per-game link preview pages (feedback a454b089, docs/feedback-2026-12-19-b.md step 5; docs/tech/sharing-links.md S7
 * as amended, CTO L5). At build time, for every game in the committed catalog (listingData.ts names, synopsisData.ts
 * text: no network), writes `g/<slug>/index.html` = the built index.html with only `<title>` and the OG/twitter tags
 * replaced. nginx serves it for `/g/<slug>` and `/g/<slug>/join/<id>`; the app is the same bundle.
 *
 * Never user text, never a session id, no runtime templating. Values are HTML-attribute-escaped (`&<>"'`). A slug that
 * doesn't match `^[a-z0-9-]{1,64}$`, a missing tag or a missing `public/og/<slug>.png` fails the build.
 */
// @ts-ignore: a Node builtin (the plugin runs in Vite's Node process)
import { existsSync } from 'node:fs'
// @ts-ignore: a Node builtin
import { join } from 'node:path'
import type { Plugin } from 'vite'
import { LISTING } from '../v2/listingData'
import { SLUG_RE, slugify } from '../v2/slug'
import { SYNOPSIS } from '../v2/synopsisData'

export const SITE = 'https://matchmaker.loki-console.com'

export type OgGame = { name: string; slug: string; description: string; alt: string }

/** The catalog games, by launcher name. */
export function ogCatalog(
  listing: Record<string, { alt: string }> = LISTING,
  synopsis: Record<string, string> = SYNOPSIS,
): OgGame[] {
  return Object.keys(listing).map((name) => ({
    name,
    slug: slugify(name),
    description: Object.prototype.hasOwnProperty.call(synopsis, name) ? synopsis[name] : 'Come play with me',
    alt: listing[name].alt,
  }))
}

/** HTML attribute/text escape: `&<>"'`. */
export function escapeAttr(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

/** index.html with the game's title and preview tags. Throws when the slug is bad or a tag is missing. */
export function gamePage(html: string, g: OgGame): string {
  if (!SLUG_RE.test(g.slug)) throw new Error(`og pages: bad slug ${JSON.stringify(g.slug)} for ${JSON.stringify(g.name)}`)
  const title = `${g.name} on Nexin`
  const url = `${SITE}/g/${g.slug}`
  const image = `${SITE}/og/${g.slug}.png`
  const values: [string, string, string][] = [
    ['name', 'description', g.description],
    ['property', 'og:title', title],
    ['property', 'og:description', g.description],
    ['property', 'og:url', url],
    ['property', 'og:image', image],
    ['property', 'og:image:alt', `${g.name}: ${g.alt}`],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', g.description],
    ['name', 'twitter:image', image],
  ]
  let out = html
  for (const [attr, key, value] of values) {
    const re = new RegExp(`(<meta ${attr}="${key.replace(/[.:]/g, '\\$&')}" content=")[^"]*(")`)
    if (!re.test(out)) throw new Error(`og pages: index.html has no ${key} tag`)
    out = out.replace(re, (_m, a: string, b: string) => `${a}${escapeAttr(value)}${b}`)
  }
  if (!/<title>[^<]*<\/title>/.test(out)) throw new Error('og pages: index.html has no <title>')
  return out.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeAttr(title)}</title>`)
}

/** Vite plugin: emits `g/<slug>/index.html` next to the built index.html. `publicDir` holds `og/<slug>.png`. */
export function ogPages(opts: { publicDir?: string; games?: OgGame[] } = {}): Plugin {
  let publicDir = opts.publicDir ?? ''
  return {
    name: 'nexin-og-pages',
    apply: 'build',
    enforce: 'post', // after vite:build-html has emitted index.html
    configResolved(c) {
      if (!publicDir) publicDir = c.publicDir
    },
    generateBundle(_o, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') return // a worker or library build: no page
      const html = String(index.source)
      const seen = new Set<string>()
      for (const g of opts.games ?? ogCatalog()) {
        if (seen.has(g.slug)) throw new Error(`og pages: two games share the slug ${g.slug}`)
        seen.add(g.slug)
        const page = gamePage(html, g)
        if (publicDir && !existsSync(join(publicDir, 'og', `${g.slug}.png`))) {
          throw new Error(`og pages: public/og/${g.slug}.png is missing (tools/og-cards/render.mjs)`)
        }
        this.emitFile({ type: 'asset', fileName: `g/${g.slug}/index.html`, source: page })
      }
    },
  }
}
