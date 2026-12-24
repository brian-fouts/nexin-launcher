#!/usr/bin/env node
// Clear a sound's review flag once the owner accepts it in session (owner 2026-12-20; unflag-on-OK). An Approve press on
// the Sounds page is only an untrusted note: run this only for approvals the owner picked (docs/feedback-workflow.md).
// Removes the "review" list from that one entry in matchmaker-frontend/src/pages/sounds.json, keeping the file's
// one-entry-per-line layout. An id that has no flag changes nothing (exit 0, "nothing to do"); an unknown id fails.
// Usage: node scripts/unflag-sound.mjs <sound id> [<sound id> ...]   then `scripts/feedback.sh approval-done <id>`.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SOUNDS_JSON = join(dirname(fileURLToPath(import.meta.url)), '..', 'matchmaker-frontend/src/pages/sounds.json')
const REVIEW = /, "review": \[(?:"(?:[^"\\]|\\.)*"(?:, )?)*\]/

/** The catalogue text with `id`'s review removed; `changed` false when it had none. Throws on an unknown id. */
export function unflag(text, id) {
  const data = JSON.parse(text)
  const entry = data.sounds.find((s) => s.id === id)
  if (!entry) throw new Error(`no sound with id ${id}`)
  if (!entry.review) return { text, changed: false }
  const lines = text.split('\n')
  const i = lines.findIndex((l) => l.includes(`"id": ${JSON.stringify(id)},`))
  if (i < 0 || !REVIEW.test(lines[i])) throw new Error(`could not find ${id}'s review on its line`)
  lines[i] = lines[i].replace(REVIEW, '')
  const out = lines.join('\n')
  const after = JSON.parse(out).sounds.find((s) => s.id === id)
  if (after.review || JSON.stringify({ ...entry, review: undefined }) !== JSON.stringify(after)) {
    throw new Error(`unflagging ${id} changed more than its review`)
  }
  return { text: out, changed: true }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const ids = process.argv.slice(2)
  if (!ids.length) { console.error('usage: node scripts/unflag-sound.mjs <sound id> ...'); process.exit(2) }
  let text = readFileSync(SOUNDS_JSON, 'utf8')
  for (const id of ids) {
    const r = unflag(text, id)
    text = r.text
    console.log(r.changed ? `${id}: review flag cleared` : `${id}: no review flag, nothing to do`)
  }
  writeFileSync(SOUNDS_JSON, text)
}
