#!/usr/bin/env node
// The Menagerie's role labels come from matchmaker-frontend/src/pages/gameRoles.json, a copy of the games' unit tables
// (each frontend's Docker build and vitest see only its own folder, so this host-side check ties them together):
// every entry's `match` must be in its game file, and every roster line (`key: { model: ..., name: "..."`) of a
// roster file must be an entry. Usage: node scripts/tests/test_game_roles.mjs
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const data = JSON.parse(readFileSync(join(ROOT, 'matchmaker-frontend/src/pages/gameRoles.json'), 'utf8'))
const read = (f) => readFileSync(join(ROOT, f), 'utf8')
let fails = 0
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails++ }

for (const r of data.roles) check(read(r.file).includes(r.match), `${r.file} has ${r.match}`)
for (const f of data.rosterFiles) {
  const listed = new Set(data.roles.filter((r) => r.file === f).map((r) => r.match))
  for (const m of read(f).matchAll(/^\s*("?[\w-]+"?): \{ model: ([^,]+), name: "([^"]+)"/gm)) {
    const line = `${m[1]}: { model: ${m[2]}, name: "${m[3]}"`
    check(listed.has(line), `gameRoles.json lists ${f}: ${line}`)
  }
}
console.log(fails ? `${fails} failed` : 'all ok')
process.exit(fails ? 1 : 0)
