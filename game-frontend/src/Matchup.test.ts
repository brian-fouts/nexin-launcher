import { describe, expect, it } from 'vitest'
import { NAME_COLORS } from './Matchup'

// @ts-ignore: vitest runs in node
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8') as string
const cssVar = (name: string): string => css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))![1]

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('Matchup names are readable (WCAG AA >= 4.5:1)', () => {
  for (const bg of ['bg', 'surface']) {
    for (const side of ['black', 'red'] as const) {
      it(`${side} name on --${bg}`, () => {
        expect(contrast(NAME_COLORS[side], cssVar(bg))).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
  it('the old near-black name failed (regression guard for the check itself)', () => {
    expect(contrast('#2d2d2d', cssVar('bg'))).toBeLessThan(4.5)
  })
})
