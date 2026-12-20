/** Share links for the launcher (matchmaker spec §10): game link, match invite, and how to hand them over. */

/** The game's share link, by its friendly name: `/g/checkers` (feedback a454b089, S7 as amended): the server answers it
 * with a static page whose link preview names the game; the app shows the game page there. */
export function gameUrl(origin: string, slug: string): string {
  return `${origin}/g/${encodeURIComponent(slug)}`
}

/** In-app path of a game's page. UUIDs in launcher URLs are for sessions (`/join/<id>`) only. */
export function gamePath(slug: string): string {
  return `/games/${encodeURIComponent(slug)}`
}

/** The invite link for one lobby or match: `/g/<slug>/join/<id>`, so the link preview names the game (a454b089). The slug
 * is cosmetic: the id decides which game opens (L5c). Old `/join/<id>` links keep working. */
export function inviteUrl(origin: string, sessionId: string, slug: string): string {
  return `${origin}/g/${encodeURIComponent(slug)}/join/${encodeURIComponent(sessionId)}`
}

/** shared: share sheet done · cancelled: user closed it · copied: on the clipboard · manual: show the link to copy by hand. */
export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'manual'

/** Phones and tablets (coarse pointer) get the OS share sheet. Desktop Chrome/Edge/Safari have navigator.share too,
 *  but there Share copies the link instead (matchmaker spec §10). */
export function isTouchDevice(): boolean {
  try {
    return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  } catch {
    return false
  }
}

/**
 * Hand a link over: the Web Share API on touch devices that have it (phones, tablets), else the clipboard, else the caller
 * shows the link in a selectable box. `title` is a plain string (S8). Cancelling the share sheet is not an error.
 */
export async function shareLink(url: string, title: string): Promise<ShareResult> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  if (nav && typeof nav.share === 'function' && isTouchDevice()) {
    try {
      await nav.share({ title, url })
      return 'shared'
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return 'cancelled'
      // Not allowed here (e.g. no user gesture, insecure context): fall back to the clipboard.
    }
  }
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(url)
      return 'copied'
    } catch {
      // Clipboard blocked: fall through to the copy box.
    }
  }
  return 'manual'
}
