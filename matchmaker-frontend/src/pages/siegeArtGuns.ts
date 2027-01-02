// Nexin Siege: every gun and carried thing a soldier can have in his hands, as the art needs it (docs/art/nexin-siege.md
// "Classes"; names and seconds from docs/arcade/nexin-siege-balance.md section 4). Numbers only. The shapes are ours:
// one file and one atlas, /models/siege/arms.glb.
export type SoldierClass = 'rifleman' | 'heavy' | 'medic' | 'engineer'
export const CLASSES: readonly SoldierClass[] = ['rifleman', 'heavy', 'medic', 'engineer']
export const GUNS = ['rifle', 'battle', 'smg', 'shotgun', 'hmg', 'launcher', 'pistol'] as const
export type GunName = (typeof GUNS)[number]
/** what the hands hold in place of a gun: the medic's tool, the kit anybody can buy, and the engineer's build tool */
export type ToolName = 'injector' | 'medkit' | 'welder'
/** drawn in flight or on the ground */
export type FlyerName = 'grenade' | 'rocket'
export type ArmName = GunName | ToolName | FlyerName
export const ARM_NAMES: readonly ArmName[] = [...GUNS, 'injector', 'medkit', 'welder', 'grenade', 'rocket']
/** the gun each class starts with */
export const START_GUN: Record<SoldierClass, GunName> = { rifleman: 'rifle', heavy: 'hmg', medic: 'smg', engineer: 'smg' }
/** the armour each class starts with: 0 light vest, 1 combat, 2 plate */
export const START_ARMOUR: Record<SoldierClass, 0 | 1 | 2> = { rifleman: 0, heavy: 1, medic: 0, engineer: 0 }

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
  injector: { off: [0.06, -0.1, 0.24], kick: 0, flash: 0, reload: 2, mag: false },
  medkit: { off: [0.1, -0.22, 0.14], kick: 0, flash: 0, reload: 2, mag: false },
  welder: { off: [0.08, -0.26, 0.24], kick: 0, flash: 0, reload: 2, mag: false },
}
/** s: a throw from the swing to the gun back in both hands, and when the grenade leaves the hand */
export const THROW_S = 0.7, THROW_OUT = 0.13
/** s: one squeeze of the injector after another */
export const PUMP_S = 0.9
