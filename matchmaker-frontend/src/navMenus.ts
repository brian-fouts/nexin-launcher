/**
 * The launcher's top menu bar (owner 2026-12-19): every page sits in a dropdown in the top bar, no left sidebar.
 * Pure data + logic so it can be tested without rendering.
 */
export type NavItem = { id: string; path: string; label: string; signedInOnly?: boolean }
export type NavMenu = { id: string; label: string; items: NavItem[]; extraActive?: string[] }

export const NAV_MENUS: NavMenu[] = [
  {
    id: 'games',
    label: 'Games',
    // a game page, a lobby and a rejoin all belong to Games
    extraActive: ['/games', '/join', '/rejoin'],
    items: [
      { id: 'launcher', path: '/', label: 'All games' },
      { id: 'lfg', path: '/lfg', label: 'LFG' },
      { id: 'rsvps', path: '/lfg/my-rsvps', label: 'My RSVPs', signedInOnly: true },
    ],
  },
  {
    id: 'art',
    label: 'Art',
    items: [
      { id: 'menagerie', path: '/menagerie', label: 'Menagerie' },
      { id: 'stronghold', path: '/stronghold', label: 'Stronghold' },
      { id: 'terrain', path: '/terrain', label: 'Terrain' },
      { id: 'effects', path: '/effects', label: 'Effects' },
      { id: 'sounds', path: '/sounds', label: 'Sounds' },
      { id: 'credits', path: '/credits', label: 'Credits' },
    ],
  },
  {
    id: 'nexin',
    label: 'Nexin',
    items: [
      { id: 'about', path: '/about', label: 'About Nexin' },
      { id: 'updates', path: '/updates', label: "What's next" },
      { id: 'feedback', path: '/feedback', label: 'Feedback' },
      { id: 'health', path: '/health', label: 'API Health' },
    ],
  },
]

const under = (pathname: string, path: string) =>
  path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(path + '/')

/** The menu items a visitor sees (My RSVPs only when signed in). */
export function visibleItems(menu: NavMenu, signedIn: boolean): NavItem[] {
  return menu.items.filter((i) => signedIn || !i.signedInOnly)
}

/** The item for this page: the longest matching path wins (/lfg/my-rsvps beats /lfg). */
export function activeItemId(pathname: string): string | null {
  let best: NavItem | null = null
  for (const m of NAV_MENUS)
    for (const i of m.items) if (under(pathname, i.path) && (!best || i.path.length > best.path.length)) best = i
  return best?.id ?? null
}

/** The menu to highlight for this page, or null (e.g. My Account). */
export function activeMenuId(pathname: string): string | null {
  const item = activeItemId(pathname)
  for (const m of NAV_MENUS) {
    if (item && m.items.some((i) => i.id === item)) return m.id
    if (m.extraActive?.some((p) => under(pathname, p))) return m.id
  }
  return null
}
