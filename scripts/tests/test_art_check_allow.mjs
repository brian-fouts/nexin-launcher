// Tests for scripts/art-check.mjs allowsSha: an ALLOW entry may name one file version or a list of them.
// Run: node scripts/tests/test_art_check_allow.mjs
import { allowsSha, ALLOW } from '../art-check.mjs'

let fails = 0
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) fails++ }
check('single sha: match', allowsSha({ sha: 'aaaaaaaaaaaa', rules: [] }, 'aaaaaaaaaaaa'))
check('single sha: other file gets no allowance', !allowsSha({ sha: 'aaaaaaaaaaaa', rules: [] }, 'bbbbbbbbbbbb'))
check('list: each listed version matches', ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'].every((s) => allowsSha({ sha: ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'], rules: [] }, s)))
check('list: an unlisted version gets no allowance', !allowsSha({ sha: ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'], rules: [] }, 'cccccccccccc'))
check('no entry: no allowance', !allowsSha(undefined, 'aaaaaaaaaaaa'))
check('every ALLOW sha is a 12-hex prefix', Object.values(ALLOW).every((e) => [].concat(e.sha).every((s) => /^[0-9a-f]{12}$/.test(s))))
if (fails) { console.log(`${fails} failing`); process.exit(1) }
console.log('all passed')
