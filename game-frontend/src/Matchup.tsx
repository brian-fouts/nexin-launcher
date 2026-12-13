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
