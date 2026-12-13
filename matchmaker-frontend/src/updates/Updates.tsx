import { useEffect, useState } from 'react'
import { v2 } from '../v2/api'
import { feedbackUpdates, formatDate, LAUNCHER, mergeFeedback, updatesFor, type FeedbackUpdate } from './updatesData'

/**
 * Accepted and shipped player suggestions, fetched once per mount (not polled). Until they arrive, or if the request
 * fails, the static lists show on their own.
 */
function usePlayerSuggestions(): FeedbackUpdate[] {
  const [items, setItems] = useState<FeedbackUpdate[]>([])
  useEffect(() => {
    let live = true
    v2.updates().then((raw) => { if (live) setItems(feedbackUpdates(raw)) }).catch(() => {})
    return () => { live = false }
  }, [])
  return items
}

/** "What's next" (top) then "What's new" (newest first, dated). Short bullets for casual reading. */
export function UpdatesPanel({ name }: { name: string }) {
  const u = mergeFeedback(updatesFor(name), name, usePlayerSuggestions())
  return (
    <div className="v2-updates">
      <section className="v2-card v2-updates-box" aria-label="What's next">
        <h2 className="v2-updates-h">What's next</h2>
        {u.next.length === 0 ? (
          <p className="v2-muted" style={{ margin: 0 }}>Nothing planned right now.</p>
        ) : (
          <ul className="v2-updates-list">{u.next.map((t, i) => <li key={i}>{t}</li>)}</ul>
        )}
      </section>
      <section className="v2-card v2-updates-box" aria-label="What's new">
        <h2 className="v2-updates-h">What's new</h2>
        {u.new.length === 0 && <p className="v2-muted" style={{ margin: 0 }}>No updates yet.</p>}
        {u.new.map((e) => (
          <div key={e.date} data-testid="update-entry">
            <time dateTime={e.date} className="v2-muted">{formatDate(e.date)}</time>
            <ul className="v2-updates-list">{e.items.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </div>
        ))}
      </section>
    </div>
  )
}

/** The launcher's own page (nav: "What's next"). */
export default function LauncherUpdatesPage() {
  return (
    <div className="v2-page">
      <h1 style={{ margin: 0 }}>Nexin updates</h1>
      <UpdatesPanel name={LAUNCHER} />
    </div>
  )
}
