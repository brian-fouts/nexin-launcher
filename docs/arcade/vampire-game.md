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

## Rules

Not written yet: filled in as the questions are answered. Shared arcade rules that already apply:
shared HUD with fixed message slots, play area stays clear, WASD = movement only, shop is a popover, game view fills
the screen, bots perceive fairly (fog + screen size, last-seen memory).
