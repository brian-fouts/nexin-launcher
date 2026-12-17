// @vitest-environment jsdom
// Terrain page layout: the "drag to orbit" hint never sits beside the bottom-left light bar or sliders (it ran into
// the six-button Fang light bar at the live panel size, art review 2026-12-17): it is that panel's last line.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./terrainScene', () => ({ TerrainScene: class { setTime() {} show() {} setRipples() {} dispose() {} } }))
import Terrain from './Terrain'

function open(search: string) {
  window.history.replaceState(null, '', '/terrain' + search)
  render(<Terrain />)
}
const hints = () => screen.getAllByText('drag to orbit · scroll to zoom')

describe('Terrain hint layout', () => {
  afterEach(cleanup)
  it('a Fang piece: one hint, inside the Light bar (wraps with it, never overlaps)', () => {
    open('?pick=fang-ground')
    expect(hints()).toHaveLength(1)
    expect(screen.getByRole('group', { name: 'Light' }).contains(hints()[0])).toBe(true)
    expect(screen.getAllByRole('button', { name: /^(Dawn|Morning|Noon|Afternoon|Dusk|Night)$/ })).toHaveLength(6)
  })
  it('a piece without a bottom panel keeps the corner hint', () => {
    open('?pick=sea')
    expect(hints()).toHaveLength(1)
    expect(hints()[0].closest('.mng-sliders')).toBeNull()
  })
})
