#!/usr/bin/env node
// scripts/unflag-sound.mjs: an Approve on the Sounds page clears exactly that sound's review flag in sounds.json.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SOUNDS_JSON, unflag } from '../unflag-sound.mjs'

const fixture = `{
  "games": ["A"],
  "sounds": [
    {"id": "arcade.a", "file": "a", "host": "arcade", "games": ["A"], "name": "a", "usedFor": "x", "source": "s, CC0", "hash": "00000000", "review": ["one, \\"quoted\\"", "two"]},
    {"id": "arcade.b", "file": "b", "host": "arcade", "games": ["A"], "name": "b", "usedFor": "x", "source": "s, CC0", "hash": "11111111", "review": ["keep"]},
    {"id": "arcade.c", "file": "c", "host": "arcade", "games": ["A"], "name": "c", "usedFor": "x", "source": "s, CC0", "hash": "22222222", "replace": "why"}
  ]
}
`
// the approved sound loses its flag, nothing else changes
const r = unflag(fixture, 'arcade.a')
assert.equal(r.changed, true)
const d = JSON.parse(r.text)
assert.equal(d.sounds[0].review, undefined)
assert.deepEqual(d.sounds[1].review, ['keep'])
assert.equal(d.sounds[2].replace, 'why')
assert.equal(r.text.split('\n').length, fixture.split('\n').length)
assert.equal(r.text.replace(', "review": ["one, \\"quoted\\"", "two"]', ''), r.text)
// an unflagged sound: nothing to do
assert.deepEqual(unflag(fixture, 'arcade.c'), { text: fixture, changed: false })
assert.deepEqual(unflag(r.text, 'arcade.a'), { text: r.text, changed: false })
// unknown id fails
assert.throws(() => unflag(fixture, 'arcade.zzz'), /no sound/)
// the real catalogue: every flagged sound can be cleared on its own
const real = readFileSync(SOUNDS_JSON, 'utf8')
const flagged = JSON.parse(real).sounds.filter((s) => s.review)
for (const s of flagged) assert.equal(unflag(real, s.id).changed, true, s.id)
console.log(`ok: unflag-sound (${flagged.length} flagged sounds in the catalogue)`)
