# Art brief: Menagerie creatures

> Page: matchmaker.loki-console.com/menagerie (`matchmaker-frontend/src/pages/menagerieLogic.ts`). One section per
> creature that needs more than the README's general direction. Tech limits: [docs/tech/feedback-2026-12-08.md](../tech/feedback-2026-12-08.md)
> (step 15: F3 full model, F4 game LOD, F9/F10 perf). Asset rules: [README.md](README.md) (sources, theme check, backlog 17).

## Fae (forest beast)

> Plan: [docs/feedback-2026-12-08.md](../feedback-2026-12-08.md#step-15-in-detail-fae-redo-planned-2026-12-10), step 15a
> (brief) -> 15b asset gate -> 15c artist -> 15d review -> 15e docs. Written 2026-12-10 (art-director, mode=brief).
> Status: **brief written**, not built.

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
- Grounded: no fly/hover clip, not `flies`; hips within +-0.15 m of rest in walk/attack/hit (die may go lower).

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
8. Hit plays with feet on the floor; hips stay within +-0.15 m of rest in walk/attack/hit.
9. Die ends lying on the floor, nothing through it, nothing floating.
10. All four buttons (walk, attack, hit, die) play in the Menagerie.
11. Game LOD at the game camera still shows the antler spread and long arms (not a brown blob).
12. Antlers never stretch or bend in any clip.
13. /credits names the source model, author, CC-BY licence, URL and what we changed (rig, clips, decimation, LOD).
14. Perf meets F9/F10 (numbers recorded in README by 15e). The Harpy is still in the Menagerie with its buttons.
