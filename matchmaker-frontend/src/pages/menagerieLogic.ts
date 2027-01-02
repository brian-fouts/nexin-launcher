// The Menagerie: which creatures it shows and which buttons each one gets. Pure data, no three.js (tested).
import type { BeastKind } from './fangBeasts'
import type { SoldierWeapon } from './soldierWeapon'
import { POWER_LABELS, SKIMMER_LABELS } from './menagerieSkimmerLogic'
import { BUILT_LABELS as SIEGE_BUILT, CAR_LABELS as SIEGE_CAR, SOLDIER_LABELS as SIEGE_LABELS } from './siegeArtScript'
import { MOUNDJAW_LABELS, TENDER_LABELS, SCUTTLER_LABELS, SLINGER_LABELS } from './siegeNestScript'
import { PLATEBACK_LABELS } from './siegePlatebackScript'
import { DELVER_LABELS } from './siegeDelverScript'
import { DIG_LABELS } from './siegeDiggingsScript'
import { POLAR_BEAR } from '../build/polarCoat'
import { RECOIL } from './dragonPose'
import { GAME_TILT } from './menagerieFrames'
import clips from './menagerieClips.json'
import gameRoles from './gameRoles.json'
import { artItem, artView, type ArtRef } from '../feedback/artRef'
import { framePairs, type PausedFrame } from './menageriePause'

/** A body for a creature's feed / drag / cover buttons (Of Fire and Fang 6.1, 6.3): `model` in its die end pose, `height`
 *  as its own Menagerie entry; per button how it lies (menagerieVictim.ts). `drag`: the victims the page offers (the
 *  first is the default); a drag / hold shows the victim's dragged pose at the hands, a cover / drop swaps it for the
 *  lying body at RELEASE_S (F6 A2/A3). */
/** `fitAtLoad`: fit the body's skeleton to its dragged pose at load, not from menagerieDragFit.json (tests and the
 *  bake only: it takes seconds on a real body). */
export type VictimSpec = { model: string; height: number; buttons: Record<string, 'feed' | 'drag' | 'cover' | 'drop'>; drag?: DragVictim[]; fitAtLoad?: boolean }

/** Of Fire and Fang F6 A2: a victim dragged by the wrists (humans) or the hocks (deer). `body` is one static mesh,
 *  characters/bodies/<body>.glb: origin at the grip (between the hands), +X toward the feet, the ground at -grip m.
 *  `lying` is the character the cover / drop leaves on the ground (its die end pose, scaled to `height`). */
export type DragVictim = { id: string; name: string; body: string; lying: string; height: number }
export const FANG_DRAG_VICTIMS: DragVictim[] = [
  // F11: re-baked on the F9 body (the villager man's full set)
  { id: 'worker', name: 'Villager man', body: 'fang-drag-worker', lying: 'fang-worker', height: 1.72 },
  { id: 'girl', name: 'Villager girl', body: 'fang-drag-girl', lying: 'fang-worker-girl', height: 1.64 },
  { id: 'soldier', name: 'Soldier', body: 'fang-drag-soldier', lying: 'fang-soldier', height: 1.86 },
  { id: 'hero', name: 'Hero', body: 'fang-drag-hero', lying: 'fang-hero', height: 1.8 },
  { id: 'hind', name: 'Hind', body: 'fang-drag-hind', lying: 'red-deer-hind', height: 1.33 },
  { id: 'stag', name: 'Stag', body: 'fang-drag-stag', lying: 'red-deer', height: 2.12 },
]
/** A dragged body's file (one detail: it is already game-light). */
export const bodyUrl = (body: string) => `/art/characters/bodies/${body}.glb`
/** Seconds into the cover / drop clip when the hands let go and the dragged body becomes the lying one (A4). */
export const RELEASE_S = { cover: 0.35, drop: 0.35 }

import { fromAddress } from './shareLink'

/**
 * The clip names every Menagerie creature needs, one of each kind (owner: move, attack, being hit, dying). The same
 * file is the asset gate's list (scripts/art-check.mjs reads menagerieClips.json): a model missing a kind is refused.
 */
export const CLIP_KINDS: { move: string[]; attack: string[]; hit: string[]; die: string[] } = { move: clips.move, attack: clips.attack, hit: clips.hit, die: clips.die }
export const MIN_CLIP_SECONDS: number = clips.minSeconds

/** The frost giant's tint: about -10% red, -7% green, blue kept (plan 2026-12-08 step 12, D5). */
export const FROST_GIANT_TINT = '#E4EEFF'

/**
 * TEMPORARY look checkpoints: a new body shown with idle + walk only so the owner judges its look before the full clip
 * set is built. They are excused attack, hit and die (never move) by the Menagerie clip rule (menagerieClipRule.test.ts)
 * and the asset gate (scripts/art-check.mjs LOOK_CHECKPOINTS). Each names the step that deletes it.
 */
export const LOOK_CHECKPOINTS: Record<string, string> = {
  'fang-vampire-s3': 'Of Fire and Fang W3a vampire wings look check (static, idle, walk, run); TEMPORARY: W3b adds every S1 clip and the wing attacks and deletes this entry',
}


export type Creature = {
  id: string
  /** Species id in procedural-animals. */
  species: string
  name: string
  /** Where it appears in our games, if anywhere: set from gameRoles.json (roleFor), never by hand. */
  role?: string
  /** Waiting for the owner's review: what to look at. Flagged creatures go to the top and the page opens on one. */
  review?: string[]
  variant?: string
  /** procedural-animals parameter overrides (e.g. the polar bear's coat and build). */
  overrides?: Record<string, unknown>
  /** Of Fire and Fang's bear, boar or wolf (fangBeasts.ts): built at the game LOD with the game's coat, plus the
   *  Enchanted and Carcass looks (the page shows a Look row). */
  beast?: BeastKind
  seed: number
  /** A Mixamo character: /art/characters/<model>.glb (private art, docs/art/README.md). */
  model?: string
  /** Of Fire and Fang's soldier (F2b): the weapon this entry shows (soldierWeapon.ts). */
  weapon?: SoldierWeapon
  /** What the character holds: a staff (in `hand`, the hand that casts) or arrows it draws and looses. */
  /** Button names for this character's own moves (e.g. the vampire's 'attack' is a bite). */
  labels?: Record<string, string>
  /** Standing height in metres (people are 1.8). */
  height?: number
  /** Multiplies the character's (cloned) materials' base colour at load: the frost giant's cool blue-white
   *  (owner 2026-12-08: "a blue-ish white tone ... just a slight adjustment"; docs/art/menagerie.md, step 12). */
  tint?: string
  /** A dragon's breath (its 'breath' button). */
  breath?: 'fire' | 'frost'
  /** Always in the air (dragons: owner). */
  flies?: boolean
  /** Buttons that replay a clip differently (menagerieCharacter Move): faster, from a later start, in a row. */
  moves?: Record<string, { clip: string; times?: number; start?: number; warp?: [number, number][]; length?: number; blendIn?: number; layer?: boolean }>
  /** A victim body for some buttons (Of Fire and Fang 6.1/6.3): menagerieVictim.ts */
  victim?: VictimSpec
  /** Of Fire and Fang's villagers: a "Title" choice, off until picked (fangTitles.ts). */
  titles?: boolean
  /** A code-animated vehicle instead of a model or a beast (Castle Squabble's Catapult Wagon: menagerieWagon.ts). */
  vehicle?: 'wagon' | 'skimmer' | 'siege'
  /** Nexin Siege's art from the game's own camera (siegeArtStage.ts): the rifleman, or the first base room. */
  siege?: 'soldier' | 'heavy' | 'medic' | 'engineer' | 'infiltrator' | 'built' | 'car' | 'room'
  /** a creature of Nexin Siege's second map (siegeNestStage.ts) */
  siegeNest?: 'scuttler' | 'slinger' | 'moundjaw' | 'plateback' | 'tender' | 'delver' | 'diggings'
  /** Skimmer Skirmish's 2D art (menagerieSkimmer.ts): the eye ship, the geometric template ship, the platform, or the power-ups. */
  skimmer?: 'eye' | 'geo' | 'platform' | 'power'
  /** It carries its owner's colour in the game: the page offers the player colours. */
  colors?: boolean
  /** `longgun` (plan 18): `gun` is a GUNS id in longGuns.ts (swappable, no new character art), `drop` the seconds into
   *  `die` when the gun leaves the hands and falls to the floor. */
  prop?: { kind: 'staff' | 'skullstaff' | 'arrows' | 'greatsword' | 'axe' | 'dagger' | 'pistol' | 'drain' | 'longgun'; hand?: string; spells?: Record<string, 'bolt' | 'ring' | 'drain'>; shots?: Record<string, number[]>; gun?: string; drop?: number }
}

/** The archer's shot ('Shooting Arrow', 5 s, from the reach for the quiver at 0.9 s): [until clip time, playback rate].
 *  Quick to the string, then the full draw (2.8-3.95 s, menagerieProps ARROW_TIMING) held ~0.8 s real time so the
 *  arrow can be seen (owner 2026-12-19; it used to pass at 9x), then the follow-through (~0.68 s: the bow arm holds up,
 *  then lowers, menagerieArcherPose ARCHER_FOLLOW): ~1.95 s a shot (was ~0.97 s; tech A5: at most 1 s longer). */
export const ARCHER_WARP: [number, number][] = [[2.5, 4.4], [2.8, 3], [3.95, 1.43], [5.1, 1.55]]

/** The procedural beasts Tower Defense used before its monsters became the art package's characters (horde.ts: orc,
 *  centaur, minotaur, goblin); no game uses them now (Ice Shenanigans only falls back to look-alikes if a model can't load). */
export const MONSTERS: Creature[] = [
  { id: 'grunt', species: 'spider', name: 'Giant spider', variant: 'wolf', seed: 2 },
  { id: 'runner', species: 'wolf', name: 'Black wolf', variant: 'black', seed: 3 },
  { id: 'swarm', species: 'rat', name: 'Brown rat', variant: 'wild', seed: 1 },
  { id: 'brute', species: 'bear', name: 'Grizzly bear', variant: 'grizzly', seed: 4 },
]

/** The other beasts that fit our fantasy world (owner: rats, spiders, wolves, bears, snakes; each one can attack). */
export const CREATURES: Creature[] = [
  ['spider', 'Tarantula', 'tarantula'], ['snake', 'Rattlesnake', 'rattlesnake'], ['snake', 'Corn snake', 'corn'],
  ['wolf', 'Grey wolf', 'grey'], ['wolf', 'Arctic wolf', 'pale'], ['bear', 'Black bear', 'black'], ['rat', 'Hooded rat', 'hooded'],
].map(([species, name, variant]) => ({ id: `${species}-${variant}`, species: species!, name: name!, variant, seed: 1 } as Creature)).concat([
  // the polar bear: the grizzly's body with the polar coat the build adds (src/build/polarCoat.ts)
  { id: 'bear-polar', species: 'bear', name: 'Polar bear', variant: 'grizzly', seed: 2, overrides: POLAR_BEAR },
])

/** People and monsters from Mixamo, added one at a time (owner: ship incrementally). */
/** Of Fire and Fang villagers' work clips (brief 5.7 names) */
const FANG_WORK: Record<string, string> = { run: 'Jog', carry_wood: 'Carry wood', carry_stone: 'Carry stone', carry_water: 'Carry water', carry_berries: 'Carry berries', carry_meat: 'Carry meat',
  chop: 'Chop wood', mine: 'Mine stone', fill: 'Fill bucket', pick: 'Pick berries', build: 'Build', 'repair-in': 'Repair: steps up', repair: 'Repair', 'repair-end': 'Repair: steps back', 'smith-in': 'Forge: steps up', smith: 'Work the forge', 'smith-end': 'Forge: steps back', butcher: 'Butcher', attack: 'Axe swing' }

/** F2b soldier: what the owner checks per weapon (feedback f589127a, 10c7f47a). */
const SOLDIER_REVIEW: Partial<Record<SoldierWeapon, string[]>> = {
  // bow: owner OK 2026-12-19
  // sword: owner OK 2026-12-19
  // feedback 2026-12-19 13bef1b6 "Fang soldier gets a real battle axe" (brief 12.4): double-bladed, held in both fists
  axe: ['double-bladed battle axe', 'holds it the right way', 'winds up over his shoulder, then chops', 'two chops in a row flow together', 'axe head looks like steel, also in shade'],
  // pike: owner OK 2026-12-19 ("pike thrust is really good now")
}
const SOLDIER_LABELS: Record<SoldierWeapon, Record<string, string>> = {
  bow: { attack: 'Bow shot' }, sword: { attack: 'Sword slash', guard: 'Guard' }, axe: { attack: 'Axe chop' }, pike: { attack: 'Pike thrust' },
}

export const CHARACTERS: Creature[] = [
  { id: 'ganfaul', species: 'human', name: 'Ganfaul the wizard', model: 'ganfaul', seed: 1, prop: { kind: 'staff', hand: 'RightHand', spells: { cast: 'bolt' } } },
  { id: 'archer', species: 'human', name: 'Erika the archer', model: 'archer', seed: 1, prop: { kind: 'arrows' }, /* owner OK 2026-12-19 (e939819f) */ moves: { shoot: { clip: 'shoot', start: 0.9, warp: ARCHER_WARP }, volley: { clip: 'shoot', times: 4, start: 0.9, warp: ARCHER_WARP } }, labels: { volley: 'Volley' } },
  { id: 'swordsman', species: 'human', name: 'Paladin swordsman', model: 'swordsman', seed: 1 },
  { id: 'mutant', species: 'human', name: 'The Mutant', model: 'mutant', seed: 1, labels: { attack: 'Claw swipe' } },
  { id: 'pirate', species: 'human', name: 'Gunslinger', model: 'pirate', seed: 1, moves: { rapid: { clip: 'shoot', times: 2 } }, prop: { kind: 'pistol', shots: { shoot: [0.3], rapid: [0.1, 0.32, 0.54, 0.76, 0.98] } }, labels: { shoot: 'Fire pistol', rapid: 'Rapid fire' } },
  // the Gunner (plan 18, owner 2026-12-10: hood, leather armour, a blunderbuss; future long-gun mode; 2026-12-11: "the
  // hood looks out of place and it has no face"): Mixamo's Arissa, whose hood is part of her cloak and open at the front,
  // regraded warm brown leather, face paint cleaned off; Mixamo rifle clips. The gun is a separate, swappable prop (longGuns.ts GUNS), dropped on death.
  // Flintlock jump (plan "jump, not roll" step 4): jump_up / jump_air / jump_land replace the dodge roll; the game
  // moves the body on the arc, so the clips stay in place; "In the air" loops 3 times to show the seam.
  // Flintlock directional legs (brief AD5): run_back / run_left / run_right / walk_back / walk_left / walk_right are gaits
  // that move her backwards or sideways along the path while she faces ahead (menagerieGait.ts DIRECTIONAL_GAITS).
  // `walk` is the same rifle pack's Walk Forward (AD5 ruling 2), so the four walks are one stride family.
  { id: 'gunner', species: 'human', name: 'Gunner', model: 'gunner', seed: 1, prop: { kind: 'longgun', gun: 'blunderbuss', shots: { attack: [0.22], kneel: [0.75] }, drop: 1.9 }, moves: { jump_air: { clip: 'jump_air', times: 3 } },
    labels: { attack: 'Fire blunderbuss', aim: 'Aim', kneel: 'Kneel and fire', jump_up: 'Jump up', jump_air: 'In the air', jump_land: 'Land',
      run_back: 'Run back', run_left: 'Strafe left', run_right: 'Strafe right', walk_back: 'Walk back', walk_left: 'Walk left', walk_right: 'Walk right' } },
  { id: 'knight', species: 'human', name: 'Armored knight', model: 'knight', seed: 1, prop: { kind: 'greatsword' }, labels: { attack: 'Slash', slash: 'Power slash' } },
  { id: 'zombie', species: 'human', name: 'Zombie', model: 'zombie', seed: 1 },
  { id: 'skeleton', species: 'human', name: 'Skeleton zombie', model: 'skeleton', seed: 1 },
  { id: 'warrok', species: 'human', name: 'Warrok the orc', model: 'warrok', seed: 1, prop: { kind: 'axe' }, labels: { attack: 'Axe chop' } },
  { id: 'vampire', species: 'human', name: 'Bloodreaver', model: 'vampire', seed: 1, prop: { kind: 'drain', spells: { cast: 'drain' } }, labels: { attack: 'Bite', cast: 'Life drain' } },
  { id: 'fire-dragon', species: 'dragon', name: 'Fire dragon', model: 'fire-dragon', seed: 1, height: 3.2, breath: 'fire', flies: true, moves: { breath: { clip: 'fly', length: 2.6 }, hit: { clip: 'fly', length: RECOIL.length } }, labels: { breath: 'Fire breath' } },
  { id: 'ice-dragon', species: 'dragon', name: 'Ice dragon', model: 'ice-dragon', seed: 1, height: 3.2, breath: 'frost', flies: true, moves: { breath: { clip: 'fly', length: 2.6 }, hit: { clip: 'fly', length: RECOIL.length } }, labels: { breath: 'Frost breath' } },
  { id: 'centaur', species: 'human', name: 'Centaur', model: 'centaur', seed: 1, height: 2.5, labels: { attack: 'Rear and kick', run: 'Canter', gallop: 'Gallop' } },
  { id: 'goblin', species: 'human', name: 'Goblin', model: 'goblin', seed: 1, prop: { kind: 'dagger' }, labels: { attack: 'Stab' } },
  // Bounty Hunters' rogue assassin (owner: "it should look like a rogue assassin. the weapons used in this game should be melee")
  { id: 'ninja', species: 'human', name: 'Ninja assassin', model: 'ninja', seed: 1, prop: { kind: 'dagger' }, labels: { attack: 'Stab' } },
  { id: 'troll', species: 'human', name: 'Troll', model: 'troll', seed: 1, height: 2.6, labels: { attack: 'Smash' } },
  { id: 'minotaur', species: 'human', name: 'Minotaur', model: 'minotaur', seed: 1, labels: { attack: 'Claw smash' } },
  // owner's backlog: "frost giant, ice golem, wendigo, fae" (for review here first)
  { id: 'wendigo', species: 'human', name: 'Wendigo', model: 'wendigo', seed: 1, height: 2.4, labels: { attack: 'Claw rake', roar: 'Shriek' } },
  { id: 'frost-giant', species: 'human', name: 'Frost giant', model: 'frost-giant', seed: 1, height: 3.0, tint: FROST_GIANT_TINT, labels: { attack: 'Ground slam', roar: 'Roar' } },
  // 14b round 3: the hammer blow starts at the raise (the source's spin cut off), so it eases in over 0.25 s
  { id: 'ice-golem', species: 'human', name: 'Ice golem', model: 'ice-golem', seed: 1, height: 2.7, moves: { attack: { clip: 'attack', blendIn: 0.25 } }, labels: { attack: 'Hammer blow', idle: 'Idle' } },
  // Castle Squabble's Harpy (owner 2026-12-10: "harpy would be my preference"): hovers, claw swipe, hit, falls dead
  { id: 'harpy', species: 'human', name: 'Harpy', model: 'harpy', seed: 1, flies: true, labels: { fly: 'Fly', attack: 'Talon rake', shriek: 'Shriek' } },
  // the fae (owner 2026-12-08: "closer to a wendigo than a sorceress ... forest creatures"): a leshy, bark, moss and
  // antlers; it walks (no flies), prowls, claws, flinches and falls dead on its back (plan 2026-12-08 step 15c)
  { id: 'fae', species: 'human', name: 'Fae (forest beast)', model: 'fae', seed: 1, height: 2.4, labels: { attack: 'Claw swipe' } },
  // the Vampire (demonic, part bat; plan 2026-12-08 step 17c): Albine Vampire (CC-BY) in ragged clothes, rigged on
  // Mixamo with the wings split off and reattached on 12 wing joints; wings ride folded until 17d. Bloodreaver stays.
  // height 2.05 = the folded wing peaks; the head top stands at ~2.0 m (17c2)
  { id: 'vampire-demon', species: 'human', name: 'Vampire', model: 'vampire-demon', seed: 1, height: 1.9, labels: { attack: 'Claw rake', bite: 'Feed', hiss: 'Hiss', pounce: 'Pounce', rise: 'Rise', dash: 'Dash', punch: 'Fist strike', wingstrike: 'Wing strike' } },
  // Of Fire and Fang (plan v1 step 4a, docs/art/of-fire-and-fang.md): the approved Vampire without its wings, the
  // back slits closed (the game's vampire is a land hunter); the red deer (WildMesh_3D's elk, CC-BY), stag and hind
  { id: 'fang-vampire', species: 'human', name: 'Vampire (Of Fire and Fang)', model: 'fang-vampire', seed: 1, height: 1.9,
    review: ['claw rake: open claws', 'feeds steadily', 'gets up slowly from the feed, no snap', 'drags smoothly, feet don\'t slide', 'Rips at a gate or brazier with both hands.'],
    victim: { model: 'fang-worker', height: 1.72, drag: FANG_DRAG_VICTIMS,
      buttons: { feed: 'feed', 'feed-kneel': 'feed', 'feed-rise': 'feed', 'hide-drag': 'drag', 'hide-drag-hold': 'drag', 'hide-cover': 'cover', 'hide-release': 'drop',
        'hide-grab': 'drag' } }, // the grab (menagerieVictimLogic GRAB): the scene's, not a page button
    moves: { burn: { clip: 'burn', layer: true } },
    labels: { attack: 'Claw rake', feed: 'Feed', 'feed-kneel': 'Kneel to feed', 'feed-rise': 'Rise from feed', 'hide-drag': 'Drag body', 'hide-cover': 'Cover body', 'hide-drag-hold': 'Drag hold', 'hide-release': 'Drop body', 'tear-in': 'Tear: take hold', tear: 'Tear', 'tear-end': 'Tear: it gives', burn: 'Sun burn over run', 'lie-down': 'Lie down', sleep: 'Sleep', 'get-up': 'Get up' } },
  // W3a (docs/art/of-fire-and-fang.md 8): the vampire at levels 7-8, S1 with vampire-demon's wings grafted on and folded;
  // the wing tracks are baked into the file; static, idle, walk and run only (LOOK_CHECKPOINTS) until W3b
  { id: 'fang-vampire-s3', species: 'human', name: 'Vampire, level 7-8 (Of Fire and Fang)', model: 'fang-vampire-s3', seed: 1, height: 1.9,
    review: ['wings fold neatly on his back when idle', 'wings stir with his breathing', 'wings bob and sway behind him as he walks and runs', 'only stand, walk and run for now (look check)'] },
  // the hero (4a): "Beast Hunter" (RedDevon, CC-BY) in a long coat and wide hat, a player-colour wool sash and hat band
  // (characterDye.ts), a hand axe in the right hand, Mixamo axe clips
  { id: 'fang-hero', species: 'human', name: 'Hero (Of Fire and Fang)', model: 'fang-hero', seed: 1, height: 1.8, colors: true,
    // owner OK 2026-12-19 (look, axe, colours); more moves likely needed later
    labels: { run: 'Jog', attack: 'Axe swing' } },
  // the villagers (plan v1 step 5, brief 5.1-5.2): Mixamo Peasant Man / Girl in plain undyed wool and linen; tools and
  // loads ride their own bones, each clip shows its own (axe, pick, mallet, buckets, basket, firewood, a stone block).
  // The soldier is the Peasant Man in a quilted gambeson and kettle helmet, quiver at the hip, spear and bow slung.
  // F11 (brief docs/art/of-fire-and-fang.md "## 11. F11"): the F9 body (Mixamo "Adam", bald, white beard, homespun
  // tunic) with the man's full clip set, working boots and a tufted beard hem.
  { id: 'fang-worker', species: 'human', name: 'Villager (Of Fire and Fang)', model: 'fang-worker', seed: 1, height: 1.72,
    review: ['legs keep their shape when building, butchering, mining and swinging the axe', 'walks forward while carrying, no stepping in place', 'axe stays in hand, arm clear of head', 'butcher: axe edge faces the work, off hand holds the carcass', 'mine stone: both hands on the pick haft', 'build: off hand holds the work, palm down', 'earth tones: oat tunic instead of blue (art C2)', 'Mends at chest height with a mallet.', 'Steps up to the work.', 'Puts the mallet away.', 'Hammers at an anvil.', 'Titles over a villager\'s head.'], titles: true, labels: FANG_WORK },
  { id: 'fang-worker-girl', species: 'human', name: 'Villager girl (Of Fire and Fang)', model: 'fang-worker-girl', seed: 1, height: 1.64,
    // owner OK 2026-12-19 (29cf3f5d); step 15 (feedback 2026-12-19-b) re-made butcher, mine and build: re-flagged for those
    review: ['butcher: axe edge faces the work, off hand holds the carcass', 'mine stone: both hands on the pick haft', 'build: off hand holds the work, palm down', 'earth tones: brown skirt and shawl, linen headband (art C2)', 'Mends at chest height with a mallet.', 'Steps up to the work.', 'Puts the mallet away.', 'Hammers at an anvil.'], titles: true, labels: FANG_WORK },
  // F2b (brief docs/art/of-fire-and-fang.md "### F2b", feedback f589127a + 10c7f47a): the owner-approved F2a-R body (Mixamo
  // "Adam" broadened, in Castle Guard 01's gambeson, coif and kettle helmet) with bow, sword, axe and pike on prop bones
  // in one fang-soldier.glb; one entry per weapon (soldierWeapon.ts shows its prop and plays its clips by plain name).
  // Heights: the bind-pose box with that weapon shown keeps the man at the same size (the pike's tip stands above him).
  ...(['bow', 'sword', 'axe', 'pike'] as const).map((weapon): Creature => ({
    id: `fang-soldier-${weapon}`, species: 'human', name: `Soldier with ${weapon === 'axe' ? 'an axe' : 'a ' + weapon} (Of Fire and Fang)`, model: 'fang-soldier', seed: 1,
    weapon, height: weapon === 'pike' ? 2.36 : 1.86, ...(SOLDIER_REVIEW[weapon] ? { review: SOLDIER_REVIEW[weapon] } : {}), labels: { run: 'Jog', ...SOLDIER_LABELS[weapon] } })),
  // heights: the rest pose's full height (antler tips / ears) with the shoulder at 1.3 m (stag) and 1.15 m (hind)
  { id: 'red-deer', species: 'human', name: 'Red deer stag', model: 'red-deer', seed: 1, height: 2.12,
    // owner OK 2026-12-19
    labels: { run: 'Trot', gallop: 'Flee (gallop)', graze: 'Graze', attack: 'Antler butt' } },
  { id: 'red-deer-hind', species: 'human', name: 'Red deer hind', model: 'red-deer-hind', seed: 1, height: 1.33,
    // owner OK 2026-12-19
    labels: { run: 'Trot', gallop: 'Flee (gallop)', graze: 'Graze', attack: 'Rear and strike' } },
  // Of Fire and Fang's creatures (art 8.1, 8.3, 8.4): procedural-animals bear, wild boar and grey wolf at the game LOD
  // (fangBeasts.ts), Look row: plain, Enchanted (the ritual's look), Carcass (the die end, drained, a small neck stain)
  ...(['bear', 'boar', 'wolf'] as const).map((k): Creature => ({ id: `fang-${k}`, species: k, name: `${k[0].toUpperCase()}${k.slice(1)} (Of Fire and Fang)`, beast: k, seed: 1,
    // boar, bear and wolf: owner OK 2026-12-19 (wolf: 1d84f9b0), no longer flagged
  })),
  // the Skeleton (owner 2026-12-10: "a new asset: skeleton ... all of the normal animations"): bare bones, no flesh,
  // no weapon; "Skeleton animated" (danielmclogan, CC-BY) auto-rigged on Mixamo (via an inflated proxy, weights copied
  // back), Mixamo clips idle, walk, run, attack (right hook), hit, die (falls onto its back). Skeleton zombie stays.
  // Owner 2026-12-11: walk -> attack looked like a different persona (zombie clips): one upright unarmed set now.
  { id: 'bones', species: 'human', name: 'Skeleton', model: 'bones', seed: 1, labels: { attack: 'Right hook' } },
  // the Mummy (horror five, plan 2026-12-10 step 5): Mixamo's Romero wrapped in grey-brown linen bandages (painted atlas
  // over Poly Haven's CC0 rough_linen weave, eye slit and torn mouth, loose alphaTest strips), Mixamo clips: Injured
  // Walk, Superhuman Choke Lift (Grasp), Shove Reaction, Standing Death Backward, Injured Hurting Idle, Stand Up (Rise)
  { id: 'mummy', species: 'human', name: 'Mummy', model: 'mummy', seed: 1, height: 1.85,
    // owner 2026-12-11 "the transition from walk to attack doesn't look that smooth": Injured Walk leans the hips ~25 deg
    // off Grasp/Shove frame 0, so both cross-fade in slower and the walk eases to a stop (Move.blendIn, menagerieBlend.test.ts)
    moves: { attack: { clip: 'attack', blendIn: 0.35 }, hit: { clip: 'hit', blendIn: 0.3 },
      // Rise starts lying down: a cross-fade from standing swings the legs through the floor, so it cuts (menagerieBlend.test.ts)
      rise: { clip: 'rise', blendIn: 0 } }, labels: { attack: 'Grasp', idle: 'Idle', rise: 'Rise' } },
  // the Werewolf was pulled 2026-12-11 (owner: "has no redeeming qualities"); its files are parked in the art image
  // (parked/werewolf-howling.glb) and it returns rebuilt in plan feedback-2026-12-11 "Werewolf redo" step 5
  // the Scarecrow (horror five, plan 2026-12-10 step 9): pick 1 (Purple.Point) failed the AI check (its page says Sora +
  // Hunyuan3D), so route c: Mixamo's Peasant Man stretched lanky and slimmed, head replaced by a burlap sack (Poly Haven
  // CC0 hessian: stitched grin, cut eye holes, twine tie), battered hat, straw cards (reed thatch), twig-sickle claws on
  // the hands (willow bark), one atlas. Mixamo clips: Scary Clown Walk, Stable Sword Outward Slash (Reap, open claws),
  // Hit On Side Of Head, Knocked Out, Scary Clown Idle, Shaking It Off after a crucified hold (Wake); none are the fae's
  { id: 'scarecrow', species: 'human', name: 'Scarecrow', model: 'scarecrow', seed: 1, height: 2.12, labels: { slash: 'Reap', idle: 'Idle', rise: 'Wake' } },
  // the Flesh golem (horror five, plan 2026-12-10 step 7): Mixamo's Brute stitched into a patchwork abomination (skin
  // repainted as mismatched patches with X-stitched seams, rusty staples and dried seepage; right shoulder, arm and hand
  // enlarged; hunched; torn trousers, split boots), Mixamo clips: Dwarf Walk, Falling Forward Death, and from one pack
  // (one shared stance, so no pivot between them) Standing Melee Attack Downward (Crush, the big arm overhead),
  // Standing React Large Gut (hit, fold damped), Standing Taunt Chest Thump (Bellow), Standing Idle Looking (idle);
  // none are the Troll's, Frost giant's or Mutant's
  { id: 'flesh-golem', species: 'human', name: 'Flesh golem', model: 'flesh-golem', seed: 1, height: 2.6, labels: { smash: 'Crush', roar: 'Bellow', idle: 'Idle' } },
  // the Wraith (horror five, plan 2026-12-10 step 11): "Cloaked Figure" (mysterypancake, CC-BY) robe torn into hem tongues
  // and ragged cuffs over Poly Haven's CC0 rough_linen, charcoal-to-ash grey, worn edges lighter, dark hood lining; Mixamo's
  // Skeletonzombie kept only as the skull and clawed hands (legs deleted, bones regraded grey-brown, pale claw tips, dim
  // eyes). Floats upright (wraithFloat.ts). Mixamo clips: Breathing Idle + keyed reaching arms (Glide), Standing Melee
  // Attack Horizontal with open claws (Soul rake), Zombie Reaction Hit, a keyed slump on Kneeling Down's hip drop (die)
  { id: 'wraith', species: 'human', name: 'Wraith', model: 'wraith', seed: 1, height: 1.92, labels: { walk: 'Glide', attack: 'Soul rake' } },
  // the fae sorceress is out (owner 2026-12-10: flies, has a mech arm, not a fae); her .glb is parked, see docs/art/README.md
  { id: 'nightshade', species: 'human', name: 'Nightshade the necromancer', model: 'nightshade', seed: 1, prop: { kind: 'skullstaff', hand: 'RightHand', spells: { attack: 'bolt', cast: 'ring' } }, labels: { cast: 'Raise the dead', attack: 'Death bolt' } },
]

/** Vehicles, animated in code (owner 2026-12-10: "add the Catapult Wagon ... to the Menagerie"). */
export const VEHICLES: Creature[] = [
  { id: 'catapult-wagon', species: 'vehicle', name: 'Catapult Wagon', vehicle: 'wagon',
    seed: 1, colors: true, labels: { attack: 'Throw boulder' } },
  // Skimmer Skirmish (2D, generated in code: menagerieSkimmer.ts with the game's src/skimmer/art)
  { id: 'skimmer-eye', species: 'vehicle', name: 'Skimmer: green eye ship', vehicle: 'skimmer', skimmer: 'eye', seed: 1, labels: SKIMMER_LABELS },
  { id: 'skimmer-geo', species: 'vehicle', name: 'Skimmer: geometric ship', vehicle: 'skimmer', skimmer: 'geo', seed: 1, labels: SKIMMER_LABELS },
  { id: 'skimmer-platform', species: 'vehicle', name: 'Skimmer platform', vehicle: 'skimmer', skimmer: 'platform', seed: 1 },
  { id: 'skimmer-power', species: 'vehicle', name: 'Skimmer power-ups', vehicle: 'skimmer', skimmer: 'power', seed: 1, labels: POWER_LABELS,
    review: ['Six power-ups, each with its own shape', 'The pad they wait on, also on a wall post', 'EMP, gas and gravity in use', "An enemy's gas and gravity look different from your side's"] },
  // Nexin Siege, step 1 (docs/art/nexin-siege.md)
  { id: 'siege-rifleman', species: 'vehicle', name: 'Nexin Siege: rifleman', vehicle: 'siege', siege: 'soldier', seed: 1, labels: SIEGE_LABELS,
    review: ['The soldier and his rifle: blue is your side, orange with dark bars is the enemy', 'Strafing, stopping and turning: do the feet and body look right?', 'Shooting, reloading, throwing, getting hit and both deaths', 'Carrying too much: slow and bent, then stuck', 'The small pictures at the bottom are the real game sizes'] },
  { id: 'siege-heavy', species: 'vehicle', name: 'Nexin Siege: heavy', vehicle: 'siege', siege: 'heavy', seed: 1, labels: SIEGE_LABELS,
    review: ['Big shoulders and two ammo drums: can you tell him from the others at real size?', 'The big machine gun at his hip, the rocket launcher on his shoulder', 'The rocket, its smoke and its explosion', 'His heavier step, and carrying too much'] },
  { id: 'siege-medic', species: 'vehicle', name: 'Nexin Siege: medic', vehicle: 'siege', siege: 'medic', seed: 1, labels: SIEGE_LABELS,
    review: ['Two white tanks on the back: can you tell him from the others at real size?', 'Healing with the injector, standing and walking', 'Every weapon he can buy'] },
  { id: 'siege-engineer', species: 'vehicle', name: 'Nexin Siege: engineer', vehicle: 'siege', siege: 'engineer', seed: 1, labels: SIEGE_LABELS,
    review: ['Hard hat, folded tripod on his back: clear from the others at real size?', 'Kneeling to build and repair, with sparks from his tool', 'Every weapon he can buy'] },
  { id: 'siege-infiltrator', species: 'vehicle', name: 'Nexin Siege: infiltrator', vehicle: 'siege', siege: 'infiltrator', seed: 1, labels: SIEGE_LABELS,
    review: ['Pointed hood, nothing on his back: clear from the others at real size?', 'Invisible: you see yours at half strength, the enemy only as bent ground', 'Is that bent ground faint enough, and not too faint?', 'The attack from behind with the blade', 'The plasma rifle and its bolt: clearly not a bullet or a rocket?', 'With the scope he kneels behind the long gun'] },
  { id: 'siege-plasma', species: 'vehicle', name: 'Nexin Siege: plasma guns and energy core', vehicle: 'siege', siege: 'soldier', seed: 1, labels: SIEGE_LABELS,
    review: ['Thick pale front on every plasma gun: clear from other guns at real size?', 'The energy core on his belt, only while he carries a plasma gun', 'Recharging: the front goes dark, he pulls a lever, no magazine', 'Short plump drops: clearly not bullets?', 'The short plasma gun: "Every weapon" of medic, engineer, infiltrator'] },
  { id: 'siege-built', species: 'vehicle', name: 'Nexin Siege: turrets, sensor and barricade', vehicle: 'siege', siege: 'built', seed: 1, labels: SIEGE_BUILT,
    review: ['Building: can you tell unfinished from finished? The roof colour comes last', 'Turning and firing; the sensor only turns its dish', 'Damaged: dents, then a plate missing and thin smoke', 'Destroyed: one blast, then a dark wreck', 'Yours in front, the enemy behind: can you tell them apart at real size?'] },
  { id: 'siege-car', species: 'vehicle', name: 'Nexin Siege: armoured car', vehicle: 'siege', siege: 'car', seed: 1, labels: SIEGE_CAR,
    review: ['New: engineers build it in a workshop, part by part', 'A crane lifts in parts as your team pays', 'The body dives, leans and bounces as it drives', 'Blue or orange striped roof: who sits in it; bare steel: it is empty'] },
  { id: 'siege-room', species: 'vehicle', name: 'Nexin Siege: first base room', vehicle: 'siege', siege: 'room', seed: 1, labels: { tour: 'Walk through at game size' },
    review: ['Walls, doorways, floors, crates and machines of the first base', 'The flag standing, carried and dropped: it no longer covers who carries it', 'Boulders: a flat top means you can shoot over it', 'Is it easy to see everyone on every floor?'] },
  // its second map, The Diggings (docs/art/nexin-siege.md "Bug Hunt")
  { id: 'siege-scuttler', species: 'vehicle', name: 'Nexin Siege: scuttler', vehicle: 'siege', siegeNest: 'scuttler', seed: 1, labels: SCUTTLER_LABELS,
    review: ['A small stone creature: split slate shells on six quick legs', 'Walking, half speed and full speed: does it run like an animal?', 'Climbing out of its hole', 'It drops flat before it bites: is that warning clear?', 'Both deaths, and a pack of 20', 'Its sounds: they start after you press a button'] },
  { id: 'siege-slinger', species: 'vehicle', name: 'Nexin Siege: slinger', vehicle: 'siege', siegeNest: 'slinger', seed: 1, labels: SLINGER_LABELS,
    review: ['A thin clay body on four long legs, its tail a cup with a wet lump', 'Walking, trotting and backing away: do the legs carry it?', 'Before it throws, the tail swings out straight behind it: clear in time?', 'The lump in the air: easy to see on steel, on earth and through a blast?', 'Empty cup: it rakes up a new lump before it can throw again', 'Its sounds: they start after you press a button'] },
  { id: 'siege-moundjaw', species: 'vehicle', name: 'Nexin Siege: moundjaw', vehicle: 'siege', siegeNest: 'moundjaw', seed: 1, labels: MOUNDJAW_LABELS,
    review: ['A wedge of dried mud: its whole head is a clamp that opens sideways', 'Walking and running: heavy, hands slapping, the soft rear dragging?', 'The ground lifts and cracks before it snaps: seen in time at real size?', 'Then it lies in the open for 4 seconds, panting: clearly your chance?', 'Hidden, only bent ground gives it away, and only within 6 m', 'Digging in, coming up, and both deaths', 'Its sounds: they start after you press a button'] },
  { id: 'siege-plateback', species: 'vehicle', name: 'Nexin Siege: plateback', vehicle: 'siege', siegeNest: 'plateback', seed: 1, labels: PLATEBACK_LABELS,
    review: ['A door with legs: dark framed plate in front, soft pale back behind it', 'Front or back: clear at once from every side, at real size?', 'Walking: heavy, the plate nodding after each step?', 'It rears, slams the plate down, scrapes three times: time to step aside?', 'It hits the wall and is stuck, rump high: clearly your chance?', 'Getting hit on the plate and in the back look different?', 'Ramming, climbing out, both deaths'] },
  { id: 'siege-delver', species: 'vehicle', name: 'Nexin Siege: delver', vehicle: 'siege', siegeNest: 'delver', seed: 1, labels: DELVER_LABELS,
    review: ['The last creature: a living plough, 5 m long, on eight legs', 'Plate on head and shoulders, pale soft flanks and rear: clear at once?', 'Walking: tons of weight, one ring swinging after the other?', 'Yellow ore jammed in its seams', 'So far it stands, walks and turns; its attacks come next'] },
  { id: 'siege-tender', species: 'vehicle', name: 'Nexin Siege: tender', vehicle: 'siege', siegeNest: 'tender', seed: 1, labels: TENDER_LABELS,
    review: ['Four feathered arms that never stop waving', 'Can you find it at once in the pack of 15?', 'Can you tell which one it is mending?', 'Hit while it mends, its arms snap shut', 'It has no weapon; when it flees its arms lie back', 'Out of its hole with closed arms, then it opens', 'Dying: its arms close for good'] },
  { id: 'siege-diggings', species: 'vehicle', name: 'Nexin Siege: ground and nests', vehicle: 'siege', siegeNest: 'diggings', seed: 1, labels: DIG_LABELS,
    review: ['Soft earth is dark, firm ground pale and cracked', 'Can you tell at once where something can dig through?', 'The metal causeway lies on the earth', 'Holes: whole, cracked, half fallen in, shut', 'The core opens when its holes are shut', 'The generator: running, limping, nearly dead, burnt out', 'The ground before a new hole opens: 15 seconds of warning', 'The rock pillar sheds slabs but never breaks', 'The sounds: they start after you press a button'] },
]

export { GEO_TEAMS } from './menagerieSkimmerLogic'

/** The arcade's player colours (arcade-frontend src/util.ts COLORS: red, blue, green, yellow, orange, purple, cyan,
 *  magenta, ivory, lime), for art that carries its owner's colour. */
export const PLAYER_COLORS = ['#d62828', '#2f6fdf', '#1f8a3c', '#f2c230', '#f07a1a', '#7b3fc4', '#22b8cf', '#e0469b', '#efe9da', '#a4d11f']

/** The wagon at the game's scale: an orc grunt is 80 game units and 1.8 m, so a game unit is 0.0225 m; it rolls at its
 *  game speed (45 units/s) and throws at a point 200 units ahead. */
export const WAGON = { metres: 1.8 / 80, speed: 45 * (1.8 / 80), size: 1.6, throwAt: 200 }

/** The Menagerie's heading (0 faces +z, forward = (sin h, cos h)) as the game's (atan2 of the x/z forward). */
export function wagonHeading(h: number): number {
  return Math.atan2(Math.cos(h), Math.sin(h))
}

export const DETAIL = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']] as const
export type Detail = (typeof DETAIL)[number][0]

/** Starting detail: ?detail=low in the address, else high. */
export function startDetail(search: string): Detail {
  const d = new URLSearchParams(search).get('detail')
  return DETAIL.some(([k]) => k === d) ? (d as Detail) : 'high'
}

/** One list, no categories (owner): flagged for review first, then the rest; each part A to Z. */
export function ordered(list: Creature[]): Creature[] {
  return [...list].sort((a, b) => Number(!a.review) - Number(!b.review) || a.name.localeCompare(b.name))
}
/** One entry of gameRoles.json: a unit of a game (its own `name`) drawn as Menagerie creature `creature`. */
export type GameRole = { games: string[]; unit: string; name: string; creature: string; file: string; match: string }
export const GAME_ROLES: GameRole[] = gameRoles.roles

/** Where creature `id` appears in our games, from the games' unit tables (gameRoles.json), e.g. "Tower Defense:
 *  Centaur · Castle Squabble: Centaur"; undefined when no game uses it (the Menagerie only). */
export function roleFor(id: string, roles: GameRole[] = GAME_ROLES): string | undefined {
  const byGame = new Map<string, string[]>()
  for (const r of roles) if (r.creature === id) for (const g of r.games) {
    const names = byGame.get(g) ?? byGame.set(g, []).get(g)!
    if (!names.includes(r.name)) names.push(r.name)
  }
  return byGame.size ? [...byGame].map(([g, n]) => `${g}: ${n.join(' / ')}`).join(' · ') : undefined
}

for (const c of [...MONSTERS, ...CREATURES, ...CHARACTERS, ...VEHICLES]) c.role = roleFor(c.id)
export const ALL: Creature[] = ordered([...MONSTERS, ...CREATURES, ...CHARACTERS, ...VEHICLES])

/** Shown first when the page opens: the first creature waiting for review, else the top of the list. */
export const FIRST: Creature = ALL[0]

/** The search box: every word must appear in the name, game role, species or review note (any case). */
export function search(list: Creature[], query: string): Creature[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return list
  return list.filter((c) => {
    const text = [c.name, c.role, c.species, c.review && 'review ' + c.review.join(' ')].filter(Boolean).join(' ').toLowerCase()
    return words.every((w) => text.includes(w))
  })
}

/** The test rods the Menagerie gun picker offers besides a character's own gun (names as in longGuns.ts GUNS). */
export const TEST_RODS: readonly [string, string][] = [['rod06', 'Test rod 0.6 m'], ['rod16', 'Test rod 1.6 m']]
/** The gun picker (OW16): the character's own long gun first, then the 0.6 and 1.6 m test rods. None without a long gun. */
export function gunChoices(c: Pick<Creature, 'prop'>): [string, string][] {
  const own = c.prop?.kind === 'longgun' ? c.prop.gun ?? 'rod10' : null
  if (!own) return []
  const name = TEST_RODS.find(([id]) => id === own)?.[1] ?? own.charAt(0).toUpperCase() + own.slice(1)
  return [[own, name], ...TEST_RODS.filter(([id]) => id !== own)]
}

/** The creature the page opens on: /menagerie/<name> or ?pick=<id> in the address (a shared link), else FIRST. */
export function startCreature(search: string, pathname = ''): Creature {
  return fromAddress(ALL, 'menagerie', pathname, search) ?? FIRST
}

const LABELS: Record<string, string> = { death: 'Die', die: 'Die', cast: 'Cast spell', attack: 'Attack', slash: 'Slash', shoot: 'Shoot arrow', standup: 'Stand up (hind legs)', drop: 'Drop to all fours', getup: 'Get up (roll)', 'graze-up': 'Graze, head up', playbow: 'Play bow', slowblink: 'Slow blink' }

export function label(verb: string, own?: Record<string, string>): string {
  return own?.[verb] ?? LABELS[verb] ?? verb.charAt(0).toUpperCase() + verb.slice(1)
}

/** Buttons that show a transition clip from the state it leaves (art-director 9314d451: "Graze, head up" pressed on
 *  its own dipped the head for ~0.15 s, a nod): the button plays the lead-in that long first. */
export const LEAD_IN: Readonly<Record<string, { verb: string; seconds: number }>> = { 'graze-up': { verb: 'graze', seconds: 1.0 } }

/** One action button: its lead-in (LEAD_IN) for its seconds, then the action. `current` is false once another button
 *  came in the meantime: the action is then dropped ('interrupted'). */
export async function pressAction(act: (verb: string) => Promise<string>, verb: string, wait: (seconds: number) => Promise<void>,
  current: () => boolean): Promise<string> {
  const lead = LEAD_IN[verb]
  if (lead) {
    void act(lead.verb) // a loop: it plays on until the action takes over
    await wait(lead.seconds)
    if (!current()) return 'interrupted'
  }
  return act(verb)
}

/** Perching needs something to perch on, which the demo ground doesn't have. */
const SKIP = new Set(['perch', 'fed-on']) // fed-on: the victim's head roll while a vampire drinks (12.7), a pose for the feed, no button

export type Button = { kind: 'gait' | 'action' | 'still'; verb: string; label: string }

/** The buttons for one animal: its gaits (walk first), standing still, then every action, Die last. */
export function buttons(gaits: string[], actions: string[], own?: Record<string, string>): Button[] {
  const g = [...gaits].sort((a, b) => (a === 'walk' ? -1 : b === 'walk' ? 1 : 0))
  const out: Button[] = g.map((v) => ({ kind: 'gait' as const, verb: v, label: label(v, own) }))
  out.push({ kind: 'still', verb: 'still', label: 'Stand still' })
  const acts = actions.filter((a) => !SKIP.has(a) && a !== 'idle')
  const last = (v: string) => (CLIP_KINDS.die.includes(v) ? 1 : 0)
  acts.sort((a, b) => last(a) - last(b))
  for (const a of acts) out.push({ kind: 'action', verb: a, label: label(a, own) })
  return out
}

/** The gait the page starts in: walk if the animal has one, else its slowest. */
export function defaultGait(gaits: string[]): string {
  return gaits.includes('walk') ? 'walk' : gaits[0]
}

/**
 * Where a character's art is: 'hero' = the full model (close-ups, cutscenes, the Menagerie), 'game' = its light
 * version for play (~3k triangles, 256 px textures, same skeleton and clips; built by the art pipeline, docs/art).
 */
export type CharacterDetail = 'hero' | 'game'
export function characterUrl(model: string, detail: CharacterDetail): string {
  return detail === 'game' ? `/art/characters/game/${model}.glb` : `/art/characters/${model}.glb`
}

/** A frame's step (s) from two clock readings: at most `max`, never negative (live bug 2026-12-12: a clock that steps
 *  back, as the filming scripts' installed clock does, ran every mixer backwards; the slowest, the L10 actor at
 *  rate 1/scale, stood in its rest pose ~3 s before its walk came back). */
export function frameDt(now: number, last: number, max = 0.1): number {
  return Math.max(0, Math.min(max, (now - last) / 1000))
}

/** The Menagerie's message when building `name` failed: "not in this build" only when the art file itself is missing (a
 *  404, or the SPA's index.html served in its place); any other error is shown as it is (live bug 2026-12-12: a
 *  skinning error read as missing art). */
export function buildFailText(name: string, isModel: boolean, e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (isModel && /responded with 404|Unexpected token '?<|Failed to fetch|not valid JSON/i.test(msg))
    return `${name}'s art isn't in this build (private art: docs/art/README.md)`
  return `Could not build ${name}: ${msg}`
}

/** The Menagerie's Detail buttons for a character: Low shows the game version. */
export function characterDetail(d: Detail): CharacterDetail {
  return d === 'low' ? 'game' : 'hero'
}

/**
 * Where the camera looks: a character's object (it moves, and carries a flyer's altitude); a procedural beast's own
 * `position` (its object stays at the origin while the animal walks: following the object left the wolf off-centre).
 */
export function focusOf<V>(a: { position: V; object: { position: V } }, character: boolean): V {
  return character ? a.object.position : a.position
}

/**
 * Where the review camera looks for a procedural beast: the middle of its body (between the hips and the head, x/z;
 * standing, about the spot) at its spot's height. A beast lying on its side or dead sits 0.5-1 m beside its spot: framing the spot cut its head
 * off at some headings (art-director, 2026-12-19). No body bones: the spot.
 */
export function bodyFocus<V extends { x: number; y: number; z: number }>(spot: V, hips: V | undefined, head: V | undefined, out: V): V {
  out.x = spot.x; out.y = spot.y; out.z = spot.z
  if (hips && head) { out.x = (hips.x + head.x) / 2; out.z = (hips.z + head.z) / 2 }
  return out
}

/** Of Fire and Fang step 6 review (the body ran off the bottom of the view as the vampire backed toward the camera,
 *  and in the feed from the front): with a body out the camera frames the middle of him and it. `share` of the way
 *  from `focus` to `body` (x / z; the height stays the focus'), in place. */
export const BODY_SHARE = 0.5
export function towardBody<V extends { x: number; z: number }>(focus: V, body: { x: number; z: number }, share: number): V {
  focus.x += (body.x - focus.x) * share
  focus.z += (body.z - focus.z) * share
  return focus
}
/** The camera's share of the body `dt` s on: toward BODY_SHARE while a body is out, back to 0 after, at `rate` shares
 *  a second (no jump when it shows or goes). */
export function easeShare(cur: number, out: boolean, dt: number, rate = 3 * BODY_SHARE): number {
  const want = out ? BODY_SHARE : 0
  return cur + Math.sign(want - cur) * Math.min(Math.abs(want - cur), rate * dt)
}

/** Metres a clip may carry the hips away from the character's spot before the camera follows (17e framing). */
export const DRIFT_DEADZONE = 0.3
/**
 * How much of a horizontal hips drift (x, z metres) the camera follows: none inside the dead zone (walk sway, idle),
 * then everything past it, so a die, rise, dash or pounce that carries the body 2-3 m stays in view.
 */
export function driftShare(x: number, z: number, dead = DRIFT_DEADZONE): number {
  const d = Math.hypot(x, z)
  return d <= dead ? 0 : 1 - dead / d
}

/**
 * A winged character's widest pose as a hips-centred lathe shape (17e framing): per height slice (`rings`, metres
 * above the spot), the farthest any vertex of any clip's poses gets from the hips horizontally; `radius` is the
 * largest, `low`/`high` the lowest/highest point. Turning it about the hips changes nothing, so it holds for every
 * facing: the character can stand any way round when a clip lunges at the camera.
 */
export type Reach = { radius: number; low: number; high: number; rings: { y0: number; y1: number; r: number }[] }
/** The Menagerie camera's offset per metre of span from the point it looks at. */
export const CAMERA_DIR: readonly [number, number, number] = [1.1, 0.55, 1.5]
/** The share of the half-frame (NDC) a fitted reach may fill, so a wing tip never touches an edge. */
export const REACH_LIMIT = 0.92
/** Extra horizontal reach for the camera not being exactly over the hips: the drift dead zone plus follow lag. */
export const REACH_PAD = DRIFT_DEADZONE + 0.15
const RIM = 48 // points per rim of the cylinder

/** NDC [x, y] of point (px, py, pz), relative to the look-at point, with the camera at that point + span * dir. */
export function ndcOf(px: number, py: number, pz: number, span: number, fov: number, aspect: number,
  dir: readonly [number, number, number] = CAMERA_DIR): [number, number] {
  const [x, y, z] = viewOf(px, py, pz, dir)
  const depth = z + span * Math.hypot(dir[0], dir[1], dir[2])
  const t = Math.tan((fov * Math.PI) / 360)
  return [x / (depth * t * aspect), y / (depth * t)]
}

/** A point in view axes for a camera looking along -dir: [right, up, distance in front of the look-at plane]. */
function viewOf(px: number, py: number, pz: number, dir: readonly [number, number, number]): [number, number, number] {
  const L = Math.hypot(dir[0], dir[1], dir[2])
  const fx = -dir[0] / L, fy = -dir[1] / L, fz = -dir[2] / L // forward
  const rl = Math.hypot(fz, fx), rx = -fz / rl, rz = fx / rl // right = forward x world up
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy // up = right x forward
  return [px * rx + pz * rz, px * ux + py * uy + pz * uz, px * fx + py * fy + pz * fz]
}

/**
 * The smallest camera span that keeps the whole reach (every ring grown by `pad`, every facing) inside `limit` of the
 * frame, with the camera looking at height `lift`, perspective included: the near side of a lunge toward the camera
 * projects larger than the far side. Pure math.
 */
export function reachSpan(r: Reach, fov: number, aspect: number, lift = (r.low + r.high) / 2,
  dir: readonly [number, number, number] = CAMERA_DIR, limit = REACH_LIMIT, pad = REACH_PAD): number {
  const L = Math.hypot(dir[0], dir[1], dir[2]), t = Math.tan((fov * Math.PI) / 360)
  let span = 0
  rim(r, pad, (px, py, pz) => {
    const [x, y, z] = viewOf(px, py - lift, pz, dir)
    // |x| <= limit * t * aspect * (z + span * L), the same for y
    span = Math.max(span, (Math.abs(x) / (limit * t * aspect) - z) / L, (Math.abs(y) / (limit * t) - z) / L)
  })
  return span
}

/**
 * The camera fit for a winged character: the look-at height (`lift`, metres above the spot) that needs the smallest
 * span, and that span. The camera looks down, so the near, low side binds and the best lift sits below the middle.
 * 41 heights x the rim points: well under a millisecond, once per creature.
 */
export function reachFit(r: Reach, fov: number, aspect: number): { span: number; lift: number } {
  let best = { span: Infinity, lift: (r.low + r.high) / 2 }
  for (let i = 0; i <= 40; i++) {
    const lift = r.low + ((r.high - r.low) * i) / 40, span = reachSpan(r, fov, aspect, lift)
    if (span < best.span) best = { span, lift }
  }
  return best
}

/** The largest |NDC| any rim point of the reach (grown by `pad`) reaches with the camera at `span`, looking at `lift`. */
export function reachNdc(r: Reach, span: number, fov: number, aspect: number, lift = (r.low + r.high) / 2, pad = 0,
  dir: readonly [number, number, number] = CAMERA_DIR): number {
  let worst = 0
  rim(r, pad, (px, py, pz) => {
    const [x, y] = ndcOf(px, py - lift, pz, span, fov, aspect, dir)
    worst = Math.max(worst, Math.abs(x), Math.abs(y))
  })
  return worst
}

/** Every rim point of the reach: each slice's circle (radius + pad) at its bottom and top, RIM points round. */
function rim(r: Reach, pad: number, at: (x: number, y: number, z: number) => void) {
  for (const { y0, y1, r: R } of r.rings) {
    for (let i = 0; i < RIM; i++) {
      const a = (2 * Math.PI * i) / RIM, x = (R + pad) * Math.cos(a), z = (R + pad) * Math.sin(a)
      at(x, y0, z); at(x, y1, z)
    }
  }
}

/** Seconds-scale rate the camera's drift share eases back at when a clip ends or the hips snap back to the spot. */
export const DRIFT_RETURN = 2.5
/**
 * Eases the drift the camera follows (`eased`, written in place, x/z): out at once (a pounce stays in view), back
 * with a first-order ease so the camera doesn't lurch when the hips snap back. Feeds the scene's own follow lerp,
 * so the camera's speed after a snap starts at zero and peaks near 2.7 m/s for a 2 m snap (was 11.6 m/s).
 */
export function easeDrift(eased: { x: number; z: number }, x: number, z: number, dt: number, rate = DRIFT_RETURN): void {
  if (Math.hypot(x, z) >= Math.hypot(eased.x, eased.z)) { eased.x = x; eased.z = z; return }
  const k = 1 - Math.exp(-dt * rate)
  eased.x += (x - eased.x) * k
  eased.z += (z - eased.z) * k
}

/**
 * Motion review (art-director, scripts/art-motion.py): ?review=<view> pins the camera to the creature's own heading so
 * a recorded clip reads the same from start to end. side = from its left, front, back, top = straight down,
 * game = the games' tilted camera (GAME_TILT from vertical, as the arcade's), by default from behind; &yaw=<deg> walks
 * it round the creature (owner 2026-12-19: the game camera is overhead and offset, and a character can face any way).
 */
export const REVIEW_VIEWS = ['side', 'front', 'back', 'top', 'game'] as const
export type ReviewView = (typeof REVIEW_VIEWS)[number]

/** The review view in the address (?review, ?review=game ...): side when no view is named, null without ?review. */
export function reviewView(search: string): ReviewView | null {
  const p = new URLSearchParams(search)
  if (!p.has('review')) return null
  const v = p.get('review')
  return REVIEW_VIEWS.find((k) => k === v) ?? 'side'
}

/**
 * The game camera's heading round the creature (&yaw=<deg>), relative to its facing: 0 = behind, 90 = its right,
 * 180 = in front, 270 = its left. Normalised to [0, 360); 0 when missing or not a number.
 */
export function reviewYaw(search: string): number {
  const raw = new URLSearchParams(search).get('yaw')
  const v = raw === null || raw.trim() === '' ? NaN : Number(raw)
  return Number.isFinite(v) ? ((v % 360) + 360) % 360 : 0
}

/**
 * Camera offset from the look-at point in the creature's own frame (+z = forward, +x = its left), for a framing span.
 * yaw (degrees, game view only): where round the creature the game camera stands, as reviewYaw.
 */
export function reviewOffset(view: ReviewView, span: number, yaw = 0): [number, number, number] {
  const d = span * 1.7
  switch (view) {
    case 'side': return [d, span * 0.1, 0]
    case 'front': return [0, span * 0.1, d]
    case 'back': return [0, span * 0.1, -d]
    case 'top': return [0, d * 1.2, 0.001]
    case 'game': {
      const r = d * GAME_REVIEW_DISTANCE, h = r * Math.sin(GAME_TILT), a = (yaw * Math.PI) / 180
      return [-h * Math.sin(a), r * Math.cos(GAME_TILT), -h * Math.cos(a)]
    }
  }
}
/** Game review distance per side-view distance: as far as the old fixed game view ([0, 1.1, -0.6] x d). */
export const GAME_REVIEW_DISTANCE = Math.hypot(1.1, 0.6)

/** What the Menagerie shows, for art feedback (§12b): only what differs from how the page opens. */
export type MenagerieShowing = {
  creature: Pick<Creature, 'id'>; clip: string | null; gait: string | null; detail: Detail
  color: string | null; look: string | null; gun: string | null; victim: string | null; levels: boolean
  /** "Report this frame": the paused frame, first in the line so the 160-character cut never drops it. */
  frame?: PausedFrame | null
}
/** The item and what is showing (`clip` is the last pressed button's label: "Pike thrust" -> clip=pike-thrust). */
export function artRef(s: MenagerieShowing): ArtRef {
  return {
    page: 'menagerie', item: artItem(s.creature.id),
    view: artView([...(s.frame ? framePairs(s.frame) : []), ['clip', s.clip?.toLowerCase().replace(/\s+/g, '-')], ['gait', s.gait, 'walk'], ['detail', s.detail, 'high'],
      ['colour', s.color, PLAYER_COLORS[0]], ['look', s.look, 'plain'], ['gun', s.gun], ['victim', s.victim], ['levels', s.levels, false]]),
  }
}
