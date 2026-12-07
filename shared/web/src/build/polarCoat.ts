// A polar bear coat for procedural-animals. The library's bear coats are a closed table inside
// src/species/bear/coat.js, so the build adds a 'polar' entry to that table (and to its face
// desaturation table) as the module is loaded. Nothing in node_modules is edited.
// Pick it with createAnimal('bear', { variant: 'grizzly', overrides: POLAR_BEAR }).

/** sRGB swatches in the library's format: cream-white guard hair, yellower on the flanks and legs, black skin parts. */
export const POLAR_COAT = {
  back: 0xe3dbc4, flank: 0xd9ceb0, tip: 0xe6e1d4, head: 0xdcd6c6, face: 0xd8d1be, muzzle: 0xcfc6b0,
  leg: 0xc6bc9f, belly: 0xc2b89c, ear: 0xcfc7b2, earRim: 0xa89f88, earInner: 0x8e8572, claw: 0x2a2622,
  ag: { back: 0, head: 0, leg: 0 },
}

/** Body overrides that turn the brown bear's build into a polar bear: no shoulder hump, small ears, a long narrow head, no sun bleach. */
export const POLAR_BEAR = {
  coat: 'polar', hump: 0.15, ear: 0.72, headW: 1.0, muzzle: 1.12, dish: 0.05, bleach: 0, coatWarmth: 0, coatLightness: 0,
}

const COATS_ANCHOR = 'const COATS = {'
const DESAT_ANCHOR = 'const FACE_DESAT = {'

const hex = (n: number) => '0x' + n.toString(16).padStart(6, '0')

/** The coat.js source with the polar coat added. Throws if the library changed and the anchors are gone, so the build fails loudly. */
export function addPolarCoat(code: string): string {
  if (!code.includes(COATS_ANCHOR) || !code.includes(DESAT_ANCHOR)) throw new Error('polarCoat: bear coat.js no longer has its COATS / FACE_DESAT tables')
  const { ag, ...swatches } = POLAR_COAT
  const entry = '\n  polar: { ' + Object.entries(swatches).map(([k, v]) => `${k}: ${hex(v)}`).join(', ') +
    `, ag: { back: ${ag.back}, head: ${ag.head}, leg: ${ag.leg} } },`
  return code.replace(COATS_ANCHOR, COATS_ANCHOR + entry).replace(DESAT_ANCHOR, DESAT_ANCHOR + ' polar: 0.3,')
}

/** True for the module to patch (any path separator, with or without a query, but not its ?raw text). */
export function isBearCoat(id: string): boolean {
  return /procedural-animals[\\/]src[\\/]species[\\/]bear[\\/]coat\.js(\?.*)?$/.test(id) && !/[?&]raw\b/.test(id)
}

/** The Vite plugin: add it to plugins and to worker.plugins (the animals build inside module workers). */
export function polarCoat() {
  return {
    name: 'nexin-polar-coat',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      return isBearCoat(id) ? { code: addPolarCoat(code), map: null } : null
    },
  }
}
