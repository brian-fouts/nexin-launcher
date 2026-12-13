import { useEffect, useState } from 'react'
import { shareLink, type ShareResult } from './share'

/** "Invite" while waiting for an opponent: share sheet, clipboard ("Link copied" for 2 s) or a read-only link box. */
export function InviteButton({ url, title }: { url: string; title: string }) {
  const [result, setResult] = useState<ShareResult | null>(null)
  useEffect(() => {
    if (result !== 'copied') return
    const t = setTimeout(() => setResult(null), 2000)
    return () => clearTimeout(t)
  }, [result])
  return (
    <span style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
      <button type="button" onClick={() => void shareLink(url, title).then(setResult)} style={{ fontWeight: 600 }}>
        Invite friends
      </button>
      {result === 'copied' && <span role="status" style={{ color: 'var(--text-muted)' }}>Link copied</span>}
      {result === 'manual' && (
        <input readOnly aria-label="Invite link" value={url} size={Math.min(url.length, 40)} autoFocus
          onFocus={(e) => e.currentTarget.select()} />
      )}
    </span>
  )
}

/** "<black> (black) vs <red> (red)": names are JSX text only (S8). */
export function Matchup({ black, red, watchers }: { black: string | null; red: string | null; watchers: number }) {
  return (
    <span style={{ fontSize: '0.9375rem' }}>
      <strong style={{ color: '#2d2d2d' }}>{black ?? '…'}</strong> (black) vs{' '}
      <strong style={{ color: '#b91c1c' }}>{red ?? '…'}</strong> (red)
      {watchers > 0 && <span style={{ color: 'var(--text-muted)' }}> · {watchers} watching</span>}
    </span>
  )
}
