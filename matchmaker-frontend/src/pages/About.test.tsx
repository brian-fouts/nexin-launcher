// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import About from './About'

describe('About Nexin page (owner feedback 59069728, 962f928a)', () => {
  afterEach(cleanup)

  it('says TpsReports runs Nexin and what kinds of games it has', () => {
    render(<About />)
    expect(screen.getByRole('heading', { name: 'About Nexin' })).toBeTruthy()
    const text = document.body.textContent ?? ''
    expect(text).toContain('TpsReports')
    expect(text).toMatch(/nostalgia/)
    expect(text).toMatch(/classics/)
    expect(text).toMatch(/originals/)
  })

  it('links to the owner-given Discord and Facebook, opening in a new tab', () => {
    render(<About />)
    const discord = screen.getByRole('link', { name: 'Join us on Discord' })
    const facebook = screen.getByRole('link', { name: 'Follow Nexin on Facebook' })
    expect(discord.getAttribute('href')).toBe('https://discord.gg/WE38FBn2kv')
    expect(facebook.getAttribute('href')).toBe('https://www.facebook.com/NexInQ/')
    for (const a of [discord, facebook]) {
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toContain('noreferrer')
    }
  })
})
