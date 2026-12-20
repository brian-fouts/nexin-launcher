/**
 * Where to land after Discord sign-in (matchmaker spec §10, docs/tech/sharing-links.md S6). The page is kept in
 * sessionStorage only (never in the OAuth `state` or `redirect_uri`), accepted only from an allowlist, read once.
 */

/** A session id as the SDK makes them (uuid4): canonical form, any case (S1). */
export const UUID_RE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

const ALLOWED = /^\/(?:games\/[A-Za-z0-9_-]{1,64}|join\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i
// S6 amended for the share links (feedback a454b089, L5d): exactly `/g/<slug>` and `/g/<slug>/join/<uuid>`
const ALLOWED_G = /^\/g\/[a-z0-9-]{1,64}(?:\/join\/[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12})?$/
const KEY = 'nexin.returnTo'

/** The path itself if it is a page we return to, else null. Exact match: no prefixes, queries or encodings. */
export function safeReturnPath(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 120 && (ALLOWED.test(value) || ALLOWED_G.test(value)) ? value : null
}

/** Remember this page (if allowlisted) before leaving for Discord. */
export function rememberReturnTo(path: string): void {
  try {
    if (safeReturnPath(path)) sessionStorage.setItem(KEY, path)
    else sessionStorage.removeItem(KEY)
  } catch {
    // Storage blocked: sign-in still works, it just lands on the games list.
  }
}

/** The remembered page, then forgotten (read once). `/` when there is none or it isn't allowlisted. */
export function takeReturnTo(): string {
  let raw: string | null = null
  try {
    raw = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
  } catch {
    raw = null
  }
  return safeReturnPath(raw) ?? '/'
}
