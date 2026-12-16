# Vampire game (working title, DRAFT)

Status: **design in progress, nothing built.** Started 2026-12-16. Owner input comes first:
every rule below marked *Proposal* is a suggestion until the owner answers the
matching open question. Tech plan: [docs/tech/vampire-game.md](../tech/vampire-game.md).

## Owner's brief (verbatim, 2026-12-16)

> "i want to make a vampire game. the premise will be humans trying to build up fortifications and gather resources
> during the day, and then trying to survive vampire attacks during the night. during the day, vampires hide from the
> sun and use creatures that they have enchanted to interact with the world. during the night, vampires will attack
> settlements and try to capture/kill/possess humans. one side wins when the other side has no units alive."

## What we know (from the brief)

- **Two asymmetric sides:** Humans and Vampires.
- **Day/night cycle drives everything.**
  - Day: humans gather resources and build fortifications. Vampires hide from the sun and act only through
    creatures they have enchanted.
  - Night: vampires attack settlements and try to **capture**, **kill** or **possess** humans. Humans try to survive.
- **Win:** a side wins when the other side has **no units alive**.

## What makes it fun (owner, 2026-12-16)

> "the fun comes from the consequence of choice (good and bad). feels good to feel like you are smart and made good
> decisions in planning and in conflict. also the replayability. play against someone new and they make different
> choices, and your own choices need to adapt to overcome/synergize"

Design tests that follow from this (every rule added later is checked against them):
- **Choices have visible consequences.** Each day/night decision (what to build, where, who goes out to gather, which
  house to hit, whom to convert) pays off or backfires in a way the player can trace back to it.
- **Smart beats fast.** Winning comes from planning (day) and reading the fight (night), not from clicking speed.
- **No dominant strategy.** Several viable builds and attack plans per side, each with a counter, so a new opponent
  means a new answer (game-designer checks choice viability with math).
- **Synergy.** Choices combine (with teammates and with your own earlier choices) into more than their sum.

## Open questions (one at a time, answers recorded here)

1. **Who plays which side, and what does a player control?** e.g. one human player = a whole settlement (RTS:
   many villagers) vs one human player = one villager; vampires = one vampire lord per player? Team sizes, and
   are bots allowed on either side?
2. Day/night length and how many cycles a match should last (target match length).
3. Daytime vampire creatures: which creatures (bats, wolves, rats, crows, ...), how they get enchanted, what they may
   do (scout, steal, sabotage, fight).
4. What capture, kill and possess each do. Does a captured human become a vampire, a thrall, or food? Does possession
   give control of the human (and for how long)?
5. Can humans find and attack hiding vampires by day? What happens to a vampire in sunlight?
6. Resources and buildings (wood/stone/food? garlic, silver, holy water? walls, gates, towers, torches, traps?).
7. Win-condition details: do enchanted creatures count as "units alive"? Is there a time limit or a sunrise that
   ends the match?
8. Look: 2D canvas (like Castle Squabble) or 3D three.js (like Flintlock Flags)? Theme/tone (spooky-serious,
   cartoony)?
9. Map: one fixed map, several, or generated? Size (fits one screen or bigger with camera)?
10. Name of the game.

## Owner answers

- 2026-12-16, what makes it fun: recorded above.
- 2026-12-16, Q1 (vampire side; human side still open):
  > "vampire team controls a single vampire during the night, but during the day has enchanted creatures that it is
  > able to control. also, humans that venture away from their settlement can become influenced/enchanted. vampires
  > need to consume blood to survive, and humans need to leave the protection of their settlements to gather resources
  > to survive and construct defenses"
- 2026-12-16, Q1 (team structure):
  > "human team is either controlled by bots, one, or many players. part of the fun is the social aspect of sharing
  > challenges, victories, and defeats with friends. so each team needs to support at least 2 people, but could scale
  > further"
- 2026-12-16, Q1 (what a human player controls):
  > "the human team is generally controlling a villiage, but we probably want 1 hero unit per player that is
  > essentially the commander of the team with extra verbs"
- 2026-12-16, team sizes: > "minimum 1vbot. maximum 6v6"

## Rules

### Decided so far
- **Vampire player, night:** controls one vampire (a single hero unit).
- **Vampire player, day:** the vampire hides; the player controls the creatures it has enchanted.
- **Enchanting humans:** humans who venture away from their settlement can become influenced/enchanted.
- **Blood:** vampires must consume blood to survive (blood is the vampires' survival resource).
- **Teams:** the human team can be all bots, one player, or many players. Each team (humans and vampires) supports at
  least 2 people and can scale further (max still to set). So a vampire team can have several vampires, one per player.
  Bots fill seats (bots perceive fairly, arcade rule).
- **Team sizes:** minimum 1 player vs a bot team; maximum 6 v 6 (up to 6 humans + 6 vampires = 12 players). Sides
  can be uneven in between; empty seats are bots. With 6 vampires there are 6 vampire heroes at night.
- **Human players:** the human team controls one shared village (villagers, buildings: RTS-style). Each human player
  also has **1 hero unit**, a commander with extra verbs (abilities villagers don't have). Which verbs: open.
- **Social fun (owner):** shared challenges, victories and defeats with friends. Team play must give teammates reasons
  to coordinate (cover each other outside the walls, split jobs by day, gang up at night).
- **Humans must go out:** resources for survival and for defenses are outside the settlement's protection.

### Core tension this creates (follows from the answers)
Humans have to go out to survive and to build, and going out is exactly what exposes them to enchantment and attack.
Vampires have to feed, so they have to come close to the humans. Both sides are forced into contact, and every trip
outside is a choice with a price (matches "consequence of choice").

### Follow-ups raised (asked later, one at a time)
- Who may order which villagers when several humans share the village (anyone orders anyone, or claimed groups)?
- The human hero's extra verbs (e.g. rally, build special defenses, cure enchantment, light torches, inspire).
- What does an influenced/enchanted human do: spy, sabotage, open a gate, walk out at night, fight for the vampire?
  Can humans cure it?
- How blood works: a meter that drains over time? Fed by humans only, or by animals too? What happens at zero?
- Is the vampire's death the end for that player (the "no units alive" rule), or do enchanted creatures/humans keep the
  side alive?

Not written yet beyond this: filled in as the questions are answered. Shared arcade rules that already apply:
shared HUD with fixed message slots, play area stays clear, WASD = movement only, shop is a popover, game view fills
the screen, bots perceive fairly (fog + screen size, last-seen memory).
