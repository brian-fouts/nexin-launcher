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
> Written 2026-12-10 (art-director, mode=brief). Status: **brief written**, not built. Entry id `vampire-demon`,
> name "Vampire". Bloodreaver (`vampire`) stays as it is.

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
| `run` | gait | "Lope" | "Zombie Running" (low, hunched) | half-open, rising and falling with the stride |
| `attack` | required | "Claw rake" | "Zombie Attack" (or "Mutant Swiping") | flared on the wind-up, sweeping forward on the strike |
| `hit` | required | - | "Hit Reaction" (or "Zombie Reaction Hit") | thrown out wide, then refold |
| `die` | required | - | a fall forward or to the side ("Zombie Dying" variants, "Dying"); not a backward fall that crushes the wings out of sight | spasm open, then crumple on the floor beside/over the body |
| `bite` | action | "Feed" | "Zombie Biting" | half-open, curling forward around the prey |
| `hiss` | action | "Hiss" | "Zombie Scream" (or "Mutant Roaring"; not the wendigo's Shriek clip) | flared wide at the peak, fangs bared |
| `pounce` | action | "Pounce" | "Mutant Jump Attack" (or "Jump Attack"); ends on the floor | flared during the leap, snap folded on landing |
| `rise` | action | "Rise" | "Zombie Stand Up" (from lying on the back) | flat on the floor, push up, unfold and fold |
| `dash` | action | "Dash" | a fast lunge or dodge ("Standing Dodge Left/Right", "Dodging") | swept back, folded tight |
| `fly` | gait (optional) | "Fly" | **Mixamo "Floating"** (upright hover) | full flap cycle, ~1.2 flaps/s |
| `takeoff` | action (optional) | "Take off" | "Jumping Up" | two big downstrokes |
| `land` | action (optional) | "Land" | "Falling To Landing" (or "Hard Landing") | flared to brake, then folded |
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
8. Wings move in every clip as in the table: wrapped at idle, folded in walk, half-open in run, flared in hiss and the
   attack wind-up, thrown out on hit, crumpled on the floor after die. Never rigid, never stretched into spikes, never
   through the body or floor.
9. Walk, attack (Claw rake), hit and die play, plus idle, run and at least three of Feed, Hiss, Pounce, Rise, Dash.
10. Feet planted in walk/run; nothing through the floor; die ends lying on the floor.
11. Flight, if built: upright hover with flapping wings, takeoff and land with feet on the floor at start/end; never
    horizontal. If dropped, the reason is written here.
12. "Die to ash" ends in dark matte ash; plain `die` keeps the crumpled wings.
13. Game LOD at ~75 px: two wing peaks above the shoulders in walk, wide bat outline in hiss; not a dark blob.
14. /credits names every source (model(s), fabric texture, Mixamo), author, licence, URL and what we changed.
15. Bloodreaver, the Harpy and the fae are still in the Menagerie with their buttons; V9 numbers recorded (17h).
