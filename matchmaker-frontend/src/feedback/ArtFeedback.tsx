// "Feedback on this" beside every art item (docs/matchmaker-spec.md §12b): a collapsible block at the bottom of the
// art pages' side column (Crowd: under its controls), never over the view. It owns its open state and the form owns
// its text, so typing never re-renders the page that owns the 3D renderer (AP1). What is showing is read from the
// page only on item change and at Send (`artRef`), never per frame.
import { useEffect, useRef, useState } from 'react'
import FeedbackForm from './FeedbackForm'
import type { ArtRef } from './artRef'

export default function ArtFeedback({ item, name, artRef, openKey = 0, onSent }: {
  /** The item's id: a change re-tags the open form (text kept). */
  item: string
  /** The item's display name (rendered as text only). */
  name: string
  /** What is showing right now; called at Send and when the item changes. */
  artRef: () => ArtRef
  /** A page's own "report" button (the Menagerie's Report this frame): each new value opens the form. */
  openKey?: number
  /** After each sent feedback (the Menagerie drops its reported frame). */
  onSent?: () => void
}) {
  const [open, setOpen] = useState(false)
  useEffect(() => { if (openKey) setOpen(true) }, [openKey])
  const latest = useRef(artRef)
  latest.current = artRef
  const [shown, setShown] = useState<ArtRef | null>(null)
  // re-tag on item change (the form and its text stay)
  useEffect(() => { if (open) setShown(latest.current()) }, [open, item, openKey])

  return (
    <div className="mng-feedback" data-testid="art-feedback">
      {open ? (
        <FeedbackForm kind="art" gameName={name} compact namePromptOnPage={false}
          artRef={() => { const r = latest.current(); setShown(r); return r }}
          onClose={() => setOpen(false)} onSent={onSent}>
          {shown?.view && <p className="v2-muted mng-feedback-showing">Showing: {shown.view}</p>}
        </FeedbackForm>
      ) : (
        <button type="button" className="mng-btn mng-feedback-open" aria-expanded={false} onClick={() => setOpen(true)}>Feedback on this</button>
      )}
    </div>
  )
}
