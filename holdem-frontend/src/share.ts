// Invite links from the lobby (matchmaker spec §10, docs/tech/sharing-links.md S8/S9). Mirrors
// matchmaker-frontend/src/v2/share.ts; no dependencies.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The launcher's invite page for this match, or null when the id is not a canonical UUID (then no Invite button).
 * The origin is always the launcher constant, never anything from the page URL (S9).
 */
export function inviteUrl(sessionId: string | null | undefined, launcher: string): string | null {
  if (!sessionId || !UUID.test(sessionId)) return null
  try {
    return new URL("join/" + sessionId, launcher).href
  } catch {
    return null
  }
}

/** shared: share sheet done · cancelled: user closed it · copied: on the clipboard · manual: show a copy box. */
export type ShareResult = "shared" | "cancelled" | "copied" | "manual"

/** Phones and tablets (coarse pointer) get the OS share sheet. Desktop Chrome/Edge/Safari have navigator.share too,
 *  but there Share copies the link instead (matchmaker spec §10). */
export function isTouchDevice(): boolean {
  try {
    return typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches
  } catch {
    return false
  }
}

/** Web Share API on touch devices, else the clipboard, else the caller shows the link. `title` is a plain string (S8). */
export async function shareLink(url: string, title: string): Promise<ShareResult> {
  const nav = typeof navigator === "undefined" ? undefined : navigator
  if (nav && typeof nav.share === "function" && isTouchDevice()) {
    try {
      await nav.share({ title, url })
      return "shared"
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return "cancelled"
    }
  }
  if (nav?.clipboard && typeof nav.clipboard.writeText === "function") {
    try {
      await nav.clipboard.writeText(url)
      return "copied"
    } catch {
      // Clipboard blocked: copy box.
    }
  }
  return "manual"
}
