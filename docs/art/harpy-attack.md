# Harpy attack ("Talon rake"): diagnosis and fix spec

Art-director, mode=diagnose, 2026-12-11, from `scripts/art-motion.py` recordings of the current code (after a668e29),
side + game camera, 15 fps. Owner confirmed the earlier whole-Harpy diagnosis ("that sounds about right") and asked for
everything wrong with the attack and the wanted fix. Status: **approved by the owner 2026-12-11 ("lets try it"), building on the current model**.

Owner rule added the same day: wings never stop while airborne (docs/art/README.md). This spec therefore also
covers the **fly and hover clips**: both must get a continuous visible wingbeat (today they are a frozen glide), and
the attack's recovery phase-matches that beat.

Target: Castle Squabble Harpy hits **air only**, reach 30, attack every 1.2 s, height 76, hovers at 80: the target is a
flier at her own height in front of her.

## What a668e29 fixed

- Snap upright at the end: fixed (3-frame ease back into the hover).
- No strike: not fixed.

## What's wrong now (worst first)

1. Legs hang plumb under her (t=0.07-0.40), then swing backward (0.53-0.60): away from a target in front; reads as landing.
2. No strike: frozen pose t=0.13-0.40, no acceleration, no contact frame.
3. Snaps into the attack: f000->f001 pitch ~25 deg and legs ~90 deg in one frame.
4. "Beak strike" is a chin-to-chest bow, head never moves forward; the model has no beak.
5. Wings dead through the whole clip (breaks README: attack keeps the hover's wingbeat).
6. Invisible from the game camera: silhouette changes < ~10%.
7. Tail flops straight down with the legs (no tail bones).
8. Timing: action all in 0-0.6 s, then 0.9 s of hover; clip 1.53 s vs the 1.2 s attack cycle.

## Fix spec (one 1.2 s cycle)

| Phase | Time | Wings | Body | Legs / talons | Head |
|---|---|---|---|---|---|
| Wind-up | 0.00-0.30 | rise to top of upstroke (shoulders +45-50 deg) | pitch 15 deg nose-up, back ~8 units | pulled up and forward under chest, knees high, talons open | back, chin up, eyes on target |
| Strike | 0.30-0.45 | hard downstroke (+50 to ~-40 deg in 0.15 s) | pitch to 10-15 deg nose-down, surge forward ~20 units | whip forward, slightly down, full reach, **talons ahead of the head** | lunge forward and up (head-butt, not a bow) |
| Contact | 0.45-0.55 | — | slight recoil back | full reach 1-2 frames, toes curl closed | — |
| Rake + recovery | 0.55-1.20 | back into the hover beat, phase-matched | eases back to start and hover pitch | drag down and back through the target ~60 deg, tuck to hover by 0.90 | — |

Damage tick at ~0.45 s. At 1.20 the pose equals the starting hover frame. Talons travel >= 30 units forward and show
past the head/crest outline at contact; wingspan changes >= 30% between up- and downstroke.

## Done means (checked on an art-motion.py recording)

1. Side view: no frame-to-frame jump > ~15 deg in any joint or body pitch, first and last frames included.
2. Side ~0.25 s: wings up, legs drawn up and forward, body nose-up (wind-up reads).
3. Side ~0.45 s: talons are the frontmost point, ahead of the head, at her height or slightly lower; never plumb down.
4. Wings visibly beat in every phase; at least one full down+up stroke inside the attack.
5. Body pitch within 20 deg of the hover's every frame; root never below hover height.
6. Head moves forward at the strike; face visible from the side; no chin-to-chest bow.
7. Legs rake backward only after contact (> ~0.5 s).
8. Game view: talons show in front of the head outline at contact; surge and wingspan change visible.
9. Last frame = first hover frame; clip length = 1.2 s attack cycle; contact frame = damage tick.
10. Tail trails behind or curls up, never hangs straight down.

## Feasible on this rig?

Mostly yes. The cape follows the arm bones, so a +-45 deg shoulder flap should work (check armpit and feather-card
gaps at the top of the upstroke; +-25-30 deg is the safe fallback). Everything except talon curl and tail uses bones
the 25-bone Mixamo rig has; it must be hand-keyed or a procedural layer over the hover (no Mixamo clip does this).
Talon curl = foot/toe-base flex only; tail = reweight only; no beak or jaw, so the head part is a lunge/head-butt.
A new model is needed only for true arm-wings, a beak or grasping talons.
