import { useCallback, useEffect, useRef, useState } from 'react'
import { v2 } from '../v2/api'
import { parseQueue, preview, QUEUE_PAGE, queueStatusLabel, queueTarget, type QueueItem } from './queueLogic'

/**
 * "In the queue" on the Feedback page (feedback d63a2560): what players sent that isn't done yet, newest first, with
 * "Show more" paging. Fetched once per mount, never polled. Player text is rendered as React text only (no raw
 * HTML anywhere, src/noHtmlSinks.test.ts), so markup in it shows as typed and creates no elements.
 */
export default function FeedbackQueue() {
  const [items, setItems] = useState<QueueItem[]>([])
  const [total, setTotal] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [more, setMore] = useState(false)
  const live = useRef(true)

  const load = useCallback((offset: number) => {
    if (offset > 0) setMore(true)
    v2.feedbackQueue(offset, QUEUE_PAGE).then((raw) => {
      if (!live.current) return
      const page = parseQueue(raw)
      if (!page) { if (offset === 0) setState('error'); return }
      setItems((prev) => (offset === 0 ? page.items : [...prev, ...page.items]))
      setTotal(page.total)
      setState('ready')
    }).catch(() => { if (live.current && offset === 0) setState('error') })
      .finally(() => { if (live.current) setMore(false) })
  }, [])

  useEffect(() => {
    live.current = true
    load(0)
    return () => { live.current = false }
  }, [load])

  return (
    <section className="v2-card fbq" aria-label="Feedback in the queue">
      <h2 className="v2-updates-h">In the queue</h2>
      <p className="v2-muted fbq-intro">Feedback we haven't finished yet: waiting for review, or planned.</p>
      {state === 'loading' && <p className="v2-muted">Loading…</p>}
      {state === 'error' && <p className="v2-muted">Couldn't load the queue right now.</p>}
      {state === 'ready' && items.length === 0 && <p className="v2-muted">Nothing waiting: everything sent so far is done.</p>}
      {items.length > 0 && (
        <ul className="fbq-list">
          {items.map((it, i) => <QueueEntry key={i} item={it} />)}
        </ul>
      )}
      {state === 'ready' && items.length < total && (
        <button type="button" className="v2-small" disabled={more} onClick={() => load(items.length)}>
          {more ? 'Loading…' : `Show more (${total - items.length} more)`}
        </button>
      )}
    </section>
  )
}

function QueueEntry({ item }: { item: QueueItem }) {
  const [open, setOpen] = useState(false)
  const short = preview(item.body)
  return (
    <li className="fbq-item" data-testid="queue-item">
      <div className="fbq-head">
        <span className={`fbq-status fbq-${item.status}`}>{queueStatusLabel(item.status)}</span>
        <span className="fbq-target">{queueTarget(item)}</span>
        <time className="v2-muted" dateTime={item.created_at}>{item.created_at}</time>
      </div>
      {item.status === 'accepted' && item.headline && <div className="fbq-headline">{item.headline}</div>}
      <p className="fbq-body" data-testid="queue-body">{open || !short.cut ? item.body : short.text}</p>
      <div className="fbq-foot">
        <span className="v2-muted">from {item.name}</span>
        {short.cut && (
          <button type="button" className="v2-small fbq-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? 'Show less' : 'Show all'}
          </button>
        )}
      </div>
    </li>
  )
}
