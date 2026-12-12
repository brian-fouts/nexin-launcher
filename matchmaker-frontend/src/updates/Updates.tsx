import { formatDate, LAUNCHER, updatesFor } from './updatesData'

/** "What's next" (top) then "What's new" (newest first, dated). Short bullets for casual reading. */
export function UpdatesPanel({ name }: { name: string }) {
  const u = updatesFor(name)
  return (
    <div className="v2-updates">
      <section className="v2-card v2-updates-box" aria-label="What's next">
        <h2 className="v2-updates-h">What's next</h2>
        {u.next.length === 0 ? (
          <p className="v2-muted" style={{ margin: 0 }}>Nothing planned right now.</p>
        ) : (
          <ul className="v2-updates-list">{u.next.map((t) => <li key={t}>{t}</li>)}</ul>
        )}
      </section>
      <section className="v2-card v2-updates-box" aria-label="What's new">
        <h2 className="v2-updates-h">What's new</h2>
        {u.new.length === 0 && <p className="v2-muted" style={{ margin: 0 }}>No updates yet.</p>}
        {u.new.map((e) => (
          <div key={e.date} data-testid="update-entry">
            <time dateTime={e.date} className="v2-muted">{formatDate(e.date)}</time>
            <ul className="v2-updates-list">{e.items.map((t) => <li key={t}>{t}</li>)}</ul>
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
