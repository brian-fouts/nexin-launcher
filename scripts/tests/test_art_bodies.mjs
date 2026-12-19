// Tests for scripts/art-check.mjs checkBody (B1, Of Fire and Fang F6 A2: the dragged bodies, characters/bodies/*.glb).
// Run: node scripts/tests/test_art_bodies.mjs
import { BODY, checkBody } from '../art-check.mjs'

let fails = 0
const check = (name, ok) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) fails++ }
const m = (o = {}) => ({ tris: 1500, primitives: 1, materials: 1, bytes: 80 * 1024, images: [{ i: 0, w: 256, h: 256 }], skins: 0, joints: 0, animations: 0, cameras: 0, lights: 0, ...o })
const box = (len = 1.2, grip = 0.94) => ({ min: [-0.2, -grip, -0.3], max: [len, 0.2, 0.3] })
const rules = (r) => r.fails.map((f) => f.rule)
check('a man dragged by the wrists passes', checkBody(m(), box()).fails.length === 0)
check('a stag by the hocks (2.4 m to the nose) passes', checkBody(m(), box(2.4)).fails.length === 0)
check('over the game-LOD triangles fails', rules(checkBody(m({ tris: BODY.tris + 1 }), box())).includes('triangles'))
check('two primitives fail', rules(checkBody(m({ primitives: 2 }), box())).includes('primitives'))
check('a skin fails', rules(checkBody(m({ skins: 1, joints: 52 }), box())).includes('body-skin'))
check('a clip fails', rules(checkBody(m({ animations: 1 }), box())).includes('body-animations'))
check('a 512 px texture fails', rules(checkBody(m({ images: [{ i: 0, w: 512, h: 512 }] }), box())).includes('image-size'))
check('origin at the feet (body along -X) fails', rules(checkBody(m(), { min: [-1.2, -0.94, -0.3], max: [0.1, 0.2, 0.3] })).includes('body-origin'))
check('centimetres (grip 94 under) fail', rules(checkBody(m(), box(120, 94))).includes('body-origin'))
check('no bounds (node transforms) fail', rules(checkBody(m(), null)).includes('body-bounds'))
if (fails) { console.log(`${fails} failing`); process.exit(1) }
console.log('all passed')
