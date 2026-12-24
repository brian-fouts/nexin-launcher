import { describe, expect, it } from 'vitest'

// Feedback 87db9873 / d63a2560: player text (feedback, pitches, names, art notes) is only ever rendered as React text,
// which escapes it. No source file may hand a string to the browser as HTML or code.
const sources = import.meta.glob(['./**/*.ts', './**/*.tsx', '!./**/*.test.ts', '!./**/*.test.tsx'],
  { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const SINKS = [/dangerouslySetInnerHTML/, /\.innerHTML\s*=/, /\.outerHTML\s*=/, /insertAdjacentHTML/, /document\.write/,
  /\beval\(/, /new Function\(/, /createContextualFragment/, /DOMParser/]

describe('no HTML sinks in the launcher', () => {
  it('scans the source', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50)
  })
  it('never renders strings as HTML or code', () => {
    const hits = Object.entries(sources).flatMap(([file, src]) =>
      SINKS.filter((re) => re.test(src)).map((re) => `${file}: ${re}`))
    expect(hits).toEqual([])
  })
})
