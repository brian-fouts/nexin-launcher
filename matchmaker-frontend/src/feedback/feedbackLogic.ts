import { ApiError, type FeedbackInput, type FeedbackKind } from '../v2/api'
import type { ArtRef } from './artRef'

export const BODY_MAX = 2000
export const TITLE_MAX = 80

/** The request body for one form (only the keys the server reads for that kind). */
export function feedbackInput(kind: FeedbackKind, body: string, title = '', gameName = '', art?: ArtRef): FeedbackInput {
  const input: FeedbackInput = { kind, body: body.trim() }
  if (kind === 'pitch') input.title = title.trim()
  if (kind === 'game') input.game_name = gameName
  if (kind === 'art' && art) { input.art_page = art.page; input.art_item = art.item; input.art_view = art.view }
  return input
}

/** Checked before sending; the server checks the same again. */
export function feedbackFormError(kind: FeedbackKind, body: string, title = ''): string | null {
  if (kind === 'pitch' && !title.trim()) return 'Give your game a name.'
  if (kind === 'pitch' && title.trim().length > TITLE_MAX) return `Game names are at most ${TITLE_MAX} characters.`
  if (!body.trim()) return kind === 'pitch' ? 'Tell us the idea.' : 'Write something first.'
  if (body.trim().length > BODY_MAX) return `Keep it under ${BODY_MAX} characters.`
  return null
}

/** A friendly line for each way sending can fail (the server's 400 texts are fixed and safe to show). */
export function feedbackErrorMessage(e: unknown): string {
  if (!(e instanceof ApiError)) return "Couldn't send that. Check your connection and try again."
  switch (e.status) {
    case 400: return e.message
    case 401: return 'Pick a name first.'
    case 403: return 'Feedback can only be sent from the Nexin launcher.'
    case 413: return `That's too long. Keep it under ${BODY_MAX} characters.`
    case 415: return "Couldn't send that. Reload the page and try again."
    case 429: return "You've sent a lot of feedback lately. Try again in a few minutes."
    case 503: return 'Feedback is full right now. Please try again later.'
    default: return "Couldn't send that. Try again in a moment."
  }
}
