/** "<black> (black) vs <red> (red)": names are JSX text only (S8).
 *  Names sit on the dark page (--bg) or a card (--surface), so their colours keep >= 4.5:1 contrast on both (WCAG AA,
 *  Matchup.test.ts); a small disc in the piece's own colour keeps the side readable at a glance. */
export const NAME_COLORS = { black: '#d4d4d8', red: '#f87171' } as const
export const PIECE_COLORS = { black: '#2d2d2d', red: '#b91c1c' } as const

function Disc({ side }: { side: 'black' | 'red' }) {
  return (
    <span aria-hidden="true" style={{ display: 'inline-block', width: '0.75em', height: '0.75em', borderRadius: '50%',
      background: PIECE_COLORS[side], border: '1px solid #8888a0', marginRight: '0.3em', verticalAlign: '-0.05em' }} />
  )
}

export function Matchup({ black, red, watchers }: { black: string | null; red: string | null; watchers: number }) {
  return (
    <span style={{ fontSize: '0.9375rem' }}>
      <Disc side="black" /><strong style={{ color: NAME_COLORS.black }}>{black ?? '…'}</strong> (black) vs{' '}
      <Disc side="red" /><strong style={{ color: NAME_COLORS.red }}>{red ?? '…'}</strong> (red)
      {watchers > 0 && <span style={{ color: 'var(--text-muted)' }}> · {watchers} watching</span>}
    </span>
  )
}
