// Of Fire and Fang's soldier (F2b, docs/art/of-fire-and-fang.md "### F2b"): one fang-soldier.glb carries bow, sword, axe
// and pike, each on its own prop bone (prop_<w>) that no clip keys, plus the kit that rides the body (the bow's quiver,
// the sword's empty scabbard). Clips per weapon are named <clip>_<w> (sword and axe may share <clip>_melee); hit and die
// are shared, with <clip>_<w> where one weapon needs its own. The game's own copy is arcade-frontend fangLogic.ts
// (PROP_BONES, PROP_KIT, weaponClipChain); this one serves the Menagerie and the Stronghold's yard figures.
export type SoldierWeapon = 'bow' | 'sword' | 'axe' | 'pike'
export const SOLDIER_WEAPONS: readonly SoldierWeapon[] = ['bow', 'sword', 'axe', 'pike']
const KIT: Partial<Record<SoldierWeapon, string>> = { bow: 'prop_quiver', sword: 'prop_scabbard' }
const MELEE: readonly SoldierWeapon[] = ['sword', 'axe']

/** The bones one weapon shows: its prop bone and its kit. */
export const weaponBones = (w: SoldierWeapon): string[] => [`prop_${w}`, ...(KIT[w] ? [KIT[w]!] : [])]
/** The bones to scale to 0 so only `w` shows. */
export const hiddenBones = (w: SoldierWeapon): string[] => SOLDIER_WEAPONS.filter((x) => x !== w).flatMap(weaponBones)

const SUFFIX = /^(.*)_(bow|sword|axe|pike|melee)$/
// a weapon's second move: <clip>_<w>_<move> (attack_pike_swing, F10) plays as <clip>_<move> (attack_swing)
const MOVE = /^([a-z]+)_(bow|sword|axe|pike|melee)_([a-z]+)$/
/** How well a file clip fits weapon `w` under its plain name: 2 its own, 1 shared melee, 0 a plain clip, -1 another's. */
function fit(name: string, w: SoldierWeapon): { base: string; rank: number } {
  const v = MOVE.exec(name)
  if (v) return { base: `${v[1]}_${v[3]}`, rank: v[2] === w ? 2 : v[2] === 'melee' && MELEE.includes(w) ? 1 : -1 }
  const m = SUFFIX.exec(name)
  if (!m) return { base: name, rank: 0 }
  if (m[2] === w) return { base: m[1], rank: 2 }
  if (m[2] === 'melee' && MELEE.includes(w)) return { base: m[1], rank: 1 }
  return { base: m[1], rank: -1 }
}

/** The clips as one weapon plays them, under plain names (walk_axe -> walk, guard_sword -> guard, die_pike -> die):
 *  per name its own clip, else the shared melee one, else the plain clip; other weapons' clips are dropped. */
export function weaponClips<T extends { name: string }>(clips: readonly T[], w: SoldierWeapon, rename: (c: T, name: string) => T): T[] {
  const best = new Map<string, { c: T; rank: number }>()
  for (const c of clips) {
    const { base, rank } = fit(c.name, w)
    if (rank < 0) continue
    const had = best.get(base)
    if (!had || rank > had.rank) best.set(base, { c, rank })
  }
  return [...best].map(([base, { c }]) => (c.name === base ? c : rename(c, base)))
}

/** A figure shows only `w`: the other weapons' bones (and kit) at scale 0. Clips never key them, so it holds. */
/** True for the F2b file (all four weapon bones); the soldier served before F2b has a prop_bow but no sword, axe or pike. */
export function isWeaponFile(root: { traverse(f: (o: { name: string }) => void): void }): boolean {
  const need = new Set(SOLDIER_WEAPONS.map((x) => `prop_${x}`))
  root.traverse((o) => { need.delete(o.name) })
  return need.size === 0
}

/** A figure shows only `w`: the other weapons' bones (and kit) at scale 0. Clips never key them, so it holds.
 *  A file from before F2b is left as it is (its own props, its plain clips). */
export function showWeapon(root: { traverse(f: (o: { name: string; scale: { setScalar(n: number): unknown } }) => void): void }, w: SoldierWeapon) {
  if (!isWeaponFile(root)) return
  const hide = new Set(hiddenBones(w)), show = new Set(weaponBones(w))
  root.traverse((o) => { if (hide.has(o.name)) o.scale.setScalar(0); else if (show.has(o.name)) o.scale.setScalar(1) })
}
