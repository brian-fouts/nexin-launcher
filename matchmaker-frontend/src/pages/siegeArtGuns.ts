// Nexin Siege: every gun and carried thing a soldier can have in his hands, as the art needs it (docs/art/nexin-siege.md
// "Classes"; names and seconds from docs/arcade/nexin-siege-balance.md section 4). Numbers only. The shapes are ours:
// one file and one atlas, /models/siege/arms.glb.
export type SoldierClass = 'rifleman' | 'heavy' | 'medic' | 'engineer' | 'infiltrator'
export const CLASSES: readonly SoldierClass[] = ['rifleman', 'heavy', 'medic', 'engineer', 'infiltrator']
export const GUNS = ['rifle', 'battle', 'smg', 'shotgun', 'hmg', 'launcher', 'pistol', 'plasma', 'plasma-rifle', 'plasma-carbine', 'plasma-cannon'] as const
export type GunName = (typeof GUNS)[number]
/** what the hands hold in place of a gun: the medic's tool, the kit anybody can buy, the engineer's build tool,
 *  and the infiltrator's plasma rifle with its legs out while he looks through the scope */
export type ToolName = 'injector' | 'medkit' | 'welder' | 'plasma-scoped'
/** the guns that fire plasma: no magazine, a pale coil in front, and an energy core on the belt */
export const ENERGY_GUNS: readonly GunName[] = ['plasma', 'plasma-rifle', 'plasma-carbine', 'plasma-cannon']
export const isEnergy = (g: GunName): boolean => ENERGY_GUNS.includes(g)
/** what hangs on his hips while he carries one of those, whatever he has in his hands: the same for every class */
export type PackName = 'energy-core'
/** drawn in flight or on the ground */
export type GrenadeName = 'grenade-frag' | 'grenade-smoke'
export type FlyerName = GrenadeName | 'rocket'
/** round the left forearm of everybody and both of a heavy's: where the pulse comes from */
export type CuffName = 'cuff'
/** the knife everybody has, its sheath on his chest with it and without it; and what ties the energy cannon to the heavy:
 *  a cable to the core on his belt and a strap over his shoulder, both a metre long and drawn out to where they reach */
export type WornName = 'blade' | 'sheath' | 'sheath-empty' | 'cable' | 'strap'
export type ArmName = WornName | GunName | ToolName | FlyerName | PackName | CuffName
export const ARM_NAMES: readonly ArmName[] = [...GUNS, 'injector', 'medkit', 'welder', 'blade', 'sheath', 'sheath-empty', 'cable', 'strap', 'plasma-scoped', 'grenade-frag', 'grenade-smoke', 'rocket', 'energy-core', 'cuff']
/** the gun each class starts with */
export const START_GUN: Record<SoldierClass, GunName> = { rifleman: 'rifle', heavy: 'hmg', medic: 'smg', engineer: 'smg', infiltrator: 'smg' }
/** the armour each class starts with: 0 light vest, 1 combat, 2 plate (an infiltrator has none: 0 is how he looks without) */
export const START_ARMOUR: Record<SoldierClass, 0 | 1 | 2> = { rifleman: 0, heavy: 1, medic: 0, engineer: 0, infiltrator: 0 }

/** off: where the grip is held, metres to the left, up and ahead of the rifle's at the shoulder; kick: the gun's jump
 *  over the rifle's; flash: the muzzle's over the rifle's; reload: seconds; mag: the left hand leaves for the magazine */
export type GunArt = { off: readonly [number, number, number]; kick: number; flash: number; reload: number; mag: boolean }
export const GUN_ART: Record<GunName | ToolName, GunArt> = {
  rifle: { off: [0, 0, 0], kick: 1, flash: 1, reload: 2, mag: true },
  battle: { off: [0, 0, 0], kick: 1.7, flash: 1.3, reload: 2, mag: true },
  smg: { off: [0, 0, 0.02], kick: 0.6, flash: 0.75, reload: 1.8, mag: true },
  shotgun: { off: [0, 0, 0], kick: 2.4, flash: 1.7, reload: 2.5, mag: true },
  hmg: { off: [-0.1, -0.34, 0.02], kick: 0.9, flash: 1.45, reload: 4, mag: true },
  launcher: { off: [-0.12, 0.1, 0.16], kick: 2, flash: 1.6, reload: 2, mag: true },
  pistol: { off: [0.06, 0.04, 0.24], kick: 0.9, flash: 0.7, reload: 1.2, mag: true },
  plasma: { off: [0, 0, 0], kick: 1.9, flash: 1.5, reload: 4, mag: false },
  'plasma-rifle': { off: [0, 0, 0], kick: 0.9, flash: 0.75, reload: 2.5, mag: false }, // half the sniper's blot
  'plasma-carbine': { off: [0, 0, 0.02], kick: 0.5, flash: 0.53, reload: 2.5, mag: false },
  'plasma-scoped': { off: [0, 0, 0], kick: 1.9, flash: 1.5, reload: 4, mag: false },
  'plasma-cannon': { off: [-0.1, -0.36, 0.06], kick: 2.7, flash: 1.6, reload: 5, mag: false },
  injector: { off: [0.06, -0.1, 0.24], kick: 0, flash: 0, reload: 2, mag: false },
  medkit: { off: [0.1, -0.22, 0.14], kick: 0, flash: 0, reload: 2, mag: false },
  welder: { off: [0.08, -0.26, 0.24], kick: 0, flash: 0, reload: 2, mag: false },
}
/** An energy gun's own parts, metres in the gun's frame (left, up, ahead): where its coil begins, and the lever on its left
 *  side he pulls to charge it */
export const COILS: Partial<Record<ArmName, { from: number; to?: number; lever: readonly [number, number, number] }>> = {
  plasma: { from: 1.09, lever: [0.06, 0.045, 0.32] }, 'plasma-scoped': { from: 1.09, lever: [0.06, 0.045, 0.32] },
  'plasma-rifle': { from: 0.431, lever: [0.085, 0.05, 0.29] }, 'plasma-carbine': { from: 0.301, lever: [0.08, 0.05, 0.23] },
  'plasma-cannon': { from: 0.385, to: 0.95, lever: [0.11, 0.12, 0.2] },
}
/** s: the energy cannon charges while the button is held, its coils lighting from his end to the mouth; let go of before
 *  that it goes out again, mouth first; and after the shot they fade */
export const CHARGE_S = 0.6, UNCHARGE_S = 0.2, SPENT_S = 0.5
/** the guns held at the hip on a strap: they stay there while he strikes with the knife */
export const AT_HIP: readonly string[] = ['hmg', 'plasma-cannon']
/** s: the coil is dark from the start of a recharge and comes back over this long at its end */
export const COIL_S = 0.5
/** s: a throw from the swing to the gun back in both hands, and when the grenade leaves the hand */
export const THROW_S = 0.7, THROW_OUT = 0.13
/** s: a pulse from the press to the gun on aim again, and when his arm is out */
export const PULSE_S = 0.35, PULSE_OUT = 0.08
/** s: from one cough to the next of a man in the smoke */
export const COUGH_S = 1
/** s: one blow with the knife, and when it lands, straight ahead: the same for every class and every gun */
export const STAB_S = 0.85, STAB_HIT = 0.4
/** s: to the gun of his other slot: this one down, across to where that one hung, and up */
export const SWAP_S = 0.4
/** s: one squeeze of the injector after another */
export const PUMP_S = 0.9
