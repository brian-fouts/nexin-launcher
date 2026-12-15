// Shareable, human-readable links to one item on the Menagerie, Terrain and Stronghold pages (owner 2026-12-15):
// /menagerie/vampire opens the creature named "Vampire". The slug comes from the name people see, not the internal id
// (the id 'vampire' is the Bloodreaver). Older links keep working: an id in the path, or ?pick=<id>.

export type Named = { id: string; name: string }

/** "Frost Giant" -> "frost-giant", "Bear (polar)" -> "bear-polar". */
export function slugify(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** The item's slug in this list: its name's slug, or its id if another item's name gives the same slug. */
export function slugOf<T extends Named>(list: readonly T[], item: T): string {
  const s = slugify(item.name)
  return s && list.filter((x) => slugify(x.name) === s).length === 1 ? s : item.id
}

/** The address that opens this item: /<page>/<slug>. */
export function pathFor<T extends Named>(page: string, list: readonly T[], item: T): string {
  return `/${page}/${slugOf(list, item)}`
}

/** The item the address names (/<page>/<slug or id>, else ?pick=<id>), or undefined. */
export function fromAddress<T extends Named>(list: readonly T[], page: string, pathname: string, search: string): T | undefined {
  const m = pathname.match(new RegExp(`^/${page}/([^/]+)/?$`))
  if (m) {
    let key = m[1]
    try { key = decodeURIComponent(key) } catch { /* keep it raw */ }
    const found = list.find((x) => slugOf(list, x) === slugify(key)) ?? list.find((x) => x.id === key)
    if (found) return found
  }
  const id = new URLSearchParams(search).get('pick')
  return list.find((x) => x.id === id)
}

/** Point the address bar at this item without reloading or adding history (?pick is dropped; other params stay). */
export function showInAddress<T extends Named>(page: string, list: readonly T[], item: T): void {
  try {
    const q = new URLSearchParams(window.location.search)
    q.delete('pick')
    const rest = q.toString()
    window.history.replaceState(window.history.state, '', pathFor(page, list, item) + (rest ? `?${rest}` : '') + window.location.hash)
  } catch { /* the address bar is a convenience */ }
}
