/** Share links for the launcher (matchmaker spec §10): game link, match invite, and how to hand them over. */

/** The game's page in the launcher (its match list). */
export function gameUrl(origin: string, gameId: string): string {
  return `${origin}/games/${encodeURIComponent(gameId)}`
}

/** The invite page for one match (step 4 serves `/join/:sessionId`). */
export function inviteUrl(origin: string, sessionId: string): string {
  return `${origin}/join/${encodeURIComponent(sessionId)}`
}

/** shared: share sheet done · cancelled: user closed it · copied: on the clipboard · manual: show the link to copy by hand. */
export type ShareResult = 'shared' | 'cancelled' | 'copied' | 'manual'

/**
 * Hand a link over: the Web Share API where the browser has it (phones), else the clipboard, else the caller
 * shows the link in a selectable box. `title` is a plain string (S8). Cancelling the share sheet is not an error.
 */
export async function shareLink(url: string, title: string): Promise<ShareResult> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator
  if (nav && typeof nav.share === 'function') {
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
