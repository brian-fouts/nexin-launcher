/**
 * Rejoin a fixed-roster game (docs/matchmaker-spec.md §15, docs/tech/rejoin.md R5): where the launcher may send you,
 * and the per-tab loop guard for the automatic hop from `/rejoin/:sessionId`.
 */

/** The only origins a rejoin ticket URL may send you to (R5): our game frontends. Anything else shows the row. */
export const GAME_ORIGINS: readonly string[] = [
  'https://arcade.loki-console.com',
  'https://checkers.loki-console.com',
  'https://game.loki-console.com', // Checkers' old host, still served
  'https://holdem.loki-console.com',
  'https://towerdefense.loki-console.com',
]

/** The URL itself if it is https on an allowlisted game origin, else null. */
export function safeGameUrl(url: unknown, origins: readonly string[] = GAME_ORIGINS): string | null {
  if (typeof url !== 'string' || url.length > 4096) return null
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  return u.protocol === 'https:' && !u.username && !u.password && origins.includes(u.origin) ? u.href : null
}

/** At most one automatic hop per session per tab in this long (R5): a game that keeps refusing can't loop us. */
export const HOP_GUARD_MS = 30_000
const key = (sessionId: string) => `rejoin:${sessionId.toLowerCase()}`

/** May `/rejoin/<id>` send this tab on automatically now? */
export function hopAllowed(sessionId: string, now = Date.now()): boolean {
  try {
    const last = Number(sessionStorage.getItem(key(sessionId)))
    return !(last > 0 && now - last >= 0 && now - last < HOP_GUARD_MS)
  } catch {
    return true
  }
}

export function recordHop(sessionId: string, now = Date.now()): void {
  try {
    sessionStorage.setItem(key(sessionId), String(now))
  } catch {
    // storage blocked: no guard, but the hop still needs the server's ticket (1 GET + 1 POST per load)
  }
}

/** On the end of the link a person clicks in a game ("Go back to your game"): their click isn't held back by the limit above, which
 *  is for hops nobody asked for. The page takes it off its address at once, so Back or a reload counts as automatic again, and no
 *  game page ever moves by itself to an address with it: every round needs another click. */
export const CLICK_HASH = '#click'
