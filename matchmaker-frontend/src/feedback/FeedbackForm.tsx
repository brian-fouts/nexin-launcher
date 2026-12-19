import { useMutation } from '@tanstack/react-query'
import { useRef, useState, type ReactNode } from 'react'
import { v2, type FeedbackKind } from '../v2/api'
import { AliasPrompt, useIdentity } from '../v2/Identity'
import type { ArtRef } from './artRef'
import { BODY_MAX, TITLE_MAX, feedbackErrorMessage, feedbackFormError, feedbackInput } from './feedbackLogic'

const COPY: Record<FeedbackKind, { heading: (game?: string) => string; placeholder: string; send: string }> = {
  platform: { heading: () => 'Tell us about Nexin', placeholder: 'What should we add or fix?', send: 'Send feedback' },
  game: { heading: (game) => `Feedback on ${game}`, placeholder: 'What would make this game better?', send: 'Send feedback' },
  pitch: { heading: () => 'Pitch a new game', placeholder: 'How does it play?', send: 'Send pitch' },
  art: { heading: (item) => `Feedback on ${item}`, placeholder: 'What looks wrong, or what would you change?', send: 'Send feedback' },
}

/**
 * One form for all three kinds (platform, game, pitch). Needs a name: without one, the alias prompt comes first,
 * unless the page already shows its own (`namePromptOnPage`), then a pointer to it so only one prompt is on screen.
 * Everything players typed is rendered as plain text.
 * Kind `art` (§12b): `gameName` is the item's name for the heading (not sent), `artRef` says what is showing and is
 * called once per Send, `children` go under the heading (the "Showing:" line), `compact` is the side-column size.
 */
export default function FeedbackForm({ kind, gameName, onClose, namePromptOnPage = false, artRef, onSent, compact = false, children }: {
  kind: FeedbackKind
  gameName?: string
  onClose?: () => void
  namePromptOnPage?: boolean
  artRef?: () => ArtRef
  onSent?: () => void
  compact?: boolean
  children?: ReactNode
}) {
  const me = useIdentity()
  const [body, setBody] = useState('')
  const [title, setTitle] = useState('')
  const [touched, setTouched] = useState(false)
  const [thanked, setThanked] = useState(false)
  // Guards the same-tick double submit (click + Enter in the pitch title) before isPending re-renders.
  const sending = useRef(false)
  const send = useMutation({ mutationFn: (input: ReturnType<typeof feedbackInput>) => v2.feedback(input) })
  const copy = COPY[kind]

  if (me.isLoading) return null
  if (!me.data) {
    if (!namePromptOnPage) return <AliasPrompt />
    return (
      <div className="v2-card" role="status">
        <span>Pick a name above first, so we can credit you.</span>
        {onClose && <button type="button" className="v2-small" onClick={onClose}>Close</button>}
      </div>
    )
  }
  const err = feedbackFormError(kind, body, title)
  return (
    <form
      aria-label={copy.heading(gameName)}
      className="v2-card"
      onSubmit={(e) => {
        e.preventDefault()
        if (sending.current || send.isPending) return
        setTouched(true)
        if (err) return
        sending.current = true
        setThanked(false)
        send.mutate(feedbackInput(kind, body, title, gameName, kind === 'art' ? artRef?.() : undefined), {
          // The form stays open for another one: clear only what was sent, only on a 2xx.
          onSuccess: () => {
            sending.current = false
            setBody('')
            setTitle('')
            setTouched(false)
            setThanked(true)
            send.reset()
            onSent?.()
          },
          onError: () => { sending.current = false },
        })
      }}
    >
      {compact ? <h3 style={{ margin: 0, fontSize: '0.9rem' }}>{copy.heading(gameName)}</h3> : <h2 style={{ margin: 0 }}>{copy.heading(gameName)}</h2>}
      {children}
      {thanked && <p role="status" style={{ margin: 0 }}>Thanks, {me.data.name}! We read every one. Send another?</p>}
      {!compact && <p className="v2-muted" style={{ margin: 0 }}>
        From <strong>{me.data.name}</strong>. If we pick it up, you're credited in What's next.
      </p>}
      {kind === 'pitch' && (
        <input aria-label="Game name" value={title} readOnly={send.isPending} maxLength={TITLE_MAX} onChange={(e) => setTitle(e.target.value)}
          placeholder="Game name" />
      )}
      <textarea aria-label={kind === 'pitch' ? 'Idea' : 'Feedback'} value={body} readOnly={send.isPending} maxLength={BODY_MAX} rows={compact ? 4 : 5}
        style={{ width: '100%', boxSizing: 'border-box' }} onChange={(e) => setBody(e.target.value)}
        placeholder={copy.placeholder} />
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <button type="submit" disabled={send.isPending}>{copy.send}</button>
        {onClose && <button type="button" className="v2-small" onClick={onClose}>Cancel</button>}
        <span className="v2-muted" style={{ fontSize: '0.8em' }}>{body.length}/{BODY_MAX}</span>
      </div>
      {touched && err && <p role="alert" className="v2-error">{err}</p>}
      {send.error && <p role="alert" className="v2-error">{feedbackErrorMessage(send.error)}</p>}
    </form>
  )
}
