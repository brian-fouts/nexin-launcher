# Art brief: Menagerie creatures

> Page: matchmaker.loki-console.com/menagerie (`matchmaker-frontend/src/pages/menagerieLogic.ts`). One section per
> creature that needs more than the README's general direction. Tech limits: [docs/tech/feedback-2026-12-08.md](../tech/feedback-2026-12-08.md)
> (step 15: F3 full model, F4 game LOD, F9/F10 perf). Asset rules: [README.md](README.md) (sources, theme check, backlog 17).

## Fae (forest beast)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#step-15-in-detail-fae-redo-planned-2026-12-10), step 15a
> (brief) -> 15b asset gate -> 15c artist -> 15d review -> 15e docs. Written 2026-12-10 (art-director, mode=brief).
> Status: **built and live** (15c fb02c69, deployed matchmaker-frontend dd31008ee331). 15d review 2026-12-10: PASS.
> Live verdict 2026-12-10 (art-director on the verifier's screenshots): **PASS**, all 14 Done means. Perf numbers in
> [README.md](README.md#fae-perf-2026-12-10-plan-15e). Next wishes (not blocking): more feral eyes; the die pose
> leaves one forearm raised off the floor, lay it down.

### Owner's words

- 2026-12-08: "fae is supposed to be closer to a wendigo than a sorceress. these are forest creatures in tune with
  nature. you made superman. you misunderstood the ask."
- 2026-12-10: the sorceress "is flying ... horizontal ... not superman"; "a mech arm ... not in theme".
  Upright floating is allowed for casters in general; **this fae walks**.
- Hard rule 2026-12-08: never import a Menagerie creature missing move, attack, hit or die. Mixamo auto-rigger approved.
- 2026-12-11 (17Rc, on the live 17Rb build afacf22): "vampire looks solid". The owner's OK on the look: keep the
  overall look, colours, wing framing and the Sneaking Forward walk. This overrides art-director round 1 fixes 1 (walk
  swap), 8 (shirt regrade) and 9 (wing normals; kept only as the already-made, invisible-at-distance smoothing).
- 2026-12-11 (17Rf, on the live 17Rd vampire): "this looks amazing! good job! i'd like 2 different attack animations:
  1 with fists and one with the wings". Adds `punch` ("Fist strike": a Mixamo punch with hip/shoulder drive, wings flare
  on the wind-up and pull back on the strike) and `wingstrike` ("Wing strike": wings flared back, whipped forward
  together in front of him, body leaning and bracing into it). The Claw rake stays.

### Source (picked)

1. **Primary: "Leshy Foggy Faun" by viky.zhohova**, Sketchfab, **CC-BY 4.0**, downloadable, 72,544 faces / 36k verts,
   PBR, no bones, published 2026-10-19.
   https://sketchfab.com/3d-models/leshy-foggy-faun-710f985f55f845b98c350bfd10a858cf (uid 710f985f55f845b98c350bfd10a858cf).
   Why: bark-plated lanky biped, branching antlers with moss, a pale faun/deer-skull face, small mushrooms on the
   shoulders, long arms with clawed hands. That is the owner's "closer to a wendigo, forest creature" in one model.
   **Originality check before using it (artist, 15c):** the page tags it neither AI nor Meshy and it is not a known game
   model, but its description is generic. Reject it and move to pick 2 if the download shows AI signs: a single
   baked-lighting texture with no separate roughness/normal maps, triangle soup with no edge loops at the joints,
   or "Meshy/Tripo/AI" anywhere in the archive. Say which one you used, and why, in the report.
2. **Second pick: "Treeman" by bumstrum**, Sketchfab, CC-BY 4.0, 8,616 faces, 2k maps, 2018 (before AI generators),
   https://sketchfab.com/3d-models/treeman-e3a094316a8c4820a94d271afffe497c. It is a more upright ent, so it needs
   the hunch from the clips and moss added to its shoulders and antler-branches (material/vertex-colour tint, no recolour
   of the whole model to green).
3. **Fallback (both rejected):** procedural-animals bear or wolf body plus build-time bark/moss/antler parts in the
   style of `src/build/polarCoat.ts` (plan 15a). The parts must change the outline: antlers or branches above the
   head, a hunched bark ridge on the back. A bear or wolf with a green coat fails.

Rejected while searching (for the record): "Forest Spirit" by vertexnightexe (Meshy AI), the s8819296 "... Horror
Creature" series incl. "Tree Golem Mossy" (AI-style 1-2M-face sculpt dumps), klrxyz uploads (AI prompt titles),
"Leshy" by GhostNugget5686 (Cult of the Lamb fan model), "Forest Spirit" by magiccc (a model of someone else's concept
art, and purple/skull, too close to the wendigo), Mononoke/Totoro fan models, "Dryad Wood Guardian" (cartoony).

### Rig route

- Picks 1 and 2 are bipeds: **Mixamo auto-rigger**, then Mixamo clips. Raw Mixamo files stay out of git (private art
  folder only). Prune unweighted leaf bones to stay <= 65 joints (README "Skeleton budget").
- Antlers/branches are rigid: weight them 100% to the head bone so they never stretch.
- Fallback: procedural-animals clips (it has its own walk/attack/hit/die).

### Look

- **Palette:** bark browns (dark umber to grey-brown), moss greens (olive to deep moss), lichen pale green on the
  antler tips, pale bone face. Overall reads **green-brown**. Not the wendigo's bone grey and dark red, not saturated
  cartoon green.
- **Materials:** bark is rough (roughness 0.8-0.95) with visible grain in the normal map; moss is matte and soft,
  slightly lighter, with no specular shine; the face/skull is matte bone (roughness ~0.7). Nothing glossy or plastic.
  No metal, no armour, no straps, no tech, no wings, no glow.
- **Scale:** 2.2-2.6 m tall at rest (wendigo 2.4) with the antlers counted; it should stand about level with the wendigo,
  not tower over it. In the Menagerie it stands on the same floor and camera as the others.
- **Silhouette at the game camera (top-down, ~75 px):** the antler spread and long arms must still read. Antlers wider
  than the shoulders; protect them in the LOD (locked/weighted vertices) or rebuild them as alpha cards.
- **Lighting:** the Menagerie's normal light rig; no special light for this creature.

### Motion (all four clips required)

- **Move (walk):** a hunched, prowling walk, head low and forward, arms loose and long. Feet planted (no sliding).
  No clip the wendigo already uses, so the two move differently (the wendigo has the Mutant's Mixamo clips).
  Mixamo ideas: "Crouched Walking", "Sneak Walk", "Zombie Walk" (pick the one that looks bestial, not drunk).
- **Attack:** claw swipe, antler gore (head-down thrust) or a lunge. Nothing that implies a missing weapon (no sword
  slash, no spell cast, no punch with a fist meant for a glove). Label it to match ("Claw swipe" / "Antler gore").
- **Hit:** a flinch/recoil that keeps the feet on the ground.
- **Die:** ends lying on the ground, body and antlers resting on the floor; nothing sinks through it, nothing floats above it.
- Grounded: no fly/hover clip, not `flies`; hips at most 0.15 m above rest in walk/attack/hit, never hovering. A
  crouched gait may drop lower when both feet stay planted (ruled 2026-12-10, 15d: the prowl sits 0.17 m below idle, accepted).

### What stays temporary

Nothing for the Menagerie entry. In-game use (which game gets the fae) is not part of this step.

### Review shots (artist provides, 15c/15d)

1. Fae beside the wendigo, same camera, full height in frame (height, palette and outline compared).
2. Close-up of the full model's head and shoulders (bark, moss, antlers as material).
3. The game LOD at the game camera (top-down, ~75 px), alone and in the 100-crowd.
4. One frame mid-motion per clip: walk (one foot planted), attack (at the strike), hit, die (final pose on the floor,
   seen from the side at floor level).
5. Perf readouts for F9/F10 (Menagerie at 4x CPU throttle; Crowd of 100).

### Done means

1. Reads as a forest beast, not a human and not a winged fairy: bark skin, moss, antlers or branches, clawed hands.
2. Palette green-brown with a pale bone face; next to the wendigo it is clearly a different creature, not a recolour.
3. Bark and moss read as material (grain, matte moss); nothing looks plastic or glossy.
4. No tech, metal, armour, wings or glow (theme check).
5. Height 2.2-2.6 m; about level with the wendigo in shot 1.
6. Walk is a hunched prowl with feet planted (no sliding); it walks on the floor, never floats, never horizontal.
7. Attack is a claw swipe, antler gore or lunge, labelled to match; no missing-weapon motion.
8. Hit plays with feet on the floor; hips never more than 0.15 m above rest in walk/attack/hit (lower is fine for a
   crouch with feet planted).
9. Die ends lying on the floor, nothing through it, nothing floating.
10. All four buttons (walk, attack, hit, die) play in the Menagerie.
11. Game LOD at the game camera still shows the antler spread and long arms (not a brown blob).
12. Antlers never stretch or bend in any clip.
13. /credits names the source model, author, CC-BY licence, URL and what we changed (rig, clips, decimation, LOD).
14. Perf meets F9/F10 (numbers recorded in README by 15e). The Harpy is still in the Menagerie with its buttons.

## Vampire (demonic, part bat)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#step-17-in-detail-vampire-planned-2026-12-10), step 17a
> (brief) -> 17b gate -> 17c model -> 17c2 early review -> 17d wings -> 17e flight -> 17f ash -> 17g review -> 17h docs.
> Tech limits: [V1-V10](../tech/feedback-2026-12-08.md#step-17-vampire-added-2026-12-10-modeplan-17a-17h).
> Written 2026-12-10 (art-director, mode=brief). Status: **17d built and live (matchmaker-frontend 9b6143f59e10),
> live review PASS (framing fix moved into 17e); 17e brief below**. Entry id `vampire-demon`,
> name "Vampire". Bloodreaver (`vampire`) stays as it is.
> **2026-12-11: rejected by the owner and redone on a dressed human (step 17R). See "Redo 17R" below: it overrides
> Source, Fangs, Look, Clips and Done means here.**

### Owner's words

- 2026-12-10: "i want vampires. i imagine they will have their own game mode, so if there are extra animations other
  than walk/attack/hit/die then that would be super".
- 2026-12-10 (look): "for now, it should be a demonic type of vampire with wings and human clothes. it should feel like
  it's part bat, and have wings that animate. doesn't have to fly, but i wouldn't mind if that was an option. this is a
  horror themed character, and so the art style needs to be dark. needs teeth, claws, maybe torn clothing, blood. it
  doesn't hold a weapon - it IS a weapon".
- 2026-12-10 (inspiration): "the nightstalker in dota is the creative inspiration for this (which has roots in
  warcraft 3 as well)".
- Hard rule 2026-12-08: never import a Menagerie creature missing move, attack, hit or die. Mixamo auto-rigger approved.

### Inspiration and how we differ

Dota's Night Stalker (and its Warcraft 3 roots) is a **mood and genre reference only**. We take: a hunched, predatory,
part-bat demon; large leathery membrane wings with clawed wing-fingers; bat ears and a fanged, snarling muzzle; long
claws; a dark night palette. We do **not** recreate that character: not its name, not its horns or head shape, not its
blue-purple skin, not its armour, spikes, belts or loincloth. Ours is an original design: ash-grey skin with an umber
undertone (no blue or purple), no horns, no armour, and the owner's **torn human clothes and blood**, which a Night
Stalker doesn't have. No Dota/Warcraft assets, rips or fan-ports as sources (README backlog 17); any model whose page
names Night Stalker, Dota or Warcraft is out.

### Source (picked) and rig route

No downloadable CC-BY/CC0 winged vampire with its own wing rig and clips exists that is original and not AI
(searched 2026-12-10, rejects below), so **route 1 is not available: route 2** (Mixamo auto-rig of the body with the
wings split off, <= 6 Blender wing bones per wing, code-made wing layer `vampireWings.ts` in 17d). Route 3 is the fallback.

1. **Primary: "Albine Vampire" by Pebegou**, Sketchfab, **CC-BY 4.0**, downloadable, 115,668 faces / 58k verts,
   2 materials, 5 PBR textures, no rig, published 2020-03-08 (before AI generators).
   https://sketchfab.com/3d-models/albine-vampire-96dc3c5227f746ab988e8fcbdb3f611b
   Why: bat ears and bat muzzle, a sculpted **open snarl with a full set of fangs**, long clawed hands, big membrane
   wings rooted on the back (separate from the arms: six limbs), lean demonic body. It is pale ("albine"): we regrade it.
   **Check on download (17c):** full body with legs and feet (not a bust); wings are a separable part or at least
   cleanly selectable; no AI signs (README backlog 17). If it fails any of these, use pick 2.
2. **Second pick: "Bat Demon" by Mulberry_Bill**, Sketchfab, CC-BY 4.0, 227,222 faces, 1 material, no rig, 2021-04-09,
   https://sketchfab.com/3d-models/bat-demon-8cb88b6f02c549ee812e092a2e948e1c. Full-body gargoyle-like bat demon with
   wings. Single texture: the artist builds the skin/membrane materials from it plus CC0 maps. If its mouth is closed,
   open it into a static snarl in the mesh (see Fangs).
3. **Fallback (two sources, route 3):** body **"Vurdalak" by sanyaork** (CC-BY 4.0, 14,258 faces, Substance textures,
   2021, https://sketchfab.com/3d-models/vurdalak-fed083e2a9ef4e8db3f0af8aa1a2948e: emaciated, long-clawed, open fanged
   mouth; its own rig is discarded and it is re-rigged on Mixamo) + wings **"Demon Wings" by Sleepingcattoo**
   (CC-BY 4.0, 2,508 verts, 10 bones, 2025, https://sketchfab.com/3d-models/demon-wings-414470cebc6a471ba72ada2ba3f5a7ae;
   plain black, so the artist paints the membrane texture). Each credited on its own.
- Wings in route 2/3: split the wings off before Mixamo; rig the body alone; reattach the wings on <= 6 bones per wing
  (root on Spine2, upper arm, forearm, 3 digit struts), membrane weighted to the struts; the clawed thumb at the wrist
  is rigid on the forearm. Joints: 52 body + 12 wing = 64 (V1). Keep 3 joints per finger for the claws.
- Download per 15a/F11: token via `read -s`, never stored; archive into its own new empty folder; nothing executed.
  Raw Mixamo files only in the private art folder.

Rejected while searching (for the record): "Vurdalak VampireBat" and "Ghoul Vampire" by maiacoimbra69 (no textures,
bulk same-day uploads with marketing copy: AI signs), annasibnumer wing pairs and "Winged humanoid creature vampire"
(Rodin/createdwithai), "Bat hybrid" by 6Primeval9 ("generated"), s8819296 uploads (AI dumps), klrxyz (AI), "Vampire
Lord - Elder Scrolls Villain", "Witcher 3: Fleder"/"Witcher Bruxa", Castlevania rips, Man-Bat/Batman uploads (DC IP),
"Gargoyle Creature" (NC licence), "Stalker" by CalWhite (a quadruped, 2M faces).

### Fangs and jaw

**Static open snarl, no jaw bone** (saves a joint; 64 of 65). Pick 1 and the route-3 body are sculpted open. Pick 2, if
closed, gets its lower jaw opened once in the mesh (rest pose). Fangs: two long upper canines plus a lower pair and a
row of smaller sharp teeth, yellowed ivory, gums dark red, all visible from 3/4 front at Menagerie distance.

### Look

- **Shape:** gaunt, sinewy, hunched predator; bat ears taller than the skull top; flat bat nose or short muzzle; long
  arms, claws 8-12 cm on the hands (clawed feet if the source has them). Large leathery wings with a hooked thumb claw
  at each wing-wrist and ragged trailing edges with a few torn holes.
- **Clothes (built by the artist, sources are nude):** torn human clothes fitted to the body in Blender (shrinkwrap
  shell, rigged with the body before Mixamo so it is weighted with it): dark trousers ripped off at mid-shin with ragged
  hems and a knee tear; a shirt in tatters (torn open over the chest, one sleeve gone, rags hanging from the other);
  slits at the back where the wings come out. No coat tails below the knee, no cape, no armour, belts or straps beyond
  a plain belt. Fabric from a CC0 photo-scanned texture (ambientCG/Poly Haven fabric), credited; torn holes and hems as
  an alphaTest cutout on the cloth material.
- **Palette:** skin ash grey to charcoal with a cold umber undertone (base ~#5e5856, recesses ~#2e2a2b), **no blue or
  purple skin** (Night Stalker), not the pale albino of the source, not the wendigo's bone white. Cloth near-black and
  dirt brown (~#1c1a19 / #2e2620), one faded oxblood tone allowed on the shirt. Wing membranes dark (~#2a2224), the thin
  areas between struts lighter red-brown (~#5a2e28) painted in, **no translucency**. Claws dark horn, tips paler.
  Eyes dull red with a wet highlight; **no glow** anywhere, eyes included.
- **Blood:** deep red (dried ~#3e0a0c, fresh ~#6e0f12) around the mouth and chin, down the throat and chest, on the claws
  and fingertips, splashes on the shirt. Fresh blood may look wet (roughness 0.25-0.35, in the roughness map only);
  never cartoon red, never bright orange-red, never emissive.
- **Materials (V5, <= 4):** skin (incl. claws, wing bones and struts), cloth (alphaTest tears), wing membrane
  (alphaTest >= 0.5, double-sided, never alpha blend), mouth/eyes (teeth, gums, eyes). Skin roughness 0.65-0.8 with pore
  and vein detail in the normal map, cloth 0.85-0.95, membrane 0.6-0.7 (leathery, faint sheen), teeth 0.4, eyes 0.15.
  Grimy and matte; nothing plastic.
- **Readability:** under the standard Menagerie light the face, claws, clothes and wing struts must read. Keep the skin
  value above the cloth value so the body separates from the clothes; never a black blob.
- **Scale:** 1.9-2.1 m to the top of the head standing (ears may add ~0.1 m). Folded wings: peaks 0.25-0.4 m above the
  shoulders, tips above the ankles (never dragging on the floor). Flared span 3.2-4.0 m. Next to Bloodreaver it stands a
  little taller once the wing peaks count; next to the wendigo (2.4 m) it is shorter.
- **Game camera (top-down, ~75 px):** walk shows two folded wing peaks above the shoulders (so it isn't Bloodreaver);
  hiss shows a wide bat outline. LOD wings are cards/locked vertices on the single atlas (V3/V5).

### Clips (V4 names exactly; Mixamo clip = first choice, alternative in brackets)

| Name | Kind | Label | Source clip | Wing pose (17d) |
|---|---|---|---|---|
| `idle` | gait | - | Mixamo "Zombie Idle" (hunched breathing idle) | wing-wrap: drawn around the body like a cloak, slow breathing sway |
| `walk` | gait, required | - | "Sneak Walk" (or "Crouched Walking"; the one the fae didn't take; no Mutant clip, those are the wendigo's) | folded against the back, small counter-sway |
| `run` | gait | "Lope" | "Zombie Running" (low, hunched) | folded flat like walk (changed in 17d), small rise and fall with the stride |
| `attack` | required | "Claw rake" | "Zombie Attack" (or "Mutant Swiping") | flared on the wind-up, sweeping forward on the strike |
| `hit` | required | - | "Hit Reaction" (or "Zombie Reaction Hit") | thrown out wide, then refold |
| `die` | required | - | a fall forward or to the side ("Zombie Dying" variants, "Dying"); not a backward fall that crushes the wings out of sight | spasm open, then crumple on the floor beside/over the body |
| `bite` | action | "Feed" | "Zombie Biting" | half-open, curling forward around the prey |
| `hiss` | action | "Hiss" | "Zombie Scream" (or "Mutant Roaring"; not the wendigo's Shriek clip) | flared wide at the peak, fangs bared |
| `pounce` | action | "Pounce" | "Mutant Jump Attack" (or "Jump Attack"); ends on the floor | flared during the leap, snap folded on landing |
| `rise` | action | "Rise" | "Zombie Stand Up" (from lying on the back) | flat on the floor, push up, unfold and fold |
| `dash` | action | "Dash" | a fast lunge or dodge ("Standing Dodge Left/Right", "Dodging") | swept back, folded tight |
| `ash` | code effect | "Die to ash" | plays `die`, then dissolves to ash (17f) | as `die` |

- Mixamo "Flying" (horizontal Superman pose) is **banned**. Flight uses "Floating"; if it reads as swimming or limp
  (legs paddling, arms flopping) and no other upright Mixamo hover exists, flight is dropped and 17e says why.
  The flight layer reuses `airborne.ts` with `wings = false` (the arms are not its wings). Grounded by default, not `flies`.
- No props: `prop` unset; every attack is claws or teeth. No green life drain (Bloodreaver's).
- Feet planted in walk/run (pace from planted feet), hips within +-0.15 m of rest in walk/attack/hit, nothing through
  the floor in die/rise/pounce/land. Root motion stripped where the Menagerie needs it in place.
- Future vampire mode (recorded, not built): `bite` = heal, `rise` = spawn, `pounce`/`dash` = gap closers,
  `fly` = crossing terrain, `hiss` = fear/taunt.
- Ash (17f): dark grey matte ash, no sparkle, no glow, no embers; the body dissolves from the extremities and leaves a
  low ash pile that fades. Also on /effects.

### What stays temporary

Nothing in the Menagerie entry. Bat form dropped (follow-up). The vampire game mode is a later plan.

### Review shots (artist provides; 17c2 early, 17g full)

1. Beside Bloodreaver and the wendigo, same camera, full height (height, palette, clearly a different creature).
2. Head close-up 3/4 front (bat ears, muzzle, fangs, blood) and a hand close-up (claws, blood).
3. Full body front and back, wings spread (torn clothes, wing slits, membrane holes, thumb claws).
4. Each clip mid-motion with the wings in their pose (table above); die final pose from the side at floor level; ash apart.
5. Flight upright, side view (if built).
6. Game LOD at ~75 px top-down in walk (folded peaks) and hiss (flared), alone and in the 100-crowd.
7. Perf readouts per V9.

### Done means

1. Reads as a demonic part-bat vampire: bat ears, bat muzzle, fangs visible in a static snarl, long claws, membrane
   wings with clawed wing-fingers; not a human with wings, not a Night Stalker copy (no horns, no blue-purple skin, no armour).
2. Torn human clothes: ripped trousers and a shirt in tatters, cut-out tears; nothing below the knee at the back that
   fights the wings or legs; no cape, armour, tech or weapon.
3. Palette dark: ash-grey/charcoal skin, near-black cloth, dark membranes with red-brown thin areas; no glow anywhere.
4. Blood deep red on mouth, chest and claws, wet allowed; never cartoon red or emissive.
5. Under the standard Menagerie light face, claws, clothes and wing struts read (no black blob); skin lighter than cloth.
6. Membranes are alphaTest cutouts (ragged edges, holes), double-sided, no translucency, no alpha-blend sorting errors.
7. Height 1.9-2.1 m standing; folded peaks above the shoulders, tips never on the floor; flared span 3.2-4.0 m.
8. Wings move in every clip as in the table: wrapped at idle, folded in walk and run, flared in hiss and the
   attack wind-up, thrown out on hit, crumpled on the floor after die. Never rigid, never stretched into spikes, never
   through the body or floor.
9. Walk, attack (Claw rake), hit and die play, plus idle, run and at least three of Feed, Hiss, Pounce, Rise, Dash.
10. Feet planted in walk/run; nothing through the floor; die ends lying on the floor.
11. Flight, if built: upright hover with flapping wings, takeoff and land with feet on the floor at start/end; never
    horizontal. If dropped, the reason is written here.
    17e dropped (artist, 2026-12-10): Mixamo "Floating" (id c9c6d01a, "Floating In Air Flailing Arms", 3.6 s) was
    downloaded on the vampire rig and previewed (review/f17e-floating.png). The spine passes (6-9 deg from vertical), but
    the legs pedal: the knees swing 15-110 deg each half cycle (limit 15 deg) like a running or treading stroke, the feet
    stay level instead of hanging toes down, and the arms flail. No other Mixamo hover passed the brief (the other
    "floating" hits are static "Dynamic Pose" stills, plus the rejected "Treading Water").
12. "Die to ash" ends in dark matte ash; plain `die` keeps the crumpled wings.
13. Game LOD at ~75 px: two wing peaks above the shoulders in walk, wide bat outline in hiss; not a dark blob.
14. /credits names every source (model(s), fabric texture, Mixamo), author, licence, URL and what we changed.
15. Bloodreaver, the Harpy and the fae are still in the Menagerie with their buttons; V9 numbers recorded (17h).

### Live review 17c (2026-12-10, art-director, matchmaker-frontend 8badfac8b7f9)

PASS for the 17c/17c2 items (wings are 17d's). Bat ears, bat muzzle and open snarl read; claws on hands and feet;
dark ash-grey skin lighter than the near-black cloth; membranes are cutouts with ragged edges and holes; no glow; LOD
keeps the same shapes. Notes carried into 17d: (a) light skin patches showing through the sleeve rags and trouser
tears read as camo blotches, not tears; (b) no clean claw close-up yet (c6); (c) the face shot is a crop because the
camera aims at mid-body, and the chest reads almost black from the front-shade side; (d) wings stand up like sails or
hang like a cloak in stand/walk/hiss: 17d.

### 17d brief: wing motion (code-made, `vampireWings.ts`)

Route 2 layer per plan 17d and V6: pure module, tested like `centaurClips.ts`. Per clip a wing pose curve built from
five key poses (wrap, fold, flare, flinch, crumple; flap only for 17e), **quaternion rotation tracks on the 12 wing
bones only**, <= 30 keys/s, built once per clip at model load and merged into the shared AnimationClip every clone
reuses; nothing per frame or per instance. Vitest: all clips built in <= 20 ms. Body tracks stay the Mixamo clips.

Pose per clip (replaces the "Wing pose" column above where they differ):

| Clip | Wing pose |
|---|---|
| `idle` | **wing-wrap**: wings forward around the body like a cloak, tips in front of the shins (above the ankles), slow breathing sway (+-3 deg, ~0.25 Hz) |
| `walk`, `run`, `dash` | **folded flat** against the back: digit struts closed along the forearm, wing-wrists form two peaks 0.25-0.4 m above the shoulders, tips above the ankles; small counter-sway with the stride (+-4 deg). From behind it must read as folded bat wings (wrist peaks, strut lines, gaps at the sides showing the legs), **never a cloak or a wall, also in the crouched clips** (Sneak Walk, Zombie Running): fold tighter in, not down, when the spine bends |
| `hiss`, `attack`, `pounce` | **flared**: span 3.2-4.0 m wingtip to wingtip, struts spread so the membrane is taut with its holes visible; hiss holds the flare at its peak (>= 0.5 s), attack flares on the wind-up and sweeps forward on the strike, pounce flares in the leap and snaps folded on landing |
| `hit` | **flinch**: thrown out and up (~half span) in the first 0.15-0.25 s, then refold to the fold pose by the clip end |
| `die` | **crumple**: a short spasm open, then the wings fall with the body and end limp on the floor beside/over it: membrane on the ground (within 0.05 m, never below), struts bent, not spread flat like a rug and not standing up |
| `bite` | half-open, curling forward around the prey |
| `rise` | starts crumpled on the floor (as die's end), pushes, half-opens, ends in the fold pose |

- Blend into and out of each pose over 0.15-0.3 s; looping clips (idle, walk, run) loop seamlessly (first key = last key).
- Angle limits per wing bone (in the module, tested): no strut bent backwards past the forearm, no wing through the
  torso, head or legs in any pose, no stretched/spiky membrane (struts may not cross).
- **Sleeve rags and tears (note a):** give the cloth cutouts a ragged, frayed alpha edge (torn threads, irregular
  outline from a CC0 fabric-tear or noise mask) and darken the skin seen through the tears (shadow/dirt in the skin
  texture under them), so they read as torn cloth, not camo blotches.
- **Size budget (CTO):** cut the long full-model clips `die`, `pounce`, `rise`, `hiss` to <= 40 KB each with resample
  tolerance 5e-4 to 1e-3 (only those four; others stay at 1e-4); full .glb <= 2.3 MB after the wing tracks are in;
  no visible pops or foot slide from the coarser resample (check die and pounce landing).
- **Review shots (artist, `scripts/art-image.sh`):** each clip at its pose moment (idle, walk, run, hiss peak,
  attack wind-up and strike, hit flinch, die end at floor level from the side, rise start); walk and run **from
  behind** (fold check); hiss from the front (span); a **clean claw close-up** (note b, c6: hand filling the frame,
  claws, horn colour, blood); a **head close-up framed on the head**, not a crop of a mid-body shot (note c); LOD at
  ~75 px top-down in walk and hiss.

### 17d Done means

1. Idle: wings wrapped forward around the body like a cloak, tips above the ankles, slow sway; nothing through the body.
2. Walk/run/dash: two wing-wrist peaks 0.25-0.4 m above the shoulders, struts folded, tips off the floor; from behind
   it reads as folded bat wings, not a cloak or sails, also while crouched.
3. Hiss, attack wind-up and pounce leap: flared, span 3.2-4.0 m, membrane taut with holes visible.
4. Hit: wings flinch out and refold within the clip.
5. Die ends with wings crumpled on the floor beside/over the body, none below the floor, none standing up.
6. No wing through body, head, legs or floor in any clip; no spiky stretched membrane; loops have no pop.
7. Sleeve rags and trouser tears read as torn cloth (frayed edges, dark skin under), not camo blotches.
8. Claw close-up and head close-up are clean, framed shots: claws dark horn with paler tips and blood; fangs visible.
9. LOD at ~75 px: walk shows two peaks above the shoulders, hiss a wide bat outline.
10. Size: die/pounce/rise/hiss each <= 40 KB, full .glb <= 2.3 MB, gate passes; no new foot slide from the resample.
11. Vitest: wing tracks in every clip, rotation only, <= 30 keys/s, poses per the table, limits held, build <= 20 ms.

### Review 17d (2026-12-10, art-director, 0defccf, matchmaker-frontend d9ae492dab5c): FAIL

PASS: 1 idle wrap, 3 hiss and claw-rake flare (taut, holes, span in range), 4 hit, 5 die crumple (one tip still
points up, minor), 7 tears frayed with dark skin under, 8 claw and head close-ups clean (pale claw points too small
to read at Menagerie distance: note, not a fail), 9 LOD. 11 trusted to Vitest.
FAIL: (2) walk/run still read as half-open sails: struts spread, membrane open in a wide V from behind and in the
Menagerie walk; fold the struts along the forearm, peaks 0.25-0.4 m, gaps at the sides showing the legs.
(3/6/10) pounce: the body turns upside down in the leap (d17-pounce, d17-side), wings trail like a tail instead
of flaring, and the leap leaves the Menagerie frame; compare against the source clip at 1e-4 (a flip from the coarse
resample is a pop) and flare the wings in the leap; then check die and pounce landings for foot slide.
Also update the Menagerie note "wings folded for now".

### Review 17d round 2 (2026-12-10, art-director, 118dc28, matchmaker-frontend 7c6e838e346c): PASS

Walk/run fold closed along the forearm, peaks above the shoulders, legs visible from behind (e17-all, m17e-a-Walk).
Pounce is a crouched tuck, not a flip; wings flare wide in the leap and the body stays in view (tips touch the frame
top: fine). Die wings lie on the floor beside/over the body. Menagerie note updated. Pounce touchdown slide
(7-12 cm, in the source clip, not from the resample) goes to 17h IK bake. Notes for 17g: one die wing still arcs
~0.3 m off the floor in e17-die; claw points still too small to read at Menagerie distance.

### Live review 17d (2026-12-10, art-director, matchmaker-frontend 9b6143f59e10): PASS, framing fix in 17e

Wings live as briefed: wrap at idle, closed fold with two peaks in walk/run, wide taut flare with holes in hiss,
claw rake and pounce, flinch on hit, crumpled on the floor after die (vd-high-Die-2). No regressions. **Framing (fix in
17e, Done means 9):** die and rise drift ~2-3 m and end half out of the bottom-left of the default view
(vd-high-Die-long3, sheet4/5), dash leaves the left edge, and the flared tips in hiss/claw rake/pounce are cut by the
top and right edges. The owner judges in the Menagerie, so the default view must show the whole pose. 17e needs a
wider fit for the hover anyway, so the fix goes there, not in a new step.

### 17e brief: optional upright flight (`fly`, `takeoff`, `land`)

> **17e dropped** (artist, 2026-12-10): Mixamo "Floating" (id c9c6d01a, "Floating In Air Flailing Arms", 3.6 s) was
> downloaded on the vampire rig and previewed (review/f17e-floating.png). The spine passes (6-9 deg from vertical), but
> the legs pedal: the knees swing 15-110 deg each half cycle (limit 15 deg) like a running or treading stroke, the feet
> stay level instead of hanging toes down, and the arms flail. No other Mixamo hover passed the brief (the other
> "floating" hits are static "Dynamic Pose" stills, plus the rejected "Treading Water").
> Built instead (framing only): the Menagerie camera follows a clip's hips drift past a 0.3 m dead zone, and a
> winged character is fitted to the widest pose of all its clips (menagerieScene.ts, menagerieCharacter.ts).
> **17e fix round 1 (2026-12-11):** the verify of 97987f7 found Feed's near wing 1.9 s below the bottom edge (NDC
> -1.14): the hips-centred box fit (0.6 x diagonal) ignored perspective, and Feed lunges at the camera. Now the reach
> is a lathe profile (farthest vertex from the hips per 0.25 m height slice, all clips, 9 poses each), so it holds for
> any facing, and `reachFit` (menagerieLogic.ts) solves the smallest span that keeps every slice's rim, grown by
> 0.45 m (the 0.3 m drift dead zone + follow lag), inside 92% of the frame, perspective included, choosing the
> look-at height too (the camera looks down, so the near low side binds): vampire span 4.27 -> about 4.8. Local run
> (1400x900, high and low): no frame out of view in any clip; Feed's lowest point NDC -0.71 (was -1.14), widest -0.93.
> The camera's drift share now eases back (rate 2.5/s) when a clip ends or the hips snap back (Pounce, Dash,
> Hiss): peak camera speed after a 2 m snap ~2.7 m/s, was 11.6. measureReach skins the vertices itself (bone matrices,
> <= 1500 sampled per mesh): about 90-120 ms once per session on the Mac for the full model, 30-40 ms for the game
> LOD (was ~560 ms with Box3 precise bounds). Other creatures have no reach and keep their framing.

**Hover source: Mixamo "Floating"** (upright, legs hanging, slow arm drift). Not yet downloaded by any step (the
wraith brief names it too, unbuilt), so the artist's **first act is to confirm it exists** in Mixamo search on the
vampire rig and preview it. Accept only if: spine within 25 deg of vertical the whole loop, legs hang with toes down
(knee swing <= 15 deg, no paddling), arms drift with claws forward, no swimming stroke. **Rejected as sources:**
"Flying" (Superman pose, banned), "Treading Water" (swimming), "Falling Idle" (flailing: reads as falling), any
code-only body pose. If "Floating" is missing or fails the check, **flight is dropped**: write "17e dropped: <reason,
what was previewed>" here and in Done means 11 above, remove the fly/takeoff/land rows, still do the framing fix, deploy.
Takeoff: "Jumping Up"; land: "Falling To Landing" (or "Hard Landing"), as in the clip table.

**Wing flap (`vampireWings.ts`, new pose `flap`, rotation only, built once at load, <= 30 keys/s):**
- Cycle ~1.2 flaps/s, rounded so the `fly` loop holds a whole number of flaps (e.g. 4.0 s clip = 5 flaps); first key =
  last key, no pop at the loop.
- Downstroke ~55% of the cycle: struts spread, membrane taut, tips from ~60 deg above to ~40 deg below horizontal,
  span at mid-downstroke 3.2-4.0 m. Upstroke: struts half-closed along the forearm (membrane slack, bat-like, not a
  rigid paddle), wrists lead. Never through the head or body, struts never cross.
- Body answers the beat: hips rise 5-8 cm on the downstroke, sink on the upstroke (in phase, not floaty drift).
- Moving in `fly`: forward body pitch <= 25 deg (never horizontal), same flap.

**Takeoff (1.0-1.4 s):** crouch 0-0.3 s with wings flaring up; first big downstroke 0.3-0.55 s and the feet leave
the floor on it (never before); second downstroke ~0.75-0.95 s; ends at hover height in the `fly` first pose. Feet
flat on the floor, no slide, until liftoff.
**Land (1.0-1.4 s):** wings cupped forward to brake, legs reach down, feet touch at ~65-75% of the clip, knees bend to
absorb, wings snap to the fold pose by the end (blends into idle's wrap). Nothing through the floor; feet slide
<= 3 cm after touchdown.
**Height:** the climb (code altitude or Hips translation, one source, not both) syncs with the clip: feet off the floor
only from the first downstroke, back on it at touchdown. Hover with the feet 0.8-1.3 m above the floor (lower than the
dragons' scaled altitude, so the creature stays in view and reads as hovering, not gone).

**Menagerie:** `fly` is a gait button "Fly" next to walk/run; the creature starts grounded (not `flies`). Fly from the
ground plays takeoff, then the `fly` loop; walk/stop from the air plays land first. "Take off" and "Land" also stand
as action buttons. Attack/hit while flying are not required (grounded clips may land first).

**Framing (17d live notes):** at the default Menagerie camera every vampire clip keeps the whole body in view and the
flared wings at most touching the edges (cut <= ~10% of the span): hiss, claw rake, pounce, hover at mid-downstroke,
takeoff top, and the end poses of die, rise, dash and land. How is the artist's choice (fit the camera to the
creature's largest clip bounds, follow the hips on one-shots, or cap the root drift in die/rise/dash to <= 0.5 m from
the start); other creatures' default views must not change except to fit better.

**Tech (CTO V7):** the flight layer reuses `airborne.ts` with `wings = false`; anything that runs per frame (flap
phase, altitude, hip sync) uses module-level scratch `Vector3`/`Quaternion`, no `new` per frame or per instance.
Load-time clip building (like `overHover`) may allocate. Vitest: spine within 25 deg of vertical through `fly`, feet on
the floor at the start of `takeoff` and the end of `land`, `fly` loops seamlessly, flap rotation-only <= 30 keys/s.

**Size:** fly/takeoff/land each <= 40 KB (resample tolerance up to 1e-3 like 17d's long clips); full .glb <= 2.3 MB;
game LOD <= 600 KB and carries `fly`. Only if 600 KB fails after the cut-down may `takeoff`, then `land`, be left out of
the LOD, named in the `ALL_CLIPS` reason string. Gate must pass.

**Review shots (artist, `scripts/art-image.sh`, plus live Menagerie default view):** `fly` side view at mid-downstroke
and top of upstroke; `fly` from the front (span) and from behind; takeoff at liftoff and at its end; land at touchdown
and its end at floor level from the side; default-view frames of hiss, claw rake, pounce, die end, rise end, dash end,
fly; LOD at ~75 px top-down in `fly`; full and LOD sizes from the gate.

### 17e Done means

1. "Floating" confirmed and used; or flight dropped with the reason written here (then only 9 and 10 apply).
2. `fly` hovers upright (spine within 25 deg of vertical, pitch <= 25 deg moving), legs hang toes down, no swimming
   or paddling; never the Superman pose.
3. Wings flap in a full bat cycle: taut spread downstroke, half-folded upstroke, span 3.2-4.0 m; body bobs with the
   beat; loop has no pop; no wing through the body, no crossed struts.
4. Takeoff: crouch, feet leave the floor on the first downstroke (no hanging in the air before a beat), ends in the
   hover; no slide before liftoff.
5. Land: wings brake, feet touch and stay (<= 3 cm slide), nothing through the floor, wings end folded.
6. Hover height feet 0.8-1.3 m; grounded by default; "Fly" gait plus "Take off"/"Land" buttons work in the Menagerie.
7. LOD at ~75 px in `fly`: wide flapping bat outline, not a blob.
8. Sizes: new clips <= 40 KB each, full <= 2.3 MB, LOD <= 600 KB with `fly`; only takeoff, then land, may be missing.
9. Framing: at the default view, die/rise/dash end poses fully in view; flared wings in hiss, claw rake, pounce and fly
   at most touch the edges.
10. V7 held (no per-frame allocation); Vitest per the Tech list; 17d items unchanged (wrap, fold, flare, crumple).

### Review 17e (2026-12-10, art-director, commit 97987f7): PASS

1. PASS (dropped): f17e-floating shows knees pumping to hip height and arms flailing, a running/treading stroke;
   the reason is written in the 17e brief and Done means 11. Flight stays out until an upright, legs-hanging hover exists.
9. PASS: at the default view hiss, claw rake and pounce (0.9 s) keep both flared wings inside the frame with margin;
   die ends lying fully in view, centred; rise and dash return to centre (n17e-frame, n17e-*-<clip>). The follow is
   continuous past the 0.3 m dead zone and damped (exp, 6/s), so no jump or jitter by design.
10. PASS: 17d wrap, fold, flare and crumple unchanged in the frame sheet. Review note: the plain n17e-<clip>.png shots
   all show Walk (the clip click hadn't landed); use the -<clip> suffixed ones.

### Redo 17R: human vampire in people clothes (brief 17Ra, 2026-12-11)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#step-17r-in-detail-vampire-redo-human-base-planned-2026-12-11),
> 17Ra brief -> 17Rb look checkpoint (idle, walk, attack, hit, die) -> 17Rc review (clothes gate) -> owner OK ->
> 17Rd extra clips -> 17Re review -> 17f ash, 17g, 17h. Written 2026-12-11 (art-director, mode=brief).
> **This part overrides Source, Fangs, Look, Clips and Done means of the Vampire section above where they differ.**
> Still valid from above: owner's words, inspiration rule (Night Stalker = mood only), wing membranes, blood colours,
> no glow, no props, ash (17f), future-mode notes, the 17d wing poses per clip, the 17e framing. Limits: V1-V10 as is.

#### Owner's words (2026-12-11, verbatim)

- "this is terrible. its just a bat with human feet animations. i asked for a human with bat characteristics, not a
  bat with bad animations"
- "if you can't dress the vampire in people clothes, then you have missed the mark"
- Still the target (2026-12-10): "a demonic type of vampire with wings and human clothes. it should feel like it's part
  bat, and have wings that animate ... dark ... teeth, claws, maybe torn clothing, blood ... it IS a weapon".

**What went wrong:** the Albine source is a bat-beast (bat head, muzzle, beast body) with rags shrink-wrapped on.
The redo starts from a **man who is already dressed**; the bat is added in small, readable traits.

#### Source (picked; checked 2026-12-11 via the Sketchfab API and thumbnails)

1. **Primary: "Eric Rigged 001 - Rigged 3D Business Man" by Renderpeople**, Sketchfab, **CC-BY 4.0**, downloadable,
   20,542 faces / 10,353 verts, 1 material, diffuse + normal + alpha maps (8k), rigged, published 2020-05-14,
   22k downloads. https://sketchfab.com/3d-models/eric-rigged-001-rigged-3d-business-man-a46bc9f67aaa415bb4f3241eef900e7f
   (uid a46bc9f67aaa415bb4f3241eef900e7f). A photogrammetry scan by the studio that sells it (their own work, not AI,
   not a rip). Full body A-pose, head to shoes: **white long-sleeved shirt** (turned-down collar, button placket,
   cuffs), **dark buttoned waistcoat** (front buttons, back panel), **dark trousers** with belt, **leather shoes**,
   necktie. The garments are the scanned outer surface: real folds, collar, lapel edges and hems in the geometry, seams
   and buttons in the texture and normal map. Nothing painted on bare skin. Why: shirt + waistcoat + trousers is the
   period silhouette (reads 1890s once the tie is gone) and realistic, not cartoony; low poly; a lean build.
   Changes: tie removed (collar open, placket repainted), shirt sleeves torn off ragged at mid-forearm (claws show),
   cuffs gone, back slits for the wings, regrade (palette below). Shoes stay (they read as boots-dark at distance).
2. **Second: "Western Cowboy (Rigged)" by stevedaman**, Sketchfab, CC-BY 4.0, 35,370 faces, 1 material, 2022,
   8.4k downloads, https://sketchfab.com/3d-models/western-cowboy-rigged-160bf043b71c458984c81c717b7483c9. Full body:
   button-front collared shirt with sleeves, belt, trousers, boots. Remove hat, holsters and guns (no weapon); plaid
   regraded to near-black so it reads as a dark shirt, not a lumberjack. Decimate to the budget.
3. **Third: "Sea Naval Officer" by rakshaan**, Sketchfab, CC-BY 4.0, 15,516 faces, 1 material, 2018,
   https://sketchfab.com/3d-models/sea-naval-officer-17b60fbfe4914df3a7bad03e54b37780. Full body: frock coat with
   lapels and turned cuffs, **laced** shirt, trousers, tall boots. Tricorn removed; coat recoloured near-black/oxblood;
   coat tails cut above the knee with a torn hem (clipping rule). Simple texture: add CC0 fabric normal detail.
4. **Fallback (no dressed source passes): body + clothing set.** Body "Male Body" by Dessen (CC-BY 4.0, 20,764 faces,
   clean quads, untextured, 2018, https://sketchfab.com/3d-models/male-body-15a422001834483c9750ce6117d59cc1) +
   clothes **"Merchant's Clothing Free" by Red_Ilya** (CC-BY 4.0, 10,302 faces, 1 PBR material, 2021, 2.5k downloads,
   https://sketchfab.com/3d-models/merchants-clothing-free-8179436ddc934b409efaa9abeb906e1a): collared linen shirt
   with full sleeves, buttoned waistcoat, breeches, buckled boots, all separate geometry. Fit the clothes to the body
   (scale, Shrinkwrap only where it floats), delete the body faces hidden under cloth (keep head, neck, hands; no
   poke-through possible), join into one mesh and send that to the Mixamo auto-rigger so the clothes are weighted with
   the body. Skin painted ash by the artist (CC0 detail normal). Each source credited.

**Check on download (artist, 17Rb), for whichever pick is used; report each line:** legs and both feet present (not a
bust or half body); garments have their own silhouette volume (collar stands off the neck, waistcoat edge, trouser
hems, a gap at the sleeve opening); no "Meshy/Tripo/Rodin/AI" in the archive; no Daz, Fuse, MetaHuman or game-rip
base named in the archive or textures (their licences forbid redistribution); licence on the download page still
CC-BY 4.0 or CC0. Download per F11 (token via `read -s`, archive in its own new empty folder, nothing executed). If a
pick fails one line, move to the next pick and say why.

Rejected while searching 2026-12-11 (for the record): "Man In Coat" (saitam_ha) and "old man in coat" (kasit), both
built from Adobe Fuse library garments (not the uploader's original work); "Elegant Vampire Lord" (galaxyabundant) and
"Fantasy Villager" (790-880k-face sculpt dumps, no textures: AI signs); restore50 "Gentleman in a ... waistcoat/overcoat"
(2026 bulk uploads, AI style); "Victorian Gentleman by Tripo" (AI); jekelon 17th-century townsman (states AI); "Arthur
Morgan rigged" (RDR2 rip); "Dracula" (mansuorsrt: a nude body); "Old Hunter" (Blue-Spirit: masked face, a Bloodborne
hunter look, long coat); "Lumberjack A pose" (kilt, bare chest); Svend tunics (barefoot tunic); "Worker Man Rigged"
(shirtless); "Vampire Lord" (sleepwalker77: a bat gargoyle again); "Nosferatu" (4k faces, film likeness); "Peasant"
(jubabuba2512: Garry's Mod hooded tunic).

#### Rig and joints (V1)

Discard the source rig. Mixamo auto-rig of the joined body+clothes mesh (wings off), prune to 52 joints (3 per finger
for the claws), then the 12 wing joints (root on Spine2, upper arm, forearm, 3 struts per wing) = 64. A jaw bone would
make 65 (allowed, no more). Raw Mixamo files only in the private art folder.

#### Bat traits (added to the human)

- **Wings:** reuse the **Albine wing mesh and its 12-bone wing rig** (already cut out, painted, rigged, and passed 17d
  with `vampireWings.ts`). Detach wing mesh + wing bones + weights from the parked Albine file, reattach the two roots
  on the new Spine2 at the shoulder blades, 6-9 cm apart from the spine, scaled so the flared span is 3.2-4.0 m on a
  1.85-1.95 m man. The wings come **out through two vertical slits** (12-18 cm) in the back of the waistcoat and shirt,
  torn edges (alphaTest) with a little dark blood around them. `vampireWings.ts` is retuned only for the new rest pose.
  Backup: "Demon Wings" by Sleepingcattoo (above) if the Albine wings will not sit on a human back. Credit: "Albine
  Vampire by Pebegou (wings only)".
- **Claws:** the fingers stay human but long and bony; each finger ends in a dark horn claw 7-10 cm (curved, pale
  tip), weighted to the last finger joint so it moves with the finger, never stretches. Thumbs too. Big enough to read
  at Menagerie distance (17d note: the old points were too small). Fingernails dark at the base. Feet stay in shoes.
- **Fangs:** **static snarl, no jaw bone** (64 joints). Sculpt the lips parted and pulled back once in the rest pose:
  two long upper canines (3-4 cm) over the lower lip, smaller lower fangs, a row of sharp teeth, dark gums, a dark
  mouth interior. Visible from 3/4 front at Menagerie distance. A jaw bone (65th joint) only if the artist wants hiss
  and bite to open the mouth: then the mouth interior must be built and the snarl still shows at rest.
- **Ears (optional, recommended):** the human ears drawn up into a point (tip 3-5 cm above the normal ear top), not bat
  ears, not taller than the skull.
- **Face:** a human face made gaunt and demonic: sunken cheeks and eye sockets (normal map and a light sculpt),
  darkened sockets, dull red irises with a wet highlight (no glow), dark grey-violet lips, raised dark veins at the
  temples and neck. Hair: keep short, dark, slicked back (alphaTest cards >= 0.5 on the mouth/eyes material, never
  blend). No muzzle, no snout, no bat nose, no horns.
- **Torn and bloody on top of the real garments:** shirt sleeves ragged at mid-forearm, the collar open with the top
  of the shirt torn down to the sternum on one side, a claw-tear across the waistcoat front (3 parallel slashes), the
  trouser hems frayed and one knee torn. Tears are alphaTest cutouts on the cloth with frayed edges and shadowed skin or
  lining under them (no light skin patches that read as camo, 17c note). Blood (README colours) on mouth, chin and
  throat, down the shirt front, on the cuffs/forearms and the claws, splashes on the waistcoat. Never cartoon red.

#### Look

- **Palette (skin lighter than every garment, so the man separates from his clothes):** skin pale ash ~#8a837f, recesses
  ~#3e3839, cold, no blue or purple, no living pink. Shirt dirty ash-grey ~#5c5650 (was white: dull it, it must still
  read lighter than the waistcoat). Waistcoat near-black ~#1c1a19 with a faint oxblood weave ~#3a1a1a and dull dark-brass
  buttons. Trousers charcoal ~#262220. Shoes black leather, scuffed. Wings dark membrane ~#2a2224 with red-brown thin
  areas ~#5a2e28 (as built). Blood dried ~#3e0a0c, fresh ~#6e0f12.
- **Materials (V5, <= 4):** skin (body, claws), cloth (shirt, waistcoat, trousers, shoes on one atlas, alphaTest tears),
  wing membrane (alphaTest, double-sided), mouth/eyes/hair. Roughness: skin 0.6-0.75, shirt 0.85-0.9, waistcoat 0.7-0.8
  (a faint woven sheen), trousers 0.85-0.95, shoes 0.45-0.6, fresh blood 0.25-0.35 in the roughness map only. Textures
  WebP <= 1024 (from the 8k scan maps; keep the cloth normal detail: seams, buttons, folds must survive the downscale).
- **Shape and scale:** a gaunt man, 1.85-1.95 m to the top of the head, slightly hunched shoulders, long arms. Folded
  wing peaks 0.25-0.4 m above the shoulders, tips above the ankles; flared span 3.2-4.0 m. Shorter than the wendigo
  (2.4 m), about Bloodreaver's height without the wing peaks.
- **Not Bloodreaver:** Bloodreaver (Mixamo) is a dressed human vampire too. Ours differs at a glance: wings with peaks
  above the shoulders, shirt-sleeves and waistcoat (no long coat, no cape, no hood), ash skin, long claws, torn bloody
  clothes, no green life drain.
- **Game camera (~75 px top-down):** two wing peaks above the shoulders in walk; wide bat outline in hiss; the pale
  head and arms read against the dark waistcoat. LOD wings stay cards/locked vertices on the single atlas (V3/V5).

#### Clips (Mixamo on the new rig; first choice, alternative in brackets; names and labels as before, V4)

The motion must read as a **menacing man**: upright spine, weight forward, slow and deliberate, then fast and
violent. No shamble, no zombie arms-out walk, no tiptoe-cartoon sneak. If a clip name is not in Mixamo's search, take
the alternative and write which one in the report.

| Name | Label | Clip (alternative) | Reads as |
|---|---|---|---|
| `idle` | - | "Offensive Idle" ("Breathing Idle" + 10-15 deg forward hunch on Spine1 baked in) | braced, breathing, ready to spring |
| `walk` (17Rb) | - | "Sneaking Forward" ("Walking", tempo -15%, Spine forward lean 10 deg) | a slow stalk with the head level, not a tiptoe |
| `attack` (17Rb) | "Claw rake" | "Standing Melee Attack Horizontal" (unarmed, reads as a one-arm claw rake) ("Zombie Attack" only if it reads as a swipe, not flailing) | wind-up, fast slash, recover |
| `hit` (17Rb) | - | "Hit Reaction" ("Stomach Hit") | a short recoil, then back to menace |
| `die` (17Rb) | - | "Falling Forward Death" ("Zombie Dying", forward/side) | falls forward or sideways (wings crumple beside him); never backwards onto the wings |
| `run` | "Lope" | "Fast Run" ("Running") | low and fast, arms pumping |
| `bite` | "Feed" | "Zombie Neck Bite" ("Zombie Biting") | grabs and bites downward |
| `hiss` | "Hiss" | "Zombie Scream" ("Standing Taunt Battlecry") | arms out, head forward, fangs bared |
| `pounce` | "Pounce" | "Mutant Jump Attack" (as 17d, leap 0.2x) ("Jump Attack" is the werewolf's: not that) | leap, land low on both feet |
| `rise` | "Rise" | "Zombie Stand Up" ("Getting Up") | from lying on the back, push up, stand tall |
| `dash` | "Dash" | "Standing Dodge Left" ("Dodging Right") | quick sidestep, wings swept back |

17Rb builds `idle`, `walk`, `attack`, `hit`, `die` only; the rest in 17Rd. Wing poses per clip: the 17d table.
In place for the Menagerie (root motion stripped where needed). Feet planted in walk/run, nothing through the floor.

#### Clothes gate (checked at 17Rc; any fail = FAIL back to 17Rb)

At the Menagerie default distance and under the standard light:
1. A stranger would say "a man in a shirt, waistcoat and trousers": the collar, sleeves, the waistcoat's front edge
   and buttons, the belt line and the trouser legs each read as a separate garment.
2. The garments have volume: the collar and waistcoat edge cast small shadows, the trousers hang off the knee, hems
   show an edge. Not a body painted grey.
3. Seams, buttons or laces are visible in the clothes close-up (c-shot 2 below), and still visible as shapes after the
   1024 texture downscale.
4. In `walk` (and `run`, `attack`, `hit`, `die` at 17Re): nothing stretches (no fabric pulled into spikes at the
   armpit, crotch or back of the knee, buttons stay round), and no leg, knee or hand clips through the trousers or
   waistcoat. Checked side-on at 4 frames per step.
5. The tears and blood sit **on** the garments (cutouts with frayed edges, blood on the fabric), the garments are still
   whole enough to read as clothes (no more than ~20% of the shirt torn away).
6. The wing slits are in the back of the waistcoat and shirt, the wing roots come out of them, no wing poking through
   the front or the sleeves.

#### Review shots (artist provides, 17Rb; same Menagerie light and camera)

1. Full body front, back and 3/4, wings folded; then front with wings flared.
2. **Clothes close-up** chest to knees, 3/4 front (collar, placket, buttons, waistcoat edge, belt, tears, blood).
3. Head close-up 3/4 front (human face, fangs in the snarl, ears, eyes) and a hand close-up (claws, blood).
4. **Walk side view** 4 frames per step (contact, down, passing, up), both sides; die end pose from the side at floor
   level; attack and hit mid-motion.
5. Beside Bloodreaver and the wendigo, same camera, full height.
6. Game LOD at ~75 px top-down in walk; gate report (tris, joints, MB per file).
7. 17Rd adds: `run` side view 4 frames per step, every extra clip mid-motion.

#### What stays temporary

Only the 17Rd clips (not yet built at 17Rb). Shoes instead of boots is accepted. Nothing else.

#### Done means (17R; checked at 17Rc for the 17Rb items and 17Re for the rest)

1. Reads as a **man** first: human face and head (no muzzle, snout, bat nose or bat ears); gaunt, ash-pale, demonic.
2. **Clothes gate 1-6 above all pass** (people clothes: shirt, waistcoat, trousers, shoes; volume; seams/buttons;
   no stretch or clip in walk; tears and blood on real garments; wing slits).
3. Bat traits read at Menagerie distance: fangs in a snarl, claws 7-10 cm on every finger, pointed ears if built,
   membrane wings through the back slits with peaks above the shoulders when folded.
4. Palette: skin lighter than every garment; shirt lighter than waistcoat; dark overall; no blue/purple skin; blood
   deep red; nothing glows; under the standard light face, hands, clothes and wings read (no black blob).
5. Height 1.85-1.95 m; folded peaks 0.25-0.4 m above the shoulders, tips never on the floor; flared span 3.2-4.0 m.
6. Motion reads as a menacing human (table above): no shamble, no tiptoe, no beast gait. Feet planted, no sliding;
   nothing through the floor; die ends lying forward or sideways, fully in the default view.
7. Wings move per the 17d table in every clip (wrap, fold, flare, flinch, crumple); never rigid, stretched or through
   the body.
8. 17Rb: idle, walk, attack, hit, die play; 17Re: plus run, bite, hiss, pounce, rise, dash with their labels.
9. Clearly not Bloodreaver side by side (wings, waistcoat and shirtsleeves, ash skin, claws, torn bloody clothes).
10. Gate passes with no ALLOW entry (V1 <= 65 joints, V2 <= 3 MB / <= 20k tris, V3 game LOD with every clip, V5 <= 4
    materials, alphaTest only).
11. /credits: the body source (author, CC-BY 4.0, URL, changes: tie removed, regraded, torn, bloodied, fangs, claws,
    ears, rigged, decimated), "Albine Vampire by Pebegou (wings only)" if its wings are used, every CC0 texture, Mixamo.
    The Albine entry otherwise gone. Albine files parked as `parked/vampire-albine.glb` + `parked/game/vampire-albine.glb`.
12. Bloodreaver, the Harpy and the fae still in the Menagerie with their buttons.

## Gunner (hooded long-gun hunter, plan 18)

> Plan written 2026-12-10 (planner). Status: **built and live** (2026-12-11, owner: "gunner looks good to me"); perf B2 pending a /crowd roster filter (18f). Entry id `gunner`, name "Gunner". The art-director
> fills Source, Look, Clips, Review shots and Done means in 18a; the step list below is the plan.
> Tech limits: [docs/tech/gunner.md](../tech/gunner.md) (G1-G5, L1-L3, P1-P6, B1-B3, S1-S3). CTO review round 1
> (2026-12-10, CHANGES): points 1-7 folded into 18b, 18d, 18f. Art-director review round 1 (2026-12-10, CHANGES):
> points 1-8 folded in (gun review 18c2, `butt` anchor, conditional left-hand tracking, muzzle-loader reload, death
> gun, test-rod shots, Done means additions, textured code-built gun).

### Owner's words

- 2026-12-10: "i'd like a new asset: gunner. it should have fantasy clothing like a hood and leather armor and a
  blunderbus. i intend to use this to fire many different kinds of weapons for a new game mode in the future (sniper,
  machine gun, shotgun, grenade launcher, etc). pretty much anything you can think of that uses a long barrel gun. the
  game mode will be Elimination Tournament from warcraft 3 (with our own kirkland brand name). we won't build that mode
  yet, but i want the art for that character".
- Hard rule 2026-12-08: never import a Menagerie creature missing move, attack, hit or die. Mixamo auto-rigger approved.

### Goal

A hooded, leather-armoured fantasy gunner in the Menagerie, rigged with two-handed long-gun clips, holding a
blunderbuss that is a **separate, swappable prop** (not baked into the mesh), so the future mode can hand him any long
gun without new character art. The game mode itself is not part of this plan.

### Defaults taken (reviewers may overrule)

- **Guns are black-powder fantasy** (theme check: no tech): wood, iron, brass, leather. Future guns follow suit (long
  musket with a brass spyglass = sniper, hand-cranked multi-barrel volley gun = machine gun, coach-gun = shotgun,
  stubby mortar-mouthed launcher = grenade launcher). This plan builds the **blunderbuss only** plus the swap seam;
  the other guns are a later art plan (one step each), recorded in README backlog.
- **Inspiration rule:** Elimination Tournament / Warcraft 3 is mode inspiration only; the gunner is not a dwarf
  rifleman or any WC3 unit, and no WC3/Dota assets, rips or fan-ports. Brand name for the mode: open (later plan).
- **Gun anchors, not per-gun calibration:** every long gun is modelled in metres with four named nodes: `grip`
  (right hand, origin), `support` (left hand on the fore-stock), `muzzle`, `butt` (end of the stock, 0.30-0.35 m
  behind `grip`, sits at the right shoulder in aim/fire). At runtime the gun sits in the right fist
  (handWeapon.ts `gripFrame`) and its barrel axis is turned to point from the right palm through the left palm, so
  one set of Mixamo rifle clips fits guns of any length (0.6-1.6 m). Per gun: `fire` kind (`spread`, `single`,
  `burst`, `lob`), recoil, shot times per clip.
- **Left hand only when it is there:** the barrel turns toward the left palm only while that palm is within ~10 cm
  of `support` (aim, fire, idle, walk); otherwise (hit, die, reload, roll, run, kneel when the hand leaves) the gun
  keeps the plain right-hand grip-frame pose, blended over ~0.15 s, never yanked across the body.
- **Code-built guns** (if 18a picks code over a sourced model) use Poly Haven/ambientCG wood and metal textures
  (credited), same realism bar as a sourced model: no flat-colour primitives.
- **Body source:** a Mixamo stock character or a Sketchfab CC-BY/CC0 hooded figure (original, no AI), re-rigged on the
  Mixamo auto-rigger; clips from Mixamo's rifle set. The brief picks. Raw Mixamo files only in the private art folder.

### Brief (art-director, 18a, 2026-12-10)

Choices made here: body = **Nomad Marksman** (Sketchfab, CC-BY); gun = **Luka92's low-poly blunderbuss** (CC-BY,
sourced, not code-built); **no `reload` clip** for the blunderbuss; on **death the gun drops and settles on the
floor**; `butt` 0.32 m behind `grip`. Order stays as planned: 18b (game-dev seam) comes before the artist's 18c.

#### Source (body)

1. **Primary: "Nomad Marksman Rig" by SuperKapoo913**, Sketchfab, **CC-BY 4.0**, downloadable, 50,046 faces /
   26,752 verts, 4 materials, 8 PBR textures, published 2022-11-22 (before AI generators; the author built the base
   mesh in earlier uploads). https://sketchfab.com/3d-models/nomad-marksman-rig-aa3d08c56cc84d308e36920d3bcbe122
   Why: a male hunter made to carry a flintlock long gun; head and shoulders wrapped in a cloth cowl, leather and cloth
   wraps, bracers, boots. Earthy, worn, realistic PBR: right for "realistic rendering of a fantasy universe".
   **Check on download (18d):** full body with separate fingers; his own flintlock + bayonet is a separate mesh or
   cleanly selectable (it is **removed**; the body holds only our swappable gun); no AI signs (README backlog 17).
   **Hood:** if the head reads as a wrapped sack mask rather than a hood from 3/4 front, the artist adds a deep hood
   shell over the wrap (CC0 Poly Haven/ambientCG wool or leather, credited), weighted to head/neck/spine2 before the
   Mixamo auto-rig, like the vampire's clothes. The face under it shows a shadowed jaw and eye line, not a blank sack.
2. **Second pick: Mixamo "Arissa"** (stock character, hooded, leather bodice, bracers, long leather coat; native
   Mixamo rig). She is close to Erika the archer (also hooded, black leather), so if used she is regraded: warm tan and
   oxblood leather, olive hood, never Erika's black. Owner gave no gender; reviewers may swap 1 and 2.
3. **Fallback: Mixamo "Morak"** (leather-strapped warrior) with an artist-built hood and leather jerkin shell
   (CC0 textures, credited).
- Rejected while searching: s8819296, rt699448, Atahan3D, ufrestudio, galaxyabundant, klrxyz and "[MESHY]" uploads
  (AI signs or tags), "The Hooded Raven" (anthropomorphic bird), "Dark Hunter – Female Gunslinger" (western cowboy),
  "Crimson Sharpshooter" (steampunk, tech), Witcher uploads (rips).

#### Source (gun)

1. **Primary: "Low-poly blunderbuss" by Luka92**, Sketchfab, **CC-BY 4.0**, 3,302 faces, 1 material, 2k PBR textures,
   2021-01-27. https://sketchfab.com/3d-models/low-poly-blunderbuss-34418471b8f541749a64bb12592226a8
   Wide flared black-iron barrel, dark walnut stock with a carved panel, flintlock, iron trigger guard. Trim to
   <= 3,000 tris (G1), textures to 1024 px, rescale to 1.0 m (0.9-1.1 m) overall.
2. **Second: "Blunderbuss" by dakotakimble** (CC-BY 4.0, 17,535 faces, 2019,
   https://sketchfab.com/3d-models/blunderbuss-dabef1eda0e845efbbe3216cc07376f9): brass barrel with a small flare,
   ornate stock. Decimate to 3k and widen the flare (mouth >= 2.5x barrel). Keep it in mind as the future long musket.
3. **Fallback: code-built** from lathe/extrude shapes with Poly Haven/ambientCG wood + metal textures (credited);
   same realism bar, no flat-colour primitives.
- Out: "Asset Weapon scifi Shotgun Blunderbuss", "Looper weapon", "Boombox Blunderbuss" (sci-fi/tech), stylized and
  flat-colour ones (cartoony), RDR1 (rip), pistol blunderbusses (not a long gun).

#### Look

- **Shape:** an upright, lean hunter, 1.80 m to the hood peak (same height as Erika and the Paladin within 5 cm).
  Deep hood with a soft peak, drawn forward, a cowl/scarf over the shoulders; leather jerkin or brigandine with
  stitched panels, bracers, a belt with pouches (a powder horn if the source has one); trousers wrapped at the shin,
  boots. **No** tricorn, cape below the knee, plate armour, goggles, scopes or any tech (theme check).
- **Palette:** earthy and dry. Leather warm brown (~#5a3e2b to #3a281c, edges and creases worn lighter), cloth
  sand/ash (~#7a6e5c to #4a453c) as in the source, hood a shade darker than the body (charcoal-olive ~#3a3b33 if
  regraded) so the hood reads from above. Metal: dark iron (~#3a3a3a) and dull tarnished brass for buckles only.
  No black-on-black, no saturated colours, no glow.
- **Materials (L1, <= 4 on the body):** leather 0.55-0.7 roughness with wear in the normal/roughness maps; cloth
  0.85-0.95; skin/eyes if visible 0.5-0.6; iron/brass bits 0.35-0.5 metallic. Dry and dusty, no wet sheen.
- **Blunderbuss (G1-G4):** walnut stock (roughness 0.5-0.65, oiled grain, wear at the wrist and butt), black iron
  barrel (metallic, 0.35-0.5, pitting and rust in recesses), flare mouth >= 2.5x the barrel diameter and dark inside.
  Anchors: `grip` at the stock's wrist behind the trigger guard (origin, barrel along +Z); `support` under the
  fore-stock 0.30-0.40 m ahead of `grip`; `muzzle` at the centre of the flare mouth; **`butt` at the centre of the
  butt plate, 0.32 m behind `grip` on -Z** (0.30-0.35 m allowed). Game gun (<= 400 tris): stock, barrel and a cone
  flare kept as the silhouette.
- **Scale:** gun 1.0 m against a 1.8 m man (about chest-to-floor when held down); next to the Gunslinger (pirate) he
  is about the same height but reads as hood + long gun, not a pistol pirate.
- **Game camera (top-down, ~75 px):** a hood peak and shoulders, with the long gun sticking out ahead of the body
  (the flare a visible bump at the end). That pair is the read; never a brown blob.

#### Clips (Mixamo; first choice, alternative in brackets)

| Name | Kind | Label | Source clip | Gun |
|---|---|---|---|---|
| `idle` | gait | - | "Rifle Idle" (Two Hand Rifle Idle) | both hands, low ready |
| `walk` | gait, required | - | "Walk Forward" (Rifle Walk Forward) ["Walk With Rifle", waist level] | both hands |
| `run` | gait | - | "Run Forward" (Rifle Run Forward) ["Rifle Run", aimed] | both hands while the left is on |
| `attack` | required | "Fire blunderbuss" | "Firing Rifle" (Firing A Rifle While Standing) | aimed, butt at shoulder; one shot at the recoil frame |
| `hit` | required | - | "Hit Reaction" (While Holding A Rifle) | right hand only if the left leaves |
| `die` | required | - | "Death From The Front" (Rifle) ["Rifle Death"] | drops at ground contact (below) |
| `aim` | action | "Aim" | "Rifle Aiming Idle" | aimed, butt at shoulder |
| `kneel` | action | "Kneel and fire" | "Rifle Kneel To Aim" ["Rifle Aim To Kneel"]; one shot once aimed on the knee | aimed from one knee |
| `jump_up` | action | "Jump up" | Pro Rifle Pack "Jump Up", trimmed to after the feet leave (0.13 s); replaces `roll` (flintlock-flags.md "Gunner jump") | both hands |
| `jump_air` | action, loops | "In the air" (plays 3 loops) | Pro Rifle Pack "Jump Loop" (1.0 s loop), cloak baked to stream out behind; arms held in the idle hold pitched up 25 deg about the shoulder line (rigid, so the left hand stays on `support` all loop; barrel clears thighs/shins by >= 0.12 m every frame, checked in clips.py), one-cycle hip bob 3 cm + torso pitch + leg drift | both hands |
| `jump_land` | action | "Land" | Pro Rifle Pack "Jump Down", trimmed to the touchdown and knee bend (0.27 s), blended into run's first frame (knees bent, torso forward) so run takes over with no pop | both hands |

- 9 clips (no `reload`). Clips in place (root travel stripped, like every Menagerie clip); roll and kneel return to
  the start spot through the normal blend, no visible snap.
- **Reload: dropped for the blunderbuss.** Mixamo has no muzzle-loader clip (searched "musket", "ramrod": none; every
  Mixamo reload is a magazine swap) and hand-keyed creature clips are out, so a ramrod prop would mime over the wrong
  motion. Reload is a **per-gun** clip: a future gun with a matching action (e.g. the volley gun's hopper) adds its
  own clip and prop in its plan. B1 cycles attack/aim/run instead (tell the CTO).
- **Death: the gun drops.** At the clip's ground-contact time (entry field set by the artist from the clip), the gun
  leaves the hand, falls under gravity (~0.3-0.5 s) with a small tumble and settles flat on the floor beside the
  body (stock and barrel both touching, at most one small bounce < 5 cm), then lies still until the clip restarts.
  Never floats, never through the floor or the body. The left hand lets go first (tracking off in `die`).
- Shots: `attack` one shot; `kneel` one shot; fire kind `spread`. Recoil: the clip's kick, no extra code recoil.
- Feet planted in walk/run (README item 12); hips within +-0.15 m of rest in walk/attack/hit.

#### Muzzle fx per fire kind (no lights, P3/P4)

- **`spread` (blunderbuss):** short orange-white flash at the flare (~0.25 m, <= 0.06 s, additive); 8-12 dark lead
  pellets fanning in a ~10 deg cone, fading by ~8 m; 4-6 puffs of soft grey smoke (same look as /effects smoke) that
  billow forward, then rise and drift for 1.5-2.5 s. No sparks shower, no tracer glow.
- **`single` (later long musket):** narrow flash, one faint ball streak, 3-4 puffs.
- **`burst` (later volley gun):** small flash per barrel, 1-2 puffs each, haze builds over a burst.
- **`lob` (later mortar gun):** dull flash, a thick smoke ring, a dark bomb with a lit fuse spark (the only lit bit).

#### What stays temporary

Nothing in the Menagerie entry. Other guns, their reloads and the game mode are later plans (README backlog 19).

#### Review shots (artist provides; 18c gun, 18d/18e early, 18f full)

1. Gun alone side and 3/4 at 1024 px (flare, wood, iron); full and game gun; next to Erika for length (18c).
2. Gunner beside Erika and the Gunslinger, same camera, full height.
3. Head close-up 3/4 front (hood, face in shadow), full body front and back.
4. Each clip mid-motion; `attack` at the shot frame from the side (butt at shoulder, left hand on the stock, barrel on
   the facing); `die` start, drop and final pose from the side at floor level.
5. The 18b test rod at 0.6 m and 1.6 m in `aim` (both hands on, butt at the shoulder).
6. Game LOD at ~75 px top-down in walk and attack, alone and in the 100-crowd; /effects "Blunderbuss shot".

#### Done means (art review)

1. Reads as a hooded, leather-armoured fantasy hunter: hood with a peak, leather jerkin/bracers, earthy palette; no
   tech, no tricorn; clearly not Erika (not black, carries a gun) and not the Gunslinger.
2. Height 1.75-1.85 m; gun 0.9-1.1 m; the flare mouth at least 2.5x the barrel.
3. Blunderbuss reads as walnut, black iron and (if any) brass, not plastic; flare dark inside.
4. Aim/attack/kneel: right hand on the wrist, left hand on the fore-stock, butt at the right shoulder, barrel within
   ~10 deg of the facing on the shot; gun never through the body, head or floor.
5. Hit/roll: gun stays in the right hand in a plausible pose, no yank across the body when the left hand leaves.
6. Die: gun leaves the hand at ground contact and lies flat on the floor beside the body; never floats, never through.
7. No `reload` button for the blunderbuss; no empty-hand magazine mime anywhere.
8. Walk, Fire blunderbuss, hit, die, idle, run, Aim, Kneel and fire, Dodge roll play; feet planted in walk/run.
9. Fire: brief flash, pellet fan, soft grey smoke matching /effects; no light flash on the walls, no glow sprites.
10. Game LOD at ~75 px top-down: hood peak + long gun with flare bump read; not a blob.
11. Test rod 0.6 m and 1.6 m: both hands on, butt at shoulder (the swap works without new character art).
12. /credits: Nomad Marksman (SuperKapoo913, CC-BY 4.0), Low-poly blunderbuss (Luka92, CC-BY 4.0), any CC0
    textures, Mixamo; each with URL and what we changed.

### Steps (art-director brief -> artist -> art-director review; deploy after every art step)

18a. **Brief** (art-director; -). Fill this section: source pick + second pick + fallback (URL, author, licence,
   faces, AI/rip check), look (hood, leather armour, palette, materials <= 4, height ~1.8 m), blunderbuss design
   (sourced CC0/CC-BY model or code-built, flared muzzle, length ~0.9-1.1 m), clip table (required: `walk` rifle
   walk, `attack` "Fire blunderbuss", `hit` rifle hit reaction, `die` rifle death; extras for the future mode:
   `idle` rifle idle, `run`, `aim`, `reload`, `kneel` kneeling fire, `roll` dodge), muzzle fx look per fire kind,
   review shots, Done means. Also picks: **reload** for a muzzle-loader (a ramrod prop drawn and rammed in `reload`,
   or `reload` dropped for the blunderbuss with clip labels per gun; never an empty-hand magazine mime); **death**
   (gun stays in hand, or drops and settles on the floor; never floats, never through the floor); the `butt` anchor
   at 0.30-0.35 m behind `grip`. README: backlog item (owner's words, future guns list), credit line template.
18b. **Long-gun seam + gate** [G1-G5, P1-P6, S1; G4 now incl. `butt`] (game-dev; matchmaker-frontend). `longGuns.ts` (pure, shared copy rule
   like handWeapon.ts): gun registry, files loaded once per URL and shared (P1); `setGun(id)` swaps in <= 1 frame,
   leaves exactly one gun attached and reads the anchor offsets once (P1); per-frame pose (right grip frame, barrel
   turned to the left palm only while it is within ~10 cm of `support`, else the grip-frame pose, ~0.15 s blend)
   from module scratch objects, zero allocations (P2); a death drop (if 18a picks it) settles the gun on the floor. PropRig kind `longgun` with `gun`
   and `shots`; shots once per clip loop (P5). Muzzle fx: one fixed per-scene pool (<= 256 particles, preallocated,
   oldest recycled) drawn as `THREE.Points` or `InstancedMesh` per fx texture (P3); do not copy the pistol's per-shot
   Sprite/SpriteMaterial (menagerieProps.ts ~425-440) or effectsScene.ts's per-spawn clone()/needsUpdate. No
   PointLight for the flash (additive sprite/emissive quad); fx materials compiled at warm-up (P4). Crowd page: guns
   cast no shadow and draw as one InstancedMesh per gun id (P6). art-check.mjs: `gunner` in `ALL_CLIPS`; `GUN_FULL`/
   `GUN_GAME` limits for `characters/guns/` (G1-G4). Test gun = a code-built rod with the four anchors (0.6, 1.0
   and 1.6 m). Tests: vitest anchors resolve, `butt` 0.30-0.35 m behind `grip`, barrel axis follows right->left palm for 0.6/1.0/1.6 m, left-hand tracking switches off in `die` and `reload`
   frames (gun keeps the grip-frame pose, never above/through the floor at the end of `die`), swap keeps one gun attached,
   50 shots leave the scene child count and pool size unchanged, shots fire once per loop incl. loop wrap and low
   fps, 100 crowd gunners add <= 2 draw calls; test_art_image.sh gets the five G5 fixtures (passing rod; too many
   tris, missing `muzzle`, skinned gun, 2-primitive game gun, 2 m gun). `scripts/deploy.sh matchmaker-frontend`.
   **Built 2026-12-10** (`longGuns.ts`, `longGuns.test.ts`, art-check `GUN_FULL`/`GUN_GAME`/`GUN_ANCHORS`, G5 fixtures).
   How it holds: the gun's grip anchor sits in the right palm (`gripFrameInto`, allocation-free `gripFrame`); the
   one-hand pose is the fist plus a per-character offset measured once in the idle pose (barrel from the right palm
   through the left palm there; `GRIP_ROT` if the idle is not two-handed). The barrel turns onto the left palm while
   that palm is within 10 cm of where it held the gun in idle (never in `die`/`reload`), blended over 0.15 s; letting
   go fades from the last two-hand hold riding the right fist (never chases the left hand). Death: at `prop.drop` s
   into `die` (default half the clip; the artist sets it in 18d) the gun falls 0.3-0.5 s with a tumble, lands on its
   side beside the body (pushed away from the hips), one 3 cm bounce, then still; back in the hand when the actor
   moves. Shots: `prop.shots` per button, once per loop incl. wrap/repeats and the tail at low fps (actor `finish`).
   Fx: one pool per scene (16 flash + 144 pellet + 96 smoke = 256), three `THREE.Points` with a small size/alpha
   shader, closed-form motion, empty draw range when idle, no lights. Crowd: one `InstancedMesh` per gun mesh per
   scene. Entry shape for 18d: `prop: { kind: 'longgun', gun: 'blunderbuss', shots: { attack: [t], kneel: [t] },
   drop: t }`; menagerieLogic's `prop` type needs `'longgun'`, `gun` and `drop` added then (not touched in 18b).
   Gun files: `/art/characters/guns/<id>.glb` (hero) and `guns/game/<id>.glb` (game LOD actors). Test rods:
   `GUNS.rod06/rod10/rod16` (code-built, `test: true`); 18f's rod shots need a way to pick them in the Menagerie
   (e.g. `CharacterActor.setGun`, already there).
18c. **Blunderbuss prop** [G1-G4, S2] (artist; matchmaker-frontend). Full + game-LOD gun with `grip`/`support`/`muzzle`/`butt` nodes via
   the private art folder and `scripts/art-image.sh` (gate passes); registry entry `blunderbuss` (fire `spread`);
   shown live on /effects as "Blunderbuss shot". creditsData.ts if sourced (and for the textures if code-built: Poly Haven/ambientCG
   wood + metal). Ramrod prop if 18a picked it. Tests: effectsLogic.test.ts, creditsData.test.ts, longGuns test that
   the shipped gun has all four anchors. Deploy matchmaker-frontend.
   **Built 2026-12-10** (artist). Luka92's blunderbuss (CC-BY 4.0, passed: original low-poly, 2021) reworked by
   `art-work/gun/tools/build-full.mjs` (private): barrel outer radius slimmed to 0.64 of the source and the
   bell widened (mouth 0.171 m vs barrel 0.062 m = 2.75x; bore dark inside), fore-stock slimmed, rescaled to 1.0 m,
   barrel +Z from `grip` (the wrist behind the trigger guard) to `muzzle` (mouth centre); `support` 0.31 m ahead under
   the barrel, `butt` 0.322 m behind (butt-plate centre). 2,839 tris, 1 material, webp textures 1024 (base: walnut
   mean #4a3222, black iron mean #3b3a38) + 256 normal + 256 metal/roughness (iron 0.5 metal, 0.36-0.5 rough; wood 0,
   0.5-0.65), 0.24 MB. Game gun code-built from the full gun's measured sections (lofted stock, 8-sided lathed barrel
   and bell, dark bore, lock block): 224 tris, vertex colours, 8 KB. Gate: both pass. /effects "Blunderbuss shot"
   (`?fx=blunderbuss` link): the gun on a forked wooden rest fires every 3 s through the 18b muzzle-fx pool (no
   light), recoil kick 6 cm / 0.12 rad (effectsLogic `recoil`). Credit in creditsData.ts.
   **Art image pending:** the gun files are in the shared stage `art-work/mbuild/m/art/characters/guns/`, but
   art.lock is not rebuilt yet: another session's uncommitted art.lock (vampire-demon game file) holds it. The next
   `scripts/art-image.sh matchmaker-frontend art-work/mbuild/m/art` after that lands ships the gun; until
   then /effects "Blunderbuss shot" shows the target only (load failure is caught).
18c2. **Gun review** (art-director; -). Flared muzzle reads; wood/iron/brass read as material, not plastic; length
   0.9-1.1 m against a 1.8 m human (shot beside an existing Menagerie human); game-LOD gun readable at ~75 px; muzzle
   smoke realistic soft grey on /effects. Fail goes back to 18c; 18d starts after a pass.
   **Reviewed 2026-12-10: PASS** (art-director). Bell 2.75x, dark bore; walnut grain + black iron read as material
   (no brass, allowed); 1.0 m beside the archer; game LOD at 75 px shows stock, barrel and flare bump; smoke soft
   grey-white, pellets small dark dots. Carry into 18d/18f (not blocking): flash core warmer (orange-yellow, not a
   white halo); the /effects gun is near-silhouette in the dark scene, so add a little key/rim light on the rest.
18d. **Gunner model, rig, clips, LOD** [L1-L2, S1-S3] (artist; matchmaker-frontend). Download/clean, Mixamo
   auto-rig, required 4 clips then extras, art-anim cut-down, game LOD. If the clips push the game LOD over 600 KB,
   compress with art-anim; if still over, the game LOD keeps walk/attack/hit/die/idle/run and the extras live in the
   full file only (L2; the split is recorded here and in README, and `gunner`'s ALL_CLIPS reason names it); entry `gunner` with `review` note, labels and
   `prop: { kind: 'longgun', gun: 'blunderbuss', shots }`; credits. Tests: menagerieLogic.test.ts (present, not
   `flies`, walk/attack/hit/die buttons, every extra labelled, prop gun = blunderbuss; other entries kept), a vitest
   that the left palm stays within 8 cm of the `support` anchor in `aim`/`attack` frames. Deploy matchmaker-frontend.
   **Done 2026-12-10 (artist):** Nomad Marksman (flintlock and bone shapes dropped, fingers fanned for the rigger,
   decimated) + a wool hood shell (Poly Haven Caban, charcoal-olive), attire regraded warm brown, head wrap shaded
   under the hood; Mixamo auto-rig on a voxel proxy (full 65-joint finger skeleton), weights copied back. Clips: idle
   (Two Hand Rifle Idle), walk (rifle walk, waist level, upright), run, attack "Fire blunderbuss" (Firing Rifle, shot
   0.22 s), hit, die (falls, gun drops at 1.9 s), aim, kneel "Kneel and fire" (shot 0.75 s), roll "Dodge roll"; no
   reload. Full 18,852 tris, 65 joints, 3 prims, 2.03 MB; game LOD 3,398 tris, 1 prim/material, 256 px atlas,
   0.35 MB with all nine clips (no L2 split; finger tracks dropped). Flash warmed to #ffa040; key + rim light on the
   /effects rest. Hand samples for the palm test: matchmaker-frontend/src/pages/gunnerHands.json.
18e. **Early review** (art-director; -). Hood, leather armour, two-hand hold (no gun through the body, left hand on
   the stock, butt at the shoulder in aim/fire), muzzle at the target line on Fire, gun in the `die` end pose per 18a
   (in hand or settled on the floor), reload per 18a. Fail goes back to 18d (or 18b for the hold).
   **Reviewed 2026-12-10 (8620f77): FAIL -> artist.** Pass: two-hand hold, butt at shoulder, barrel on the target line
   in fire/aim/kneel; gun settles flat beside the body in `die`; no reload; warm flash + soft smoke; /effects gun lit.
   Fix: (1) hood is a smooth, untextured dome with no peak (reads as a sock/plastic): give it a pointed peak and wool
   weave/roughness, slight drape folds; (2) game LOD at 75 px shows no gun at all (Done means 10): the gun must be
   on the game actor and read with its flare; (3) the pale cream leg/arm wraps read as mummy bandages: tone them
   down to leather browns so it reads as a leather jerkin + bracers; (4) re-shoot sheet-clips from the front/side
   3/4 with clip labels (back views hide the hold), and the lineup with the gun in hand.
   **Round 2 (b30fa31): PASS.** Peaked wool hood, matte, with folds; wraps now leather browns; gun on the game actor
   reads with its flare at 75 px; all nine clips hold the gun plausibly (two hands in aim/fire/kneel, in hand in
   hit/roll, flat on the floor at die end). For 18f: hood peak is faint from straight above (accept; check at the
   game camera tilt), and shoot `attack` from the side to confirm the butt sits at the shoulder, not mid-chest.
   **Fixed 2026-12-10 (artist, round 1):** (1) hood: pointed peak at the back-top (+6.5% of height, tipped back),
   five soft drape folds, wool built from Caban's weave (its colour map is flat: cavities from the normal map, relief
   x3, tiled 3x3), roughness 1; (2) the gun is on the game actor in the Menagerie (Low detail); the earlier 75 px
   render was a bare-GLB preview without it: new shots are the real game actor top-down; (3) attire highlights
   compressed (knee 95, slope 0.3), so wraps read as leather browns; (4) clip sheet re-shot front/side 3/4 with labels,
   lineup re-rendered with the blunderbuss in his hands.
   **Owner feedback 2026-12-11:** "gunner looks ok. the hood looks out of place and it has no face". **Fixed (artist):**
   body switched to the brief's fallback, Mixamo's Arissa: real face (eyes, nose, mouth, skin; her red face paint
   painted out) framed by a hood that is part of her cloak/mantle over the shoulders, open at the front. Her bow and
   daggers removed; black/teal leather regraded to warm brown with oxblood trim (hood and cloak same leather family,
   teal back emblem toned to leather); unweighted leaf bones pruned (60 joints). Same nine Mixamo rifle clips, same
   shot/drop times (gunnerHands.json re-sampled, tests pass). Full 7,322 tris / 2.0 MB; game LOD 3,399 tris, 1 draw,
   256 px, 0.35 MB. Nomad Marksman and Caban credits replaced by Arissa (Mixamo).
   **Review 2026-12-11 (162a352): FAIL -> artist.** Pass: real face framed by a hood that belongs to the cloak (owner's
   two points fixed); warm brown + oxblood reads apart from Erika's black; two-hand hold in aim/fire/kneel; gun with
   flare reads at 75 px. Fix: (1) bare midriff, crop top and deep neckline read as a rogue, not the "leather armor"
   the owner asked for: close the torso with a leather jerkin/bodice (navel to collarbone covered, stitched leather
   panels, a belt), keep the cloak; (2) arm tattoo off (or under a leather sleeve/bracer to the elbow); (3) the back
   emblem still reads as a pink/red logo patch on every back view: paint it out to plain cloak leather; (4) `die`: the
   cloak sticks out stiff and horizontal above her back (bad skin weights on the cloak): it must hang/fall with the
   body, never a board in the air; (5) new shots: lineup Erika | Gunner | Gunslinger with the gun, `die` end pose,
   and a front 3/4 of `attack` showing the butt at the right shoulder.
   **Fixed 2026-12-11 (artist, round 2):** (1) torso closed: the bare skin from navel to collarbone (UV islands
   skinned to Hips..Spine2) is now a brown leather jerkin with vertical stitched panels, over her belts; (2) arms
   (shoulder to bracer) sleeved in darker leather, tattoo gone; (3) back emblem painted out to plain cloak leather
   (colour and normal map flattened); (4) `die`: the cloak chain (Cloak1..7) is baked to hang under gravity, and on
   the floor it lies flat along the body toward the feet (width levelled, kept 9 cm off the floor), so no stiff board
   in the air; other clips keep her own cloak motion; (5) shots: lineup Erika | Gunner | Gunslinger with the gun,
   `die` end pose from above and from the side at floor level, `attack` front 3/4 at the shot. Same sizes and gates.
18f. **Review + perf** [L3, B1-B3] (art-director; -). Shots per 18a, the `die` end pose from the side at floor
   level, and the 18b test rod at 0.6 m and 1.6 m in the aim pose (both hands on, barrel on the aim line, butt at the
   shoulder); game LOD at ~75 px top-down with hood and gun readable (L3). 4x CPU throttle, ~10 s each: B1 Menagerie full Gunner cycling attack/aim/run (no reload clip, 18a) >= 30 fps, p95
   <= 33 ms, <= 8 calls, heap flat over 10 s of firing (no sawtooth > 2 MB); B2 Crowd of 100 all firing >= 30 fps,
   <= 115 calls, <= 400k tris, update <= 4 ms, render <= 8 ms, fx < 3 ms; B3 /effects "Blunderbuss shot" 10 s, live
   particles never above the pool cap. Fail goes back to the step that made it.
   **Done 2026-12-11 (art-director, live 709a98f):** looks PASS (owner approved); Fire seen live from the side: butt at
   the right shoulder, cheek on the stock; die end live: gun flat beside the body; hood peak reads from the game camera
   tilt. Perf numbers in README "Gunner built": B1 60 fps / p95 16.7 ms / 20.4k tris but 9-12 calls (target 8); B3 pass;
   **B2 not run** (/crowd cannot show 100 Gunners: needs a roster filter, game-dev). No test-rod picker in the UI.
18g. **Docs** (art-director; -). Section marked built with verdict; README credits, gate numbers, perf numbers.
   **Done 2026-12-11:** README "Gunner built" (verdict, credits, gate, perf, open items).

### Done means (verifier, live)

1. matchmaker.loki-console.com/menagerie shows "Gunner" (flagged for review): hooded, leather-armoured fantasy figure,
   no tech; reads differently from the Gunslinger (Void Pirate) and the pirate: hood + leather, no tricorn.
2. Holds a blunderbuss in both hands in aim/fire: left hand on the stock, butt at the shoulder, gun never through the
   body or floor; on Fire the barrel is within ~10 deg of the facing.
3. Walk, Fire blunderbuss, hit and die play, plus idle, run and at least three of aim, reload, kneel, roll. No foot
   sliding in walk/run (README item 12); roll/kneel stay in place or use root motion, no snap back.
4. Reload is a muzzle-loader reload with the ramrod (or reload is absent for the blunderbuss); no empty-hand magazine mime.
5. Die: the gun stays in hand or drops and settles on the floor (per 18a); never floats, never through the floor.
6. Fire shows a muzzle flash, realistic soft grey smoke (matching /effects) and a spread of pellets from the flared
   muzzle. /effects has "Blunderbuss shot".
7. Game LOD at ~75 px top-down: hood and long gun readable.
8. /credits names every source (model(s), textures, Mixamo). The gun is a separate prop (switching `gun` in the entry
   needs no new character file; 18b tests prove it).
9. Other Menagerie entries keep their buttons; B1-B3 numbers recorded in docs/art/README.md.

## Horror five (werewolf, mummy, flesh golem, scarecrow, wraith)

> Plan: [docs/feedback-2026-12-10.md](../feedback-2026-12-10.md#horror-five-werewolf-mummy-flesh-golem-scarecrow-wraith-planned-2026-12-10),
> step 1 (brief) -> 2 gate ids + wraith float -> one build + one review per creature -> 13 docs. Tech limits:
> [H1-H10](../tech/feedback-2026-12-10.md) on top of F3/F4/F9/F10/V2/V4/V5 of
> [feedback-2026-12-08](../tech/feedback-2026-12-08.md). Written 2026-12-10 (art-director, mode=brief). Ids fixed:
> `werewolf`, `mummy`, `flesh-golem`, `scarecrow`, `wraith`.

### Final state (step 13, 2026-12-12; live matchmaker-frontend 90c4e4c368cd)

Four shipped, one skipped. The sections below keep the original briefs and every review round; where a source or clip
changed, this table is what is live. /credits (creditsData.ts, checked by creditsData.test.ts) names every source
below. Gate and perf numbers: H9 table in [README backlog 20](README.md).

| Creature | Source (route) | Clips live (button: Mixamo clip, or keyed) | Status |
|---|---|---|---|
| Mummy | Mixamo Romero + Poly Haven rough_linen (CC0) painted bandage atlas; both Sketchfab picks failed (game rip, triangle soup) (c) | walk Injured Walk; Grasp hand-keyed two-arm reach and clamp; hit Shove Reaction; die Standing Death Backward 01; Idle Injured Hurting Idle; Rise hand-keyed board-stiff pivot from its back | live PASS 2026-12-11 (d899690e11d1), Grasp/Rise reworked on the owner's words |
| Scarecrow | Mixamo Peasant Man stretched and slimmed + Poly Haven Hessian 230, Reed Roof 04, Bark Willow 02 (CC0); Purple.Point pick failed the AI check (Sora + Hunyuan3D) (c) | walk Scary Clown Walk; Reap Stable Sword Outward Slash (open claws); hit Hit On Side Of Head; die Knocked Out + keyed crumple, hat falls off; Idle Breathing Idle; Wake crucified hold into Shaking It Off | **owner OK 2026-12-12** ("scarecrow looks fine to me"); no review flag |
| Flesh golem | Mixamo Brute, patchwork skin painted procedurally in the build (no texture files) (a) | walk Dwarf Walk; Crush Standing Melee Attack Downward; hit Standing React Large Gut (damped); die Falling Forward Death (legs settle flat); Bellow Standing Taunt Chest Thump; Idle Standing Idle Looking Ver. 1 | AD round 3 PASS (pending owner motion check); review flag on |
| Wraith | Sketchfab "Cloaked Figure" by mysterypancake (CC-BY) robe + Mixamo Skeletonzombie skull and hands + Poly Haven rough_linen weave (c); floats via wraithFloat.ts | Glide Breathing Idle + keyed reaching arms and hem ripple; Soul rake Standing Melee Attack Horizontal (open claws); hit Zombie Reaction Hit; die keyed sink, then the robe spreads fore and aft (Kneeling Down hip drop); Hover idle | AD round 3 PASS (pending owner motion check) |
| Werewolf | Howling (danieledefilippis, CC-BY), parked as `parked/werewolf-howling.glb`, credited as parked | none shown | **skipped by the owner 2026-12-11** ([feedback-2026-12-11](../feedback-2026-12-11.md)); redo brief below kept for a later pass |

Polish notes for a later pass (not blocking): the golem's idle/Crush/hit/Bellow stance is turned ~45-60 deg from the
walk's facing, so walk -> idle/attack swings the body over ~0.25 s (yaw the pack clips' hips to the walk direction);
the wraith's Glide barely changes from the game camera (only the claws shift) and its die end pose has a rigid flat
back panel; the mummy's Grasp hands foreshorten from a top-down camera. Credits wording lags two clip changes (Mummy
says "Mixamo clips" but Grasp/Rise are hand-keyed; Wraith says "slumping die", now a sink and spread): fix in the next
credits edit. Open question to the owner: the 2026-12-10 list says "skeleton (requested)"; the Skeleton (`bones`)
shipped unarmed: is an armed skeleton warrior still wanted?

### Owner's words

- 2026-12-10: "please use your judgement to add a few more horror kind of characters. we already have a vampire,
  skeleton (requested), zombie, ghoul, necromancer.. we should have like 5ish more of these sort of things."
- Standing rules: never import a creature missing move, attack, hit or die (2026-12-08); Mixamo auto-rigger approved;
  owner wants these quickly, so a ready Mixamo character is the first choice where one fits.

### Shared direction (all five)

- **Style:** dark horror, realistic rendering (README). Grimy, matte, worn; nothing glossy, plastic, cute or cartoon.
  No glow except, where a section allows it, dim eyes (emissive <= 0.3, H3). No particles, no cloth sim.
- **Blood:** deep red only (dried ~#3e0a0c, fresh ~#6e0f12; wet only in the roughness map), never cartoon red,
  orange-red or emissive. Only where the section says.
- **Readability:** under the standard Menagerie light every one must read as shapes and materials, never a black blob:
  keep the darkest large area above ~#2a2a2a and the key feature (face, claws, hands, straw) lighter than the body.
- **Loose detail** (cloth tears, bandage strips, straw, robe hem and wisps): skinned mesh with alphaTest cutout
  (>= 0.5, double-sided), weighted to existing joints only (H3, V5). <= 4 materials full, 1 on the game LOD.
- **No props:** `prop` unset on every entry. Claws, sickles and twig fingers are part of the hand mesh. No post,
  sarcophagus, scythe, lantern or weapon.
- **Sources:** route a (ready Mixamo character + Mixamo clips), b (CC0/CC-BY Sketchfab, regraded, Mixamo auto-rig +
  Mixamo clips), c (two sources, each credited). Download per 15a/F11 (token from art-tokens.env in the repo root, archive in its own new
  empty folder, nothing in it executed). Raw Mixamo files only in the private art folder, never in git.
- **AI check on every Sketchfab download** (README backlog 17, fae brief): reject a source with "Meshy/Tripo/Rodin/AI"
  anywhere in the archive or page, a single baked-light texture with no roughness/normal map, or triangle soup with no
  edge loops at the joints. Then take the second pick and say so in the report.
- **Swap rule (plan):** a creature with no a/b/c source in one search session is replaced by a stand-in from banshee,
  plague doctor (no mask IP), headless horseman (on foot), lich; the artist records the swap here, no owner question.
- **Clips:** every clip below is a real Mixamo name (checked 2026-12-10 in the Mixamo catalogue). First choice, then
  the alternative in brackets. No pick reuses its nearest neighbour's walk or attack, and none of the five uses
  Zombie Walk, Zombie Attack or Zombie Dying (zombie, Mutant, vampire-demon) or the Mutant pack (wendigo, Mutant).
  Known neighbour clips: wendigo and Mutant = Mutant Walking / Mutant Swiping / Mutant Roaring / Mutant Dying;
  zombie and skeleton = Zombie Walk / Zombie Attack / Zombie Dying; vampire-demon = Sneak Walk, Zombie Attack, Hit
  Reaction, Zombie Dying, Zombie Stand Up, Mutant Jump Attack (README 17c); fae = Crouched Walking, zombie swipe,
  flinch, Falling Back Death. Troll, frost giant and Black wolf use their own source clips; Nightshade uses Mixamo
  caster clips. The artist confirms the neighbour's actual clip in the private art folder before baking and writes
  it in the "neighbour" column of the build report. Clip names in the file follow H2 (attack = `attack`, `slash` or
  `smash`; labels are labels only); root motion stripped, in place; feet planted in walk/run (no sliding).
- **H1 drop order** if the full .glb is over 3 MB after `art-anim.mjs`: drop extras from the end of each table's
  extras first (never walk/attack/hit/die) and record the dropped clip in that creature's section.

### Build order (quickest first)

1. **Mummy**: one textured, fully bandaged Sketchfab body; only the head wrap and loose strips to add.
2. **Werewolf**: one textured Sketchfab body; torn trousers and shirt shreds to add.
3. **Scarecrow**: one Sketchfab model if it passes the AI check; else route c (slower).
4. **Flesh golem**: Mixamo body already rigged, but skin repaint, stitches and the oversized arm take time.
5. **Wraith**: two sources plus step 2's `wraithFloat.ts` (must land first) and the H6/H7 leg and die work.

Each build deploys on its own (`scripts/deploy.sh matchmaker-frontend`) and is reviewed live before the next.

### Werewolf (`werewolf`, "Werewolf")

> **Superseded 2026-12-11:** this "Howling" build is parked (plan feedback-2026-12-11 step 1). The rebuild is
> [Werewolf redo](#werewolf-redo-2026-12-11) below; the look goals here still apply where it says so.

**Source (route b).**
1. **Primary: "Howling" by danieledefilippis**, Sketchfab, **CC-BY 4.0**, 52,300 faces / 32.7k verts, textured PBR
   game model, no rig, 2021-10-08. https://sketchfab.com/3d-models/howling-dcfbf9904cd64ea598d5600e7451a6d1
   Why: a full-body original werewolf game model (author's UE5 portfolio piece): long snarling muzzle with fangs,
   upright ears, a shaggy mane over the shoulders, long clawed hands, heels lifted. Nude: clothes are added.
2. **Second: "Alpha werewolf" by sprngtrp727**, CC-BY 4.0, 28,946 faces, textured, 2021-11-26,
   https://sketchfab.com/3d-models/alpha-werewolf-8eb41176dece43998661b8fa14c1da33
Rejected: "AWIL Werewolf" (film IP: An American Werewolf in London), "Skyrim Werewolf Rig" (game rip), Mulberry_Bill
"Werewolf" (456k untextured sculpt), Tilt Brush and furry/Aphmau uploads (cartoony), "Werewolf Walking (Furry)".

**Look.**
- Shape: hulking and heavy, ~2.3 m to the ear tips standing, wider in the chest and shoulders than the wendigo, a thick
  fur mass on neck, shoulders and forearms, long muzzle, upright ears, heels lifted (digitigrade or close to it).
  The wendigo is gaunt with a skull face and antlers; side by side they must not share an outline.
- Fur: charcoal to dark grey-brown, lighter ash grey on chest, throat and inner arms so the body reads (no black blob).
  Mane as alphaTest fur cards. Skin on pads, nose and lips dark grey, matte. Not the wendigo's bone grey and dark red.
- Clothes (artist builds, like the vampire's): human trousers ripped off at mid-shin with ragged hems, burst at the
  thigh; the shirt is almost gone, shreds hanging from one shoulder and the waist. CC0 Poly Haven/ambientCG fabric,
  dark denim or brown wool, tears as cutouts. No belt buckles, armour or straps.
- Blood: muzzle, chin, chest fur and claws, deep red. Teeth yellowed ivory, gums dark red. Eyes amber with a wet
  highlight, **no glow**. Claws dark horn, 6-10 cm.
- Materials (<= 4): fur/skin, fur cards, cloth, mouth/eyes. Fur roughness 0.8-0.9, cloth 0.85-0.95, teeth 0.4.

**Clips.**

| Name | Label | Mixamo clip (alternative) | Must look like |
|---|---|---|---|
| `walk` | - | Orc Walk (Dwarf Walk) | heavy, rolling, shoulders forward; not the wendigo's Mutant Walking |
| `attack` | "Maul" | Quad Punch (Combo Punch) | fast claw flurry with open hands (fingers baked to a claw curl, never fists) |
| `hit` | - | Big Side Hit (Standing React Large From Front) | |
| `die` | - | Standing React Death Forward (Death From The Front) | ends face down on the floor |
| `roar` | "Howl" | Roar (Yelling Out) | head thrown back at the peak (artist keys the neck up if the clip doesn't) |
| `run` | "Lope" | Crouched Run (Medium Run) | secondary to `walk` (H2) |
| `pounce` | "Pounce" | Jump Attack (Standing Jump) | ends on the floor; not vampire-demon's Mutant Jump Attack |

H1 drop order: `pounce`, then `run`.

**Credit line:** "Howling" by danieledefilippis (Sketchfab, CC-BY 4.0, URL); changed: torn clothes added (Poly Haven/
ambientCG CC0 fabric, credited), blood added, decimated, Mixamo auto-rig, Mixamo clips, game LOD.

**Review shots:** beside the wendigo and the Black wolf; head 3/4 close-up (muzzle, fangs, blood); each clip
mid-motion; die from the side at floor level; game LOD at ~75 px top-down beside the wendigo, in walk.

**Done means (werewolf).**
1. Reads as a werewolf: wolf head with long muzzle, upright ears, fangs, fur mass, clawed hands, torn human clothes.
2. Beside the wendigo: heavier, furred, no skull face, no antlers; clearly a different creature, not a recolour.
3. Fur charcoal/grey-brown with lighter chest; face, claws and clothes read under the Menagerie light; no glow.
4. Blood deep red on muzzle and claws, never cartoon red.
5. Height ~2.3 m (2.1-2.5) to the ear tips.
6. Walk, Maul, hit, die, Howl, Lope, Pounce play (or the dropped extras are recorded); Maul hands are claws, not fists.
7. Feet planted in walk and Lope; die ends on the floor, nothing through it.
8. Game LOD at ~75 px reads as a hunched furred biped with a muzzle, not a dark blob.

**Build (step 3, artist, 2026-12-10): primary source, route b.** "Howling" by danieledefilippis (CC-BY 4.0; hand
sculpt, normal and roughness maps, no AI markers) straightened from its crouch on a temporary rig, decimated to 12.6k
body tris, 1,500 of 15.6k fur cards kept (widened 1.35x), eyes kept, eye shells dropped. Torn trousers (ragged hem at
mid-shin, burst left thigh, torn right knee) and shirt shreds (waist band, right shoulder strip) cut from the body
surface; **Poly Haven Denim Fabric (CC0, Rob Tuytel)** darkened and faded, linen (already credited) dirtied brown;
blood baked on muzzle, chin, chest and claws; pink gums/tongue pulled to dark red. One 2048 atlas, shipped base 1536 /
normal 1024 / roughness 512 webp; one material (MASK 0.5, double-sided), no emissive.
Mixamo auto-rig only succeeded with the **no-fingers skeleton** (25 joints; Standard failed 8x on the claws), so the
claws keep their sculpted curl in every clip (Maul is never a fist). Clips (none is the wendigo's Mutant set or
base Hit/Run): Orc Walk, Quad Punch (Maul), Big Side Hit, Standing React Death Forward (ends face down), Roar (Howl;
head goes up, not fully thrown back), Crouched Run (Lope), Standing Jump (Pounce). Nothing dropped.
Gate: full 18,085 tris / 25 joints / 1 material / 1.73 MB; game LOD 2,996 tris / 0.48 MB (walk, run, attack, hit, die).
Gait buttons now use the character's own labels (run shows "Lope"; the centaur's "Gallop" also appears now).
Known: neck fur cards read as flat grey strips in close-up; die travels ~1.5 m from its start.

**Review (step 4, art-director, 2026-12-10, pre-deploy shots in the private art folder `ww/review/`): FAIL.**
PASS 2 (no skull/antlers, heavier, not a recolour), 3 (lighter chest, amber eyes no glow, denim reads), 4 (deep red
mouth/claws, not cartoon), 5 (2.3 m), 6 (all seven clips, nothing dropped, Maul hands stay claws), 7 (feet planted;
die ends prone on the floor), 8 (LOD reads as a hunched biped, lighter than the wendigo). **FAIL 1:** the "thick fur
mass on neck, shoulders and forearms" is a thin ruff of flat strips at the neck only; torso, shoulders and arms read
as bare grey skin, so beside the wendigo it reads as a hairless ghoul with a wolf head. Fix: shoulders/upper back
mane, forearm and calf tufts in fur cards (bushier, tapered, alphaTest, tinted to the body), staying <= 20k tris by
decimating the body further (12.6k -> ~9-10k is fine at this size) and dropping eye/mouth interior tris if needed;
paint fur strokes into the albedo/normal on shoulders and forearms so the silhouette and surface agree.
Also fix in the same pass (brief clip table, cheap): Howl keys the neck/head up so the muzzle points at the sky at
the peak. Notes (not blocking): die travels ~1.5 m (pull it back in place so the side shot stays framed); add the
Black wolf comparison shot when its glb exists; front view of the open maw with side-set eyes looks odd head-on,
the 3/4 and profile are the views that sell it.

**Fix (round 1, artist, 2026-12-10).** Fur mass: 1,350 added tapered alphaTest cards (950 mane over the shoulders,
upper back and back of the neck, 130 per forearm, 70 per calf), roots sunk into the skin, lifted 15-40 degrees,
cut from the source hair texture (the whole texture is now baked into the fur atlas region) and darkened to the
charcoal body; fur strokes painted into albedo and normal under the cards. Body decimated 12.6k -> 9.6k tris after
skinning (weights and UVs interpolated). Howl: neck -12 and head -20 degrees eased in over the clip's peak, so the
muzzle points at the sky at mid-clip. Die: the hips' horizontal travel is eased back, so it ends where it started.
Gate: full 17,784 tris / 25 joints / 1 material / 1.86 MB; game LOD 2,997 tris / 0.55 MB.

**Fix (live check, artist, 2026-12-11): die sank through the floor.** Mixamo's death clip assumes Mixamo proportions:
skinned vertices went ~25% of the height below the floor (-0.56 m) from t=1 s on, already in the first build (the
round-1 in-place edit touched only the horizontal hips channels). Now every clip is grounded at build time: per frame
the lowest skinned vertex is measured and the hips lifted by exactly what is below the rest floor (never lowered).
Checked by skinning the shipped GLBs outside Blender (`ww/scripts/floorcheck.py`, every 0.05 s): die lowest -0.2% of
the height (~5 mm), all clips within -0.6%, full model and game LOD. Crown fur cards (445, centre above the head
joint) are bound to the head bone only. Credit text: fur cards added, not only thinned.

**Review (round 2, art-director, 2026-12-10, shots `ww/review/r2-*`, `20b-back`, `22-die`): PASS.**
1 PASS: shoulder/back mane, forearm and calf tufts now read as a fur mass from the back and 3/4; head-on the bare
chest is flanked by mane, so with the wolf head it reads werewolf, not ghoul. 2 PASS: beside the wendigo the furred
shoulders and bulk give a different outline. 3-6, 8 PASS as before (LOD top-down shows shaggy shoulders and muzzle).
Howl: muzzle at the sky at the peak, as the clip table asks. 7 PASS: die ends prone in place.
Notes (not blocking): a few head-fur cards float above the skull at the Howl peak and in the die fall (re-skin them
to the head bone); a flat black patch on the left pec/shoulder in the 3/4 (atlas bleed?); head-on the neck cards
still read as dark strips; credits line says "fur cards thinned", update to "fur cards added"; Black wolf comparison
shot still owed when its glb exists.

#### Werewolf redo (2026-12-11)

> Plan: [docs/feedback-2026-12-11.md](../feedback-2026-12-11.md#werewolf-redo-planned-2026-12-11) step 3 (brief).
> Tech: W1-W10 in [docs/tech/feedback-2026-12-11.md](../tech/feedback-2026-12-11.md#werewolf-redo-mode-plan-2026-12-11).
> Status: **BLOCKED at source pick** (art-director, 2026-12-11). No source meets rule (a) or (b); per the plan the
> step stops here and the coordinator asks the owner. Nothing below may be built until a source is approved.

**Owner (verbatim, 2026-12-11):** "the werewolf has no redeeming qualities. it looks like it's been animated by a 4
year old on heroin with down syndrom. literally nothing about this makes sense"

**Diagnosis.** "Howling" is a crouched digitigrade beast. It was straightened onto a Mixamo no-fingers rig, driven by
human clips and lifted per frame to stay above the floor; the reviews judged stills, never motion. The rule now
(README "Asset sources"): pick a body that suits its animation source, never straighten a crouched beast onto Mixamo.

**Search session (2026-12-11, one session as the plan allows).** Sketchfab API, downloadable, CC-BY/CC0, queries
werewolf, lycan, lycanthrope, wolfman, wolf man, worgen, wolf warrior, anthro wolf, beastman, wolf creature, werewolf
+ rigged/animated/attack/death/walk/t-pose/base mesh/game ready/realistic/pbr, sorted by likes and with
`animated=true` (about 400 results). Mixamo character catalogue: no werewolf (wolf/beast/lycan return only Mutant).
Finalists were downloaded (each archive in its own empty folder, nothing run) and the glTF clip list, joint names and
materials read; bodies without clips were rendered front and side beside a Mixamo body at equal height
(`/tmp/wwrender/`, Blender, not kept).

**Route (a): own rig + own walk/attack/hit/die. None qualifies.**

| Candidate | Clips found | Verdict |
|---|---|---|
| "Werewolf_animations", Howard the Lipscomb (95c125ca) | Idle, Walk, Run, AttackWalk, turns, Alerted; **no hit, no die** | fails clip rule; rig carries Unity FX nodes (FX_patrol, Particle Flames): a game export, shorts and sneakers |
| "Nightmare Creature 1#" (9fb509d2), 21 clips | full set | re-upload of a Unity Asset Store pack ("support original creator"): not original |
| "Skyrim Werewolf Rig", "Wolf. New Order" (Wolfenstein), "Dauntless Frostwulf", "Warcraft Rumble Worgen", "WEREWOLF from protofactor" (3 re-uploads), "Werewolf new deadlock", "LEGO Studios: The Werewolf", "Lycanis" (XFire Games) | 5-48 | game rips or commercial-asset re-uploads |
| "Werewolf Final" ZionE (WC3, 2.5k tris), "Whulvk" (Blockbench), "Werewolf Stylized Animated", "Stylized Nightmarish Werewolf", "Werewolf" dartuchiwa (createdwithai) | 3-24 | cartoony/low-poly stylized, or AI |
| "Werewolf" HiagoTadeu, nick_namz, "SHEWOLF", "Werewolf" alexthebear | 1 | one clip only |

**Route (b): upright body with human-length limbs, Mixamo clips unchanged. None qualifies.**

| Candidate | Body check | Verdict |
|---|---|---|
| "Werewolf" Raymond S G Foster (3d1d548b, CC-BY, 2023; MakeHuman-based 2018 "Were Wolf" 444a7edd) | T-pose, human proportions, fingers, rigify meta-rig: **fits Mixamo** | **look fails**: smooth furry-anthro fox head (white mask, blue eyes, closed mouth, white-tipped fox tail); needs a new head, not a regrade |
| "Wolfman" aaolson817 (6f207297, 2018) | mid-stride with bent knees and a forward neck, untextured | needs re-posing (the banned straightening) and a full texture |
| "Werewolf with fur" / "no Fur" gilles.schaeck (2021) | side view: hunched, neck horizontal, bent knees, digitigrade | crouched beast, same failure as Howling |
| "Alpha werewolf", "Werewolf" 20mine07, "Lobin", "Lycan" KillerOz1, "Monster_ Werewolf" | crouched/feral poses or sculpt statues | crouched or not a game body |
| "Werewolf in Glabro form" cainitech (2020) | A-pose, human proportions | untextured student sculpt, short near-human muzzle: no werewolf read |
| "Lycanthropos" SammyTheCitipati | T-pose | DAZ content re-upload (author's uploads are DAZ/FNAF exports) |
| "Hazasin Werewolf", "Werewolf in T pose" MAROUANE03, "Werewolf Horror Creature" herogaming0901, "FREE Werewolf in jacket" | upright | AI: author's other uploads tagged Meshy/createdwithai or mass single-`material_0` generator output |

**Options for the owner (coordinator asks; one question).** All keep the motion rule; none straightens a beast.
1. **Human body + werewolf head, Mixamo clips** (as the vampire redo 17Ra does on Renderpeople Eric): a CC-BY
   Renderpeople/Mixamo-proportioned male body in torn clothes, with the "Howling" head and hands (CC-BY,
   danieledefilippis; realistic snarling muzzle, already credited) grafted on, fur cards over neck/shoulders/forearms.
   The body is human, so Mixamo clips fit; the head rides the Mixamo Head bone. Needs a rule change: two sources.
2. **Raymond Foster body + Howling head:** the MakeHuman-proportioned T-pose body with its fox head and tail replaced
   by the Howling head, regraded charcoal. Same rule change; fur reads better than option 1 out of the box.
3. **Wait or commission:** no werewolf until a suitable (a)/(b) source appears; the Menagerie stays without one.
My recommendation: option 1 (one human body proven in the vampire redo, head detail the owner hasn't objected to).

**Carries over once a source is approved (rewritten then, with clip table, W4 joint map if route (a), credit line).**
- Look from the old brief: hulking, ~2.3 m (2.1-2.5) to ear tips, fur mass on neck/shoulders/forearms (cards,
  alphaTest), long muzzle with fangs, upright ears, amber eyes **no glow**, charcoal/grey-brown fur with lighter chest,
  torn human trousers and shirt shreds, deep-red blood on muzzle/chest/claws; not the wendigo's outline or palette.
- Motion review rule (plan): every clip as a >= 8-frame strip, side + game camera; feet planted while in contact, no
  pops/flips/backward knees or elbows, no jitter, no sinking or floating, reads as its label; art-pose numbers pasted.
- No hip lifts or floor hacks (W3); clips not retargeted across proportions they don't fit.

### Mummy (`mummy`, "Mummy")

**Source (route b).**
1. **Primary: "The Mummy" by apsmassi**, Sketchfab, **CC-BY 4.0**, 30,374 faces / 15.3k verts, textured, no rig,
   2022-06-13. https://sketchfab.com/3d-models/the-mummy-39aa60338db4419abd5bd512babb56f1
   Why: full body wrapped in layered bandage strips with a few loose ends already modelled; A-pose, so it auto-rigs
   cleanly. Its head is a bare grey human face: the artist wraps it (see Look).
2. **Second (route c): "Zombie_Smoke_Mummy_Character" by ahmagh2e**, CC-BY 4.0, 15,649 faces, textured, 2024-12-31,
   https://sketchfab.com/3d-models/zombiesmokemummycharacter12mb-855ade268167415e954f4377ed4519c5 (a desiccated
   body, no bandages) + bandage shell and strips built by the artist with a CC0 linen/gauze texture. Post-2023: the
   AI check is strict here.
Rejected: PUBG/Fortnite mummy skins (game IP), "Murray - Hotel Transylvania" (film IP), D3mtt "Mummy" (cartoon
head bust), "Stylized"/chibi mummies (cartoony), s8819296 uploads (AI dumps), museum scans (real human remains).

**Look.**
- Shape: gaunt, stiff, upright-ish, ~1.85 m. Not a wrapped zombie: no hunch, no lolling head; arms move stiffly.
- Linen: grey-brown, dirty and aged (#8a7d66 highlights to #5c5244, stains #3a3128), layered wraps with visible strip
  edges. 3-6 loose strips (20-50 cm) trailing from forearms, waist and one knee, alphaTest, frayed ends.
- Head: fully wrapped except a gap over the eyes and a torn gap at the mouth showing dried leathery skin (#3b2a20)
  and a few yellowed teeth. Eye sockets dark; at most a faint dull glint (emissive <= 0.3) or none.
- Gaps elsewhere (a hand, a shin) show the same dried skin. Dust in the crevices. No gold, jewellery, pharaoh
  headdress or Egyptian props; no blood (dry undead).
- Materials (<= 4): linen (roughness 0.9-0.95), linen strips (alphaTest), dried skin/teeth/eyes (0.7-0.8).

**Clips.**

| Name | Label | Mixamo clip (alternative) | Must look like |
|---|---|---|---|
| `walk` | - | Injured Walk (Walker Walk) | stiff, dragging shamble, upright torso; not Zombie Walk |
| `attack` | "Grasp" | **2026-12-11:** Grab And Slam, reach + clamp only, cut before any lift/slam/crouch (Standing Melee Attack Downward as a two-hand forward-down club; else hand-keyed). Was Superhuman Choke Lift: rejected | the classic mummy reach: both arms come up straight ahead together at or just below shoulder height, torso leans in a little, hands clamp at chest/throat height, back to stance. Never a hand above the head, a single raised arm, a fist in the air or a victim lift (owner: "like freddy murcury"); not the zombie's swipe |
| `hit` | - | Stomach Hit (Getting Hit) | stiff recoil |
| `die` | - | Standing Death Backward 01 (Dying Backwards) | topples back stiffly, ends flat on the floor |
| `idle` | "Idle" | Injured Hurting Idle (Injured Idle) | |
| `rise` | "Rise" | **2026-12-11:** hand-keyed in Blender on the Romero rig (preferred); a Mixamo supine floor-to-stand clip only if it has no push-off. Was Stand Up: rejected | starts flat on its back, face up; rises board-stiff: body straight, pivots up from the planted heels with arms lifting forward (or a straight-torso sit-up from the waist, then a slow stiff stand). No hand push-off, roll, kneel or scramble; feet never slide. Ends upright in the idle stance. No sarcophagus or props; no zombie clip, not vampire-demon's Zombie Stand Up |

H1 drop order: `idle`, then `rise`.

**Credit line:** "The Mummy" by apsmassi (Sketchfab, CC-BY 4.0, URL); changed: head wrapped, loose strips added,
regraded, decimated, Mixamo auto-rig, Mixamo clips, game LOD.

**Review shots:** beside the zombie; head close-up (wrap, eye gap, mouth tear); each clip mid-motion; rise from its
first frame (lying) to standing; die from the side at floor level; game LOD at ~75 px beside the zombie, in walk.

**Done means (mummy).**
1. Reads as a mummy: wrapped head to foot in aged grey-brown linen with trailing strips; dried skin in a few gaps.
2. Beside the zombie: upright and stiff, wrapped silhouette, different walk and attack; not a wrapped zombie.
3. Linen reads as cloth with strip edges and stains, matte; not a smooth plastic suit, not bright white.
4. No glow beyond a faint eye glint; no gold, headdress, sarcophagus or other object.
5. Height ~1.85 m (1.75-1.95).
6. Walk, Grasp, hit, die, Idle and Rise play (or the drop is recorded); Rise starts on the floor and ends standing.
7. Strips swing with the body (skinned), never stretch into spikes or poke through the floor; die ends on the floor.
8. Game LOD at ~75 px reads as a pale wrapped figure, lighter than the zombie.

**Build (step 5, artist, 2026-12-10): source swap to route c.** Both picks failed the checks: apsmassi's "The Mummy"
ships textures named `T_M_MED_Critter_Maniac_*` (Fortnite naming: probable game rip); ahmagh2e's mesh is one
triangle soup with no edge loops at the joints and holes (fails the AI check). No other usable CC0/CC-BY mummy found
(cartoon, PUBG or fan models only). Built instead: Mixamo's **Romero** (gaunt, bald; Mixamo terms; Prisoner B Styperek
tried first, but he lacks a right forearm and hand) decimated to 16k tris, clothes slimmed, re-UVed per limb onto one
painted 2048 atlas (shipped at 1024 webp): layered helical strips with crossing wraps, strip-edge shadows, dust and
stains, weave from **Poly Haven rough_linen (CC0, colormass and Rico Cilliers)**, eye slit and torn mouth (teeth
kept, dulled), dried-skin gaps on the left forearm and thigh, right shin and right hand; 4 loose alphaTest strips
(both forearms, waist to thigh, below the right knee) skinned to existing joints. One material (MASK 0.5,
double-sided), 65 joints, no emissive.
Clips (none is a zombie clip; zombie uses Zombie Walk/Attack/Reaction Hit/Death): `walk` Injured Walk (right leg
and arm, c9c6eaa4), `attack` "Grasp" **Superhuman Choke Lift** (one-hand throat grab and lift, frames 20-165, turned
to face front, in place; Strangling was a struggle from behind, Grab And Slam ends crouched), `hit` **Shove
Reaction** (Stomach Hit is a boxing guard), `die` Standing Death Backward 01, `idle` Injured Hurting Idle, `rise`
**Stand Up** (from lying on its back; Getting Up ends in a boxing guard). Floor contact fixed per clip.
Gate: full 16,071 tris / 65 joints / 1 material / 1.41 MB with all extras (nothing dropped); game LOD 2,992 tris /
0.47 MB (walk, attack, hit, die). Known: the walk leans forward more than "upright"; the shoulder tops show some
texture stretch close up.
Round 1 fixes (artist, 2026-12-10, after a2d212f): belt, buckle, laces and eyelets deleted; boots smoothed and
narrowed into wrapped feet (no sole edge); ears squeezed under the wrap; linen lifted to grey-brown (#625a4d to
#9a9180), softer strip-edge shadows, normal relief x3; 5 loose strips 34-48 cm (both arms, waist, right hip, below the
right knee), lighter, none past a hand (the die sliver is gone). Full 16,089 tris / 1.44 MB, game 2,998 / 0.48 MB.

**Review (step 6, art-director, 2026-12-10, local shots 30-35): FAIL, fix=artist.** Accepted deviations: the source
swap to Mixamo Romero (both brief picks rightly rejected); one-hand Superhuman Choke Lift as "Grasp" (still a throat
grab, unlike the zombie's swipe); Injured Walk's forward lean (the brief named that clip); Shove Reaction and Stand Up.
PASS: 4 (no glow, no object), 5 (1.85 m), 6 (all six clips; Rise lies on its back, ends standing). FAIL:
1. **Laced boots** (Romero's shoes) on both feet: wrap the feet like the shins (reshape to a wrapped foot or paint
   the shoe as wrapped linen, no laces, no sole edge). DM1.
2. **Head reads as a bald man with striped paint**: the ears stick out bare; tuck/flatten them under the wrap and
   paint them as linen. Give the skull wrap a visible layered edge (normal map from the strip-edge height; same
   single material). DM1/DM3.
3. **Linen reads as a skin-tight printed suit, too dark**: whole body sits around #5c5244, close to the floor. Lift the
   base toward the brief's #8a7d66 highlights (stains stay #3a3128), add the strip-edge normal map so wraps have
   relief, hide the trouser waistband line. DM3.
4. **Loose strips barely visible** in every shot: make 3-6 strips 30-50 cm, linen-light, readable at full-body framing.
   DM1/DM7.
5. **Game LOD at 75 px is a dark brown figure on a brown floor**, darker than the zombie's shirt: must read pale after
   fix 3. DM8.
6. Die side shot: a thin black sliver lies under the right hand at floor level; remove it if it is a strip or a
   shadow-casting plane clipping the floor. DM7.
Reshoot 30, 31, 34, 35 after the fix.

**Review round 2 (step 6, art-director, 2026-12-10, shots 40-46 on 11797fc): PASS.** Round-1 fixes land: wrapped
feet, no boots/laces/belt (DM1); ears tucked, eye gap and torn mouth with teeth read (DM1); linen lifted to a pale
grey-brown, clearly lighter than the zombie at 75 px (DM8); hip/waist strips visible at full body (DM1/DM7); die
lies flat with hands on the floor, no sliver (DM7). DM2-6 unchanged from round 1 (PASS). Polish notes for a later
step, not blocking: wrap edges still read partly as painted dark lines on the torso and legs (more height relief
would help DM3); two strips stand up off the chest/shoulder in the die pose instead of lying flat; a faint
waistband line remains at the back of the hips; shoulder texture stretch close up.

**Rework: Grasp and Rise (brief, art-director, 2026-12-11; plan feedback-2026-12-11 "Mummy attack and rise").**
Owner (verbatim): "the mummy attack seems like nonsense. its like freddy murcury. also rise seems like nonsense".
Choke Lift read as a victory fist; Stand Up read as a man getting off the floor. Only `attack` and `rise` change
(clip table above); model, texture, other clips and credits stay. Game LOD: walk/attack/hit/die with the new attack.
- Mood: Karloff-style undead stiffness. Joints barely bend: elbows near straight, knees locked in the rise pivot,
  head fixed on the spine; slow in, sudden clamp (attack), slow and even throughout (rise). No bounce, no athletics.
- Limits (tech M1/M2): rotations any joint, translation on Hips only, no scale, <= 30 keys/s; in place (Hips X/Z
  drift <= 0.15 m, the lunge returns to start); each foot joint X/Z drift <= 0.05 m while on the floor; `attack`
  1.0-2.2 s, `rise` 2.0-4.5 s; last frame within 0.05 m Hips height and 10 deg spine of `idle` frame 0 (no pop).
- Pose check (M3) is the gate for floor/hands/spine; the shots below are the gate for the look.

**Review shots (rework):** attack at wind-up, reach and clamp, front and side, beside the zombie's attack at the
same moments; rise at first frame, 1/3, 2/3 and end, side view; rise frame 0 low side view at floor level; attack
clamp and rise 1/3 at the Menagerie/game camera angle.

**Done means (rework).**
R1. Grasp reads as the classic mummy reach: both arms straight out ahead together, hands at chest/throat height and
    >= 0.35 m in front of the hips at the clamp; no hand above the head on any frame; no single raised arm, fist or lift.
R2. Grasp beside the zombie's attack: clearly different (straight two-arm reach vs swipe).
R3. Rise frame 0: flat on its back, face up, whole body on the floor; no strip, head wrap or hand through the floor.
R4. Rise reads stiff and undead: straight body pivot (or straight-torso sit-up then slow stand); no hand push-off,
    roll, kneel or scramble; feet stay planted, no sliding.
R5. Both clips end in the idle stance with no visible pop; Grasp returns to its start spot.
R6. From the game camera both read at a glance as "mummy grabs" and "mummy rises"; nothing cartoony or comic.
R7. Walk, hit, die and Idle unchanged; zombie and vampire-demon unchanged; game LOD attack is the new Grasp.

**Build (rework step 2b-2d, artist, 2026-12-11): both clips hand-keyed** (no Mixamo candidate: Grab And Slam lifts,
floor-to-stand clips push off). Keys computed by forward kinematics on the Romero rig (script
`art-work/mummy/tools/keymummy.mjs`), rotations on every idle-keyed joint + Hips translation, no scale, linear.
`attack` "Grasp" 1.85 s, 30 keys/s: starts and ends on `idle` frame 0 (legs and Hips untouched: feet do not move);
both arms rise slowly straight ahead, palms down, just below shoulder height (0-0.55 s), sudden 15 deg lean with
hands converging and fingers clamping at chest/throat height (0.55-0.75 s), short squeeze tremor, release to idle.
`rise` "Rise" 3.75 s, 20 keys/s: lies flat on its back, hands on the thighs (0-0.35 s), board-stiff pivot about the
planted right ankle with straight legs (0.35-2.75 s; Hips lifted per key so the lowest skinned vertex stays at Y 0),
arms lift forward to the mummy reach on the way up, then settles into the idle stance (spine half way: ends 8 deg
from vertical, idle is 16). The rise moves Hips ~0.9 m in Z (lying to standing), the attack none. Pose check
passes on both files. Full 16,089 tris / 1.19 MB, game LOD 2,998 / 0.43 MB (smaller than before).
Round 1 fixes (artist, 2026-12-11, AD review FAIL R1/R6): Grasp 2.0 s: starts from idle with the arms low, both
rise together into the reach (0.1-0.75 s), clamp at 0.75-0.92 s; pelvis, legs and spine straighten toward the bind
pose during the reach (right ankle pinned by Hips translation), 15 deg lean; elbows straight, wrists in line with
the forearm, hands turn 35 deg inward and fingers curl 55 deg at the clamp. Loose strips (model change, both files):
the two arm strips turned from hanging straight down in the bind to trailing along the arm (75 deg), rigidly
skinned to arm/forearm, so they no longer stick out as boards with the arms down or forward; thigh strips 100%
UpLeg (no Hips share). Full 1.21 MB, game 0.44 MB.
Live verify fixes (artist, 2026-12-11): game LOD skeleton pruned 65 -> 22 joints (fingers, HeadTop_End, Toe_End
dropped, their vertices on the hand/head/foot; gate rule game-joints now allows a subset of the full model's joints);
Crowd, 100 game-LOD mummies at 4x throttle (local file, same session): 57-60 fps, animate 6.2-6.9 ms, draw 7.8-9.5 ms,
102 calls, 301k tris (65 joints: 31-34 fps, 11.3-13.7 / 15.6-18.7 ms; fae control 58-60 fps, 5.1-5.6 / 7.9-8.8 ms).
Rise: the left foot lifts to its idle height before stepping to the idle spot (two-bone IK; toe slide 0.048 m).
Grasp: finger curl about each joint's own bind-pose axis (no flips), Hips lifted 8 mm where the straightened toes
touched below the floor. Arm strips lie flat along the arm, 75% length, on the arm's underside (no jut in die).
Menagerie: Rise cuts in (blendIn 0): any cross-fade from standing swings the legs through the floor.

**Review (rework step 3, art-director, 2026-12-11, live build d899690e11d1, verifier live PASS): PASS.** R1-R7 PASS
(rounds: review2 FAIL R1/R6 no wind-up, limp hands; review3 PASS; fix round 1 PASS; live PASS). Grasp is the classic
straight two-arm reach with a fist clamp at chest/throat height; Rise is the board-stiff pivot from its back with
no push-off; walk->Grasp blends smoothly (verify-mummy-live/trans). Game LOD (22 joints, no finger curl) still reads
as a wrapped mummy in walk/Grasp/hit/die at ~75 px. Minor, accepted: in the die end, front view, the left upper-arm
strip shows edge-on as a small dark blade (close-up only). Known: from the near top-down game camera the forward
arms foreshorten; if fights use that camera, angle the Grasp hands slightly down and out (later step).
Crowd (100 game-LOD, 4x throttle, live, same session): mummy 52-60 fps, animate 6.4/7.6 ms, draw 8.7/11.1 ms,
102 calls, 301k tris; fae control 57-60 fps, 5.9/7.0, 9.1/11.4 ms, 152 calls, 308k (mummy on par with fae).

### Flesh golem (`flesh-golem`, "Flesh golem")

**Source (route a, reworked: ready Mixamo character + CC0 textures).**
1. **Primary: Mixamo "Brute"** (Adobe Mixamo, rigged, textured): a big bald shirtless man in work trousers. Already
   rigged on Mixamo, so no auto-rig step. The artist turns him into the golem: repainted patchwork skin, stitches and
   staples, one oversized arm, hunch, scaled to 2.6 m. Skin patch and stitch detail from CC0 textures (ambientCG/Poly
   Haven leather/skin/fabric, credited) painted into his texture.
2. **Second (route b): "Flesh Golem" by Eddie06**, Sketchfab, CC-BY 4.0, 15,575 faces, 2024-12-12,
   https://sketchfab.com/3d-models/flesh-golem-0381d36635c746adbb968112d5e906d5: an original amalgam of body parts
   and overgrown muscle (portfolio lore piece). Red demonic tint today: regrade to the palette below; drop horns or
   spikes if it has them. Post-2023: AI check strict.
Rejected: Marvel "Abomination" uploads (IP), "Frankenstein's Monster" fan models (flat head/bolts look, Fate IP),
abcd.169306 "Flesh Golem" (a multi-limbed insect beast, 425k), s8819296 "Stitched Patchwork Abomination" (AI dump),
Atahan3D 2026 bulk uploads (AI signs), Mixamo "Pumpkinhulk" (pumpkin head) and "Parasite" (reptile head, too close
to the Mutant).

**Look.**
- Shape: ~2.6 m, hunched, lumbering. Uneven shoulders: the right arm and shoulder ~1.3x the left (mesh scaled before
  weighting is kept; joints stay at 65 or fewer), right hand big enough to wrap a head. Bald, lumpy, scarred head of
  normal shape: **no flat top, no neck bolts, no green skin**.
- Skin: a patchwork of mismatched tones: pale grey-pink, sallow yellow, bruised purple-grey, one darker brown patch.
  Patches meet at crude dark stitches (thick black-brown thread, X-stitches) and dull rusty iron staples. Seams
  weep dried deep-red blood; a few puckered scars. Matte (0.7-0.85), slight wet sheen only on the weeping seams.
- Clothes: Brute's trousers torn and stained; barefoot or boots split open. No belts with buckles, chains or armour.
- Versus Troll, Frost giant, Mutant: no tusks, no ice, no reptile head; the stitched patchwork and the one huge arm
  carry the read.
- Eyes: mismatched (one clouded), no glow.

**Clips.**

| Name | Label | Mixamo clip (alternative) | Must look like |
|---|---|---|---|
| `walk` | - | Dwarf Walk (Walker Walk) | slow, heavy, side-to-side lumber at 2.6 m scale |
| `smash` | "Crush" | Smash (Grab And Slam) | overhead two-hand slam led by the big arm |
| `hit` | - | Big Stomach Hit (Big Hit To Head) | barely staggers: heavy |
| `die` | - | Falling Forward Death (Knocked Down) | falls forward like a felled tree, ends on the floor |
| `roar` | "Bellow" | Standing Yell (Yelling While Standing) | |
| `idle` | "Idle" | Orc Idle (Dwarf Idle) | |

H1 drop order: `idle`, then `roar`.

**Credit line:** Adobe Mixamo "Brute" (Mixamo licence); changed: patchwork skin repainted with CC0 textures (named,
author, licence), stitches and staples, right arm enlarged, scaled to 2.6 m, Mixamo clips, game LOD. If pick 2:
"Flesh Golem" by Eddie06 (CC-BY 4.0, URL); changed: regraded, decimated, Mixamo auto-rig, clips, game LOD.

**Build notes (2026-12-11, plan 2026-12-10 step 7).** Pick 1, Mixamo Brute. Axe, earrings, hair, moustache, lashes,
belt buckle and loops removed; hair/weapon/eye bones dropped (65 joints). Right shoulder 1.35x, arm 1.6x thick and 1.12x
long, hand 1.7x; hunch and a raised right shoulder as constant joint offsets. Skin painted procedurally in the
build (about 67 Voronoi patches in the six brief tones, cut seams, X-stitches, rusty staples, seepage, scars, one
clouded eye), so no CC0 texture files were used. Clips (none shared with Troll/Mutant (Mutant set) or Frost giant):
walk Dwarf Walk, smash Bash, hit Big Hit To Head, die Falling Forward Death, roar Standing Yell, idle Orc Idle.
Deviations: Crush is Bash, a one-arm overhead hammer-fist led by the big arm. Smash is a sideways swing, and Grab And
Slam turned the body 90 degrees mid-clip and read as a grab. Hit is the alternative because Big Stomach Hit doubles
him over. Hips: untouched, so they track the source exactly (art-sources.json, W3 0.000 m). In die the enlarged
chest and arm would sink, so the arms, spine, left hip, hand, toe and foot are re-posed with eased extra rotations.
Raw-export mocap noise (one-frame toe flick, trembling hands) is smoothed per joint: rotation only, never hip height.
`art-pose --motion` passes on both files. The heel kick on landing is in the source clip. Every clip was checked in
motion (10-12 frame strips at a fixed scale, side view and game camera).
Gate: full 14,920 tris, 65 joints, 1 material, textures 1536/1024/1024, 1.31 MB; game LOD 2,999 tris, 0.41 MB,
walk/smash/hit/die (idle and roar dropped per H1).

**Review shots:** beside the Troll, Frost giant and Mutant (true scale, same camera); head and big-arm close-up
(stitches, staples, skin tones); each clip mid-motion; die at floor level; top-down game camera at ~75 px beside Troll,
Frost giant and Mutant.

**Done means (flesh golem).**
1. Reads as a stitched flesh golem: patchwork of mismatched skin tones, crude stitches and staples, scars.
2. No green skin, flat head or neck bolts (not the film monster).
3. Hunched, uneven shoulders, one clearly oversized arm; ~2.6 m (2.45-2.75), taller than the Mutant.
4. Beside Troll, Frost giant and Mutant: a different creature at a glance (outline and skin).
5. Blood only as dried deep-red seepage at seams; no glow.
6. Walk, Crush, hit, die, Bellow, Idle play (or the drop is recorded); label reads "Crush", not "Smash".
7. Feet planted; die ends on the floor, nothing through it.
8. Game LOD at ~75 px: the lopsided big-arm outline still shows.

**Review round 1 (art-director, 2026-12-11, d2b3503): FAIL, motion.** Look PASS (patchwork, stitches, staples,
clouded eye, no green/flat head/bolts, taller than the Mutant, lopsided arm). Crush accepted as the one-arm Bash.
Fix: (1) `hit` is a boxer clip: fists up in a guard at the face from t=0 to the end, head snap back; the idle and walk
never raise the hands, so every hit snaps into a prizefighter guard. Use Big Stomach Hit with its fold damped, or
Standing React Large From Front; arms start and end hanging as in idle, small rock, no guard. (2) `die` end pose holds
the near leg lifted off the floor (frozen mid heel-kick): the kick may stay, but both legs settle flat by the last
0.5 s. (3) `roar` (Standing Yell) starts and ends in a deep squat with hands on knees and peaks bolt upright with both
arms pushed forward: reads as squat-then-sleepwalker, the hunch is gone. Swap to Yelling While Standing (hunch kept,
head and chest up, big arm flexed) or drop `roar` per H1 and record it. Notes: Crush stands still ~0.9 s before the
wind-up (trim); idle barely moves over 5.4 s; the patch pattern is evenly sized cells (vary sizes next pass).
Review is pre-deploy: art-motion.py could not film it (not live; local dev lacks deps), so judged from the artist's
strips + art-pose (pass). Next review films it live with art-motion.py.

**Review round 2 (art-director, 2026-12-12, 1e02acd4): FAIL, one clip.** Filmed with art-motion.py from a local build of
origin/main + stage10 art (`art-work/golem/ad-motion2/`). Fixed: hit (gut fold and straighten, no guard,
arms hang at both ends), die (heel kick, then legs flat on the floor; boots read grounded, no hover), Bellow (head
up, big fist to the chest, hunch kept, no squat), patch sizes varied. Fix: (1) Crush opens with the whole body,
feet included, pivoting ~80-90 deg in one frame (f000->f001, 1/15 s; side, front and game camera), then he holds with
his back to the target for ~0.5 s before the swing: the 0.70 s trim starts Bash mid-turn. Start where the body still
faces forward, or ease the hips' yaw in over >= 0.3 s with the feet planted. Notes: idle (Breathing Idle) stands
almost upright and shows no visible sway in 3 s filmed (frame change < 0.5%): keep the hunch; a round grey disc on
the left pectoral reads as a texture blot.

**Review round 3 (art-director, 2026-12-12, 6bed7dd1): PASS (pending owner motion check).** Filmed with art-motion.py
from a local build of origin/main + art.lock's golem files (`art-work/golem/ad-motion3/{front,game}`,
`ad-motion3s/side`); art-pose --motion passes both files. Crush (Standing Melee Attack Downward): winds up with a
smooth ~30 deg shoulder turn over 0.4 s, feet planted, big fist straight overhead at 0.53 s, slams dead ahead to the
floor by 1.07 s, recovers into the idle stance; no pivot (frame change even, 4-5% per frame). Hit (gut fold and
straighten), die (knees, face down, heel kick, legs flat from 1.73 s) and Bellow (head up, big fist to the chest)
look as in round 2. Idle braced and hunched, head turns. Notes: the idle/action stance is turned ~45-60 deg from
the walk's facing, so walk -> idle/attack swings the body and re-plants the feet over ~0.25 s (visible from the game
camera); for a later pass, yaw the axe-pack clips' hips to face the walk direction.

**Round 2 build notes (2026-12-12).** (1) `hit` = Mixamo "Standing React Large Gut" (the React Large set's gut hit,
an alternative to Big Stomach Hit): starts and ends with the arms hanging, no guard; the fold is damped (spine 50%,
neck/head 60% toward frame 0, rotation only) to a small rock; faced forward like walk/idle. (2) `die`: the heel kick
stays; the near knee and ankle ease straight by 1.95 s, so both legs lie flat for the last 0.65 s (feet 0.11-0.13 m).
(3) `roar` (Bellow) = "Standing Taunt Chest Thump": hunch kept, head and chest up, big arm flexed to the chest, no
squat. Yelling While Standing (both takes) and Short Yell start and end in the hands-on-knees squat, so they were
rejected. (4) Polish: Crush starts at 0.70 s of Bash (trim only, the source's stance kept, so the feet stay planted).
The idle is "Breathing Idle", with a visible breath and a ~25 cm weight-shift sway; Orc Idle moved 2-4 cm. Patch
sizes now vary: seed spacing follows a low-frequency noise field (0.08-0.26 m), so large cells cover the chest and
back and small clusters cover the arms. `art-pose --motion` passes; gate: full 14,920 tris, 1.34 MB; LOD 2,999 tris,
0.41 MB.

**Round 3 build notes (2026-12-12, art-director round 2: Crush FAIL).** Bash rests in a 52-degree bladed stance
(hips 36 degrees) while the old idle stood square, so every Crush began with a whole-body pivot, and any trim
started mid-turn. Crush is now Mixamo "Standing Melee Attack Downward": the big arm goes straight up overhead and
slams down ahead (fist dead ahead on impact), 2.3 s, no lead-in. The idle is now "Standing Idle Looking Ver. 1",
hunched and braced, with slow head turns (11.3 s). It comes from the same pack as hit (React Large Gut) and Bellow
(Chest Thump), so idle, Crush, hit and Bellow start and end on the identical pose: no turn between them. Walk
(Dwarf Walk) and die stay square-on. The round grey disc on the right pectoral (source shading) is flattened.
`art-pose --motion` passes (smash arm/hand smoothed); gate: full 1.28 MB, LOD 2,999 tris, 0.38 MB.

### Scarecrow (`scarecrow`, "Scarecrow")

**Source.**
1. **Primary (route b): "Creepy Scarecrow – Horror Stylized" by Purple.Point**, Sketchfab, **CC-BY 4.0**, 39,921
   faces, textured, 1 animation, 2025-07-27.
   https://sketchfab.com/3d-models/creepy-scarecrow-horror-stylized-7e2c4f8cef9e4cb682dbd265d7641dea
   Why: full walking body (legs, boots, no post), a sack-cloth face with a stitched grin, battered hat, long torn coat,
   straw bursting at collar, cuffs and hem, twig-like hands. Risk: 2025 upload with marketing copy and a burst of
   same-month horror uploads by the author: **the AI check decides**. Also reject it if it renders cartoony after the
   regrade (rounded toy proportions, flat painted texture). Its own animation and rig are discarded.
2. **Second (route c): Mixamo "Peasant Man"** (ragged clothes, rigged) + parts built by the artist: a burlap sack
   head over the head (stitched mouth, cut eye holes, tied at the neck with twine), straw cards bursting at collar,
   cuffs, waist and holes, a battered wide hat, and long curved twig/sickle fingers as part of the hand mesh. Burlap,
   straw and wood from CC0 textures (Poly Haven/ambientCG), each credited.
Rejected: Batman "Scarecrow" uploads (DC IP), "Dark Deception" and "Poppy Playtime" scarecrows (game IP), stylized
post scarecrows (unalaltindag, baardus, smartinius: props on a pole, cartoony), ahmagh2e "Scarecrow" (hooded robe on
a post: too close to the wraith's outline), Phu.99 low-poly/chibi.

**Look.**
- Shape: ~2.0 m, thin, lanky, slightly too-long arms; moves jerkily. Head = sack face with a stitched grin and dark
  eye holes (or a carved pumpkin if the source has one; not both), battered hat optional.
- Straw: dried muted yellow-ochre (#b89a5a to #7d6a3e), never bright cartoon yellow; bursting from collar, cuffs,
  waist and tears, alphaTest cards.
- Cloth: coat and trousers dirt brown, faded olive and grey, patched and torn, matte (0.85-0.95). Burlap face
  #7a6648, grimy.
- Hands: long curved twig fingers ending in sickle-like points (dark weathered wood, tips iron-dark), 15-25 cm, part
  of the hand mesh; never a held sickle or scythe.
- Eyes: dark holes; at most a dim ember-orange glint (emissive <= 0.3). Blood: a little dried deep red on the claws only.
- Versus the fae: no bark skin, no antlers, no moss; cloth, straw and a sack face carry the read.

**Clips.**

| Name | Label | Mixamo clip (alternative) | Must look like |
|---|---|---|---|
| `walk` | - | Scary Clown Walk (Walker Walk) | jerky, uneven; not the fae's Crouched Walking |
| `slash` | "Reap" | Stable Sword Outward Slash (Hook Punch) | a wide sideways rake with the sickle fingers, open hand |
| `hit` | - | Hit On Side Of Head (Head Hit) | head snaps over, loose and floppy |
| `die` | - | Knocked Out (Crouch Death) | crumples like an empty sack, ends on the floor |
| `idle` | "Idle" | Scary Clown Idle (Breathing Idle) | |
| `rise` | "Wake" | crucified pose held ~0.6 s, then Shaking It Off (Agony) | starts standing, arms straight out, head slumped, feet on the floor, no post; drops the arms and comes alive |

`rise`: the artist keys the crucified hold and blends into the Mixamo clip in Blender. H1 drop order: `idle`, then `rise`.

**Credit line:** "Creepy Scarecrow" by Purple.Point (Sketchfab, CC-BY 4.0, URL); changed: regraded, straw cards,
decimated, Mixamo auto-rig, Mixamo clips, game LOD. If pick 2: Adobe Mixamo "Peasant Man" + each CC0 texture.

**Review shots:** beside the fae; head close-up (sack face, grin, hat) and a hand close-up (sickle twigs); each clip
mid-motion incl. the first frame of Wake; die at floor level; game LOD at ~75 px beside the fae, in walk.

**Done means (scarecrow).**
1. Reads as a scarecrow come alive: sack (or pumpkin) head, straw bursting from rags, twig-sickle hands.
2. Not cartoony: grimy cloth and burlap, muted straw; no toy proportions or flat cartoon paint.
3. Beside the fae: clearly different (cloth and straw, no bark, moss or antlers).
4. Sickle claws are part of the hands; no held weapon, no post.
5. Height ~2.0 m (1.9-2.15); thin and lanky.
6. Walk (jerky), Reap, hit, die, Idle and Wake play (or the drop is recorded); Wake starts arms-out, no post.
7. Feet planted; die collapses onto the floor, nothing through it; eyes at most a dim glint.
8. Game LOD at ~75 px: hat/head and long arms read; straw-ochre accents visible.

**Build (step 9, artist, 2026-12-11): route c (pick 1 rejected).** Purple.Point "Creepy Scarecrow" fails the AI
check: its own page says "Created using AI (Sora + Hunyuan3D)" and is tagged ai-generated. Fallback per the brief:
Mixamo **Peasant Man**, stretched lanky (legs 1.24x, arms 1.12-1.16x, spine 1.08x, boots 0.82x; rest skeleton edited
to match) and slimmed toward the bones; head, eyes and belly pouch deleted. Added: burlap sack head (**Poly Haven
Hessian 230, CC0**) with ragged cut eye holes, a stitched grin, a twine tie and a skirt over the collar; battered wide
hat with a torn brim edge; 94 crossed straw clumps (alphaTest; colours from **Poly Haven Reed Roof 04, CC0**) at
collar, under the hat, cuffs, waist, boot tops and shirt tears; ten curved twig-sickle claws (14-23 cm) in the hand
mesh, hands repainted as dark wood (**Poly Haven Bark Willow 02, CC0**), iron-dark tips with dried blood. Clothes
regraded to dirt brown / faded olive / grey (stripes flattened). One 2048 atlas, one material (MASK 0.5,
double-sided), no emissive. Fingers stay at rest in every clip (open claws, never a fist).
Clips (fae's are Crouched Walk, Zombie Swipe Attack, Zombie Reaction Hit Flinches, die3 Dying, Zombie Scratch Idle:
none reused): Scary Clown Walk, Stable Sword Outward Slash (`slash`, "Reap"), Hit On Side Of Head (in place),
Knocked Out (falling to stomach), Scary Clown Idle, `rise` "Wake" = 0.6 s crucified hold (T-pose arms, head slumped,
feet on the floor, no post) blended into Shaking It Off. Floor contact fixed per clip. Nothing dropped.
Gate: full 7,165 tris / 43 joints / 1 material / 1.13 MB; game LOD 2,999 tris / 0.40 MB (walk, slash, hit, die).
Known: Peasant Man's barrel torso still reads a bit stocky; idle head-down hides the face under the brim; die rests
on hat and toes with the chest slightly arched.

**Review (step 10, art-director, 2026-12-11, commit 1d4a90d): FAIL fix=artist.** PASS: 1 (sack head, grin, hat,
straw, claws read), 3 (cloth/straw vs the fae's bark/moss/antlers), 4 (claws in the hands, no weapon or post), 6 (all six
clips play; Reap is an open-hand rake), credits (Mixamo + Hessian 230, Reed Roof 04, Bark Willow 02). FAIL:
- 5: not lanky. Barrel torso, wide waist, bent-knee idle and wide stance read short and squat beside the 2.4 m fae
  (looks ~1.75 m). Narrow chest and waist hard (gaps where a body would be), stretch legs/arms further, straighter idle.
- 7: die ends as a rigid plank arched on hat and toes with the torso off the floor. Must crumple: chest, hips and
  arms resting on the floor, limbs loose (key a settle at the end of Knocked Out or lower the hips/spine).
- 2: face reads as a friendly Halloween smiley: clean light-tan burlap, round soft eye holes. Burlap to #7a6648 with
  grime and stains (darker round the eyes/mouth), ragged torn eye holes, uneven stitched grin; neck skirt darker too.
- 8: at ~75 px top view the straw is not visible. Bigger, denser straw clumps on the game LOD at collar, cuffs and
  hat-brim fringe (muted ochre, no brighter than #b89a5a).
Notes (not blocking): Wake first frame should have the head slumped (it reads upright in 12-clips); the hand behind the
claws is a flat paddle close up (thin it into knuckled twigs); idle head-down hides the face under the brim.

**Round 1 fixes (artist, 2026-12-11).** DM5: torso slimmed hard (spine 0.58-0.64x, hips 0.68x across), shoulders
0.72x, limbs 0.72x thick; legs 1.5x, arms 1.24-1.3x; idle is now Mixamo Breathing Idle (straight, head up); menagerie
height 2.12 m. DM7: die crumples: from 55% to 80% of Knocked Out every spine/limb bone is eased so it lies along the
floor (limb tips to floor + their radius), and the hat (now skinned to HeadTop_End) tips off the head and lands upright
beside it; whole clip glued to the floor per Hips key. Sampled skinned verts at the end: body min 0.0-0.04 m, straw
card tips at most 4 cm under the body (squashed, hidden). DM2: burlap #7a6648 with blotches and stains, soot darkest
round eyes and mouth, torn eye holes slanted inward, uneven grin with light twine cross stitches, darker skirt. DM8:
collar, cuffs, boot and brim straw clumps larger (0.27 m at collar and brim, 22 each), denser strands, capped at
#b89a5a. Cheap notes: Wake starts head slumped (neck 22, head 26 deg); paddle hands slimmed 0.7x into the twigs.
Motion check per clip (8-frame strips, side and game camera): art-work/sc/review/strips/.
### Wraith (`wraith`, "Wraith")

**Source (route c, two sources; no single CC0/CC-BY original hooded wraith found that is not a rip or AI).**
1. **Robe and hood: "Cloaked Figure" by mysterypancake**, Sketchfab, **CC-BY 4.0**, 1,778 faces, 2018-03-30 (Maya,
   AIE course work), https://sketchfab.com/3d-models/cloaked-figure-f4e2c262ed4e456484f232d6afa99629. A deep hood
   with an empty dark opening and a long robe with sleeves, T-pose. The artist tears the hem and sleeve ends into
   ragged strips (alphaTest), adds a few longer wisps trailing from the hem, and textures it with a CC0 wool/linen.
2. **Body: Mixamo "Skeletonzombie T Avelange"** (rigged): skull inside the hood and the skeletal hands only. **Legs
   deleted** (H6); torso bones that the robe covers may stay. Bones regraded darker, aged grey-brown, fingertips
   lengthened into 4-6 cm claws, so it is not the Skeleton entry's bone white.
3. **Second robe: "Cloth Ghost" by andrey.sk**, CC-BY 4.0, 76,464 faces, 2021,
   https://sketchfab.com/3d-models/cloth-ghost-f4fc1cd448c04a809d106975cfa7011b (Marvelous Designer sheet): cut a
   hood opening and the hands out, decimate hard.
Rejected: "Wraith" by johnalejandro_13 (Evolve's Wraith, a game rip), the 21,037-face "Reaper" re-uploaded by three
users (not original), "GRIM REAPER" by norberto3d ("3d model downloaded": not the uploader's model), Vasian-Digital3D
"Grim Reaper" (Painkiller rip), Apex/Halo/Dota wraiths (IP), s8819296 and Atahan3D wraiths (AI), "Banshee" by Bapts
(470k, a hunched hag, not a floating spectre).

**Look (from the plan).**
- Floats **upright**, never horizontal. Hem and wisps instead of legs; the hem never touches or passes through the
  floor except in `die` (hover: hem 0.15-0.3 m above the floor). Top of hood ~2.1 m.
- Robe charcoal to ash grey (#4a4744 to #6b6763) with lighter worn edges and frayed hems (#8a857e), dusty. **Never pure
  black.** Inside of the hood darker (#1e1c1b) so the skull sits in shadow; the skull's brow and cheekbones catch light.
- Eyes: the only glow, dim cold grey-white or pale blue-grey (emissive <= 0.3), small points.
- Hands: long skeletal claws, the lightest thing in the outline after the eyes.
- No blood, no chains, no lantern, no scythe, no particles.
- Versus Nightshade (hooded caster) and the Skeleton: no legs, floats, robe hem in tatters, claws; nothing held.

**Clips (legs dropped and spine kept upright by `wraithFloat.ts`, step 2).**

| Name | Label | Mixamo clip (alternative) | Must look like |
|---|---|---|---|
| `walk` | "Glide" | Floating (Breathing Idle) | upper body sways, arms hang forward with claws loose; whole body bobs ~5 cm |
| `attack` | "Soul rake" | Right Hook (Slash Advance) | one-arm claw rake, open hand; label only: no glow, no particles; not a Nightshade caster clip |
| `hit` | - | Standing React Large From Front (Getting Hit Backwards) | jolts back, stays upright |
| `die` | - | Crouch Death (Standing Death Forward 01) | sinks straight down: robe collapses into a heap on the floor, the skeletal hands fall into it |

`die` uses rotations + Hips translation only (H7). If it doesn't read as a collapse, the build stops and game-dev adds
the keep-scale list first (plan step 11). No extras.

**Credit line:** "Cloaked Figure" by mysterypancake (Sketchfab, CC-BY 4.0, URL); Adobe Mixamo "Skeletonzombie";
CC0 robe texture (name, author); changed: hem torn into wisps, regraded, legs removed, robe weighted to the Mixamo
rig, clips made to float, game LOD.

**Review shots:** beside Nightshade and the Skeleton; hood close-up 3/4 front (skull in shadow, dim eyes) and a hand
close-up; side view in every clip (upright, hem above the floor, no legs); die final frame at floor level; game LOD at
~75 px beside Nightshade, in Glide.

**Build (2026-12-11, artist).** Robe: Cloaked Figure x1.15, one subdivision then decimate 0.62, sleeves unposed onto the
T-pose arms, weights from the full Skeletonzombie body as a proxy (hood to Head/Neck, skirt to Hips). Skull and hands
kept from the Skeletonzombie (hands x0.74 about the wrist), legs deleted, leg joints kept (art-motion W4). One atlas:
linen weave regraded #4a4744-#6b6763, worn edges #8a857e, hood lining #1e1c1b, bones Image_0 regraded grey-brown with
pale tips toward the claws, eyes emissive 0.3. Full 13,161 tris / 55 joints / 1 material / 1.1 MB; game LOD 3,000 tris
/ 0.49 MB. Clips (neighbour check: not the Skeleton's Right Hook, no Zombie Walk/Attack/Dying, no Mutant pack):
`walk` Breathing Idle + keyed reaching arms (4 slow out-of-phase sways per loop, finger ripple); `attack` Standing Melee
Attack Horizontal with open hooked claws; `hit` Zombie Reaction Hit (flinches back, stays upright); `die` Kneeling
Down's hip drop + a keyed slump (spine folds ~85 deg, head droops, arms fall limp forward). The hidden legs are re-solved
by IK so the file passes art-motion (they are dropped at load). The first build's die was a slump over a standing robe
(skirt rigid on Hips); the heap below replaced it.

**Die sink (2026-12-11, game-dev, step 11 follow-up).** `wraithFloat.ts` now sinks the hips in `die` on a smootherstep
of clip time (timed to the clip's own 5%-95% hip drop) from hover height to `DIE.hips` = 0.4 m, keeps die's leg tracks,
and a floor guard lifts the hips (never back up, so the sink stays monotone) wherever any skinned vertex or joint from
the hips down would pass below the floor (+1 cm). Measured on the stage file: the robe is weighted 100% to Hips below
0.9 m, so the guard stops the hips at ~1.12 m (hem 1 cm above the floor; before, the tilted hem went 11 cm through it):
still a slump. **To get the heap, the artist re-weights the skirt to the (kept, invisible) leg joints**: front skirt to
Left/RightUpLeg, back skirt above the knee to UpLeg and below it to Left/RightLeg, blending into Hips over the top
~10 cm; then die's Kneeling Down legs fold the robe and the hips reach ~0.4 m (a crude by-height re-weight already
reached 0.64 m in the probe). If the kneel still holds the hips up, re-key die's legs to fold flatter (thighs nearer
horizontal forward, shins tucked back flat). The spine fold (~85 deg) needs no re-key: at hips 0.4 m the raw clip puts
the head at ~0.65 m and the hands at ~0.4-0.55 m.

**Die heap (2026-12-11, artist, step 11 follow-up).** The skirt now rides the invisible leg joints, split **fore and
aft** rather than by height: front half to the Left chain, back half to the Right chain (blend over +-6 cm at the side
seams), UpLeg above the knee and Leg below (blend +-2.5 cm: the back half folds 138 deg there), Hips over the top ~10 cm.
Walk/attack/hit drop the leg tracks, so the legs stay at bind and the robe is unchanged there. `die`'s legs are keyed
(the Kneeling Down leg solve is gone): each leg bone turns from rest about the hip axis by an eased angle (frame 0 = bind,
no pop). The left leg swings forward to 80/77 deg (thigh/shin), so the front half lays out flat on the floor. The right
leg swings back level (90 deg) and its knee folds 138 deg the natural way, so the back half folds up and over itself
into the heap behind the body. The back fold runs first (frames 4-44) and finishes before the hips get low; the front
keeps pace with the sink (frames 24-58), so it never swings up in the air. The feet carry no skin and are turned level
forward from frame 0, which keeps the toes clear in file space. Why not the by-height re-weight with thighs forward and
shins tucked back: a tube folded about one axis stays as tall as its flare (~0.45 m radius at the knee), the guard is
conservative (every vertex/bone pair as a rigid point), and that held the hips at 0.59 m with the hem flared into an
open bell. Measured with the helper's guard at 1.95 m: full model hips 0.42 m, game LOD 0.40 m; hands 0.56/0.42 m;
lowest robe vertex 0.03 m, nothing below the floor (the limit is the guard's rigid copies of the back-fold knee band).
art-motion passes (die: bend -3/144 deg, slide 0, acc 1 deg). Known: for about one frame (~0.8 s) the robe's open top
shows its dark inside from the front while the back half swings up.

**Motion round 2 (2026-12-11, artist; art-director FAIL f637167).**
1. **No T-pose after actions.** The wraith now has an `idle`: "Hover", from Glide's source (Breathing Idle) without the
   reach. The arms hang loose at the sides with a slow out-of-phase sway, the fingers stay still (that keeps the game LOD
   at 544 KB, under 600), and it gets the skirt and body sway below. Code fallback: `loopClip()` in
   menagerieCharacter.ts plays the loop asked for, else `idle`, else `walk` in place, else `fly`, else the first clip
   that is not `die`. So no creature without an `idle` can end in its bind pose (menagerieLoopClip.test.ts).
2. **Glide sways.** `wraithFloat.ts` now keeps the thigh/shin rotations in the loops (`SWAY` = idle, walk; Foot/Toe and
   leg positions still dropped; attack/hit keep no leg track, because their hidden legs crouch with the source's hips).
   The build keys those joints as small swings:
   - Glide: thighs 2.6 deg out of phase between the front and back halves, 5 cycles per loop, a lagging shin ripple and
     2.5 deg of trail, so the hem ripples ~4-6 cm and trails back.
   - Idle: 1.8 deg, 4 cycles, no trail.
   - Spine/neck sway: 4 deg in Glide, 3.5 deg in idle, at 3 and 2 cycles per loop (seamless).
   - The hidden feet turn level, so the toes clear the floor in file space.
3. **Die lies down.**
   - The hands end laid flat in the heap (palm down, claws along the robe, fingers nearly straight), at 0.59/0.44 m;
     they no longer stand on their fingertips.
   - The bottom ~14 cm of the skirt (the hem band) is now weighted to the feet. In die, the front foot curls it 95 deg
     down onto the floor once the leg is up, which closes the laid-out front half's open end. The back foot keeps its
     band along the fold. Toes (no skin) are turned up, and the feet lift their balls early, so the file passes the sink
     check.
   - Hips: 0.42 m full, 0.40 m game LOD. Nothing below the floor.
4. **Hood mark.** The dark star at the back of the neck was a gap in the robe mesh. Split vertices on the upper back are
   now merged (1.2 cm) and the small holes left there filled. A faint seam remains in the texture.

art-motion passes for all five clips (idle and walk: slide 0, seam 0).

**Art-director review (2026-12-11, plan step 12, motion first): FAIL.** Filmed with `scripts/art-motion.py` (side,
front, game) on a local build of 4cbe961 with the heap file, and live after the deploy; `art-pose --motion wraith`
passes. Look passes (grey robe, dim eyes, darker bones than the Skeleton, LOD reads as a grey hooded shape).
Motion fails:
1. After **Stand still**, every action (Soul rake, hit) ends in the **T-pose** (live and local, from ~2.2 s of hit,
   ~2.7 s of the rake) and stays there. The wraith has no `idle` clip, so `setLoop('idle')` finds nothing after the
   one-shot. Give it an `idle` (a slow hover from Glide's base, no reaching) or fall back to `walk`.
2. **Glide is a rigid column**: hands and fingers move, the hood bobs ~5 cm, but the robe and hem never sway or trail
   (front and game camera: nothing visible moves but the claws). Use the skirt's new leg chains: small eased leg-joint
   swings out of phase with the bob so the hem ripples/trails 3-6 cm, and 3-5 deg spine/neck sway.
3. `die` end: hood bowed to the floor is right, but the claws stand on their fingertips like legs propping the body
   up (front, 1.9-3.4 s); lay the hands flat in/over the heap. The dark open robe bottom shows from the front for the
   whole end pose, not one frame: close it (fold the front flap over it, or a dark-grey cap) so it reads as cloth.

**Art-director review round 2 (2026-12-12, 66d1630 + wr/work/wraith.glb 19:01, filmed locally): FAIL.** Fixed: no
T-pose after an action from Stand still (game view), the Glide hem now sways and trails, die hands lie flat and the
opening is closed. New breaks:
1. **The torn hem is gone** (Done means 1): in every clip, side/front/game and the artist's own strips, the robe ends
   in a smooth, closed, flared bell with no tongues, strips or wisps. Round 1 had them. Bring back the alphaTest hem
   tongues and wisps (the curl of the bottom ~14 cm must not cover or replace them).
2. **It no longer floats** (Done means 4): the flared hem sits at about 0-5 cm, touching its own shadow, in Glide,
   Stand still, Soul rake and hit (side, all frames). It reads as a robed man standing, not a wraith. Hem 0.15-0.3 m.
3. `die` 0.93-1.53 s (side): the robe narrows to a single spike that stabs the floor before it folds, like one stiff
   leg; 0.33-0.60 s the back of the skirt kicks out like a cape. It should sink and fold, not stab and kick.
Tool note: on local builds the first view art-motion.py films is frozen (identical frames); film a throwaway view first.

**Motion round 3 (2026-12-12, artist; art-director FAIL round 2).**
1. **Torn hem back** (and with it 2). One cause: the round-2 neck-gap fill made faces with no UVs (all zero). That
   degenerate island broke `average_islands_scale`/`pack_islands` in the finish, so the hem islands baked too small
   and the tongues, holes and cuff tears blurred into solid cloth. The robe mesh runs down to the floor under the
   cutout, so the hem looked closed and grounded. The filled faces now get a planar UV (wraith.py). The neck gap stays
   closed, and the tongues, strips and moth holes are back in every clip.
2. **Floats again.** No float change was needed: with the cutout back, the cloth ends 0.15-0.25 m above the floor in
   Glide, idle, Soul rake and hit (hips 1.25 m), ripple on top.
3. **Die sinks, then spreads.** The bent-knee fold is gone, along with its back cape-kick and front spike. Both
   halves stay straight and splay fore and aft only as far as the sink needs: each frame the leg angle keeps the hem
   ~3 cm off the floor at the loader's sink, and keeps the foot/toe joints on the floor in file space. Angles are
   world angles (the kneel source's pelvis tilt is cancelled).
   - The robe first drops straight onto its hem (legs at 0 deg until ~0.8 s).
   - Then it spreads out on the floor as the body folds over it, to 80/81 deg.
   - The front foot lifts its ball 35 deg. The back one lifts 6 deg: the back hem flares ~0.8 m behind its ankle, and
     a larger pitch swings it into the floor.
   - End: hips 0.40 m, lowest robe vertex 0.08 m. art-motion passes (die: bend -4/19, slide 0.015 m, floor >= -0.006 m).

**Art-director review round 3 (2026-12-12, bc78f580 + wr/work/wraith.glb 03:49, filmed locally in game, side and
front): PASS (pending owner motion check).** The torn hem is back in every clip. It floats with a visible gap and the
hem ripples. After Stand still, Soul rake and hit go back to the hover pose (no T-pose). In die the robe compresses
into a cone at about 0.87-1.27 s and spreads fore and aft into a heap, with no spike and no kick; the hood bows over
hands that lie on the floor, and the front of the robe stays closed. Notes for later, not blocking: from the game
camera Glide barely changes (only the claws shift); in the die end pose the back half is a rigid flat panel with
straight tear edges.

**Done means (wraith).**
1. Reads as a wraith: hooded tattered robe, skull in shadow, skeletal clawed hands, wisps instead of legs.
2. Floats upright in every clip (spine within 20 deg of vertical); never horizontal.
3. No leg visible in any clip; no leg vertex below the hem.
4. Hem 0.15-0.3 m above the floor in walk/attack/hit; touches the floor only in `die`.
5. Robe charcoal to ash grey with lighter worn edges; never a black blob under the Menagerie light.
6. Only the eyes glow, dimly; no particles, no glow on the attack.
7. Glide, Soul rake, hit, die play; die ends as a robe heap on the floor with the hands in it, nothing through the floor.
8. Beside Nightshade and the Skeleton: clearly different; bones darker than the Skeleton's.
9. Game LOD at ~75 px: a grey hooded shape with a ragged hem, not a black dot.

### Done means (all five, checked at each review and at step 13)

1. Each entry has `review: 'New: ...'`, walk, attack, hit and die buttons that play, every extra labelled, no `prop`,
   not `flies`.
2. Each is beside its neighbour in shot and clearly different (outline, palette, gait); no walk or attack clip shared
   with that neighbour.
3. Dark horror look, realistic, readable under the Menagerie light; glow only on eyes and dim; blood deep red.
4. Every `die` ends on the floor with nothing through it.
5. /credits names every source (models, Mixamo, CC0 textures) with author, licence, URL and what we changed.
6. Gate and perf: full and game LOD pass F3/F4 with no ALLOW entry; H9 numbers recorded per creature.
7. All earlier creatures and their buttons remain.

## Frost giant tint (plan 2026-12-08 step 12, D5)

### Owner's words

"I like it. lets give it more of a blue-ish white tone though. not a lot, just a slight adjustment"

### Brief (art-director, 2026-12-11)

- **Target:** multiply every frost-giant material's base `color` by **`#E4EEFF`** (r 0.894, g 0.933, b 1.0) at load
  time. That pulls warm/neutral greys toward a cool blue-white by about 10% in red, 7% in green, none in blue: a cold
  tone, not ice-blue paint. Ceiling: the blue channel of the skin's mid-tone may exceed red by at most ~12% in the
  render; anything stronger reads as a Smurf/ice golem and fails.
- **Where:** one named constant in `matchmaker-frontend/src/pages/menagerieLogic.ts` (e.g. an optional `tint` on the
  `frost-giant` entry, `tint: '#E4EEFF'`) applied by the character loader to cloned materials (never the shared cached
  ones, so no other creature changes). A unit test asserts the frost giant's tint value and that no other entry has
  one unless set. No new texture, no .glb change, no art.lock change.
- **Stays unchanged:** model, textures, clips, height 3.0, labels, roughness/metalness/normal maps, emissive (none
  added), the scene lights (sun `#fff1dc` 2.8 + hemisphere `#dfe8f4` 1.2), all other creatures, any game LOD.
- **Not this step:** frost, glossy ice or sparkle on the skin (that is the ice golem's look, step 14); keep the two
  apart.

### Review shots (artist provides, same standard Menagerie light and camera for each pair)

1. Before/after, full body front 3/4, side by side, idle pose.
2. Before/after, head and shoulders close-up (skin tone, beard/hair if any).
3. After, beside the Troll and the Wendigo at true scale, same camera.

### Done means

1. After vs before: the skin and cloth read a slightly cooler blue-white; the change is visible side by side but subtle.
2. Not saturated: no surface reads as ice-blue or painted blue; blue exceeds red by <= ~12% on the skin mid-tone.
3. Highlights stay white, not cyan; shadows not purple.
4. Detail unchanged: texture, roughness and normal detail identical, no flat or plastic look.
5. Troll and Wendigo beside it look exactly as before (no tint leak).
6. Tint is one constant in menagerieLogic.ts with a test; no texture or .glb change.

### Review (art-director, 2026-12-11): PASS

Built in 1848299; shots in art-work/frosttint/rv/. Lit belly b/r 0.87 -> 0.93 (limit 1.12).
1. PASS: warm grey-green skin now reads cooler grey-white side by side; subtle, as the owner asked.
2. PASS: no ice-blue or painted look; b/r 0.93 is well inside the ceiling.
3. PASS: belly and pec highlights stay white, shadows neutral grey, not purple.
4. PASS: skin pores, shoulder scales, knee folds and loincloth wear identical; no flat or plastic surfaces.
5. PASS: Troll and Wendigo identical in the before/after lineup (pixels unchanged per artist).
6. PASS: FROST_GIANT_TINT in menagerieLogic.ts, menagerieTint.test.ts; no .glb, texture or art.lock change.
Note for later: horns/tusks were already blue-white; if the owner wants more, raise to #DCE8FF, not further.

## Animation rule audit (plan 2026-12-08 step 13, 2026-12-11): for the art-director

Owner's hard rule (2026-12-08): "you may not ever import managerie creatures that are missing an animation for:
movement, attack, being hit, or dying." Checked two ways:

- **Per Menagerie entry** (`matchmaker-frontend/src/pages/menagerieClipRule.test.ts`): the creature as the page
  plays it: a move gait (walk/run/fly; any procedural-animals gait), plus an attack, hit and die action (names in
  `menagerieClips.json`). Model clips come from `menagerieModelClips.json` (each full .glb's clip names); code-made
  clips count (centaurClips.ts, a dragon's breath move and code death). Beasts are built with procedural-animals.
- **Per file** (`scripts/art-check.mjs`, run by art-image.sh): unchanged kind rules; new rule `clip-list` (a model's
  .glb must have exactly its recorded clip names) and `CLIP_KIND_EXCEPTIONS`: only the three below may ever be
  excused a kind in ALLOW. `node scripts/art-check.mjs --clip-list <art folder> <id>` prints the line to record.

Audit (art folder of 2026-12-11; every entry but the buildings):

| Creature | In the .glb | Missing (as played) | Note |
|---|---|---|---|
| Centaur (`centaur`) | Idle only | **hit** | walk, run (gallop), attack (rear), die are code-made (centaurClips.ts) |
| Fire dragon (`fire-dragon`) | fly, walk, run, idle, sit | **hit** | attack = breath on the fly clip; death posed in code (dragonPose) |
| Ice dragon (`ice-dragon`) | fly, walk, run, idle, sit | **hit** | as the fire dragon |
| everyone else (24 models, the Catapult Wagon, 12 procedural beasts incl. the TD spider, wolf, rat, bear) | | none | |

The three are a named, temporary exception list in the test (`CLIP_RULE_EXCEPTIONS`) and in art-check
(`CLIP_KIND_EXCEPTIONS`); a fixed creature fails the test until its entry is removed, and no new creature may be
added to either list. Plan: the artist adds a hit (centaur: code-made flinch like its other clips; dragons: a hit
clip or a code-made recoil); none is pulled from the page until the art-director decides. Not on the page and not
checked: werewolf (pulled 2026-12-11; its parked file has all four) and flesh-golem (in progress; its file has all
four: walk, smash, hit, die): record each in menagerieModelClips.json when its entry is added.

### Art-director review of the audit and brief: a `hit` for the centaur and both dragons (2026-12-11)

> Plan step 13 follow-up (art-director brief -> artist -> art-director motion review). Written 2026-12-11
> (art-director, mode=brief).

**Audit verdict: agreed.** The three failures are right and only `hit` is missing. None is pulled from the page: the
centaur and the dragons are used by Tower Defense / the arcade TD (horde.ts, airborne.ts), and each fix is small.
Each creature leaves `CLIP_RULE_EXCEPTIONS` (menagerieClipRule.test.ts) in the same commit that gives it a `hit`.
`CLIP_KIND_EXCEPTIONS` in art-check stays for all three (it excuses the *file*; the clips are made in code), but its
reason must say hit is code-made too. Nobody new goes on either list.

**Route: code-made, both.** No sourced clip fits: the centaur's CAT rig and the dragon's Rigify rig have no
matching clip library (no Mixamo for quadrupeds or dragons), and the dragon source ships no hit. Code clips match the
style of the walk/rear/die and death already there.

#### Centaur hit (`centaurClips.ts`, a 5th clip named `hit`)

- **What a player sees:** struck from the front, the horse body **startles**: the forehand jolts up and back in a
  small half-rear, one front leg snaps up and stamps back down, the tail flicks, and the human torso recoils
  backward with the head turned aside; then it settles back to stand.
- **Numbers:** length 0.6-0.75 s. Impact in 0.08-0.12 s (fast in), short hold, ease back over ~0.4 s. Pelvis/chest
  pitch peak 0.15-0.25 rad (at most a third of REAR.pitch 0.75, so it never reads as the attack). One front leg
  only (shoulder flex up, knee folded), one stamp, no repeated kicking. Torso (CATRigSpine*): 0.2-0.3 rad back
  plus a head turn, if the bones are reachable by name; else the chest hub carries the recoil. Tail: one flick
  (the Tail tracks are free in code clips).
- **Grounded:** both hind hooves stay planted, no hub translation along the body (a dip of <= 0.05 m is fine); no
  hoof below the floor. First and last frame equal the rest/idle pose (no pop when it blends back to idle).
- **Shared copies:** centaurClips.ts is the same file in matchmaker-frontend, tower-defense-frontend and
  arcade-frontend (scripts/tests/test_shared_art.sh). Copy it to all three; TD's horde code must ignore or use the
  new clip without changing its gallop/attack/die. Update `CODE_CLIPS.centaur` in the test.

#### Dragon hit (fire and ice, a `hit` move on top of the fly loop, pose in `dragonPose.ts`)

- **What a player sees:** in the air, the dragon is **knocked back**: the head and neck snap back and up away from
  the hit, the body pitches nose-up and rolls a little to one side, the wings stall for a moment (it drops), then two
  hard catching beats lift it back to its hover height and it levels out.
- **Numbers:** a recoil weight 0..1 in dragonPose (pure math, unit-tested like `lungeStep`/`DEATH`), ~0.8-1.0 s total,
  rise <= 0.12 s. Neck: straightens *backward* (the opposite of the breath lunge), nose up 0.3-0.45 rad. Body roll
  peak 0.15-0.25 rad. Altitude drop 0.3-0.6 m and recovered by the end. wingRate dips to ~0.3 for ~0.2 s, then
  1.6-2.0x for the catching beats, back to 1.
- **Rules:** never touches the ground or goes below its hover band; wings never pass through the body; no pop on
  entry or exit (both ends equal the plain fly pose). A hit during breath cancels the breath (the lunge eases out and
  the breath effect stops); a hit after die behaves like the other buttons after die (stands/flies it back up). Same
  code for both dragons; nothing per-colour. Menagerie only this step (dragonPose is not used by the games).
- Add `hit: 'Hit'` labelling only if the page doesn't already label the hit button for others (keep the same name).

#### Readability

- **Menagerie camera:** the peak recoil is clear in the side and front views (not a twitch you need frames for).
- **Game camera (top-down, ~75 px):** the centaur's body visibly jolts and the tail flicks; the dragon's drop,
  roll and wing stall show as a clear hitch in its flight. A motion only visible from the side fails.

#### Review (art-director, motion review)

The artist runs `scripts/art-motion.py centaur|fire-dragon|ice-dragon` (local build) and lists the hit GIFs and strips.
I open every clip of the three, not just hit, to check nothing else changed.

#### Done means

1. Centaur, fire dragon and ice dragon each have a **Hit** button in the Menagerie that plays (all four kinds now).
2. All three are gone from `CLIP_RULE_EXCEPTIONS`; the clip-rule test passes with the list empty;
   `CLIP_KIND_EXCEPTIONS` reason updated, list unchanged.
3. Centaur hit reads as a startle/recoil (forehand up, one front leg snaps and stamps, tail flick, torso back), not a
   second rear-and-kick: peak pitch <= 0.25 rad, one leg, one stamp.
4. Centaur hind hooves stay planted through hit (no sliding, nothing through the floor); no pop at start or end.
5. Centaur walk, gallop, rear and die look exactly as before; centaurClips.ts identical in all three frontends.
6. Dragon hit reads as being knocked back in the air: neck snaps back and up, wings stall then beat hard, it drops
   and recovers to its hover height, then levels out.
7. Dragon never touches the ground in hit; wings never through the body; no pop at start or end.
8. Hit during breath cancels the breath cleanly; breath and the death fall look exactly as before.
9. All three hits read from the game camera (body jolt / flight hitch), not only from the side.
10. Unit tests: centaur hit length and peak pitch bounds, first/last frame = rest; dragon recoil weight curve,
    altitude recovered at the end, wingRate back to 1.

#### Art-director motion review, round 1 (2026-12-11, 415c297 + da50f6d): FAIL (dragons), centaur PASS

Films: /tmp/hitwork/motion/{centaur,fire-dragon,ice-dragon}/{side,front,game}/hit (every frame, 1/15 s), plus the
artist's breath-then-hit and zoom sheets. Code read for "other clips unchanged" (no re-film): centaur gait/attack/die
code untouched, centaurClips.ts identical (md5) in all three frontends; dragon death math unchanged.

1. PASS: Hit button on all three (filmed from the page).
2. PASS (per artist's commit; not re-run here): CLIP_RULE_EXCEPTIONS empty.
3. PASS: centaur f001-f004 (0.07-0.27 s): forehand jolts up, near front leg snaps up folded and stamps down once by
   f003, tail flicks back, torso leans back with the head thrown up and aside; well short of the rear. Reads as a startle.
4. PASS: near hind hoof holds its spot f001-f008; settles into idle by 0.6 s with no pop. Worst flaw: the impact is
   a one-frame jump (f000->f001), by design (rise 0.1 s); acceptable.
5. PASS (code + md5), see above.
6. FAIL, both dragons. What the frames show: a roll to one side (front, 0.13 s), the wings held, then fast beats
   (front 1.13-1.40 s). Not visible: the neck snap and the drop, which are the hit. Side: the near wing, held
   mid-downstroke, covers head and neck f000-f005 (0-0.33 s), i.e. the whole recoil peak; the head appears at 0.40 s
   already back to the fly pose. Front: the head stays on the body's centre line at the same height (crest y within
   +-5 px f000-f013); no snap back/up reads. Drop: the dragon's screen height doesn't change (tail tip +-5 px) while
   the shadow rises ~20 px at 0.33-0.53 s: the Menagerie camera follows the hips, so the 0.45 m drop is cancelled.
7. PASS: never near the ground, no wing through the body, start and end match the fly pose.
8. PASS: breath-then-hit sheet: the flame stops at the hit and what was emitted fades over ~1 s; lunge eases out.
9. Centaur PASS (game camera: torso tilt and tail flick at 0.13 s). Dragons borderline: the roll and the stall
   read as a hitch from above, but nothing says "struck" (no drop, no head snap).
10. Not judged here (unit tests are the verifier's).

**Fix (artist, dragons only):** (a) stall the wings *thrown up* (above the back, near the top of the upstroke, the V
seen from the game camera) instead of held mid-downstroke, so the head is clear from the side and it reads as a
stall; (b) neck snap bigger and held: neckUp toward the 0.45 cap with the hold ~0.2 s, and add a head toss sideways
(away from the hit) so it reads from the front too; (c) make the drop visible in the Menagerie: the camera follow
must not cancel recoil drop (follow horizontally, or follow the hover height, not the dropped body). Re-film
side/front/game; I check the head is visible at 0.1-0.3 s and the body sinks against the horizon then climbs back.

## Ice golem (plan 2026-12-08 step 14, D5, X5)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md) step 14 (the vampire half moved to step 17). Written
> 2026-12-11 (art-director, mode=brief). Order: **14a** brief -> **14b** artist look + motion checkpoint (model, ice
> material, rig, idle + the four required clips, game LOD, deployed) -> **14c** art-director motion review -> owner
> watches it live -> **14d** extras -> **14e** review + perf + docs. Deploy after 14b and 14d
> (`scripts/deploy.sh matchmaker-frontend`).

### Owner's words

- 2026-12-08: "yes you may use the rigger. you may not ever import managerie creatures that are missing an animation
  for: movement, attack, being hit, or dying."
- Plan step 14: the ice golem looks cold: blue-white, frost, glossy ice, not plastic.
- 2026-12-11 (frost giant, step 12): the giant got only a slight `#E4EEFF` tint; frost, gloss and sparkle were left
  to the golem. The two must not look like the same creature in two strengths of blue.

### Why the downloaded file is dropped

`art-work/sketchfab/dl-ice-golem/ice-golem.glb` is not caboose3d's golem: it is **"Ice Elemental" by
InaLaAtzu** (aad46bfde099, CC-BY, 7,877 tris, Rigify rig of 63 joints, one clip). It fails twice: the look is
saturated blue with glowing cyan veins (glow, not ice), and the body is a knuckle-walker with short legs and arms to
the floor, so Mixamo human clips would mean straightening a beast (README "Body fits its animation"); its own rig has
one clip, not four. "Ice golem" by CyberDriger83 (4070bce5, 17 clips) is the same 7,877-face mesh re-uploaded a year
later with no description: not original, rejected. caboose3d's "Ice Golem" (f7370eebe4cf, 2017, the README backlog 18
candidate) is original and icy, but sculpted in a hunched gorilla pose with knuckles near the floor: same body rule,
rejected for Mixamo. Others seen 2026-12-11 (Sketchfab API, downloadable, CC-BY/CC0, queries ice/frost/snow/crystal/
rock/stone golem, ice elemental, ice giant/troll/monster, golem rigged/animated): CuiZiheng001 and cemdemir9199 "Ice
Golem" (cartoon toy cyan), Rufian (voxel), TheRealGlaucus (tagged Rodin / createdwithai), liquidkryptonite "Stone
Golem" (Meshy), Vasian-Digital3D "Mutant Golem" (Wars of Prasia game asset), FourthGreen "Golem Rigged" (floating
boulder limbs, 107-joint own rig, one clip), RickyPaulClub "Golem T-Pose" (low-poly flat colour), rmorais "Summoned
Golem" (hunched, purple glow), Minecraft snow golems.

### Source (picked)

1. **"Rune Golem Free" by Red_Ilya**, Sketchfab, **CC-BY 4.0**, downloadable, 9,108 faces / 4,556 verts, one
   material, PBR set (BaseColor, Normal, Roughness, Emissive, 4k), published 2026-04-06.
   https://sketchfab.com/3d-models/rune-golem-free-023b0543be71480784ba7a90e82baed0 (uid 023b0543be71480784ba7a90e82baed0).
   Why: a **T-posed, human-proportioned** golem of carved stone plates (big shoulders and forearms, but upright, legs
   and arms of human length, separate fingers): the Mixamo auto-rigger and Mixamo clips fit it without re-posing, so
   it obeys the body-fits-animation rule. The plate layout (separate blocks with seams between them) is exactly what
   ice blocks need. Author: a long CC-BY catalogue since 2021 (Merchant's Clothing, BlackSmith, medieval outfits; we
   already list one as a vampire fallback), no AI tags, a real 4-map PBR set.
   **Originality/AI check on download (artist, 14b):** reject it if the archive or page says Meshy/Tripo/Rodin/AI, if
   the maps turn out to be one baked-light texture, or if the mesh is triangle soup with no edge loops at the elbows,
   knees and shoulders. Archive into its own new empty folder (token from art-tokens.env in the repo root, used inline), nothing in it run.
2. **No second pick qualifies** (list above). If pick 1 fails the check or the auto-rigger, stop and report
   `BLOCKED` to the coordinator with what failed; do not fall back to a hunched golem on Mixamo clips.

This is the same golem in a **new material**: what we change is the surface, so the credit says so (below). The stone
read must be gone: a viewer who knows the source sees ice, not stone painted blue.

### Rig route

- Mixamo auto-rigger (approved). Request with `"skeleton-lod": ""` or `NoFingers` (README rig notes; "Standard"
  fails). <= 65 joints after pruning unweighted `*_End` leaves.
- **Ice is rigid.** Each plate moves with one bone: weight every plate whole to the bone it sits on (forearm plates
  to the forearm, chest plates to Spine2, and so on); blending is allowed only in the seams between plates, so the
  joints bend in the gaps and no plate ever bends, stretches or shears. Added shards (below) are 100% on their bone.
- Clips baked in place, root motion stripped, walk carried at its ground speed by the Menagerie (feet planted).
  Every clip gets its record in `matchmaker-frontend/art-sources.json` (source .glb under art-work, clip,
  scale); no hip lifts (Hips Y = source clip).

### Look

- **Palette:** plate faces pale blue-white (about `#c9dcea` to `#e6f0f7`), seams and deep cracks a darker cold blue
  (`#3d6680` to `#5a86a3`), frost and packed snow on the upward faces (head, shoulders, tops of forearms and fists)
  near white `#eef4f8`. Hue stays between blue and blue-grey: **no cyan, no teal, no saturated blue**. On the lit plate
  mid-tone blue exceeds red by 15-35% (the frost giant's skin is capped at 12%: the golem is clearly the icier one).
- **Materials:** ice plates **glossy**: roughness 0.08-0.25, a sharp sun highlight on the plate faces; frost/snow matte
  (0.6-0.85) with fine glints (sparkle) from a high-frequency normal/roughness grain, no shader animation; seams 0.35-0.5.
  Metalness 0. Clearcoat (MeshPhysicalMaterial, clearcoat 0.5-1, clearcoatRoughness <= 0.1) is allowed for the wet
  ice skin; no transmission, refraction or real-time subsurface (cost). Depth in the ice is faked in the albedo: cloudy
  white streaks and trapped bubbles under the surface, darker toward the seams. Keep the source normal map (plate
  edges, cracks, carved runes) so it never looks like smooth plastic. Ice and snow from CC0 sets (ambientCG or Poly
  Haven, e.g. an ice and a snow set), named in the credits.
- **Not stone:** all moss and green gone; the runes stay as engraved lines filled with frost, **not glowing**. Eyes
  only: pale ice blue `#bfe6ff`, emissive <= 0.3, no yellow, no light added. No glow anywhere else.
- **Silhouette additions:** jagged ice shards growing out of both shoulders and the upper back (3-6 per side, 0.2-0.5 m,
  pointing up and back), a few short icicles under the forearms and the jaw. They break the blocky stone outline so it
  reads as ice from above; built in Blender as part of the mesh, rigid on their bone, <= 1,500 triangles together.
- **Scale:** **2.7 m** (2.6-2.8) to the top of the head; shards may rise above. Shorter than the frost giant (3.0) but
  broader in the shoulders for its height; taller than the troll (2.6) and wendigo (2.4). The fists reach mid-thigh.
- **Distinct from the frost giant** (fleshy grey-blue ogre, pot belly, loincloth, horns): angular plates instead of
  skin, gloss instead of matte, shards instead of horns, no clothing, no belly.
- **Game camera (top-down, ~75 px):** a pale blue-white mass with wide shoulder shards and two big forearms; must not
  turn into a white blob on snow levels: the darker seams must still show on the game LOD (bake them into its 256 px map).
- **Light:** the Menagerie's standard rig (sun `#fff1dc` 2.8 + hemisphere `#dfe8f4` 1.2); no special light.

### Clips (Mixamo names checked in the catalogue 2026-12-11; first choice, alternative in brackets)

None used by a neighbour: flesh golem = Dwarf Walk / Smash / Big Stomach Hit / Falling Forward Death / Orc Idle;
werewolf plan = Orc Walk; wendigo/Mutant pack and Zombie pack excluded; frost giant = its own source clips.

| Name | Label | Mixamo clip (alternative) | Must look like |
|---|---|---|---|
| `walk` | - | Walking "Male Brutal Walk" (Old Man Walk only if Brutal fails) | slow, heavy, shoulders rolling; hips drop and the upper body lurches on each footfall; arms swing with lag; time scale 0.75-1.0 for weight, ground speed matched (no sliding) |
| `attack` | "Hammer blow" | Bash "Overhead Bashing Swing" (Punching "Hook Punch With The Rear Hand") | fists swing down at a target in front at chest height; hands end toward the target; reject it if the hands close round a missing haft (no-missing-weapon rule) and take the alternative |
| `hit` | - | Big Body Blow (Big Rib Hit) | barely staggers: a half step back, torso jolts, feet stay planted |
| `die` | - | Dying "Dying Front Head Impact To Two Knees" (Knocked Down "Knocked Down To Stomach") | drops to both knees, topples forward, **ends lying face down**, shards and fists on the floor, nothing through it; pick the Dying variant that ends flat on the floor and name it in the report |
| `idle` | "Idle" | Idle "Weight Shift Idle" (Standing Idle) | slow weight shift; not breathing heavily (it is ice) |
| `stomp` (14d) | "Stomp" | Stomp "Hard Floor Stomp" (Stomping) | one heavy foot stomp, the body drops into it |

No `run`: a golem lumbers. H1 drop order if over 3 MB: `stomp`, then `idle`. Clip names follow H2. Record the line from
`node scripts/art-check.mjs --clip-list <art folder> ice-golem` in `menagerieModelClips.json`.

### Menagerie entry

`{ id: 'ice-golem', species: 'human', name: 'Ice golem', model: 'ice-golem', height: 2.7, labels: { attack: 'Hammer
blow', idle: 'Idle' } }` (`stomp: 'Stomp'` added in 14d), next to the frost giant and wendigo. No `prop`, no `tint`,
not `flies`. Tests: menagerieLogic.test.ts (entry, labels, no prop), menagerieClipRule.test.ts passes with
`CLIP_RULE_EXCEPTIONS` still empty, creditsData.test.ts (new source).

### Limits and gate (D5, X5)

Full model <= 20k triangles (about 10.6k with shards), <= 65 joints, textures <= 2048 px (1024 preferred; decoded total
<= 24 MB, so 1024 for base colour and roughness, the normal 1024 or 2048 if the total fits), <= 4 primitives and
materials, .glb <= 3 MB. **No Draco/meshopt/KTX2** (the Menagerie loader has no decoder; D5 correction 2026-12-10).
Game LOD <= 3,500 triangles, 1 material, 256 px, <= 600 KB, same joints and clips. Raw files only through
`scripts/art-image.sh` (private image; it runs `scripts/art-check.mjs` first); Mixamo files never in git, no ALLOW
entry. `node scripts/art-pose.mjs --motion ice-golem <folder>` passes on every clip, full and LOD.

### Credit line

"Rune Golem Free" by Red_Ilya, Sketchfab, CC-BY 4.0, https://sketchfab.com/3d-models/rune-golem-free-023b0543be71480784ba7a90e82baed0;
changed: re-surfaced as ice (stone, moss and rune glow removed; ice and snow from `<CC0 sets, author, licence, URL>`),
ice shards and icicles added, eyes recoloured, textures downscaled, Mixamo auto-rig and clips (`<list>`), game LOD.
Plus one /credits row per CC0 texture set.

### Review shots and motion (artist provides, 14b and 14d)

1. Beside the frost giant, troll and wendigo, true scale, same camera, full height.
2. Close-up of head, shoulder shards and a forearm in the sun: gloss highlight, frost, seams, sparkle.
3. Source stone vs our ice, same angle (proves it is a new surface, not stone tinted blue).
4. Game LOD at the game camera (~75 px), alone, beside the frost giant, and in the Crowd of 100.
5. `scripts/art-motion.py ice-golem <out> --base http://localhost:5173` (then live after deploy): every clip, side,
   front and game camera; list the strip and GIF paths. Plus the `art-pose.mjs --motion` line per clip (full + LOD)
   and the die end pose seen from the side at floor level.
6. 14e: perf (Menagerie at 4x CPU throttle; Crowd of 100) recorded in docs/art/README.md.

### What stays temporary

Nothing on the Menagerie entry. No game uses the golem yet; an ice-death shatter, breath frost and footprint frost are
wishes for when a game adopts it, not this step.

### Done means

1. Reads as a golem **made of ice**: glossy blue-white plates with a visible sun highlight, darker cold-blue seams,
   frost and snow on the upper faces; not stone tinted blue (shot 3), not plastic (normal detail and cracks visible).
2. Palette in range: no cyan, teal or saturated blue; plate mid-tone b/r 1.15-1.35; frost near white, highlights white.
3. No moss, no green, no glowing runes; only the eyes glow, pale ice blue, dim (emissive <= 0.3).
4. Shoulder/back shards and icicles present, rigid, never bending or stretching in any clip.
5. 2.6-2.8 m; beside the frost giant it is clearly a different creature (outline, surface, gloss) at a glance.
6. No plate bends, stretches or shears in any clip: joints bend only in the seams.
7. Walk: heavy lumber, feet planted while on the floor (no sliding), hips drop and the torso lurches with each step,
   arms swing with follow-through; loop seam invisible.
8. Attack "Hammer blow": fists travel toward a target in front; no missing-weapon grip; no victory pose.
9. Hit: small heavy stagger, feet stay planted, returns to the idle pose without a pop.
10. Die: knees, then forward, ends face down flat on the floor; nothing sinks through it or floats above it.
11. Walk, Hammer blow, Hit, Die and Idle buttons play in the Menagerie (14b); Stomp added in 14d.
12. Game LOD at ~75 px: pale blue-white with visible seams and the shoulder shards; not a white blob, not the giant.
13. Gate, clip-list and `art-pose.mjs --motion` pass for full and LOD with no ALLOW entry; .glb <= 3 MB, no Draco.
14. /credits names Red_Ilya's model (title, CC-BY 4.0, URL, what changed), Mixamo, and each CC0 texture set.
15. Perf recorded (14e); every earlier creature and button still on the page.

#### Art-director review, 14b look + motion checkpoint (2026-12-11, 2927e88, not deployed): FAIL fix=artist

Films: art-work/ig/film/{side,front,game}/<clip>-strip.png + frames (15 fps); every strip opened in all three
views, frames opened around the attack exit, hit entry/exit, die drop and leg swing, walk loop seam.

1. PASS (surface): glossy pale blue-white plates with a sun highlight, dark cold-blue seams, frost-filled runes; shot 3
   proves it is not the stone tinted. FAIL (detail): smeared streak texture on the right pec (f-close), the outer
   forearm plates (front idle) and the pelvis plate (front die f028-f037, 1.87-2.47 s): stretched UVs/projection.
   The shards are flat untextured grey-white prisms: they read as plastic, not ice.
2. PASS: no cyan or teal; the blue stays pale. 3. PASS: no moss or green, no rune glow; eyes dim pale blue.
4. PASS: shards and icicles stay rigid in every clip (look: see 1). 5. PASS: ~2.7 m; beside the frost giant it reads as
   a different creature (angular plates, gloss, shards, no clothes).
6. FAIL: die front f028-f037: the pelvis plate smears sideways as the knees splay (same streaks as 1). Elsewhere plates
   stay rigid; the knees crease only in the seams (walk side f016-f019).
7. PASS: hunched heavy lumber, arms forward with lag, torso rolls, continuous seam f045->f000. Worst flaw: the trailing
   shin kicks up to horizontal behind (side f016-f019 and f028-f031): a jaunty heel flick, not a lumber. Sliding is not
   measurable (the camera tracks the turning walk); the planted foot holds over f020-f023.
8. FAIL: Hook Punch reads as a boxer: fists up at the face in a guard f001-f015, the hook sweeps across at shoulder
   height (front f006-f008). Worst flaw: the exit, side f016-f019 (1.07-1.27 s): the arm whips from guard to straight
   forward to hanging, and the crouch snaps upright, in 0.2 s. Keep the clip's own recovery, or a longer blend.
9. FAIL: Big Rib Hit is not "barely staggers": guard to the face in one frame (front f000->f001), then the torso twists
   ~90 deg away and doubles over for 1.7 s (side 0.40-1.67 s, back to camera), the front foot shifts (f001-f003).
   Return to idle is smooth (f025-f028). Needs a short, heavy flinch: a jolt and a half step, no boxer guard.
10. FAIL (partial): drops to its knees and ends face down, flat, arms forward (game cam 3.8-5.3 s). Worst flaw: side
   f046-f055 (3.07-3.67 s), after the body is down, one shin swings straight up to vertical and back: a rag-doll
   kick no 2.7 m ice body does. Also front 1.47-2.40 s the knees splay sideways into a sumo squat with the smeared pelvis.
11. PASS: Walk, Hammer blow, Hit, Die and the idle button play. Idle: weight shift present but tiny (front f008-f038),
   arms hang dead straight like a bind pose; acceptable for ice, owner to judge.
12. PASS with a gap: game cam reads pale blue-white with shards; seams faint but there. Missing shots: LOD beside the
   frost giant and in the Crowd of 100 (brief shot 4). 13. Not re-run here (artist reports pass). 14. PASS: credits
   name Red_Ilya (CC-BY 4.0, URL, changes, clips), Mixamo clips, ambientCG Ice002 + Snow005.

Fix list for the artist (14b round 2): (a) hit: replace Big Rib Hit with a small heavy flinch, no guard (e.g. "Hit
Reaction" / "Light Hit To Body" class: jolt + half step, < 1 s); (b) attack: keep the hook's recovery frames or cross-
fade out over >= 0.4 s so it doesn't snap upright; prefer a non-boxing forward/downward swing with no face guard if
one exists outside the neighbours' packs (Mutant and Zombie packs stay excluded); (c) die: kill the
leg swing f046-f055 (freeze or damp that leg after impact, or trim) and fix the pelvis smear; (d) re-project the
streaked albedo on pec, outer forearms and pelvis; (e) give the shards the ice material (gloss, cloudy albedo,
frost at the base), not flat white; (f) add brief shot 4 (LOD beside the frost giant, Crowd of 100).

#### Art-director review, 14b round 2 (2026-12-11, 5c4ee51 + 4f237ef, not deployed): FAIL fix=artist

Films: art-work/ig/film-r1/{side,front,game} (all clips) and film-r1b/front/die. film-r1b/side is empty, so
I used the side die from film-r1 (older leg) plus r1b-die-side-f36.png. Round 1 fail items re-checked in motion:

1. Hit: PASS. A heavy jolt: it twists ~45 deg and drops into a crouch in 2 frames (front f000-f002), settles slowly
   (f002-f015), and rises back to idle over f015-f019 (0.27 s, blended). No boxer guard, no turn of the back. Worst
   flaw: the crouch is deeper than "barely staggers", acceptable for the owner to judge.
2. Hammer blow: FAIL. Before the slam the golem spins a full turn with open, spell-casting hands, and its back faces
   the target for ~0.5 s (front f001-f013, 0.07-0.87 s; game cam 0.27-0.80 s). The raise of both fists (f013-f016)
   and the slam to the floor (f018-f023) read well, and so does the rise (f024-f035). Fix: start the clip at the
   raise (~0.8 s into the current cut), blend in over ~0.25 s.
3. Die: leg swing fixed, PASS: feet stay low after the fall (r1b side f48-f63). NEW FAIL: three jaw icicles float
   detached above the head while it is thrown back. Front r1b f005-f015 (0.33-1.00 s) shows dark dots with sky between
   them and the crown, and side film-r1 f005-f012 shows the same horizontal spikes floating clear of the head. Likely
   cause: they are skinned to a bone that does not follow Head. Weight them 100% to Head.
4. Texture: FAIL, partly fixed. The forearms (r1-arm) and front belly (r1-pel) are clean. Still smeared: the wedge
   of white streaks on the outer right pec (r1-close, same place as round 1). Also the pelvis/belt plate during the
   die squat (r1b front f028-f037, 1.87-2.47 s): a flat, featureless band with horizontal streaks.
5. Shards: PASS. Cloudy ice with blue edges and a sheen (r1-shard), no longer flat white plastic.
6. Shots: PASS. The LOD beside the frost giant is clearly a different creature. In the Crowd of 100 (61 fps) the golems
   read as pale ice figures with shards. Seams are faint at that size but the silhouette carries it.

Left for the owner (not changed): the walk's trailing-shin flick and the straight idle arms.
Fix list (round 3): trim the attack spin; weight the jaw icicles to Head; repaint the right-pec wedge and the pelvis
band. Then re-film die side + front and hammer blow in all three views.

#### Art-director review, 14b round 3 (2026-12-11, 5de8a08): PASS (pending owner motion check)

Films: art-work/ig/review/film-r3hb/{side,front,game}/hammer-blow and film-r3die/{side,front}/die. All
strips opened, frames checked at the attack start, the die head throw, the squat and the floor.

1. Hammer blow: PASS. No spin. It faces the target the whole time. Both fists go up overhead (front f001-f004,
   0.07-0.27 s), then it drives them down and drops to one knee with its hands on the floor (f005-f010). It rises
   facing the same way (side 1.0-2.1 s). Worst flaw: the raise is fast (0.2 s), which reads as a sudden, violent
   wind-up. Acceptable.
2. Die icicles: PASS. The jaw icicles stay on the jaw through the head throw (side f003-f014, front f004-f015). No
   gap to the head. The fall to the floor is clean with no leg swing (side f040-f079), and it ends face down and still.
3. Texture: PASS with a note. The pec streak wedge is gone; only a faint diagonal facet line is left on the right pec
   (r3-pec, r3-close). The pelvis plate has ice relief now. Mild stretch remains in the deepest squat (front
   f036-f037, 2.40-2.47 s), visible for ~0.1 s.

Notes for the owner: walk trailing-shin flick (side f016-f019); straight idle arms with a small sway; hit crouch
deeper than "barely staggers". GIFs: art-work/ig/film-r1/{side,front,game}/{walk,stand-still,hit}.gif,
art-work/ig/review/film-r3hb/{side,front,game}/hammer-blow.gif, art-work/ig/review/film-r3die/
{side,front}/die.gif.

#### Art-director live review, 14b (2026-12-11, matchmaker-frontend b8cf45d6bd64, verifier 5c332b7): PASS

Live shots /tmp/vg-live/ and my own live Hit film /tmp/ad-golem-live/{front,game}/hit (25 frames, 15 fps).
- Look matches round 3: same pale glossy blue-white plates, sun highlight, cold-blue seams, ice shards; same lighting,
  no bundle difference. Beside the live frost giant (grey-green skin, clothes) it is clearly another creature.
  Game-camera LOD reads pale ice with shards. Walk, Hammer blow (raise, two-fist slam, rise, no spin), Die (knees, face
  down, still) play as filmed in round 3. Credits name Red_Ilya, CC-BY 4.0, changes and the Mixamo clips.
- Hit, verifier question: no boost needed. The verifier strip begins already in the flinch pose, so it looked still.
  From idle the golem jolts into a ~45 deg twist and crouch in 2 frames (front f000-f002, frame diff 11.4/8.9; game
  cam 19.8/15.9), settles over 0.13-1.0 s (diffs fall from 4 to 0.4, it eases and does not freeze), and rises to idle
  over f015-f019. From the game camera the twist and drop of the shoulder shards read clearly. Worst flaw: the hold
  0.4-1.0 s is near-static. A heavy ice body may hold like that; the owner judges it with the rest.
- My side film missed the clip (8 s of idle), so the side view rests on the verifier's side strip, which shows the
  held crouch with feet planted.

#### Art-director review, 14e game LOD 22 joints (2026-12-11, d79fc35): PASS

Strips: art-work/strips-14e/ice-golem/{walk,attack,hit,die}-low-strip.png (side + game camera), attack vs
strips-14e-old. The fists stay on the arms in every frame: no detached, flipped or stretched hands. Attack poses are
identical to the 52-joint LOD frame for frame (raise 0.00-0.21 s, slam 0.43-0.86 s, rise 1.07-1.50 s). The only
change is closed fists on the floor instead of splayed fingers, which reads better as a hammer blow at game size.
Walk, hit and die match the round-3 films (heavy lumber; hit crouch and hold; knees, then face down with arms
overhead). The 8-frame strips show no pops. Fingers no longer curl on the game LOD, which is invisible at ~75 px.

#### Art-director motion review, round 2 (2026-12-11, 5fc42ab): dragons PASS (pending owner motion check)

Films: /tmp/hitwork/motion2/{fire-dragon,ice-dragon}/{side,front,game}/hit (23-24 frames each) and the fire
breath-then-hit sheet. No frozen film: every frame-to-frame difference is non-zero (smallest 2.2/255 mean, during
the hold).

6. PASS, both. Side f001-f004 (0.07-0.27 s): wings thrown up over the back, the head is clear, the snout snaps up
   with the jaw open, and the whole body sinks ~30 px (half-scale frames) against the horizon. Front: the head tosses
   to one side and the body sinks with it. Then hard beats from f005 on, and it climbs back: tail tip back at hover
   height by 0.87 s, level by the end.
7. PASS: well clear of the ground (lowest point ~0.55 m under hover), no wing through the body, ends on the fly loop.
   Worst flaw: f004->f005 (0.27->0.33 s) the wings go from thrown up to mid-downstroke in one frame. That reads as
   the first hard catching beat and is no faster than the fly loop's own downstroke, so I accept it. The entry is not
   visible: f000 is already in the stall pose, which is also part of the normal upstroke.
8. PASS: breath-then-hit: the hit knocks it out of the lunge (horizontal -> upright, wings up) in one frame. That
   reads as being struck mid-breath, not as a glitch. The flame stops at once and what was out fades over ~1 s.
9. PASS: from the game camera f001-f004 the wings fold up into a narrow V with the body rolled. This is a clear
   0.27 s hitch, then the wings spread again.

GIFs for the owner: /tmp/hitwork/motion2/{fire-dragon,ice-dragon}/{side,front,game}/hit.gif and
/tmp/hitwork/motion/centaur/{side,front,game}/hit.gif.

#### Verifier, local (2026-12-11, clean worktree of origin/main cc0db02, Node 22 native): PASS

- matchmaker-frontend: `tsc -b` clean; vitest 34 files / 309 tests pass, incl. menagerieClipRule (34), dragonPose
  (15), centaurClips (7), menagerieLogic (34). `CLIP_RULE_EXCEPTIONS` is `{}` (tested); `CLIP_KIND_EXCEPTIONS` in
  art-check.mjs still centaur, fire-dragon, ice-dragon, reason now says hit is code-made (Done means 2, 10).
- tower-defense-frontend: tsc clean, 16 files / 122 tests pass. arcade-frontend: tsc clean, 48 files / 307 pass
  (one iceBoardPerf timing assert failed only while three suites ran at once; passes alone and in a solo full run).
- scripts/tests/test_shared_art.sh 54 ok (centaurClips.ts identical in all three); test_art_image.sh 212 ok, 0 FAIL
  (clip-list rule, clip rule ALLOW, short-clip hit).
- Browser (local build, headless Chrome, muted; art from the live image): centaur buttons Walk, Gallop, Stand still,
  Rear and kick, **Hit**, Die; fire/ice dragon Fly, Stand still, Fire/Frost breath, **Hit**, Die. Every button
  clicked; Hit sets acting=hit and ends (centaur ~0.6 s, dragons ~0.8 s); attack/breath/die still play. No console
  errors. Shots: /tmp/verify-menag-shots/{centaur,fire-dragon,ice-dragon}-{page,hit}.png (Done means 1).

#### Art-director live review, steps 12 + 13 (2026-12-11, matchmaker-frontend cc0db02, verifier 39eef29): PASS

Live shots /tmp/vfy-frost/shots/ and strips /tmp/vfy-frost/strips/{frost-giant,centaur}/. Same look as the PASS renders:
no lighting or bundle difference on the live site.
- Frost giant (step 12): cool grey-white skin, white highlights, neutral shadows, horns/tusks blue-white, detail intact;
  lit skin b/r 1.01-1.09 (limit 1.12). Troll and Wendigo unchanged (dark, no blue cast). All seven clips still play.
- Centaur hit: forehand up, near front leg snaps up 0.1-0.2 s and stamps by 0.3 s, torso back, hind hooves planted,
  idle by 0.6 s. Matches round 1.
- Dragon hit (fire, ice): wings thrown up into the V, body rolls and sinks, hard beats, back level on the fly loop.
  Matches round 2. Worst flaw (all three): the one-frame impact entry, accepted in rounds 1-2.

## Centaur: no bow, it kicks (owner 2026-12-12, art-director brief)

Owner, verbatim: "the centaur has a melee attack but also has a bow. that makes no sense". Second time: on 2026-12-11
he said "centaur holds a bow but does a melee attack. makes no sense", and earlier (Castle Squabble, castle.py) that
centaurs "are supposed to kick, so they are melee" after their javelin range read as "lasers".

**Decision: the centaur stays a melee kicker and loses the bow everywhere.** Not a bow attack. Reasons:
- The owner has twice described the centaur as a kicker; "makes no sense" asks for the mismatch to go, and his own
  noun for its fighting is "kick" (rule: owner words over reference). A bow attack would undo his Castle Squabble call.
- The fix already shipped in the arcade on 2026-12-11 (4185fae: `CENTAUR_GEAR`, `centaurGearNodes`,
  `hideCentaurGear` in `arcade-frontend/src/td/art/centaurClips.ts`, called from arcade `td/render/horde.ts`), but
  only there. The Menagerie (`matchmaker-frontend/src/pages/centaurClips.ts`, `menagerieCharacter.ts`) and standalone
  Tower Defense (`tower-defense-frontend/src/art/centaurClips.ts`, `render/horde.ts`) still show the bow with
  "Rear and kick". That is what the owner saw again. It also left the three copies different, so
  `scripts/tests/test_shared_art.sh` fails on centaurClips.ts and horde.ts today.

**Where the attack is used (checked 2026-12-12):** Menagerie button "Rear and kick" (menagerieLogic.ts labels);
Castle Squabble `archer` = Centaur, melee range 30, dmg 20, cd 1.0, pierce (castle.py, castleUnitsLogic.ts "melee:
gallops in and kicks"); arcade TD and standalone TD `runner` = Centaur: walks the road, never attacks towers, so the
attack clip doesn't play there; Ice Monsters `charge`: gallops a lane, no attack. **No gameplay change** with this
decision. A bow attack *would* be one (Castle Squabble range 30 -> ranged, a projectile, damage timing on the loose
frame): game-designer + game-dev + the owner's yes, not an art call. Not planned.

### Artist work (matchmaker-frontend, tower-defense-frontend, arcade-frontend)

1. Make the arcade's `centaurClips.ts` (with `CENTAUR_GEAR` / `centaurGearNodes` / `hideCentaurGear`) the shared copy:
   byte-identical in `matchmaker-frontend/src/pages/`, `tower-defense-frontend/src/art/` and `arcade-frontend/src/td/art/`;
   same for `render/horde.ts` (TD vs arcade td). Copy `centaurGear.test.ts` next to each copy that has tests.
2. Menagerie: hide the gear on load in `menagerieCharacter.ts` (needs the glTF JSON, as horde.ts uses
   `g.parser.json`); the shoulder guard (Hombrera) stays. The idle's bow-holding hand may now hold nothing: if the
   left hand reads as gripping air (closed fist held out at hip/chest), relax it in code to an open hand at the side
   for every clip (rest pose fingers or a small finger-bone turn), else leave it.
3. Credits line (creditsData.ts): "walk, gallop, rear and kick, hit and fall made in code; bow and quiver removed".
4. "Rear and kick" stays the attack and its label; the hit (startle) stays as reviewed (a third of the rear's pitch).
   No clip math changes.
5. Run `scripts/art-motion.py centaur` (local build) for idle and attack, side + game views; list the GIFs/strips.

### Done means

1. Menagerie, standalone TD, arcade TD, Castle Squabble and Ice Monsters: no bow, no quiver, no arrows on the
   centaur from any view or clip (idle, walk, gallop, attack, hit, die). Shoulder guard still there.
2. Nothing left floating where the bow was (no stray string, arrow or strap at the hand, back or hip).
3. The left hand does not read as clutching an invisible bow in idle or attack (open/relaxed, or not noticeable at
   the Menagerie default view).
4. Attack is still "Rear and kick", unchanged: rears on planted hind hooves, front hooves lash, back down.
5. centaurClips.ts identical in all three frontends, horde.ts identical TD vs arcade; `test_shared_art.sh` passes;
   gear tests pass in each frontend.
6. Credits say the bow and quiver are removed.

#### Art-director review (2026-12-12, a0eac397 + d35c14ea, local build): PASS

Films: art-work/strips/centaur-nobow/{side,front,game}/{stand-still,rear-and-kick} (strips + GIFs),
closeup-game-front.png, game-camera-still.png; before: .../centaur-live/{game,front}/stand-still-strip.png.
Deviation accepted: "Hombrera" is the quiver's lid (the before strip shows it as a dark cap on the quiver at the right
shoulder), so hiding it is right; the painted chest strap stays and reads as a baldric.
1. PASS: no bow, quiver, arrows or lid in any frame of stand-still or rear-and-kick, side/front/game (0.0-3.0 s and
   0.0-2.33 s). Other games: same CENTAUR_GEAR via the shared horde.ts (code read; not filmed).
2. PASS: nothing floating at the left hand, back or right shoulder in any view.
3. PASS: left hand hangs loosely curled at the hip like the right (front 0.27-3.0 s); doesn't read as gripping a bow.
4. PASS: rear-and-kick unchanged: up on planted hind hooves by 0.4 s, forehooves lash 0.4-1.27 s, down by 1.67 s.
   Worst flaw: none new; the tail tucks under the rump during the rear (0.4-1.07 s), as before this step.
5. PASS: centaurClips.ts md5-identical in all three frontends; horde.ts identical TD vs arcade. The remaining
   test_shared_art.sh failures are Castle Squabble files from other sessions.
6. PASS: credits read "walk, gallop, rear and kick, hit and fall made in code; bow and quiver removed".
Motion is unchanged from earlier reviews (no clip math changed), so no owner motion check is needed for this step.

## Boar lying head, Lie vs Sleep, archer's arrows visible, soldier pike and axe (owner 2026-12-19)

Owner: "boar laying down tilts its head in a weird direction. lie and sleep look identical. the archer is in review
because of arrows.. but arrows are not drawn on the menagerie"
Owner (same day, folded in): "the pike thrust from the soldier is still overhand. it should be an underhand grip
starting from hip height. there should also be a pike swing action that attacks an area in front iinstead of just a
thrust"
Owner (same day, folded in): "the soldier's axe chop does weird stuff on the arm. the joint flattens into basically
nothing at the shoulder"
Owner (same day, folded in): "the villager wood chop's offhand seems to disappear through its body and re-emerge
behind its body after the chopping completes"
Owner (same day, folded in): "the woman villager grips the axe for chopping wood behind the back. that is not how
chopping works"
Owner (same day, folded in): "mining stone and chopping wood should be 2-handed actions"
Owner (same day, folded in, with a screenshot of `fang-worker-girl` crouched in Fill bucket): "the back of the dress
still clips through the ground when filling water"

**Goal.** The boar lies with a natural head, Lie and Sleep read as two different rests, the Menagerie archer's
arrow (flagged for review since the Shroom World step 8 arrow) can be seen and judged, the Fang pike soldier
thrusts underhand from the hip and gains a swing that hits an area in front, and the axe soldier's shoulder keeps
its volume through the chop, and the villager's off hand never passes through the body in or after Chop wood; the villager woman grips the axe in front of her.

**Owner answers so far:** none needed (defaults below; the owner judges live). Tech requirements:
`docs/tech/menagerie-lie-sleep-arrows.md` (cto, A1-A5, B1-B3, T1, S1).

### What the code does today (origin/main b3107f82)
- Lie and Sleep share one body (`fangBeastClips.ts` `lieOnSide`: both re-posed on the side, roll 1.42, head roll
  1.3); Sleep only keeps the library's eyelids, breathing, ears and tail, which hardly show at Menagerie distance.
  `LIE_HEAD.boar` is empty (bear and wolf got their own head fixes), so the boar's head takes the generic roll.
- The archer's arrow (`menagerieProps.ts` `updateArrow`, shared `arrowProp.ts`, identical to arcade's copy) exists
  only during the Shoot clip from 0.95 s, never at idle. The `shoot`/`volley` warp runs 2.5-4.3 s at 9x, so the
  arrow is in her hands about 0.6 s real time, then leaves at 42 m/s and lands ~20 m away, out of view. Feathers are
  9 mm tall. No test covers the Menagerie arrow. `makeArrow` builds new geometry and materials per shot, never
  disposed (cto).
- Pike (`fang-soldier-pike`, `attack_pike` v40, pinned): rear hand by the right hip, but the shaft is held level at
  1.0-1.3 m with an overhand read; the game has one pike blow (`fang_village.WEAPONS.pike`: 5 dmg, every 1.0 s,
  reach 3.0 m, one target).
- Axe (`fang-soldier-axe`, `attack_axe` clip unchanged since F2b; head 0.65 m high at contact): the shoulder
  collapses during the chop, likely the upper arm over-rotating (twist on the arm bone) and/or shoulder skin
  weights split between clavicle and arm, the same skinning family as F9's villager legs.
- Villager chop (`fang-worker`, `fang-worker-girl` share the work set, "Chop wood"): the clip's end pose and idle
  likely hold the off arm on opposite sides of the torso, so the 0.15 s cross-fade out (or the loop wrap) rotates the
  arm straight through the body; the F9 recast man (`fang-worker-recast`) takes this set over later.

### Steps
1. **game-dev, matchmaker-frontend + arcade-frontend: the archer's arrow can be seen.** One short local harness run
   (T1: muted, `scripts/harness.sh`, <= 1 min) to confirm the cause above or find a real one (arrow never created,
   hand bones missing in the LOD the Menagerie loads); fix it. Then:
   - hold at full draw >= 0.8 s real time (retune the 9x warp segment; A5: warp stays monotonic, Shoot/Volley cycle
     at most +1 s);
   - a loosed arrow lands 6-10 m ahead, inside the Menagerie camera view, and sticks (A4; if flight speed/gravity
     change, note the new values here);
   - A1: one shared arrow geometry and material set that `makeArrow` reuses; `arrowProp.ts` changes in both copies
     together and stays identical (test_shared_art.sh);
   - A2: at most 4 arrows per archer; the next Shoot or Volley removes the previous ones;
   - A3: no allocations per frame in `PropRig.update` (in-place compaction of `fx`/`flying`, scratch
     Quaternion/Vector3 for the pistol kick). No new markers or effects.
   Tests (menagerieProps.test.ts, arrowProp tests): fake two-hand rig, arrow from `appear` to release at the nock,
   loosed once; landing 6-10 m ahead and inside the Menagerie camera frustum; full draw >= 0.8 s; warp monotonic and
   cycle <= +1 s; two `makeArrow()` share geometry and materials; arrows <= 4 and geometry count flat over 3 Shoot +
   2 Volley (5 cycles); zero constructor calls per steady-state frame (spy).
2. **art-director: brief for the boar's head and Lie vs Sleep.** Measure today's settled boar head (roll, pitch vs
   spine) from side and game camera. Default target: Lie = resting belly down, torso on the ground (owner's bear
   rule), head up, eyes open, ears moving; Sleep = flat on its side, head down along the spine, cheek on the
   ground, snout level, eyes shut, slower deeper breathing. Applies to bear, boar and wolf (shared code); boar head
   numbers in `LIE_HEAD.boar`. Getup from both stays valid (state machine).
3. **artist, matchmaker-frontend + arcade-frontend: build step 2** in `fangBeastClips.ts` (both copies identical,
   B3). Tests: settled Lie and Sleep differ (torso roll, head height), boar head roll/pitch within the brief's band,
   Sleep -> Get up and Lie -> Get up keep no ground penetration; B1 timing: 30 beasts x 300 frames before vs after,
   after <= 1.1x before and <= 0.1 ms per beast per frame (B2: Fang's 4 ms animation budget holds); no new bone
   traversals or per-frame allocations. Update review flags in `menagerieLogic.ts` to the new Lie / Sleep lines.
4. **art-director: review** step 3 motion strips (2 views x Lie, Sleep, Lie -> Sleep, Get up; real time) plus Lie
   and Sleep from the Of Fire and Fang game camera; and the step 1 archer from real-time recordings (art-motion.py
   strips + GIF; Shoot and Volley; side view and Menagerie camera): hold at full draw, a visible flight arc, arrows
   stuck in the ground in view. Fix rounds go back to the artist / game-dev.
5. **game-designer: pike swing in the game (brief; runs before step 6).** Math only (N17 table formulas, no
   simulation), written in `docs/arcade/of-fire-and-fang.md` with the tuning record; never cuts income.
   - Area blow: hits every foe in a frontal arc (default 120 deg, reach 3.0 m), all on the same tick; the soldier AI
     picks the swing when enough foes are in the arc, else the thrust.
   - It must beat a focused thrust at its threshold: against n equal foes the swing is no worse only if
     b/p >= 10/(n+1) (3.33 at n=2, 2.5 at n=3); a ~1.2 s clip with blow 4 is only break-even at n=2. Pick one:
     `swing_every` <= 1.1 s with blow 4, or a 3+ foe threshold, or blow 4.5; print the n=2/3/4 table.
   - Rules: x2 vs beasts applies to the swing (recommended yes); all in-arc foes hit on the same tick; with a
     player-chosen target the swing fires only if that target is in the arc; no `swing_first` (the pike's `first`).
   - All N17 single-foe rows and the N10 V2/H3 cell unchanged; new multi-foe rows (wolf pair on 2 pikes; coven
     creatures plus a vampire at a breach); pike best in <= 40% of rows, sword, axe and bow each best in >= 1 row.
   - The pike's bot threat weight 5 stays; say whether Hard bots' 2 anti-beast pikes (`ARM_PIKES`) change.
   - Arm-row text for the pike (shop popover / HUD only, never over the play area; no new marker), e.g.
     "x2 vs beasts; sweeps when 2+ foes are in front".
6. **art-director: soldier and villager brief (pike thrust + swing, axe shoulder, villager work clips).** Runs after
   step 5: the swing clip's length and contact frame are step 5's `swing_every` and contact time, the one timing the
   server and the clip share (C3/C6).
   - Thrust: underhand grip (both palms up under the shaft, rear hand at the butt by the right hip), the shaft starts
     at hip height and drives forward and slightly up, never raised over the shoulder.
   - Swing (new clip `attack_pike_swing`, length = step 5's `swing_every`): from the same hip guard a flat horizontal sweep across the front,
     about a 120 deg arc, recover to guard. Both loop cleanly from and to the guard.
   - Reach: at thrust contact and through the whole swing the pike head is 2.5-3.0 m from the body (game reach
     3.0 m); the pike's length is unchanged.
   - No new swing effect (no trail, swoosh or ground marker); hits use the existing per-hit effect.
   - Gate numbers for `propTravel` (thrust: head height <= 1.2 m at start, rising <= 0.2 m to contact; swing: arc
     and height band).
   - Axe chop: measure the shoulder per frame (upper-arm twist, clavicle/arm angle, deltoid cross-section vs rest);
     target: shoulder width/volume stays >= 85% of rest in every frame, no twist past the joint's natural range.
     Fix in the clip (arm twist) and/or skin weights (clavicle/upper-arm blend), as F9 did for the legs.
   - Villager chop: frame-by-frame off-hand path through the chop, its loop wrap and Chop -> Stand still; target:
     the off hand stays in front of / beside the torso, never inside it (hand-to-torso clearance >= 3 cm every
     frame); the clip ends in (or recovers to) a pose that blends to idle without crossing the body (valid
     state transitions). Same for every body that has Chop wood (man, girl; carried to the F9 recast).
   - Chop wood and Mine stone are two-handed for every villager (`fang-worker`, `fang-worker-girl`,
     `fang-worker-recast`) and any other body with these clips: both hands on the haft (axe / pickaxe) through the
     whole swing, wind-up to contact to recover. Path: at the top the lead hand is near the head; it slides down the
     haft through the downswing; at contact both hands are together near the butt; same for the pickaxe.
   - Villager woman's dress (the F8-H fix held at the front, not the back): in Fill bucket she kneels or squats with
     her back straight; the back hem rests on the ground or folds against it and her calves; no skirt vertex goes
     below ground in any frame of the crouch, the hold or the stand-up. Baked (raise the hips or soften the crouch;
     weight the back hem to the thighs and pelvis, not the feet and shins); no runtime cloth (D2); walk and idle
     unchanged. Measured on the clip she actually plays on the page, not a fixture. Same for her other low clips
     (chop, mine, kneel, pick-up).
   - Villager woman's chop grip: both hands on the haft in front of her body (lead hand near the head end at the
     top, rear hand at the butt), the axe raised over the shoulder and brought down into the trunk; neither hand nor
     the haft ever goes behind her back (hands stay ahead of the torso's frontal plane every frame).
7. **artist, matchmaker-frontend + arcade-frontend: soldier GLB: rebuild `attack_pike`, add `attack_pike_swing`,
   fix the axe shoulder** (own Blender code, no new assets). Tests/gates: art-check, motion gate, `propTravel` thrust +
   new swing gate (head 2.5-3.0 m from the body at thrust contact and through the whole swing, pike length
   unchanged; no new swing effect, hits use the existing per-hit effect), and a shoulder-volume gate on `attack_axe` (F9-style cross-section), each with pass/fail fixtures
   in test_art_image.sh; game LOD within budget (D1: <= 4k tris, one primitive/material, <= 70 bones, <= 4
   influences; `attack_pike_swing` resampled <= 30 keys/s + dedup, root motion stripped; each GLB grows <= 5% and
   stays <= 1.5x its pre-F size; the art test asserts size, key rate and that the swing's root has no translation
   track); D2: shoulder fix baked (clip keys, skin weights, <= 2 helper bones), no runtime IK or corrective code,
   gates in the art pipeline only; D3: `attack_pike_swing` added to `menagerieModelClips.json` and the game's clip
   map with their tests in the same commit (shared GLB cache, no second soldier load); D4: if a contact frame moves,
   client timing constants re-measured with their vitest; Menagerie button "Pike swing" on `fang-soldier-pike`; review flags
   rewritten (pike: underhand from the hip, swing sweeps the front; axe: shoulder keeps its shape in the chop).
   Flags stay until the owner OKs.
8. **artist, matchmaker-frontend + arcade-frontend: villager Chop wood off hand** (`fang-worker`, `fang-worker-girl`,
   and the recast's set when F9 moves it): re-key the chop's end/recover so the off arm returns in front of the body;
   re-key the woman's chop so both hands grip the axe in front of her, over the shoulder into the trunk; re-key
   Chop wood and Mine stone two-handed on every villager body (man, woman, recast) and any other body with them;
   fix the woman's back hem in Fill bucket and every kneel / lie / crouch clip.
   Tests/gates: a hand-in-torso gate (off-hand bone vs torso capsule, every frame of chop, the loop wrap and a 0.15 s
   blend to idle) with pass/fail fixtures in test_art_image.sh; art-check and motion gate; game LOD budgets; flag on
   `fang-worker` "chop wood: off hand stays in front of the body"; a two-hands-on-haft gate on Chop wood and Mine stone
   (both hand bones within a few cm of the haft line every frame of the swing; the lead hand may slide along the
   haft, top near the head to contact near the butt) for every villager body; a
   skirt-ground gate (skinned in the art pipeline: no skirt vertex below ground in any frame of Fill bucket, its
   loop wrap and the 0.15 s blends into and out of Stand still, and every other low clip she has: chop, mine,
   kneel, pick-up; pass/fail fixtures in test_art_image.sh; walk and idle unchanged); a hands-in-front gate for the
   woman's chop (both
   hand bones and the haft ahead of the torso plane every frame); flag on `fang-worker-girl` "chop wood: both hands
   grip the axe in front, over the shoulder into the trunk"; on every villager "chop wood and mine stone:
   both hands on the haft". Flags stay until the owner OKs.
9. **game-dev, arcade-backend + arcade-frontend: pike swing in the game** per step 5. Server only, no new client
   act (S2).
   - C3: `fang_village.WEAPONS.pike` gains `swing_blow`, `swing_every`, `arc` (step 5's numbers; no `swing_first`);
     the unit keeps one `next_strike` / `strike_end`, no new timer.
   - C1: targets from the strike's existing near query (reach 3.0 m), arc by dot product vs precomputed
     cos(arc/2), `reach_blocked` only for in-arc candidates on the blow tick, at most SWING_MAX = 6 hit, nearest first.
   - C2: swing-or-thrust chosen only when a blow is due, from the same candidate list (swing if >= 2 in the arc).
   - C5: the swing is a code in the existing 7-int row; hits use the existing per-hit fx once per target; no new
     swing effect (no trail, swoosh or ground marker).
   - Rules from step 5: x2 vs beasts as decided; a player-chosen target swings only if it is in the arc; the
     pike's arm-row text (shop popover / HUD) gets the swing line, with a test that it lands in that element.
   - C6: the client imports the server's timing (one table) and picks `attack_pike_swing` vs `attack_pike` from the
     row code, no per-frame allocation.
   Tests: pytest arc hit (in/out of arc, reach, cap 6, nearest first); C1 timing: one swing into 10 foes at 200
   buildings <= 40 us Mac (assert 80, print 40); C2 counting monkeypatch: 12 pikemen over 20 ticks at 1 s blows make
   <= 24 choices; C4: `test_fang_tick_at_max_load` with 12 pikemen swinging into 2+ foes each, Mac median within
   +0.3 ms of before; C5: max-load view size within +-2% of before and K1 masking (vampires see the swing only for
   units they see); vitest: timing table imported and equal, clip choice from the row code; pytest: one pikeman with
   2 wolves in the arc picks the swing, with 1 wolf in the arc and 1 behind picks the thrust; `test_fang_balance.py`
   swing vs thrust table (n=1..4: damage taken, time to first kill), N17 rows 7-8 and N10 cells equal to before,
   pike best in <= 40% of rows.
10. **art-director: review**, each from side, front and game camera in real time: pike thrust and pike swing
   (reach, hip-guard loop), axe chop shoulder, villager Chop wood and Mine stone (two-handed, sliding lead hand) and
   their blends to Stand still, the woman's grip in front and over the shoulder, and the recast's set if F9 has
   moved it by then. The girl's Fill bucket -> Stand still from side, from behind at ground level and the game
   camera, with single frames at the deepest crouch. Plus the in-game read. Fix rounds go back to the artist / game-dev.
11. **game-dev: deploy** `scripts/deploy.sh matchmaker-frontend arcade-frontend arcade-backend`; move the `next`
   items in `updatesData.ts` to `new` under the deploy date. The step's Built note records C1 (swing us, Mac) and C4
   (max-load tick median, Mac before/after and Pi day median). Review flags stay until the owner OKs.

### Done means (live Menagerie and game)
- `archer`: Shoot shows the arrow pulled, nocked, held at full draw about a second, loosed, and stuck in the ground
  6-10 m ahead in view; Volley leaves four in view, the next shot clears them. Feathers grey-brown, barred, no red,
  real size (vanes about 1.5 cm max), checked in a close shot by the artist or game-dev.
- `fang-boar`: Lie and Sleep are clearly different at a glance; head lies naturally, no odd tilt; Get up from both.
- `fang-bear`, `fang-wolf`: same Lie / Sleep split, no regression in Get up; Of Fire and Fang uses the same clips.
- `fang-soldier-pike`: "Pike thrust" starts at hip height with an underhand grip; "Pike swing" sweeps the area in
  front, and the swing's arc visibly covers the ground the game hits; thrust and swing both return to the hip guard
  with no pop and loop cleanly; still flagged. In Of Fire and Fang, a pikeman facing 2+ foes swings and hits them
  all; with 2 wolves in front it swings, with 1 in front and 1 behind it thrusts. The arm row explains the
  swing. Balance: `test_fang_balance.py` swing vs thrust table (n=1..4) passes, N17 rows 7-8 and N10 cells as
  before, pike best in <= 40% of rows.
- `fang-soldier-axe`: "Axe chop" keeps a round shoulder in every frame (side and front); still flagged.
- `fang-worker`, `fang-worker-girl`: "Chop wood" then "Stand still": the off hand never goes through or behind the
  body, in the chop or after it; the woman grips the axe in front with both hands and chops over the shoulder
  into the trunk; every villager chops wood and mines stone with both hands on the haft; still flagged.
- `fang-worker-girl` Fill bucket: the back of the dress never goes into the ground, seen from side and behind;
  still flagged. Same in Of Fire and Fang.

### Built: step 1, archer's arrow (game-dev, 2026-12-19)
- Cause (T1: measured the live `archer.glb` hand bones in Node with `scripts/art-pose.mjs`, < 1 min, no browser):
  hand bones are in both LODs and the arrow was made; but the gap rule loosed at ~4.45 s, after the hands had
  dropped (a level shot from ~1 m, ~20 m away), the full draw passed at 9x (~0.13 s), and at heading 0 the landing
  spot is behind the Menagerie camera.
- Now: release at 3.95 s (end of the full draw, held from 2.8 s); warp `ARCHER_WARP` holds the draw ~0.89 s real
  time; a shot is ~1.89 s (was ~0.97 s, +0.92 s, A5); flight speed 42 m/s and gravity 9.8 unchanged; the arrow
  leaves ~1.6 m high, ~9 deg down, and sticks ~8.5 m ahead. The archer stands at heading -2.4 rad (her back three
  quarters to the camera) so it lands in view at aspect 0.55-2.2 (test).
- A1 shared arrow parts (both `arrowProp.ts` copies identical); A2 max 4 arrows, the next Shoot/Volley clears them
  (no timed removal); A3 in-place fx compaction and scratch vectors, zero constructor calls per steady frame
  (counted test `menagerieArrowAlloc.test.ts`). Feathers checked in a close shot: grey-brown, barred, no red,
  ~9 mm tall, unchanged size.
- Fix round 1 (verifier: the page opens in Walk, so she shot from any heading and the arrows fell out of view): no
  fixed facing any more (`ARCHER_HEADING` removed). `menagerieShotFrame.ts`: while she shoots or stands, and 2.5 s
  after, the camera eases to look between her and where her arrows land (predicted 8.5 m ahead at the press, then
  the middle of the stuck arrows) and backs off just enough to fit both, keeping the camera's direction and the
  user's zoom; it eases back when she walks on. Tests: Shoot and Volley after Walk at the 8 compass yaws, the
  page's camera and an orbited one, aspect 0.55-2.2: every stuck arrow, her feet and head inside the view.
- Fix round 2 (verifier: fitting her and the arrows backed the camera off to 18-22 m, arrows 1-2 px; the pull-back
  jumped; Stand still re-armed it; zoom was blocked): the camera never zooms. While she draws it stays on her; each
  arrow landing glides the look-at (smoothstep, 1 s, at most ~0.25 m per 60 fps frame) to the arrows in the ground
  at the user's distance, holds 2.2 s, glides back. Only a landing arms it; any wheel or drag cancels it at once.
  Tests: Shoot and Volley after Walk at 8 yaws x 2 orbits: stuck arrows 68-263 px long at 1280x900, in frame;
  distance unchanged; no re-arm on Stand still; cancel; no per-frame allocation.
- Fix (verifier, cancel regression): a wheel or drag no longer freezes the look-at on the arrows; it ends the hold and
  eases back to her (same 1 s glide), keeping the user's zoom and angle. Test: the repro (Stand still, Shoot, 2.6 s,
  wheel, Walk): she is back in frame at the new zoom.

### Built: step 3, Lie vs Sleep and the boar's lying head (artist, 2026-12-19)
- Lie now stops belly down (body roll 0): head up and upright, snout level to ~12 deg down, chin boar ~16 cm,
  wolf ~19, bear ~23 cm; eyes open, a slow two-sine look-round (about +-20 deg, never rhythmic), breathing 0.8/1.0.
- Sleep rolls on from belly down onto the side over `SLEEP_ROLL_S` (bear 1.5 s, boar and wolf 1.2 s); the head is
  laid along the spine by a direct bone turn (half at the neck, half at the skull, no fin), cheek 0.5-1 cm off the
  ground, head roll within 4 deg of the body; eyes close over the last 40% of the roll; breathing 0.45 x 1.6.
  Cause of the boar's odd head: the library head solver saturated (head 29 deg off the body, snout 45 deg down).
- Get up: from Lie it pushes straight up (no roll, 0.8 of the time); from Sleep it rolls upright first (AS5).
- Open item: belly-down Lie rests on the library's folded legs, so hips sit 8-13 cm up (brief wants <= 2 cm);
  lowering the torso pushed the legs through the ground or tilted the chest up. Tests hold it at <= 14 cm.
- B1: 30 beasts x 300 frames, before 0.36-0.40 ms, after 0.31 ms per beast per frame (library + layer, Mac);
  no new traversals or per-frame allocations (scratch vectors). B3: both fangBeastClips.ts copies identical.
- Tests: `fangLieSleep.test.ts` (Lie and Sleep bands, Lie->Sleep timing, B1), updated lie tests in
  `fangBeastClips.test.ts`, `fangTransitions.test.ts`. Review flags on bear, boar and wolf.
- Owner 2026-12-19, "stick in steeper": real size kept; the arrow is lofted on an upward arc (`loftVelocity`,
  `ARROW_STICK`: 38 deg into the ground, entering 5 m ahead of her feet along the bow's aim, 12 cm of its point
  buried; a volley's four go in up to 0.35 m apart). Flight is now ~0.7 s at ~7-8 m/s (was 42 m/s, ~0.2 s).
  Tests at the 8 yaws: 30-45 deg, 4-6 m, nock above 0.3 m; visible shaft + fletching 91-252 px at 1280x900 after the
  glide. Games: no flight or stuck-pose code is shared (only arrowProp's model, unchanged): Shroom World has its own
  arc (`arrowFlightLogic.ts`, stuck at 60-75 deg, already steep), Castle Squabble draws 2D arrows (`arrowFx.ts`),
  Of Fire and Fang its own arrow mesh; their tests green, not changed.
- Art-director review of ce361ab4 (stuck arrows PASS; draw and flight FAIL) -> volley lob, done as a code layer
  over the shoot clip (`menagerieArcherPose.ts`, no new art): side-bend at the waist + straight bow arm ~43 deg up,
  bow upright (cant 0, square to the arrow), nock anchored at the jaw (draw ~0.68 m), arrow ~40 deg along the arm.
  Follow-through: arm holds 0.3 s, string hand flicks back past the ear, bow lowers over 0.4 s staying upright, then
  fades to the clip. Flight (`ARROW_FLIGHT`): 45 m/s off the rest, seen 0.1 s, 1.0 s off screen, down at 38 deg and
  32 m/s seen the last 0.1 s, 0.15 s damped shaft quiver; volley spread ~1.5 m. Camera glide starts at the release.
  Warp retuned (hold 0.8 s, follow-through 0.68 s, shot ~1.95 s; A4/A5 kept). Tests on the real skeleton
  (`archerShoot.fixture.json`, made by `scripts/art-archer-fixture.mjs`) at the 8 yaws. Games: Castle Squabble
  ~56 m/s shallow 2D arc; Of Fire and Fang 30 m/s, peak dist/6; Shroom World 0.3-0.5 s lob (~7-12 m/s): not changed.

### Built: step 3 fix round 1 (artist, 2026-12-19)
- Lie, belly down: chest and hips come down onto the ground (each end of the back lowered until its skin touches,
  the shoulders' and thighs' bulk pressing in at most 2 cm). Boar: chest, belly within 2 cm, thighs ~1 cm, forelegs
  folded back under the chest (out of sight). Bear and wolf: sphinx pose, forelegs out in front on the ground, hind
  legs folded along the flank; the bear no longer crouches on folded legs. Tests: boar 2 cm, bear 2.5. The wolf keeps
  its own new Lie (sphinx on one hip) and curled Sleep (401e4804, owner): no belly-down layer on it.
- Breathing you can see: the ribcage swells off the ground (rises, never sinks); Lie 3 s / 1.5%, Sleep 5.2 s / 9%.
  Sleep's rise and fall of the top of the ribs is now at least 1.5x Lie's (test).
- Lie -> Sleep roll eased over `SLEEP_ROLL_S` (bear 1.8, boar/wolf 1.5): the visible roll (8 to 72 deg) takes
  1.0-1.5 s (test).
- Get up from Sleep: rolls to belly down (side to belly 0.72 s), rests 0.25 s belly down, then pushes up; no pop
  (one-frame jump at the start of the getup found and fixed). Get up from Lie: straight push, a little slower.
- Review camera frames a beast's body (hips-to-head middle), not its spot, so the sleeping beast stays in frame.
- Open: boar tusk "blade". The tusk vertices are rigid (no stretch). In Sleep the jaw is locked shut and the boar's
  material 5 (teeth and tusks together) shows as a thin white line along the shut lip; hiding it needs the tusks split
  from the teeth (by position) before shading the teeth as lip. Not done this round.
- Open: mid-roll (Lie -> Sleep, ~1.8-2.6 s) the neck creases behind the ears as the head goes down ahead of the body.
