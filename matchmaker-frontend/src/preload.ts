// Preloader (owner: every play session can skip downloading the expensive assets). While the player is in the
// launcher, fetch every game's files (its /preload.json lists them) into the browser's HTTP cache. The games live on
// sibling subdomains of the same site (*.loki-console.com), and browsers partition their cache by site, so the
// game page later finds them there. Art and sounds are cached for an hour by the games' nginx, so each launcher visit
// revalidates them (a 304 when unchanged); hashed bundles are cached forever and only fetched once.
// Shaders are compiled by each game behind its own loading screen (they can't be shared across pages).

export const GAME_SUBDOMAINS = ['towerdefense', 'holdem', 'checkers', 'bounty-hunters', 'chonk-sticks', 'castle-squabble',
  'bling-my-grunt', 'ice-shenanigans', 'polar-pickup', 'sugar-rush']

export type Manifest = { version: 1; bytes: number; files: { url: string; bytes: number }[] }
export type Progress = { done: number; total: number; bytesDone: number; bytesTotal: number; finished: boolean }

/** The games' origins for this launcher: only on the real site (dev hosts have no sibling games). */
export function gameOrigins(location: { protocol: string; hostname: string }): string[] {
  const m = /^[^.]+\.(loki-console\.com)$/.exec(location.hostname)
  return m ? GAME_SUBDOMAINS.map((g) => `${location.protocol}//${g}.${m[1]}`) : []
}

type Conn = { saveData?: boolean; effectiveType?: string }
/** Don't spend the player's data on a metered or slow connection. */
export function allowed(conn: Conn | undefined): boolean {
  return !conn || (!conn.saveData && !['slow-2g', '2g'].includes(conn.effectiveType ?? ''))
}

/** Hashed bundles never change: let the cache answer. Everything else: ask the server (304 if unchanged). */
export function cacheMode(url: string): RequestCache {
  return url.startsWith('/assets/') ? 'default' : 'no-cache'
}

/** Runs the jobs `width` at a time. */
async function pool<T>(items: T[], width: number, job: (t: T) => Promise<void>) {
  let i = 0
  await Promise.all(Array.from({ length: width }, async () => { while (i < items.length) await job(items[i++]) }))
}

export async function preloadGames(origins: string[], onProgress: (p: Progress) => void = () => {},
  fetcher: typeof fetch = fetch): Promise<Progress> {
  // Credentials like the game's own requests: Firefox keeps anonymous requests in a separate cache entry, so an
  // anonymous preload would be wasted there (the games' nginx names the matchmaker and allows credentials).
  const opts = { mode: 'cors', credentials: 'include', priority: 'low' } as RequestInit
  const lists = await Promise.all(origins.map(async (o) => {
    try {
      const r = await fetcher(`${o}/preload.json`, { ...opts, cache: 'no-cache' })
      if (!r.ok) return []
      const m = (await r.json()) as Manifest
      return m.files.map((f) => ({ ...f, url: o + f.url, path: f.url }))
    } catch { return [] }
  }))
  const files = lists.flat()
  const p: Progress = { done: 0, total: files.length, bytesDone: 0, bytesTotal: files.reduce((s, f) => s + f.bytes, 0), finished: false }
  onProgress({ ...p })
  await pool(files, 3, async (f) => {
    try {
      const r = await fetcher(f.url, { ...opts, cache: cacheMode(f.path) })
      await r.arrayBuffer() // read it all: only a complete body is stored
    } catch { /* a game that's down shouldn't stop the others */ }
    p.done++
    p.bytesDone += f.bytes
    onProgress({ ...p })
  })
  p.finished = true
  onProgress({ ...p })
  return p
}

/** Starts once, when the browser is idle after the launcher has loaded. */
let started = false
export function startPreloading(onProgress: (p: Progress) => void) {
  if (started) return
  started = true
  const origins = gameOrigins(window.location)
  const conn = (navigator as Navigator & { connection?: Conn }).connection
  if (!origins.length || !allowed(conn)) return
  const go = () => void preloadGames(origins, onProgress)
  const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback
  if (idle) idle(go, { timeout: 4000 })
  else setTimeout(go, 1500)
}
