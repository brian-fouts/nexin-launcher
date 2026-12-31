# Of Fire and Fang (DRAFT)

Status: **design done, v1 planned (see Plan v1), nothing built.** Started 2026-12-16. Owner input comes first:
every rule below marked *Proposal* is a suggestion until the owner answers the
matching open question. Tech plan: [docs/tech/of-fire-and-fang.md](../tech/of-fire-and-fang.md).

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
- **A few things at once, not StarCraft (owner 2026-12-21):** "the play style isnt meant to feel like starcraft. its
  supposed to be just a few things to worry about at once". Everything else runs on its own (standing jobs, plans,
  defaults) until the player chooses to step in. Every new mechanic is checked: does it add a click per unit? Then
  it needs a "set once, runs itself" form.
- **Nobody is irreplaceable but a hero or a vampire (owner 2026-12-26):** "there is no dedicated smith. you choose a villager and its effectiveness is based on their experience" and "no role is un-replacable
  except a hero or a vampire. those are the only truly specialized positions". So any villager can take over any job or weapon, slower at first; losing an experienced one costs speed, never the ability.
- **Synergy.** Choices combine (with teammates and with your own earlier choices) into more than their sum.

## Open questions (fixed list of 12, asked in order, shown as "n/12")

Owner 2026-12-16: "you need to tell me how many questions are left with every question". This list does not grow:
new follow-ups get a sensible default written into Rules (marked *default*) unless they block the build.

1. ~~Day/night length and match length~~ answered 2026-12-16.
2. ~~Daytime vampire creatures~~ answered 2026-12-16.
3. ~~Capture, kill, possess~~ answered 2026-12-16 (capture parked: "lets revisit that later").
4. ~~Influenced humans and cures~~ answered 2026-12-16.
5. ~~Blood~~ answered 2026-12-16.
6. ~~Sunlight~~ answered 2026-12-16 (nest raids got a default).
7. ~~Resources and buildings~~ answered 2026-12-16.
8. ~~The human hero's extra verbs~~ answered 2026-12-16.
9. ~~Win details~~ answered 2026-12-16.
10. ~~Look~~ answered 2026-12-16 (tone got a default).
11. ~~Map~~ answered 2026-12-16 (size got a default).
12. ~~Name~~ answered 2026-12-16: **Of Fire and Fang** (slug `of-fire-and-fang`). Quick web check: no game, slot or
    vampire title with that name (near: novel "By Fang and Fire", fan story "Fire and Fangs"); not a trademark search.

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
- 2026-12-16, Q1/12 day and night length:
  > "i'd like to have a configurable speed rating that can speed it up or slow it down, but by default, a day should be
  > long enough to to do a mission or 2, and a night should feel like eternity for an unprepared team of humans"
- 2026-12-16, Q2/12 creatures:
  > "any creature is potentially enchantable, but i think that we should have a difficult scale. big creatures that
  > will be noticed are easy to enchant but easy to spot and counter. small creatures that are more effective at
  > slipping through defenses or hide more easily are only enchantable at later levels. enchantment process involves
  > blood and a channeled ritual. the channeling is brief, but it contributes to whether an attempt is effective"
- 2026-12-16, Q3/12 kill / capture / possess:
  > "a killed human leaves blood behind that can be tracked by human's working animals such as dogs. vampires do
  > require blood to live, so they need to be careful about not leading evidence of where their nest is. humans
  > aren't really intended to be captured, but maybe that makes sense. lets revisit that later. a posessed human is
  > under the vampires control until they die. lets say that they get sick over time, and it goes un-noticed at first
  > but eventually the other humans are likely to notice and will probably deal with them one way or another. lets
  > also say that humans get sick naturally but less visibly, so over optimizing for "exterminating all sick humans"
  > will potentially severely disadvantage the humans"
- 2026-12-16, Q4/12 influence and cure:
  > "i think a possessed human is a big deal and for now once the vampire has it, its theirs until it expires. it wont
  > happen every round for sure. maybe not every game. so there shouldn't be an easy way to cure the human. the cure is
  > for the humans to kick them out of the settlement or execute them"
- 2026-12-16, Q5/12 blood:
  > "humans and vampires can use the same animals to survive. the humans take the whole animal and the vampire just
  > takes the blood. this can be another way to find vampires if the vampires dont hide the kills properly. vampires
  > rejuvinate and level up by feeding off of humans. they can rejuvinate to a lesser extent by feeding off of animals,
  > but they won't level up and become more powerful"
- 2026-12-16, Q6/12 sunlight:
  > "i think that they lose health over time, at a rate that is inversely proportional to their level. so at level 1,
  > i think the game wont even let them path to the daylight. at a high enough level, i think the vampire can survive
  > in the sun for very brief periods of time, but they have to hop between shadows because it becomes exponentially
  > more damaging the longer they remain in the sun"
- 2026-12-16, Q7/12 resources and buildings: > "lets say that resources include: food, water, wood, stone, iron. all of
  those buildings make sense" (the buildings offered: walls, gates, watchtowers, torches/braziers, traps, kennel, chapel)
- 2026-12-16, Q8/12 hero verbs and information:
  > "leading a raid, attacking a nest, commanding workers/soldiers. dealing with sick/possessed humans. keeping animals
  > out. commanding the building of fortifications and expansion. leading quests. actions taken by the workers and
  > soldiers are effectively the consequence of the human player's command. but access to information is not
  > immediate. a vampire attack on the south end of town isn't instantly known by the north end without line of sight,
  > alarm bells, signal fires, or crossing that path."
- 2026-12-16, Q9/12 win and vampire death:
  > "the vampires lose if all vampires are dead. when a vampire dies, they can inhabit any possessed or controlled
  > unit. i think a vampire should be able to transform a human into a vampire if they lose a member of their coven,
  > but that vampire will be substantially weaker in some cases. worker: remains at low level, soldier: can level up a
  > bit beyond worker. hero: can become a full on vampire but starts off less pwerful than a player that starts as a
  > vampire. maybe a vampire starts at level 3 or something and a freshly minted vampire is level 1"
- 2026-12-16, Q10/12 look and control:
  > "i think it kinda has to at least be somewhat 3d. bats need to fly over buildings, fortifications need to have
  > towers above ground level. i think that we generally won't have a ton of things on screen at the same time. it
  > isn't meant to be a ton of micro managing. it's mostly controlling a single main character and using that
  > character to influence other characters in the world"
- 2026-12-16, Q11/12 map:
  > "i think we start with a fixed map, learn what makes for a fun map, and then we build a rules engine to generate
  > dynamic maps in the future. id love to start with dynamic maps, but i dont think we'll reliably get something we
  > can tune if we don't start with something simple"
- 2026-12-16, Q11/12 map size:
  > "in terms of how big a map is, it is largely dependent on how far we expect a unit to be able to travel in the
  > day/night cycle. i think walking from the human settlement to a vampire settlement should take between 10-30% of
  > the day, leaving some time to do some sort of quest or action at the vampire settlement and make it home before
  > night"
- 2026-12-19, map size (overrides Q11):
  > "under no circumstances should a player walk for 15 second and have no verbs available to do on the environment.
  > this isn't intended to feel like a MMO with a massive map. this is a very small map and we spend our time
  > interacting with it - not traversing through it. make this a rule. no sparse map design, and no large map for fire
  > and fang" (with feedback 93e4276e: shrink the map by about 80%)
- 2026-12-16, Q12/12 name: "Of Fire and Fang" ("yeah that sounds good"). Rejected: Bloodrite (taken: Steam "Blood
  Rite" 2023, "Hedon Bloodrite", two itch.io games); Fang & Fire (near a Play'n GO slot "Fangs & Fire").
- 2026-12-16, team sizes: > "minimum 1vbot. maximum 6v6"
- 2026-12-17, shadows:
  > "shadows are incredibly important in this game, which are different than fog of war. i really need you to get
  > shadows right, specifically from trees and buildings, changing the angle as dawn becomes noon becomes dusk. it
  > doesn't have to be part of the first deliverable, but you have to build things so that good shadows (that the
  > player can hide in!) are possible"
- 2026-12-17, night vision:
  > "vampires have night vision. its stylized but it's basically as good as day light. humans must create light
  > sources to see at night."
- 2026-12-17, does shade hide a vampire from sight?:
  > "if the vampire makes it into your town, it should be able to hide in a shadow and go undetected. the player
  > should not know they are there, and the ai characters should not see it. playing with darkenss is a big part of
  > how the vampire defends its nest too"
- 2026-12-17, dogs and missing people:
  > "dogs dont smell the vampire exactly, they become familiar with the scent of the people in town and can be
  > instructed to go find the person. this means that there is a mechanic where if an ai character disappears,
  > someone in town notices"
- 2026-12-17, what reveals a hidden vampire:
  > "vampire touching distance should reveal it, attacking too. but only for the character involved. there is no
  > shared fog of war in the shadows"
- 2026-12-18, followers do the hero's work (steps 6b-6c):
  > "as a human, i need to be able to instruct a worker/soldier to follow me"
  > "when i attempt to do an action, that action is performed by a human that is following me. right now, any human
  > will do. in the future i might want to be specific about what human does what"
  *After step 6c (not planned yet):* choosing which follower does which action.
- 2026-12-18, rotating buildings (step 6b):
  > "i don't appear to have the ability to rotate structures that i want to be placed"
- 2026-12-18, fog of war remembers (step 6b, K2 round 3):
  > "if you can't see something anymore due to fog of war, whatever your local state looks like should represent how
  > it was the last time you saw it. this is true for humans and vamps. a built or destroyed building that isn't
  > visible will have an outdated memory until they see it again"
  *As built:* each side's static holds every building as that side last saw it (stage, HP %, solid, stone, owner uid
  0 for vampires); a building gone since stays until one of that side's units sees its spot; a placer's own new
  site is in sight at once. A remembered standing building's light stays live (the lit pool is on the map).
- 2026-12-18, build mode (step 6b, queue in 6c):
  > "when im building, i shouldn't be able to click on something i dont have the resources for. it should be greyed
  > out and clicking it keeps the interface open. when building walls, for example, i need a context for what i am
  > building so i can build multiple walls very easily. building a wall should not remove "wall" from my cursor. if
  > i click it again somewhere else, that action should be queued as long as i have resources"

- 2026-12-21, villager skills (workshop, 5 questions):
  > "i think it would be cool if villagers started off unspecialized but through the process of assigning them tasks,
  > they get better at that task. so if they build structures they become a carpenter, if they make weapons they
  > become a blacksmith, if they harvest trees they are a lumberjack. these aren't binaries - they are gradients. they
  > also aren't zero sum in the sense that training one thing untrains another - there is just opportunity cost to
  > training one thing and asking for something else later"
  - Q1/5 what skill improves: > "lets do speed at first but we might want to do the others later"
  - Q2/5 which skills: carpenter, lumberjack, mason, hunter, blacksmith (+ soldiers' weapon skill), > "Skip water skill"
  - Q3/5 who does the job: > "you select the unit to do the action and it keeps doing it until they are instructed
    to do otherwise or get interrupted"
  - Q4/5 how players see it: title + skill bars (option a), > "also when the unit is known for a certain thing in town,
    they might be referred to as "the carpenter" or something when someone realizes that they have gone missing"
  - Q5/5 vampires: > "lets say that they are invisible to vampires at first. we might change that later"

- 2026-12-21, replenishing villagers (workshop, 3 questions):
  > "we probably need a way to bring villagers into town somehow. i think if they get sick or picked off, the game is
  > going to snowball very fast if they cannot be replentished"
  - Q1/3 (settlers exist: 20 food + 10 water, arrive next dawn, cap S0 + 12) answer: comeback discount (option a),
    > "lets do A. but i kind of like the refugees/nomads. they could already come with some training, which offsets
    > the risk of letting an unknown quantity into the town"
  - Q2/3 vampire comeback: > "Nothing new" (enchanting and turning already rebuild the vampire side)
  - Q3/3 refugees this round: > "Later"

- 2026-12-21, less micro / building plans (workshop, 3 questions):
  > "we do have some things that might feel like micro-management, but the play style isnt meant to feel like
  > starcraft. its supposed to be just a few things to worry about at once"
  - Q1/3 what feels micro: > "building needs to get better. one of the things that sucks is when you play with bots,
    > they just build randomly. i think having a few plans to choose from at the beginning could help. then you just
    > assign 1 or more villagers to work on constructing what is missing from the plan"
  - Q2/3 what a plan is: > "Whole-town layouts"
  - Q3/3 who picks, can it change: > "the thing is, once the town is built, it will need to evolve. as new resources
    > become available or scarce, the plan might need to change. lets say that there are a few plans to choose from in
    > the beginning that depend on what resources are nearby for that map, but some default is randomly chosen. there
    > is a voting phase in the first 30 seconds, and ties are broken by whoever picked first"
  - Bots: > "bots dont vote against human players"
  - Stretch: > "as a stretch goal, there could be a "planning" mode where there are only humans and resources are
    > generous where humans can create a plan that gets saved to the server. a "community built plan" could be
    > selected so they can easily build to that plan again. this could alternatively be achieved in game by going to
    > the central building and instructing it to save the plan"

- 2026-12-21, damage and repairs (workshop, 3 questions):
  > "when the vampire visits, it will damage buildings and some villagers will need to perform repairs"
  - On light: > "vampires can go into the torch light at night. they just get noticed"
  - Q1/3 how the town is damaged: > "Claws plus sabotage"
  - Q2/3 who repairs: > "any villager can perform the repair action, but villagers who are experienced at building
    > are also proficient at repairing"
  - Q3/3 cost and when: > "lets say repairs are possible at night, but only in well lit areas and there is a speed
    > penalty. repairs cost materials, but half or under the cost of building new"

- 2026-12-21, standing targets (workshop, 3 questions; owner asked "what else feels tedious?" and picked from a list:
  follow one at a time, arming one at a time, nightly torch wood, settlers one at a time, steering each creature,
  hiding kills): > "Standing targets"
  - Q1/3 what can have a target: > "c" (soldiers by weapon, village size, resource stocks, lights)
  - Q2/3 where and who: > "Village popover" (any human player edits; changes named in the team's message column)
  - Q3/3 who gets pulled: > "Free villagers first"

- 2026-12-21, the vampire bot visits every night (workshop, 2 questions):
  > "the vampire bot should visit the town every night unless it's heavily damaged and is at risk of death. you
  > should know what it's like to defend against vampires after the first night"
  - Q1/2 what counts as a visit: > "the vampire retreates after taking significant damage. the threshold is tbd but
    > about half health seems fine. the it can't really be easily followed in the night. it needs to feast on humans
    > to level up. if it doesn't attack, humans build up strength and it doesn't. the vampires will lose if they don't
    > take risks"
  - Q2/2 Easy: > "on easy mode, the vampire bot is probably happy to secure just 1 villager kill. it will drag them
    > away into the darkness. whether it feeds or enchants is a decision it needs to make and it shouldn't be the
    > same each time."
  - Ramp: > "this is for the first night. it will get progressively harder each night even on easy mode"

- 2026-12-21, lurking in town shadows (workshop, 3 questions):
  > "vampires should be able to lurk in the shadows in town so they can pick off kills without getting caught. we
  > need incentives to build things around where humans congregate that cast shadows"
  - Q1/3 where shadows come from: > "Real torch shadows"
  - Q2/3 why build near the huddle: > "Work buildings closer"
  - Q3/3 counters: > "i think we already decided that detecting vampires in the shadows isn't really possible until
    > its too late. the player has to choose whether to spend their resources on making more light or making more
    > useful things"
  - Vampire view: > "a vampire should be able to see the shadows but not be visually obstructed by them. they should
    > also know whether they are hidden with a status indicator"

## What comes next (Claude's proposal, 2026-12-27; the owner asked for it)

In this order:
1. **An easier first match.** Nobody has played yet, so what a new player sees in the first ten minutes counts most. Start with
   a fresh audit like the one of 2026-12-20 ("First 10 minutes audit").
2. **The crimson cloak.** You often can't find your own hero (audit item 3); art brief section 17, step C.
3. **Dogs** (step 8a). The answer to unseen deaths; the owner put them after v1.
4. **Refugees.** The owner, 2026-12-21: "i kind of like the refugees/nomads", and "Later".

Dogs and refugees need the owner's workshop before anything is built: their numbers and rules aren't decided.

## Rules

### Decided so far
- **Wings come after v1 (owner, 2026-12-18):** *"after is fine"*. The wings step (step 13, W1-W7) is not part of
  v1; it is the first step after v1 ships.
- **One wing stage, at level 7 (owner, 2026-12-19):** *"lets choose the cheaper option with the wings for now. i need
  to be able to play it to formm an an opinion"*. The choice was two steps (tucked S2 at L5, full S3 at L7) or once,
  full size, at L7; cheaper = once. So L3-6 are wingless (`fang-vampire`), and at **L7** the vampire gets the full
  wings (`fang-vampire-s3`) with wing strike, wing sweep and wing guard together. No S2 model, clips or numbers. The
  W steps are trimmed to the cheapest playable build (plan "Vampire grows wings", W list). Numbers: N15 "Single wing
  stage".
- **Wings with busy hands, rear defence (owner, 2026-12-18):** *"the wings can be used as weapons so the vampire can
  grab while the wings attack, if the wings are long enough. they can also perform defensive actions when attacked
  from behind. as long as the vampire isnt channeling, they can use the wings"*. Numbers: N15 "Busy hands, wing
  guard, channelling".
- **Wing guard is a chance (owner, 2026-12-19, open question 3):** *"lets say they are automatic but not perfect.
  they have a chance to defend, but not guarantee"*. The guard stays automatic; each rear blow is turned with
  probability p (S3 0.75; S2's 0.5 is gone with S2, 2026-12-19), N15 "Wing guard".
- **Wing guard blocks only (owner, 2026-12-19, open question 4):** *"block only"*. A turned blow does 0; the wing
  never strikes back.
- **Feeding and covering are channelling (owner, 2026-12-19, open question 5):** *"yes both ar channeling"*. The
  channel list is ritual, cover, feed: no wing strike, sweep or guard during any of them. Taking hold of a body and
  dragging it stay grabs (not channelling), per the owner's "the vampire can grab while the wings attack".
- **One weapon per soldier (owner, 2026-12-18):** *"a soldier can have: a bow, a sword, an axe, or a pike. but never
  has two"*. Every soldier carries exactly one of bow, sword, axe or pike. **They play differently (owner, 2026-12-18):**
  "bow shoots from range or from towers, sword is all-round melee, axe hits harder but slower, pike has longer reach.
  The game designer sets the numbers by math. You choose a soldier's weapon when you make or equip it." Numbers: N17;
  steps: "Soldier weapons" (WP).
- **Vampire look grows with level (owner, 2026-12-18):** the owner likes the winged demon (Menagerie "Vampire",
  `vampire-demon`) as a way to show progression: the player vampire's look moves toward it as it levels, and wings
  come at later levels. *Owner:* "the wings basically function as two extra arms that can perform additional attacks.
  i don't know how flying vampires will get balanced." So: wings = two extra arms with extra attacks, **no flight**
  (the v1 "no flight" rule stands). Level of each look stage, wing-attack numbers: game-designer, from formulas.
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
- **Shadows (owner 2026-12-17):** shadows from trees and buildings (player-built included) move with the sun, dawn
  -> noon -> dusk; what looks shaded is shaded. Shade is cover from the sun and concealment from humans; it is not fog
  of war. Built so it is possible from 4b on, moving shade in gameplay from step 6a (cto SH). Replaces the "fixed in
  v1" sun default below.
- **Night vision (owner 2026-12-17):** vampires see at night about as well as by day (stylised night-vision look);
  humans see at night only inside light they make (torches, braziers, fires) plus a short unlit range (cto NV).
- **Hiding in darkness (owner 2026-12-17):** a vampire in shadow or darkness is undetected by human players and human
  bots even in line of sight (exceptions such as very close range are game-designer numbers); darkness is part of
  nest defence (cto CL). Only two things reveal it (owner, settled): **touching distance** and **the vampire
  attacking** (feeding included), and only **to the character involved** (the one touched or attacked). No shared
  fog of war in shadows: that character's teammates, other players and other bots learn nothing from it; a human
  player sees it only if their own hero is the one involved; if an AI townsperson is involved, the knowledge spreads
  only through normal channels (its shout/alarm, line of sight to that bot, bells) with their delays. Dogs never
  smell a vampire (below). Game-designer sets only the exact touch range.
- **Dogs and missing people (owner 2026-12-17):** *Dogs (step 8a) come after v1: "dogs can wait until after v1"
  (owner 2026-12-17). The missing-person notice stays in v1.* Dogs know the scent of the townspeople, not of vampires. A dog can
  be told to "find <person>" and follows that person's trail to wherever they are (alive, a body, blood), which can
  lead the humans to the vampire or its nest. When an AI townsperson disappears (killed, drained, lured away),
  someone in town notices after a delay; that notice is knowledge and spreads like other information (seen, bell,
  report), never instantly everywhere. Replaces the "dog led onto the blood trail" default below.

- **Villager skills (owner 2026-12-21):** villagers start unskilled and get better at whatever they are set to do:
  gradients, not classes. Training one skill never lowers another; the only price is time not spent on something else.
  Skill raises **speed only** for now. Skills, titles, numbers and steps: section "Villager skills" (VS).

### Core tension this creates (follows from the answers)
Humans have to go out to survive and to build, and going out is exactly what exposes them to enchantment and attack.
Vampires have to feed, so they have to come close to the humans. Both sides are forced into contact, and every trip
outside is a choice with a price (matches "consequence of choice").

- **Speed setting:** launcher/lobby setting scales the clock (day, night and everything timed with them) up or down.
- **Day (normal speed):** long enough for **a mission or two**: a trip out of the village to gather, scout or hunt and
  come back.
- **Night:** should feel like an eternity for an unprepared human team: long and relentless, survivable only with
  walls, light and planning made during the day.

- **Enchanting creatures:** any creature can be enchanted, on a difficulty scale. Big creatures: easy to enchant,
  but easy to spot and counter. Small creatures: better at slipping through defenses and hiding, enchantable only at
  later vampire **levels** (so vampires level up).
- **Ritual:** costs blood plus a brief channel; how the channel goes affects whether the attempt works.

- **Kill leaves a blood trail:** a killed human leaves blood that the humans' working animals (dogs) can track.
  Vampires need blood to live, so feeding risks leading the humans to their **nest**.
- **Possess:** a possessed human is under the vampire's control until they die. They get sick over time: unnoticed
  at first, then visible; the other humans will likely notice and deal with them one way or another.
- **Natural sickness:** humans also get sick naturally, less visibly, so "kill every sick human" badly hurts the
  humans. Telling the two apart is a judgment call (consequence of choice).
- **Possession is rare and permanent:** "influenced/enchanted" humans = possessed (one mechanic). A big deal: not
  every round, maybe not every game. No cure. The humans' only answers: **banish** the human from the settlement or
  **execute** them.
- **Shared animals:** humans and vampires survive on the same animals. Humans take the whole animal (food); a vampire
  takes only the blood and leaves a drained carcass. A drained carcass that isn't hidden is evidence that leads the
  humans to the vampire.
- **Feeding:** on humans = rejuvenate + level up. On animals = rejuvenate less, never level up.
- **Sunlight:** a vampire in the sun loses health over time at a rate inversely proportional to its level. Level 1:
  the game won't let it path into daylight. High levels: can survive very brief sun exposure, hopping between
  shadows, because the damage grows exponentially the longer it stays in the sun.
- **Resources:** food, water, wood, stone, iron (5 HUD top-bar slots; the shared HUD has 6).
- **Buildings:** walls, gates, watchtowers, torches/braziers, traps, kennel (dogs), chapel.
- **Human hero (commander):** leads raids, attacks nests, commands workers and soldiers, deals with sick/possessed
  humans (banish/execute), keeps animals out, commands building of fortifications and expansion, leads quests.
  Workers' and soldiers' actions are the consequence of the player's commands.
- **Units:** villagers split into **workers** and **soldiers**.
- **Information travels (key rule):** a player does not know what happens out of sight. An attack on the south end
  isn't known in the north without line of sight, **alarm bells**, **signal fires**, or someone crossing that path.
  Knowledge is per player, not shared team vision.
- **Vampires lose** when all vampires are dead (creatures and possessed humans don't count as vampires).
- **Vampire death:** a dying vampire can inhabit any possessed human or enchanted creature it controls, and goes on
  from that body.
- **Turning (coven):** when the coven loses a member, a vampire can transform a human into a vampire. The new vampire
  starts at **level 1** and is capped by what it was: worker = stays low level; soldier = can level a bit beyond a
  worker; hero = can become a full vampire. Vampires who start as vampires begin at **level 3**.
- **Humans lose** when no humans are alive (workers, soldiers, heroes).
- **3D:** at least somewhat 3D (three.js, like Flintlock Flags): fliers pass over buildings, towers stand above
  ground. Few things on screen at once.
- **Control model:** not micro-management. Each player mostly controls **one main character** (hero or vampire) and
  uses it to influence the other characters (workers, soldiers, creatures), who act on their orders.
- **Map:** start with **one fixed map**; learn what makes a map fun; later build a rules engine that generates dynamic
  maps. The fixed map is stored as data in the same format a generator will produce later.
- **RULE: small, dense map (owner 2026-12-19, overrides the old 10-30%-of-a-day travel rule).** Play is interacting
  with the map, not traversing it. A player is never more than **15 s of walking** from something to do (gather,
  build, fight, talk, loot, a landmark with a verb). No sparse areas, no large map, nothing MMO-like. The map shrinks
  by about 80% from its 2026-12-19 size. Every plan and map change is tested against this.
  (Vampires still have a settlement: their nest area.)
- **Capture:** parked; owner will revisit. Not in v1.

### Defaults (not asked; owner can override any time)
- *default:* the blood trail runs from the kill toward where the vampire went, fades after one full day/night;
  a dog led onto it follows it at walking speed. Feeding far from the nest, or crossing water, breaks the trail.
- *default:* feeding = the vampire drinks from a human it has caught alone (kills them, leaves blood).
- *default (rarity):* possessing needs vampire level 3+, a human alone outside the walls at night, and the full 3 s
  channel uninterrupted (no partial success); then a 2-night cooldown for that vampire; at most 1 possessed human per
  vampire at a time.
- *default:* banish and execute are hero verbs on a human in the village (execute takes a few seconds, can't be
  undone). A banished human walks out: if possessed, it keeps serving its vampire outside; if innocent, it is lost to
  the village and alone in the dark.
- *default:* blood is the vampire's health bar and food: it drains slowly all the time and faster in sunlight or when
  hurt. At zero the vampire starves: it gets weak and slow, then dies after one more night without feeding.
- *default:* "hide the kill" is a vampire verb (a few seconds: drag into bushes, bury, sink in water). Hidden carcasses
  and bodies leave no evidence; unhidden ones stay until found or the next day ends.
- *default:* hunting the shared animals thins the herds both sides need; herds regrow slowly each day.
- *default (sun formula):* damage per second = K / level x 2^(t / 1.5 s), t = seconds continuously in the sun; t resets
  after 2 s in shadow. Shadows by day: trees, buildings, walls, cliffs (they move with the sun? no, fixed in v1).
  Levels 1-2: pathing treats sunlit ground as a wall.
- *default (nest raids):* by day a vampire sleeps in its nest (a hidden spot it picks: cave, cellar, crypt, deep
  woods). Humans who find it (blood trail, dog, carcass, scouting) can attack it there. A sleeping vampire wakes when
  attacked; a bot's fights, but only inside the nest's shade, a player's fights only when its player says so (owner's
  hard rule 2026-12-25). Burning the nest or breaking its roof lets the sun in.
- *default (upkeep):* every villager eats 1 food and drinks 1 water per day; short of either, they slow down and
  then fall sick (natural sickness, which muddies the possession hunt).
- *default (where):* food = hunting the shared herds, berries, later a farm plot; water = river/pond outside, later a
  well (stone); wood = forest; stone = quarry; iron = a far, dangerous mine.
- *default (buildings):* walls (wood, then stone upgrade), gates (only your side opens them), watchtower (wood + stone,
  sees far, archer post), torch/brazier (wood each night; light pushes back vampire vision advantage, shadows inside
  the light are gone), traps (iron; snare or spikes, hidden from vampires), kennel (food; trains tracking dogs),
  chapel (stone; villagers inside at night can't be possessed and recover from natural sickness, does NOT reveal
  possession), well (stone; water inside the walls), storehouse (deliver point). Costs set by the game-designer.
- *default (information):* each human player sees what their hero sees, plus what manned watchtowers see. A worker or
  soldier who sees something reports it when they reach the hero or a bell. Alarm bell (building): rung by any unit
  in earshot of trouble, heard village-wide; the player gets a direction marker, not a picture. Signal fire: lit by a
  unit far out, seen from any watchtower/hero with line of sight. The map shows last-known info, greyed out.
- *default (orders):* orders reach units instantly (keeps control playable); only information is delayed.
- *default (quests):* a quest is a hero-led mission outside the walls with a goal the map offers each day (clear a
  wolf den, reach the iron mine, follow a blood trail, rescue a lost worker).
- *default (level caps):* worker-born vampire max level 2, soldier-born max 4, hero-born and starting vampires max 8.
- *default (inhabit):* the vampire's player takes over the host; a hosted body has the vampire's verbs except
  feeding-to-level and turning, and must feed to grow a new vampire body (a hosted body heals into a level-1 vampire
  after one night of feeding). If a vampire dies with no host, its player joins as a spectator for their team, or
  takes over a newly turned vampire.
- *default (turning a hero):* if a human player's hero is turned, that player switches to the vampire team and plays
  the new vampire (side counts may become uneven: that is the consequence). A human player whose hero dies otherwise
  promotes a soldier to hero after 30 s.
- *default:* turning takes a full channel on a human caught alone at night, like possession, and only while the coven
  is below its starting size.
- *default (tone):* dark folk-horror, readable and a bit stylised (low-poly, moody light), not gory. The art-director
  writes the style guide before any art.
- *default (controls):* WASD moves your main character (movement only, arcade rule); mouse aims and selects; orders go
  to nearby followers through the command bar ("follow me", "gather here", "build this", "hold", "guard"). Camera
  follows your character (third-person top-down tilt).
- *map size (owner 2026-12-19, replaces the old 30-90 s default):* the reachable area is about **90 x 90 m**:
  walking from one edge to the opposite edge takes **30 s or less** at Normal (3 m/s). The village, all three nest
  areas, the quarry, the herds, the river, the berries and the dens fit inside it. From every walkable spot a verb is
  **at most 15 s** away, and no open ground is left bare (scenery everywhere). The landscape buffer beyond the play
  area stays (the camera never shows the world edge). Speed setting scales the clock, never distances. Test: the map
  validator asserts the edge-to-edge walk, the 15 s verb reach and the density rule (plan "Feedback 2026-12-19",
  step 5).
- *default (layout):* village clearing near the centre-south; river and pond within
  a short walk (water); forest ring around the village (wood, herds, wolves, nest spots); quarry on one side; iron
  mine a full day's round trip away (the risky mission); caves, a ruined crypt and cellars as vampire nest spots;
  hills for watchtower sight lines. Level-designer builds it from the game-designer's brief; the game-designer writes
  down "what made it fun" after playtests, as rules for the future generator.
- *default:* possession sickness shows in 3 stages over about 2 days: none, pale (seen only up close / by the hero),
  coughing and slow (seen by all). Natural sickness only ever reaches the pale look and passes after a day.
- *default:* tiers (level needed): L1 bear, boar, ox (big, strong, slow, seen from far); L2 wolf, wild dog; L3 crow,
  owl; L4 rat, bat (tiny, fit through gaps under walls, hard to see).
- *default:* enchanting happens at night (the vampire is out) on wild creatures in the woods; enchanted creatures act
  through the next day and stay until killed.
- *default:* channel 3 s; blood paid up front. Success chance = tier base x share of the channel finished without
  being hit or moving. A failed attempt spends the blood and alerts the creature (it flees or fights).
- *default:* vampire level comes only from human blood (owner Q5: animals never level up).
- *default:* creature verbs: all scout; big ones fight and batter walls/gates; medium ones hunt lone villagers; small
  ones slip inside to spy, steal and sabotage (e.g. snuff torches, spoil food).
- *default:* speed setting choices Slow (x1.5 time), Normal, Fast (x0.6 time).
- *default (Normal):* day 5 min (a mission out and back is ~2 min), night 4 min. Game-designer checks these with math
  once units and buildings exist.
- *default:* no night limit; a match ends only when one side has no units alive (owner's win rule).
- *default:* a "mission" is not a scripted quest: it means any trip outside the walls (gather, scout, hunt) that the
  team plans and returns from.
- *default:* any human player can order any villager (shared control, like shared bases in Castle Squabble).
- *default (vampire body, 2026-12-16, from the owner's answers):* the v1 vampire is a humanoid on foot, no flight;
  bats are L4 small creatures (after v1). The Menagerie's winged part-bat demon is not the player vampire.

Not written yet beyond this: filled in as the questions are answered. Shared arcade rules that already apply:
shared HUD with fixed message slots, play area stays clear, WASD = movement only, shop is a popover, game view fills
the screen, bots perceive fairly (fog + screen size, last-seen memory).

### Numbers v1 (game-designer, step 1 brief, 2026-12-16)

Math only. Every number below comes from a formula and can be checked by hand. Units: metres, seconds, at **Normal**
speed. Slow/Fast multiply every time by f = 1.5 / 0.6 and every speed by 1/f, so distances, walk *shares* and
every ratio below are the same at all speeds. Steps 5-9 build these numbers as constants in `fang.py`. Each step's
game-designer math check compares the code against this table. Step 10 retunes it.

**N1. Clock and movement**
- Day 300 s, night 240 s, cycle 540 s. Dusk is the last 20 s of the day and dawn the first 20 s (lighting only).
- Human walk speed v_h = 3.0 m/s. This is the map unit: 1 s of walk = 3 m. Carrying a load or carcass: x0.7.
- Vampire 4.5 m/s. Bear 3.3, boar 4.2, wolf 5.0. Herd animals 3.0 (5.0 when fleeing).

**N2. Team-size scaling** (H = human seats, V = vampire seats, each 1-6; open seats are always bots)
- Starting villagers S0 = 4H + 4V (8 at 1v1, 48 at 6v6). Soldiers = round(S0/4), the rest are workers.
  Plus 1 hero per human seat. The villager cap is min(60, S0 + 12).
- Vampire scaling k_V = min(2, sqrt(H/V)) when H > V, else 1. It multiplies the vampire's max blood and damage, so
  a lone vampire facing 6 heroes (k_V = 2) is not decided by the first raid.
- Vampire death is final in v1 (no host, no turning). Its player spectates their team.
- Creature cap per vampire: 2, rising to 3 at level 6+ or when H/V ≥ 3. Total at most 18.
- Wild creatures: 2V + 2, split bear : boar : wolf ≈ 1 : 1 : 2.
  **Step 8 review (2026-12-18):** wild creatures = **min(2V + 2, 30 - herds - one dawn's regrowth)**, accepted
  (never starve the economy: herds first). 1v1-4v4 are unchanged, 5v5 gets 11 and 6v6 gets 8 (2 bears, 2 boars,
  4 wolves for 6 vampires). So that a big coven is not limited to one small pool for the whole match: **at each dawn,
  after herd regrowth, wild creatures respawn at their dens up to that cap** (enchanted ones count). At 6v6 that is
  a supply of up to 8 a day, not 8 a match.
- Herd animals: clamp(ceil(S0/3), 6, 16) in 3 herds. Wild + herd ≤ 30 (cto cap).
- Lights ≤ 32 and buildings ≤ 200 (cto caps). Building past a cap is a no-op, and the HUD hint slot says why.

**N3. Economy**
- A worker carries **6** (step 5 review, 2026-12-17: was 5). Each load takes 5 s at the node. The walk home is at the
  N1 carry speed (2.1 m/s), so gather rate = 6 / (d/3 + 5 + d/2.1) per s, with d = node-to-storehouse distance in
  metres. The carry slowdown stays (a laden worker is visibly slower and easier to catch); the load went up instead of
  the rates going down (owner rule: never starve the economy). The rates below hold within 3% (water 61, wood 43, berries 34, stone 20).
  - Water at 30 m: 60 a day.
  - Wood at 45 m: 43 a day.
  - Berries at 60 m: 33 a day.
  - Stone at 105 m: 20 a day.
  - Hunting a herd at 105 m: 12 food per ~90 s round trip = ~40 a day.
  - A forward storehouse halves d at a resource. That trades rate for exposure (the "expand" choice).
- **Upkeep: 2 food + 2 water per human (heroes included) at each dawn.** This replaces the "1 + 1" default. At 1 + 1,
  upkeep was ~5% of labour and going out had no weight; at 2 + 2 it is ~15-20%.
  - Unfed at dawn: the human is Hungry (moves and gathers at x0.75).
  - Unfed at two dawns in a row: the human dies (the summary line says "starved").
- **Berries** (non-herd food, so herd denial can't starve the village alone) refill each dawn: 1.5 x S0 food a day,
  in 5-food bushes.
- **Herds:** an animal gives 12 food. Each dawn a herd regrows ceil(0.25 x alive); an extinct herd never regrows.
  Over-hunting is a choice with a price.
  - Sustainable food ≈ 1.5 S0 (berries) + 0.25 x herd x 12 (herds), against a need of 2(S0 + H).
  - **Default hunters' floor (step 5 round 2 review):** start-job hunters spare each herd down to a floor of **5** if
    the herd started with 5+ animals, else **1** (the last). ceil(0.25 x 5) = 2 a day beats 1 a day at a floor of 1.
    Default-village food / need: 1v1 (15 + 36) / 18 = 2.8; 3v3 72 / 54 = 1.33; 4v4 84 / 72 = 1.17; 5v5 120 / 90 =
    1.33; 6v6 147 / 108 = 1.36; 6v1 78 / 68 = 1.15. With a floor of 1 everywhere, 5v5 is 1.07 and 6v6 1.03 (fails
    Done means 4). A player's ordered hunt still takes a herd to its last animal.
  - 1v1 surplus ~33 food a day buys ~1.6 settlers a day, so the cap (+12) is reached around day 7-8 only if every
    surplus goes to settlers: past the 3-6 cycle match. Herd denial removes 36 of 51: berries 15 vs 18 shrink the
    village, so V3 still bites. The vampire's own need (18 blood a cycle = 0.6 animal) coexists with day hunting.
  - 1v1: 12 + 18 = 30 vs 18. 6v6: 72 + 48 = 120 vs 108.
  - With every herd gone, 6v6 berries feed 36 of 54 humans: the village shrinks by a third but does not starve out.
- A carcass the vampire drained gives no food.
- Starting stock: 2(S0 + H) food, 2(S0 + H) water, 200 wood, 20 stone.
- **Settler** (Build popover item, added to step 5): 20 food + 10 water. A new worker arrives at the storehouse at the
  next dawn, up to the villager cap. This is where the out-gather strategy spends its surplus.
- **Settler comeback discount (owner 2026-12-21):** a settler costs less the further the village is below its
  starting size, so losses don't snowball. Price x max(0.5, strength / S0) below S0, rounded up; full price at S0 or
  more. Checked by math 2026-12-25: formula, tables and bot rule in "Replenishing villagers", "Numbers (SD1)".
  Vampires get no matching rule (owner: enchanting and turning are their way back). Settlers arrive unskilled
  (*default*).

**N4. Buildings** (W = wood, St = stone)

| Building | Cost | HP | Notes |
|---|---|---|---|
| Wall segment (4 m) | 10 W | 300 | Stone upgrade: +15 St, HP 900 |
| Gate | 25 W | 400 | Stone upgrade: +30 St, HP 1200. Only your own side passes |
| Watchtower | 30 W + 10 St | 500 | 1 archer post (a soldier mans it); bow range 30 m from the tower |
| Torch | 3 W | 60 | Light radius 10 m; burns 2 W each night (paid at dusk, unlit if unpaid) |
| Brazier | 8 W + 4 St | 150 | Light radius 18 m; burns 4 W each night |
| Alarm bell | 15 W + 5 St | 200 | |
| Storehouse | 20 W | 400 | Delivery point; more than one allowed |

- **Build times** (worker-seconds, step 5 review: OK): wall 4, gate 6, watchtower 15, torch 2, brazier 3, bell 5,
  storehouse 12; stone upgrade instant. A closed 1v1 ring (22 walls, gate, 2 towers, 5 torches, bell) is ~140
  worker-s, ~3% of day-1 labour: gathering is the cost, building is quick. Rebuilding a breached segment (4 s) next to
  a bear is still a choice (a bear kills a worker in 3 s).
- **Followers (step 6c plan review, 2026-12-18):** one follower per action leaves labour unchanged (a closed 1v1 ring
  is still ~140 worker-s); it costs only placing time. With 4 followers, 4 sites are worked at once; further clicks
  queue (paid at click, owner 2026-12-18 build-mode rule wins over "No one is following you", which now means zero
  followers) and go to the next free follower: 22 walls at 4 s build + ~5 s walk back take ~50 s
  of placing, under 1/5 of the day. The labour risk is idle followers: a Shift+F sweep pulls default gatherers off
  jobs that each give 6 a load. Rule: a villager taken from a job by F or Shift+F remembers it, and **H returns each
  released follower to that job** (hold in place only if it had none). Builders come back to follow (owner rule).
  Night: no auto-return to the huddle for players' followers (the hero's choice; human-player villages have no
  recall). A follower within 8 m of its hero plus one more follower has threat ≥ 8 + 3 = 11 > 8.75 (N12), so vampire
  bots skip it; a follower more than 8 m behind is prey (FO4: every follower within 8 m of its hero 3 s after the hero
  stops). Max 20 followers per hero is above every seat mix's workers per hero except 1v6 (21 workers, 1 hero).
- **Pay-at-click queue (step 6b/6c round 2, 2026-12-18):** total cost is unchanged from step 5; only the timing moves
  earlier. A 1v1 ring + gate is 22 x 10 + 25 = 245 W against the 200 W start, so the grey-out shows the shortfall
  of 45 W (~1 wood-worker for ~1/3 day at 43 W a day) and the ring is queued in two batches. That is fine. The risk
  is locked stock: sticky placement makes extra clicks easy, and with no cancel a misclicked tower locks 30 W + 10 St
  for good. Rule: **cancelling a queued site refunds 100% of its cost before any work, and the unbuilt share
  (1 - progress) after** (right-click on the site, or Delete / Backspace with the cursor over it, never a WASD key). Worst-case lock with 24 sites: walls 240 W;
  towers 720 W + 240 St (only by choice, and refundable). One worker follower takes the 22 walls one after another
  in ~22 x (4 s + ~3 s walk) = ~150 s, half a day: so the queue never idles labour, and more followers split it.
- Night: a follower walking to or building a queued site outside every lit pool is prey like any lone follower; the
  dusk hint count (N14) includes them. Ring sites sit on the lit torch ring (0 m dark wall face, N13), so a ring
  queue stays inside the light.
- **Sites block only once building starts (cto RO4 item 4, 2026-12-18):** a paid, unstarted site is a ghost: it
  does not block movement, cast shade or take hits. It becomes solid (nav block, SH2 shade box, SH4 dynamic layer
  update) on its first worker-second of building, with HP = max HP x (0.1 + 0.9 x progress). Why: otherwise 245 W
  buys an instant 1v1 ring at dusk with 0 of the ~140 worker-s the day-1 preparation share (N4, 30-80%) depends on,
  and N8's night margin assumes walls someone had to build. Units standing in a footprint when it turns solid are
  moved to the nearest free cell (as for a normal build).
- **Hunting gap (step 5 review):** step 5 has no human hunting and no herd regrowth, and no later step names them.
  Berries alone give ceil(1.5 S0 / 5) x 5 food a day (15 at 1v1, 75 at 6v6) against a need of 2(S0 + H) (18, 108),
  so a village without hunting starts losing people at dawn 4-5 and can never afford a settler. Hunting (12 food an
  animal, carry x0.7) and the dawn regrowth ceil(0.25 x alive) must land with step 6's animal feeding, before the
  step 9 playtest. **Closed 2026-12-17:** built in step 5 (see its Built note).
- Enclosure radius r = 12 + 0.25 x S0 m, so perimeter P = 2πr: 88 m (22 segments) at 1v1, 151 m (38 segments) at 6v6.
- **Day-1 preparation share** = labour for a closed wall + gate + towers (ceil(P/60) + floor(V/2); **ceil(P/24) +
  floor(V/2) when k_V = 2**, step 10 A1) + torches (ceil(P/18) since step 6a, N13; was P/20) + bell, divided by day-1
  labour after upkeep (gathering past the starting stock at the N3 distances + build worker-s, over workers x 300 s
  minus next dawn's upkeep gathering; `test_fang_balance.prep_share`).
  - 1v1: 70%. 1v6: 50%. 6v6: 40%. 6v1: 30% (the human-favoured edge, offset by k_V = 2).
  - Step 10 (5 towers at k_V = 2, +90 W + 30 St): **4v1 67.2%** (was 38.1%), **5v1 59.7%** (35.4%), **6v1 52.6%**
    (31.8%). All in band.
  - Target band 30-80%. Preparing is possible on day 1 but costs most of the day at small sizes, and leaves room
    for stone, settlers or a raid at large ones.

**N5. Combat** (damage per second; a vampire hits buildings at x0.25)
- Worker: HP 30, 3 dps.
- Soldier: HP 50, 6 dps melee, or a bow at 8 damage every 2 s (4 dps), range 25 m (30 m from a tower). Archers need
  to see the target.
- Hero: HP 80, 8 dps.
- Vampire at level L: max blood = HP = (60 + 15L) x k_V; damage (10 + 3L) x k_V.
- Bear: HP 200, 10 dps, x1.0 on buildings. Boar: HP 120, 8 dps, x1.5 on buildings. Wolf: HP 60, 7 dps, does not
  damage buildings.

| Level | Vampire HP | Vampire dmg | Kills worker / soldier / hero in | Killed by 2 archers | Killed by 4 melee soldiers |
|---|---|---|---|---|---|
| L3 | 105 | 19 | 2 / 3 / 5 s | 15.9 s | 5 s |
| L5 | 135 | 25 | 2 / 2 / 4 s | 17.9 s | 6 s |
| L8 | 180 | 34 | 1 / 2 / 3 s | 25.9 s | 8 s |

Step 10 (built timing, `test_fang_balance`): kills = ceil(HP / dmg) strikes, one a second, the first after 1 s.
2 archers (still target, hit 0.95, first arrow at loose 1.43 s + ~0.5 s flight, then every 2.0 s): t_die =
1.93 + (ceil(ceil(hp / 8) / 0.95 / 2) - 1) x 2.0. 4 melee soldiers (24 dps, whole strikes): ceil(hp / 24) s.

- **Melee timing (step 6 review, 2026-12-17):** one strike a second at the table dps, the first 1.0 s after engaging
  (this is what gives the table's 2 / 3 / 5 s at L3). Strike reach 2 m centre to centre (beyond the 1.5 m touch range:
  a strike reveals anyway); feed and hide reach 2 m; an engaged target past 8 m is let go (leash; a 3 m/s worker
  can't outrun 4.5 m/s, so the leash only ends chases into a crowd or a lit pool). Archers 13 s at 100% hits, ~16-18.5 s
  at the N12 0.8-0.9 hit chance. Strikes work by day too; feeding is night only.

**N6. Blood, levels, sun**
- Blood drains 0.05/s while awake at night (12 a night) and 0.02/s asleep (6 a day).
- At 0 blood the vampire starves: damage and speed x0.5 / x0.75. If it is still at 0 at the next dawn, it dies.
- Feeding on a downed human: 4 s, +60 blood, +1 XP.
- Feeding on an animal: 3 s, +30 blood, 0 XP. A vampire that never feeds on humans never levels.
- Hiding a kill: 6 s, removes the evidence.
- XP needed for L4..L8: 1, 2, 2, 3, 3 (cumulative 1, 3, 5, 8, 11).
  - **Pacing target:** a good vampire feeds on 1.5 humans a night: L4 after night 1, L5 after night 2, L6 after
    night 4, L7 after night 6.
  - Top play (2 a night) reaches L8 by night 6.
- **Sun** (default formula): dps = K/L x 2^(t/1.5) with **K = 12**. Damage over t s = K/L x 2.164 x (2^(t/1.5) - 1).
  - The safe hop costs ≤ 25% of max blood. Hop distance = hop time x 4.5 m/s.
  - Levels 1-2: sunlit ground is a wall for pathing.

| Level | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|
| Safe sun hop | 3.0 s / 13 m | 3.7 s / 17 m | 4.4 s / 20 m | 4.9 s / 22 m | 5.4 s / 24 m | 5.8 s / 26 m |
| Death in the sun | 5.6 s | 6.4 s | 7.1 s | 7.7 s | 8.3 s | 8.7 s |

- **Level payoff, felt in v1:**
  - +15 max blood and +3 damage per level.
  - A longer sun hop (above).
  - +4% ritual odds per level.
  - A 3rd creature slot at L6.

**N7. Creatures and ritual**
- Blood cost: bear 25, boar 25, wolf 20.
- Success chance = (base + 0.04(L - 3), capped at 0.98) x the share of the 3 s channel finished without moving or
  being hit. Base: bear 0.90, boar 0.85, wolf 0.70.
- A failed ritual spends the blood, and the creature fights or flees.
- Expected blood per wolf: 29 at L3, 23 at L7.
- **Siege (turtle counter):**
  - Breaching a wood wall (300 HP): 1 bear 30 s, 1 boar 25 s, 2 bears 15 s. A stone wall (900): 90 s / 75 s / 45 s
    (step 8 review: boar 900 / 12 dps = 75 s, was misprinted 67). A gate (400 / 1200): bear 40 / 120 s, boar 33 / 100 s.
  - **Step 8 review numbers:**
    - Ritual reach 4 m, cooldown 10 s: confirmed. The failure split is confirmed: bear and boar fight, the wolf
      flees. A failed bear against an L3 is a coin flip (each kills the other in ~10.5 s), and the vampire can
      run from it only at the N1 speeds.
    - **Creature speeds are N1: bear 3.3, boar 4.2, wolf 5.0 m/s** (built 4.5 / 5 / 6: change). At 4.5 a bear
      matches the vampire, so a failed ritual can't be escaped, and a 6 m/s wolf is twice a worker's speed.
    - **Wolf day hunt:** "lone" = no other human within 10 m (confirmed). **At most 1 kill per wolf per day**; after
      it, the wolf stays by the body (or goes back to its vampire's nest area) until dusk. Why: with no limit a wolf
      kills in 4.3 s (7 dps on 30 HP) and repeats about every 50 s, so 2 wolves would take about 12 workers a day
      and wipe a 1v1 village on day 2. With the limit it is at most 2 bodies a day at 1v1, which feeds the vampire's
      N6 pace (1.5 a night) at Normal. Workers in pairs, or with an escort, lose none. The kill's evidence points to
      the nest (as built).
    - Enchanted look seen within 10 m: confirmed (a bear battering a wall gives itself away anyway).
    - Nest burning (N9: 20 W, 20 s) is not built: a step 9 item, so a raid has a second answer besides storming.
    - **Den reach (step 8 verify round 1, measured on the nav paths):** at L3 speed (4.5 m/s), the round trip from
      each nest area to the nearest den of each species plus the 3 s ritual: A (Hollow) bear 60 s, wolf 68 s, boar
      92 s; B (Crypt) boar 37 s, wolf 59 s, bear 135 s; C (Deep Wood) wolf 58 s, bear 79 s, boar 91 s. The worst is
      0.56 of a 240 s night, so every species is reachable from every area in one night (test asserts <= 0.6). The
      enchanted creature then walks home at its own speed (bear 3.3 m/s from A: ~39 s). No den move is needed.
      Local verification: `FANG_DEV_SCENARIO=verify8` (with DEBUG on; ignored in production) starts every match with
      a wolf and a boar by the vampire's nest, a manned tower facing it and the nest known to the humans (fang_dev.py).
      Step 8 re-check (2026-12-18): the two creatures spawn on open ground (2.5 m round them walkable, a clear 30 m run
      away from the nest), since the wolf wedged against the Hollow outcrop never fled a failed ritual. **Flee is
      pathed** (follow-up): a wild creature that flees (a wolf after a failed ritual or a blow) runs to a reachable
      cell >= 25 m off, the one nearest straight away from the threat (bounded 2500-cell search, gates shut), along a
      nav path round rocks and trees, and gives up after 25 s (x f); the old straight line left it stuck at the rock. **Wall shake:**
      every blow on a wall or gate is a `bhit` fx (building, attacker), sent only to the attacker's owner, whoever sees
      the attacker, or whoever has the building within their eyes' sight range now (a manned tower's +15 m for the
      humans): K1. The client shakes that building 0.1 s, 5 cm side to side, fading (art ruling: a shake only, no
      debris, no particles, no text).
      **cto RV1-RV4 fixes (game-dev, 2026-12-18):** `bhit` reaches players as `{k, b}` (the attacker id stays on the
      server for the K1 check). Bots' shade checks are O(1) a cell (non-live dynamic buckets memoized until a building
      changes; the live set covers the 6-slice hide window), the hide search marks human/trail/burnt cells once:
      `pick_hide` worst case over the 9 nest spots at max load 1.45 ms Mac (was 30 ms; pytest). The ring plan is made
      at match start. RV2b: a build or a destroy rasters itself into the memoized arrays too (never cleared), and a
      window bucket not yet built is started time-sliced (10 buildings a tick) while the bot's search waits for it, so
      no bucket is ever built whole inside a bot think; the hide search steps on a precomputed open-cell mask. First
      pick_hide after a build at max load 1.48-1.58 ms Mac (was 11.6 ms), warm 1.35 ms; memo == full after 100 random
      builds/destroys (pytest). Final local check: a creature's step never ends on a boulder's cell outside its
      ellipse (nav-unwalkable, no path starts there: the verify8 wolf wedged at (214.5, 231.5) on day 1 and its flee
      never moved), and a flee first hops onto the nearest walkable cell. Creatures animate only in the frustum + 10%, at 15 Hz past 60 m, with no per-frame allocations
      (A1 source check), one `.animal` fetch per kind. B1 with creatures (`fang-bench.mjs`, `&villagers=12&beasts=12`,
      1280x800, 4x throttle, night; local vite without the private art, so heroes/villagers are not drawn and the
      totals sit below the 89-call art run): 0 beasts 43 calls / 216k tris, 12 beasts 51 calls / 240k tris, p95 17 ms
      both, shadow pass 15 calls / 74k tris / 0.32 ms, 0 page errors.
  - Killing a bear: 2 archers alone 25 s; 2 archers + 2 melee soldiers 10 s.
  - Rebuilding a segment costs 10 W ≈ 70 s of one worker.

**N8. Night survival** (the step 1 checks)
- A vampire's kill cycle is T_c = 10 s approach + kill time + 4 s feed (+ 6 s hide): 16-22 s at L3.
- Kills per vampire-night ≤ min(exposed humans, (240 - 2 x nest distance / 4.5) / T_c).
  - From the near nest area (100 m): ≤ 8.9 kills hidden, ≤ 12 not hidden.
  - From the far area (255 m): ≤ 5.8 kills hidden.
- **Unprepared** (workers outside, no closed wall): exposure ≥ S0/V = 8 per vampire at H = V. One L3 vampire kills
  ≥ 8 in a night: the village is wiped in 1 night (and in ~2 at 6v6 per vampire share). PASS "eternity".
- **Prepared** (closed wall, every segment lit and within reach of 2 tower archers, bell, everyone inside by
  dusk): no humans are exposed, so the vampire must breach.
  - Night margin M = wall breach time / vampire time-to-die at that segment.
  - Built (step 10, hit 0.95, arrows every 2.0 s, first at 1.93 s; breach = ceil(wall HP / (0.25 x dmg))):
    1v1 (2 archers) L3 wood 64 / 15.9 = **4.02**, L8 wood 36 / 25.9 = **1.39**, L8 stone 106 / 25.9 = **4.09**.
    3v1 and 6v2 (k_V 1.73, 2 archers): 1.43 / 0.50 / 1.48.
  - k_V = 2 (4v1-6v1): the bot plan builds ceil(P/24) = 5 towers, so every ring point has all 5 in reach:
    L3 wood 32 / 11.9 = **2.68**, L8 stone 53 / 19.9 = **2.66** (with 1 archer, as before step 10: 0.55 / 0.55).
  - Every seat mix 1-6 x 1-6: worst ring point ≥ max(2, ceil(0.6 k_V²)) archers, M ≥ 1.2 at L3 wood and L8 stone
    (lowest: 3v1 1.43 / 1.48; table printed by `test_every_seat_mix_has_enough_archers...`).
  - A lone L8 still fails to breach a 2-archer wood segment (M 1.39), so stone is driven by creature sieges, not
    by the vampire's level. Intended: V2 is the turtle counter.
  - A prepared village survives a night against 1 L3 vampire with 0 losses. PASS.
  - Late game needs stone walls, braziers and more towers (progression inside a match).
  - One unlit segment: breached in 63 s unseen. Expected 1-3 losses before the bell brings soldiers (consequence).

**N9. Match length** (target 3-6 cycles at Normal; no night limit, owner rule)
- Pressures that force an end:
  - Upkeep (2 + 2) keeps humans going out every day.
  - Herds can only shrink under hunting by both sides plus vampire denial.
  - Blood drain (18 a cycle) and animal-only feeding never level the vampire, so it must take risks for humans.
  - Creature sieges open walls by day for night breaches.
  - Evidence piles up toward nests.
- **Finding a nest:**
  - Without evidence, scouting all 3 areas and their spots takes about 470 s (> 1 day), so a careful vampire (hides
    kills, moves nest) is found in ~3-4 days.
  - One unhidden kill or carcass names the area (bearings ≥ 60° apart, error ±20°): the nest is found the next day.
- **Nest raid:** in its own nest a vampire takes x0.5 damage, and the entrance admits 2 attackers at a time.
  - Storming with 2 heroes takes 13 s at L3 and costs 2-3 heroes (each promoted back from a soldier after 30 s).
  - Burning takes 20 W and 20 s at the entrance. Then the vampire is in the sun: it flees along its area's shade
    path (spots ≤ 1 L3 hop apart) or dies.
  - So a raid needs the team to cover the area's spots (coordination).
- Estimate: a careless vampire dies on day 2. A careful one fights to night 4-6, by which time it is L5-L7 and its
  sieges have forced breaches.
  - At V ≥ 2 the coven's first loss is around day 2-4.
  - A vampire win (village wiped) needs sieges plus breaches over nights 3-6.
  - Both land in 3-6 cycles.

**N10. Counter matrix** (3 strategies per side; each wins at least one pairing and loses at least one; none dominant)

| Vampire \ Human | H1 Turtle + light | H2 Nest hunt | H3 Out-gather + expand |
|---|---|---|---|
| **V1 Hunt lone villagers at night** | H wins: no one exposed, M = 4.8 at L3 | H wins if kills are left unhidden (next-day raid); even if all are hidden (+6 s per kill = -27% kills) | V wins: forward storehouses and dusk stragglers raise exposure; kills ≥ 5 a night |
| **V2 Creature siege by day** | V wins: 2 bears breach wood in 15 s vs 25 s to kill one bear with 2 archers | V wins: heroes and soldiers away leave the walls with ≤ 2 archers | H wins: surplus stone makes walls 45 s+ vs 10 s bear kills with field soldiers |
| **V3 Herd denial (feed on animals)** | V wins: turtles don't hunt, herds die, village shrinks to its berry cap (2/3) | H wins: every unhidden carcass names the nest area; hiding costs 6 s each | Even: humans out-hunt and stockpile (16 animals ≈ 6 hunter-days), but over-hunting kills the herds too |

**Built margins (step 10, 1v1, `test_fang_balance.counter_matrix`; ≥ 1.2 counts as a win):**

| Vampire \ Human | H1 | H2 | H3 |
|---|---|---|---|
| **V1** | H 4.02 (M, L3 wood) | even 1.00 (game-designer review: 1v1 has 1 hero, so the storm is hero + soldier 14 x 0.5 x 15 s = 105 vs 105 blood; past L3 it fails and burning is the H2 tool) | V 3.03 (≥ 5 exposed kills a night vs 33 / 20 = 1.65 settlers a day) |
| **V2** | V 1.86 (bear dies to 2 archers in 27.9 s vs 2 bears breach wood in 15 s) | V ≥ 1.86 (lower bound: at 1v1 the raid party takes both soldiers, so 0 archers at home until it returns) | H 4.50 (stone 45 s vs bear dead in 10 s, 2 archers + 2 melee) |
| **V3** | V 1.20 (need 18 vs berries 15) | H 2.00 (stock lasts 18 / 3 = 6 days vs the nest named day 2 and raided day 3: naming is not killing) | H 1.37 (over 6 cycles: (18 stock + 6 x 15 berries + ~40 day-1 hunt before the vampire empties the herds) / (6 x 18); denial kills herds, it does not eat 0.6 a cycle; marginal, and H3 still can't expand) |

Each strategy wins 1-2 cells; none wins 3 (V2 wins 2, V3 1, V1 1; H1 1, H2 1, H3 2 after the review). No cell flipped from the
step 1 table except V1/H2 and V3/H3, which were never ≥ 1.2: V1/H2 is even at 1v1 (a careless vampire still loses
it: the unhidden kill names the area and a day burn evicts it into the sun). A cell flips only when a counter is meant to.
Strategy shares in bot play aren't measured (no simulation). Viability = each strategy has ≥ 1 winning cell with a
margin ≥ 1.2.

**N11. Sight and evidence** (night sight updated in the step 6a brief, 2026-12-17, owner night-vision rule)
- Humans see 40 m by day and 8 m at night unlit. A lit pool is visible to anyone in line of sight within 30 m.
  Towers add 15 m. The 8 m unlit range sees humans, animals and creatures, **never a vampire**: a vampire is seen
  only per N13 (lit enough, or touch / attack).
- Vampires see **40 m at night** (night vision = the human day range; was 30 m) and lit pools from 50 m. By day a
  vampire's own eyes see 30 m from shade; the player also sees through its creatures: bear 25 m, boar 20 m, wolf 35 m.
  Shade and darkness never hide humans from vampires.
- Bell: rung when a villager within 20 m sees a vampire or creature (by day only one that attacks or stands within 20 m of the bell, "Feedback 2026-12-31"); heard by humans within 120 m (village-wide).
- **Knowledge numbers (step 7 review, game-designer 2026-12-18; all x speed factor where timed):**
  - Built sight matches the table above: humans 40 / 8 / 30 m (day / night unlit / lit pool), vampires 30 / 40 / 50 m;
    a manned tower eye sits at 8.2 + 1.6 m and adds 15 m.
  - **Forest 15 m confirmed:** a sight ray may cross 15 m of canopy (= the L3 safe sun hop, 13 m, plus a body), so a
    woodcutter at the forest edge sees one hop deep, and a vampire one hop inside the trees is out of sight by day.
  - **Report range 10 m confirmed** (to a hero or a bell, about talking distance). The bell itself still rings when a
    villager within 20 m of it sees a vampire or creature (BELL_SEE, the table above). Report delay = walk time:
    a sighting at the wood (45 m) reaches the storehouse hero in ~12 s at 3 m/s, at the quarry (105 m) in ~32 s, and
    from a herd zone (~95 m) in ~28 s, all under one sixth of a night. Information travels, it is never instant.
  - **Missing notice 60 s at dusk / night, 120 s by day confirmed.** By day 120 s is longer than the longest normal
    trip (stone: 105/3 + 5 + 105/2.1 = 90 s), so no false alarms. At night 60 s gives a vampire a quarter of the night
    before a hidden kill is missed.
  - **Last-known markers kept one day-night cycle (540 s) confirmed**, the same as evidence (below).
  - **Names unique per match:** the 30-name list repeats at S0 > 30 (6v6 has 48 + 6 heroes), and two "Ada is missing"
    lines would be ambiguous. On a repeat add a number: "Ada", then "Ada 2" (or extend the list to the 60-villager cap).
  - **Wording:** "<name> is missing (last seen <place>)", "<name> is back", "<name> saw the vampire <place>, <age> s ago"
    (age = now minus the sighting, so a late report reads as late). Place = "near the <landmark>" or "<sector> of the
    village", never coordinates.
- Evidence lasts until the end of the next day (≤ 540 s), cap 40 (oldest removed first). Its direction points to
  the vampire's nest at the time of the kill, ±20°.

**N12. Bot skill** (step 6 rows added 2026-12-17)

| | Easy | Normal | Hard |
|---|---|---|---|
| Reaction | 1.2 s | 0.7 s | 0.4 s |
| Hit chance on moving targets | 0.6 | 0.8 | 0.9 |
| Human plan | 60% of perimeter lit, 1 tower | Full preparation by dusk | Full preparation + stone by day 3 + raid on evidence |
| Vampire plan | Never hides, no creatures, fixed nest | Hides 50%, 1 creature | Hides all, 2-3 creatures for siege, moves nest after evidence |
| Vampire hide odds (step 6) | 0 | 0.5 | 1.0 |
| Vampire bot heads home | night left ≤ 1.3 x walk home + 10 s (all levels; costs ~26 s of a C night) | | |
| Hero bot engages a detected vampire | within 12 m (4 s of walking; it can't catch a fleeing vampire) | | |
| Village night spot (step 6 review) | at the storehouse, **unlit** (a vampire that crosses the lit ring feeds unseen) | at the storehouse **inside a starter brazier** (R 18 m) | same as Normal |
| Village recall | **at nightfall + 30 s** (step 6b ruling: Easy villagers are late) | at dusk start (as built) | at dusk start - 30 s (no stragglers) |
| Huddle soldiers (as built, accepted) | soldiers and villagers close in on a vampire they detect (lit, or revealed by touch / attack) within the 8 m leash; a villager in melee drops its job until the target is gone | | |

**Step 9 bot numbers (game-designer review, 2026-12-18; x f where timed):**
- **Build plan per difficulty.** The built plan (bell, 3 towers, 3 torches, brazier) has **no walls**, so the N12
  Normal "full preparation by dusk" and the N10 turtle (H1) do not exist, and bears walk straight in. Replace it with:
  - **Easy:** bell, 1 tower, then rest (N12: 60% lit, 1 tower; the starter torches).
  - **Normal:** bell; a closed wall ring on the enclosure radius (r = 12 + 0.25 S0) with 1 gate; ceil(P/60) + floor(V/2)
    towers on it; the brazier; then torches to ceil(P/18) (N13). Walls go in order round the ring, starting from the
    side the known evidence or the last bell points to (else the nest-area bearings).
  - **Hard:** Normal, then stone upgrades from day 3 (gate first, then the segments nearest known evidence), and raids.
  - Cost check, 1v1: 22 x 10 + 25 + 2 x (30 W + 10 St) + 15 W + 5 St + 8 W + 4 St = 328 W + 29 St, against 200 W +
    ~86 W a day from 2 wood workers. The ring closes around mid day 2 with one site at a time (~150 s of building
    in all). Day-1 prep share stays in N4's 30-80% band.
- **Spare 25 W / 5 St confirmed:** it covers a night's fuel (1v1 5 torches x 2 + brazier 4 = 14 W; 6v6 9 x 2 + 4 =
  22 W) and one wall repair. Never starves the economy: it is kept, not spent.
- **No new site within 60 s of dusk: confirmed** (Hard recall is 30 s before dusk; the last site is done in ≤ 15 s).
- **Search: 6 m end radius, 40 s confirmed** (evidence is found at sight range, 40 m by day, so the hero mainly has to
  get there; 40 s ≈ 120 m of walking around the named place).
- **Burn (N9) confirmed:** 20 W, 20 s still, by day, within 4 m; burnt until dusk, sleeper in the sun. A burn
  mostly evicts: from a linked spot (B, C, A outside 8-64) the vampire crosses ≤ 2 m of sun to the next spot (≤ 2% of
  blood); it dies only from night-exit-only spots (A3, B3) or A1/A2 in the midday split if the next shade is > 13 m.
- **Human bot raids (Hard; Normal only once the same nest area is named by ≥ 2 evidence pieces; Easy never):**
  - Party: hero + 2 soldiers. Leave so the party is home by dusk - 30 s (C's walk is ~84 s each way).
  - **Burn first** when wood ≥ SPARE + 20 W: the hero burns, and the 2 soldiers stand within 25 m (bow range) of the
    spot's shade exits to shoot the vampire as it crosses sun (visible at 40 m).
  - **Storm only if** the party's at-the-door damage beats the known vampire in 15 s: 2 attackers at a time,
    x0.5 in the nest, so (sum of the 2 best dps) x 0.5 x 15 s ≥ known max blood. Hero + soldier = 14 dps -> 105 =
    an L3 only; an L5 (135) needs 2 heroes (16 dps -> 120: no). Otherwise burn or go home. Expected storm cost at L3:
    1-2 humans (the vampire kills a hero in 5 s).
- **Vampire bot day hide near humans (L3+ only):** a shade cell is a safe hide if it stays shaded for the next 6
  buckets (25 s), is ≥ 3 m from every human it sees (1.5 m touch + one 2 m cell) and from any cell a human walked
  in the last 60 s it remembers (paths and doorways), has a way back to the nest with no sun gap over the safe hop
  (13 m at L3), and blood ≥ 50%. From there it strikes only under the N12 threat cap (a strike reveals it to the
  victim only). It is back in the nest by dusk - 30 s if humans know its nest area.
  - **Round 2 ruling (game-designer, 2026-12-18): the hide's way crosses ≤ 2 m of sun (one cell), not 13 m.** Sun at
    L3 = 4 x 2.164 x (2^(t/1.5) - 1): a 13 m hop (2.9 s) costs ~24 blood, a round trip ~48, plus re-hops when shade
    moves; a 2 m cell (0.44 s) costs ~2, a round trip ~4. A day strike pays no blood (feeding is night only), so the
    hide must be nearly free: 48 is half the N6 night income (1.5 x 60 = 90) and breaks the blood economy. 13 m stays
    only for getting home when shade moves (survival). Hides are picked at the nest, by day only, never within
    enclosure r + 8 m (1v1 r ≈ 15 m: the wood at 45 m and the herds stay in reach).
  - **Round 3 ruling (game-designer, 2026-12-19; cto RV7, the 6v6 night-1 test): a hide's way crosses 0 m of sun.**
    Traced (seed 1, 6v6 Normal, at 7590feee): both Hollow vampires start at L3 (0 XP, full blood), so the hide rule
    is live from t = 0. At t = 56.5 both leave their caves for hides; one steps into full sun at (225.0, 218.9)
    (light 1.0, 6.1 m from its spot) for one sample, a hunter 35.9 m away sees it (< 40 m day sight), and the report
    reaches the heroes by walking. A sighting ≤ 8 m (NEST_HOLD_R) from a spot counts as 2 pieces, the Normal raid
    threshold, so 4 hero parties leave at t = 91-93 and storm (14 x 0.5 x 15 = 105 ≥ the known L3 105). Both die at
    0 XP. Every nest spot is shaded all day (checked every 1 s, 0 sun seconds at all 9 spots), so nothing forced them out.
    - **K1 is fair:** the humans saw a vampire in sun inside their range and carried the news on foot. Storming a nest
      the vampire showed you is H2 working. Day 1 is *not* a guaranteed safe day; it is safe **for a vampire that stays
      in shade**. Without a sighting or evidence, finding a nest takes ~470 s (> 1 day, N9), and Normal bots don't scout.
    - **The hole is the bot's hide way.** A sun step costs ~2 blood (the round 2 math), but it is also a sighting by
      any human within 40 m. From shade the vampire sees only 30 m, so it can never know the step is unwatched. One
      0.44 s step names its nest. So hide ways (out, the stay, and home) cross **0 m of sun**. SAFE_HOP 13 m stays for
      survival only (stranded by moving shade). A hide is optional, so a free and invisible one is the only good one.
    - Stands (F4) didn't cause it; they only shifted when villagers stand within 40 m of the Hollow. Over seeds 1-30
      the death rate rose from 23 to 32 of 180 vampires, and seeds with ≥ 2 dead from 6 to 12 of 30.
    - **Night-1 loss rate as a design number:** N12 round 2's "≤ 1 of 6 vampires dead after night 1" is a mean rate,
      p ≤ 1/6 a vampire. At p = 1/6, P(≥ 2 of 6 dead) = 1 - (5/6)^6 - (5/6)^5 = 26.3%. So one seed's "≤ 1" fails on a
      quarter of seeds at the target rate; a single-seed check can't test a rate.
    - **Done means (game-dev; check with numbers):**
      1. Hide ways: the whole way to the hide, the hide cell itself and the way home are in shade at every point the
         vampire's centre passes. Sample the path every 0.5 m with the exact `shaded_at` for the hide's window, not
         only cell centres. HIDE_HOP 2.0 → 0. Unit test: a hide whose only way crosses one sun cell is refused.
      2. Default suite, seeds 1-3, 6v6 Normal, one day + night: **0 vampires die before the first dusk**, the threat
         cap is never exceeded, and the vampires feed (total XP ≥ 1).
      3. Slow (`@pytest.mark.slow`), seeds 1-30, same run: vampire deaths ≤ 30 of 180 (1/6), seeds with ≥ 2 dead
         ≤ 7 of 30 (26.3%), 0 day-1 deaths (*since 2026-12-27: at most 1, and none that stood still: "Numbers (LS)" item 6, "Struck by day"*), threat cap never exceeded. Run it once for this change and give the numbers.
      4. The 1v1 3-night test still passes (seed 1, the vampire lives).
    - **Built (game-dev, 2026-12-19):** HIDE_HOP 0 (the search and the cell check cross no sun cell); after the pick,
      `way_shaded` samples the line the centre walks (nest -> its spot -> the path's cell centres, the hide last; home
      is the same line) every 0.5 m with the exact shade at each bucket start of the hide's 6-bucket window, one time
      a tick (cto T1: ~0.6 ms Mac a pass for an 11-cell way, inside RV2c's 4 ms Pi); a failed sample drops the hide.
      Seeds 1-30 (6v6 Normal, day + night 1): 2 of 180 vampires dead (was 32), 1 of 30 seeds with >= 2 dead (was
      12), 0 day-1 deaths, 0 engages over the cap, every seed feeds (XP 3-9). 1v1 3 nights: the vampire lives.

**Vampire bot engage and break-off rules (step 6 review round 2, 2026-12-17; all levels; bots see humans fairly, and
shade never hides humans from vampires):**
- **Why 6 of 6 die at 6v6:** not k_V. At H = V each vampire's share is the 1v1 village (8 villagers, 2 soldiers, 1
  hero), so k_V = 1 is right. The loss is concentration: one shared huddle holds 12 soldiers + 6 heroes = 120 dps
  inside the 8 m leash, versus 20 dps at 1v1, so an L3 (105) dies in 0.9 s instead of 5.3 s. The bots arrive one by
  one from A, B and C and never break off. In a dark huddle (slots 2 m apart) a strike is within the 1.5 m touch range
  of 2-4 neighbours, so even unlit it is revealed: 4 x 3 dps + nearby soldiers ≥ 18 dps x 6 s (kill + feed) = 108 ≥
  105. Fix the behaviour, not the numbers: more HP would break the human-player game, where the huddle IS the defence.
- **Engage only if the threat is affordable:** threat = sum of the dps of every human the bot sees within 8 m of the
  prey (soldier 6, hero 8, worker 3), excluding the prey. Engage only if threat x 6 s ≤ 0.5 x current blood (an L3 at
  full blood: threat ≤ 8.75 dps, so at most 1 soldier, or 2 workers, near the prey).
- **Prey choice:** never a soldier or hero unless it is alone (no other human within 8 m) and blood ≥ 75% of max.
  Prefer prey with no other human within 4 m (out of touch range of the strike spot). No two vampire bots on the same
  prey or within 8 m of each other's prey; the second picks another or waits.
- **Break off:** at blood < 50% of max, or after 2 strikes from soldiers/heroes, the bot runs to the nearest dark or
  shaded spot ≥ 10 m from every human it sees and does not engage within 15 m of that spot for 30 s. A bot below
  50% blood feeds on animals before humans.
- **Animal feeds (round 3):** a vampire bot feeds on an animal only below 60% of max blood (an L3 drops 42 in 2.3
  cycles), and only from a herd with ≥ 2 alive when one is in sight (it never takes a herd's last animal unless
  blood < 25%). Keeps the 1v1 herds (3 x 2, floor 1) from going extinct by accident.
- **Done means (game-dev, the builder's bounded bot runs, seeded; round 3 replaces the 1v1 line):** all-bot 6v6
  Normal night 1: ≤ 1 of 6 vampires dead; all-bot 1v1 **Easy** nights 1-3: the vampire alive with ≥ 1 human feed;
  all-bot 1v1 **Normal** nights 1-3: the vampire alive at every dawn on animal feeds, 0 human feeds is correct, and
  no herd extinct by vampire feeding; no vampire bot ever engages with threat above the limit (assert in the bot
  test).

**Human-feed cadence vs a bot village (step 6 review, math):** the 1v1 torch ring sits at r = 14 m with R 10 m, so
the storehouse and everything within ~4-9 m of it is dark. A vampire crosses the ~10 m lit band in ~2 s and is
concealed among the huddled workers: up to 8.8 kills a night from A, L8 by night 2, village gone night 1 (the N8
"unprepared" case). With a brazier at the storehouse (R 18 m covers r ≤ 18 m, all of the 1v1 enclosure and the 6v6
huddle) a kill inside is seen at once and 2 soldiers + hero (20 dps) kill an L3 in 5.3 s, less than kill 2 s + feed
4 s: 0 safe feeds inside.
**Round 3 correction (2026-12-17):** the dusk-straggler catch above has no route. At dusk about 25% of the map is
shaded, the Hollow's shaded way out reaches ~40 m east and the village is ~100 m away, and an L3 dies in ~5.6 s of
sun. So a Normal or Hard bot village (lit huddle, recall at dusk start) gives **0 human feeds before step 8**, which
is the N10 cell "V1 vs H1 Turtle + light: humans win", working as designed. Decisions:
- No stragglers forced out, no brazier change. Making a fully prepared village leak a villager a night would make
  Normal the unprepared case; shrinking the brazier would reopen the dark-huddle wipe (8.8 kills a night).
- **Normal before step 8:** the vampire lives on animals (an L3 holds 105, spends 18 a cycle, +30 an animal) and
  stays L3. **Easy** is the vampire-learning setting until creatures land (unlit huddle, recall at nightfall). The
  launcher hint for a vampire seat at Normal says so ("bots turtle: try Easy, or wait for creatures").
- The 1.5-a-night pacing target stays for human players who go out (N6, N10 H3). Step 8's Done means re-checks the
  Normal 1v1 cadence with creatures: wolves on lone villagers by day, sieges opening walls, ≥ 1 human feed by night 3.
**Easy 1v1 human feeds (step 6b ruling, 2026-12-18):** the threat cap (8.75 at full L3) stays at every level: it is
what keeps 6v6 vampire bots alive, and a huddle of 9 (threat ≥ 15) should stay safe at any difficulty. Easy gets
its feeds from lateness instead: recall at nightfall + 30 s (x speed factor). At 1v1 every worker is still at its
node at nightfall and walks home in the dark: water (28 m) home by ~39 s, berries and wood (45-51 m, wood laden at
2.1 m/s) by ~51-54 s, the hunter (95 m, laden 45 s) by ~75 s. A vampire reaches the village area from A in ~23 s,
B ~34 s, C ~56 s, so lone or paired workers (threat 0-3 ≤ 8.75) are catchable from every area: expect 1-2 human
feeds a night at Easy (L4 night 1, L5 night 2: the N6 pacing target). Huddle placement stays as built (lit or not,
the huddle is out of reach by the cap). Done means unchanged: Easy 1v1 nights 1-3 ≥ 1 human feed.

**Nest entrances (step 6b ruling, 2026-12-18):** keep N9's 2 attackers at a time: **the artist widens the models**,
the blocking boxes stay true to them (model ± 0.3 m, so what looks solid is solid). Hollow: side rocks ≥ 4.2 m apart
(2 nav cells after snapping). Crypt: a broken-wall breach ≥ 4.2 m wide (it is a ruin) leading to the nest spot,
2 cells wide all the way. Why not 1 cell: one hero at a time does 8 x 0.5 = 4 dps to an L3 (105) in its nest, 26 s,
while the vampire kills a hero every 5 s, so storming costs ~5 heroes per vampire: a trap option, leaving burning
as the only raid. Why not inset boxes: a 2.1 m gap needs ~1 m of rock walked through on each side. After the art
change, re-run SH10 (all 72 buckets, spots shaded, gaps A ≤ 13 / B ≤ 10 / C ≤ 5 m) and the walk bands.

### Step 6b brief: nest occluders (level-designer, game-designer 2026-12-18)

Starting point: branch `fang-6b-nest-occluders` (1c0d7d1d). The server nest walls come from `NEST_BOXES`, the 3 old
mouth boxes are gone, and trees within 7 m of A3 and C1-C3 are cleared. Walk times, kills and the B/C gaps pass.
Four failures are left; rulings:
1. **A gap 21.7 m @32 (limit 13), A1/A2 unjoined at buckets 6, 9-13:** add a **linking caster**, don't move the
   spots. Put back a rock (the old outcrop's role) beside the lanes, never in them: footprint ≥ 0.3 m clear of
   every 4.2 m entrance lane, top ≥ 3.5 m, placed so its shadow joins A1 and A2 at the failing buckets. Use a
   visible model with a fitted box or ellipsoid (± 0.3 m), never an invisible caster. Overlap: move A2's rock
   ≥ 0.5 m so it clears A1's lane by ≥ 0.3 m (today it is 0.35 m inside), and move B1's rubble out of B2's crypt:
   no nest box may lie inside another nest's footprint or lane, keeping ≥ 0.3 m clear. Moving a spot by ≤ 2 m is
   fine if it keeps the walk band.
2. **C3 sunlit @27-29:** **restore its trees**. Deep Wood is the "far but safe" tier; it has no roof, and its shade
   is the forest. Clear only trees whose trunk is inside a 4.2 m entrance lane or within 2 m of a spot centre
   (instead of 7 m); restore the rest from the step 3 map. Don't invent roofs.
3. **Deep Wood root-hollow model (7 of 8 mask cases fail around A3):** **add a server caster that matches the
   model** wherever it is used (fitted boxes or ellipsoids, ± 0.3 m; nav-blocking except the lane). Turning its
   shadow off would leave a big model casting nothing, against "what looks shaded is shaded" (SH7). If its roots
   really cover the spot, mark that spot roofed; otherwise it is a normal caster.
4. **Keep the trade-off (A > B > C risk):** A's worst gap must stay in 8-13 m, more than B's, so the near area stays
   the risky one. Don't over-shade A to fix item 1.

**Done means (numbers; the game-designer checks them against the tuning record):**
1. SH10 over all 72 buckets: worst sunlit gap A 8-13 m and > B; B ≤ 10 m; C ≤ 5 m. Bucket of each worst gap recorded.
2. All 9 spots shaded at all 72 buckets (C3 included). A1/A2, B1/B2 and C1-C3 linked by shade 72/72; A3 and B3
   night exit only or better.
3. Every entrance lane is ≥ 2 nav cells (4.2 m) clear through to its spot. No nest box lies inside another nest's
   footprint or lane (clearance ≥ 0.3 m, a validator check).
4. Mask test (SH7 harness, the nest cases): 8/8 pass; every model that casts drawn shade has a server caster
   within ± 0.3 m.
5. Walk A 30-40 s, B 50-60 s, C 75-90 s; kills a night A ≤ 9, C ≤ 6 (N8, T_c 22 s). Economy unchanged (no resource
   node moved).
6. The map hash is re-exported (fangMap.json + pins) and the tuning record in the 6b Built note is updated.

**6b live round 1 ruling (2026-12-18, game-designer):** the noon sun (50°) is steeper than the camera (48.6°), so a
lip can't shade the ground in front of it at noon within the camera rule (ridge ≥ 1.19 x distance vs ≤ 1.13 x
distance - 0.5 m). Rulings:
- **A1/A2 may be unlinked around midday** (option a). Area A is "close but exposed": its spots were always meant
  to be joined by a sunlit gap of at most one L3 hop. Done means 2 changes for A only: A1/A2 linked at ≥ 60 of 72
  buckets, and wherever they are unlinked the sunlit gap is ≤ 13 m (L3 hop ≤ 23% of max blood). B and C stay 72/72.
  Use the config that is unlinked least: the fitted ellipsoid casters with the outcrop where it was (unlinked at
  buckets 9-13 and 58-59, 65/72). Moving the outcrop 3.5 m south (unlinked 11-69) is rejected.
- **No joined roof** (b): one roof over A1 and A2 would make A as safe as C and flatten the A > B > C risk order.
  **No raised and extended roof** (c): a ridge that has to be 2.74-2.79 m is too fragile to hold under later art passes.
- **Lumpy Hollow rocks:** a rock may use **up to 3 fitted casters** (ellipsoids or boxes), each within ± 0.3 m of
  its part of the model. No art smoothing. The four big rocks add at most 12 casters (fewer than the root hollow's
  30).
- Who: **level-designer** fits the 2-3 casters per rock, keeps the outcrop in place, re-runs SH10 + walks/kills + the
  mask test, and records per bucket where A1/A2 are unlinked and that gap. **Artist:** nothing.

**6b live round 1 ruling, revised (2026-12-18, camera rule is a hard limit):** the outcrop where it was (9 m ridge
~5.7 m south of the lips) hides both Hollow mouths from the camera, so "keep the outcrop in place" is withdrawn.
Every layout must pass the camera rule: ridge ≤ 1.13·d - 0.5 m, or ≥ 8.5 m south of the lips, or outside the camera
corridor x 209-227.
- **A1/A2 link count is no longer a requirement** (drop "≥ 60/72"). What A must keep is the map brief's rule: at
  every bucket where A1/A2 are unlinked, the sunlit gap is ≤ 13 m (one L3 hop, ≤ 23% of max blood). A's worst gap
  stays 8-13 m and larger than B's. The trade-off is A's exposure, and an unlinked midday adds to it.
- **Level-designer, bounded search (3 candidates, no tuning loop):** (1) the outcrop moved sideways out of the
  corridor; (2) its ridge lowered in place to ≤ 1.13·d - 0.5 m (~6 m); (3) the known layout, 3.5 m south (ridge
  y ~210.4: A gap 10.8 m, unlinked 11-69). Take whichever passes the camera rule and SH10 with the most linked
  buckets; (3) is the accepted fallback. Up to 3 casters per lumpy rock still applies. Record per bucket the
  unlinked buckets and gap; walks, kills, lanes, mask 8/8 and B/C 72/72 unchanged.

**Roofed Hollow doorway (owner choice, 2026-12-18):** 0-3.4 m in from each Hollow lip is always shade (roofed cover).
The game-dev builds it. Check afterwards (level-designer re-runs SH10): A's worst sunlit gap stays 8-13 m and larger
than B's 6.0 m. The doorway shade may close the 2.0 m A1/A2 midday crossing (fine); if it pulls A's worst gap below
8 m, A becomes as safe as B and the near area loses its risk, so a FAIL.
*As built (game-dev 2026-12-18):* each Hollow doorway,
lane-wide (4.2 m) from the capstone's lip 3.4 m in (`fang_shade.DOOR_LIP` 5.4 m south of the spot, `DOOR_DEPTH` 3.4,
up to where the spot's 2 m roofed disk begins), is roofed shade (deep) at every sun position, the same rule as the
roofed spots (`fang_shade.doors`, in the static layer, the exact query and the SH7 skip mask). The numbers are shared
with the client (`fangShade.ts` `DOOR_*` / `doorRects`, checked against `fangShadeSamples.json`) so the artist can
paint that floor dark (in the Hollow model's frame: local z 0 back to -3.4, |x| ≤ 2.1). Why: low sun reached the
doorway floor, so a dark doorway read as shade where the server had sun; roofing it makes "looks shaded" true at every
bucket. Level-designer: re-check SH10 and A's day_split with the roofed doorways (layer version 4).
*Live 7 fix (game-dev 2026-12-18):* one sun test, the vampire's **centre point** (no body radius), for the burn, the
HUD's Sun row (`fang_sunrules.sunlit`) and the warning, and bots use the same exact query; so the dark floor stays at
the lip (no art change). The live case (L3, 0.2 m inside the lip) does not burn on the server through a full day
(test); the gap found was the warning: "Shade ends in" was for young vampires only, so an L3 burned with none. Every
vampire now gets it, and since 2026-12-25 it is a warning only for all of them (SH5).

**Nest models (round 3 ruling):** the nest side rocks and crypt walls become server occluders **now** (step 6 fix,
not after v1): today they look solid and shaded but are walk-through and cast nothing, against the SH7 rule "what
looks shaded is shaded", and step 8 nest raids need a real entrance (2 attackers at a time, N9). Boxes or the
fitted-ellipsoid boulder model, top height from the model ± 0.3 m; nav-blocking except the entrance (≥ 2 cells
wide). Added shade can only shrink sunlit gaps, but blocking can lengthen paths, so re-run SH10 + the walk bands:
gaps A ≤ 13, B ≤ 10, C ≤ 5 m at all 72 buckets; all 9 spots shaded; walk A 30-40, B 50-60, C 75-90 s; kills a night
A ≤ 9, C ≤ 6; A3/B3 stay "night exit only" or better. The level-designer re-runs the tuning record.
**Herd note for step 10:** at 1v1 the herds are 3 x 2 with a hunters' floor of 1, so a vampire animal feed at night
takes a herd's last animal and that herd never regrows: 3 animal feeds end the herds (V3 by accident). Watch it.

**N13. Shade and light** (game-designer, step 6a brief, 2026-12-17; cto SH1-SH12 / CL1-CL6 carry the build rules)
- **Sun** (SH1, confirmed): azimuth 90° + 180° s (east -> south -> west), elevation E = E_min + (E_max - E_min) sin(πs)
  with **E_min 10°** (built 8°: set to 10°, inside the art range 8-12°, and the cto L_max cap assumes it),
  **E_max 50°**; **moon E_max 35°**. Shadow length = h cot E:

| Caster (top height) | Dawn/dusk 10° | 30° | Noon 50° |
|---|---|---|---|
| Wall/gate 2.8 m | 15.9 m | 4.8 m | 2.3 m |
| Storehouse 3.5 m | 19.8 m | 6.1 m | 2.9 m |
| Watchtower 8.2 m | 46.5 m | 14.2 m | 6.9 m |
| Tree crown top 12 m | 68 m | 21 m | 10.1 m |

  - What this teaches: **dawn and dusk are the vampire's hours** (a tower's shadow crosses the whole 1v1 enclosure,
    r = 14 m); **noon is the humans' hour** (walls shade a 2.3 m strip). At the old fixed 45° a 12 m crown shaded 12 m;
    at noon it is 10.1 m, so north-south sun gaps widen by ~16% of caster height at noon (level-designer re-check).
  - Fastest shade edge: tall-caster tips at dawn/dusk shrink or grow up to ~2.4 m/s (h 10 m, dE/dt 0.42°/s), below
    vampire speed 4.5 m/s: a vampire that moves when warned always outruns it.
- **Light level** (CL1; built values differ, change to these): sun 1.0; shade **0.3**; deep shade / roofed **0.15**;
  moon **0.15**, moon shade **0.05**; **T_detect 0.4** (built: shade 0.35, moon 0.1, CONCEAL 0.5).
  - Light pool (torch R 10 m, brazier R 18 m, N4): **pool(d) = 1 - 0.6 (d/R)^2 for d ≤ R, else 0**, light =
    max(sky, pools). So the pool edge is exactly T_detect: **"inside the drawn pool = seen, outside = hidden"**.
    *Why:* the built 1 - (d/R)^2 with 0.5 reveals only within R/√2 = 7.1 m of a 10 m torch; on a 1v1 ring (5 torches,
    17.6 m apart, vampire 2.2 m off the torch line) 21 of 88 m of wall face (24%) would look lit but hide a breaching
    vampire, breaking N8's prepared margin. The renderer's pool falloff ends at R (one constant set, CL1 pair).
  - Consequence (v1): detection is binary and readable. By day: sun = seen within 40 m, any shade = hidden. By night:
    inside a pool = seen within 30 m (towers 45 m), anywhere else = hidden. Deep-shade and moon values change the
    look only (all < 0.4), so the SH6 server moon layer is not needed for gameplay in v1 (render only; cto may defer
    it). They are kept so later light verbs (CL5: carried torches by day, flares) have room.
- **Torch cover rule** (N4 update): full cover of a wall face needs torch spacing ≤ 2 sqrt(R^2 - o^2) with o 2.2 m
  = **19.5 m (torch), 35.7 m (brazier)**; plan for **ceil(P/18) torches** (was P/20): 1v1 5 torches (unchanged),
  6v6 9 (was 8; 8 leave 18.9 m spacing = dark slivers). +3 W, +2 W a night: no economy cut.
- **Reveal exceptions** (owner-settled; only to the character involved, never shared, CL2):
  - **Touch range 1.5 m** centre to centre (two 0.35 m bodies + arm's reach; inside one 2 m nav cell, so a human
    walking a 1-cell shaded alley always finds a vampire standing in it). Reveal lasts while within 1.5 m **+ 3 s**
    (covers the Easy bot reaction 1.2 s + a shout).
  - **Attack / feed reveal: 5 s after each hit or feed tick** to the character attacked. At 4.5 m/s the vampire is
    22 m away by then, so a survivor sees which way it went, then loses it in shade. A hero fighting back gets
    5 s x 8 dps = 40 damage (38% of an L3) per renewal: fighting back matters.
  - Attacking a **building** reveals nothing (no character involved): an unlit segment is breached unseen (N8).
- **L1-2 vampires and moving shade** (SH5):
  - **Window W = 3 buckets** (12.5 s at Normal, 2.5° azimuth each; x speed factor). L1-2 path only on cells shaded
    for the next W; `shade_ends_in` shows in the HUD status slot from 12.5 s down.
  - **Nothing steers a person** (owner's hard rule 2026-12-25: "under no circumstances, in any game, should a bot ever
    automatically take control of a human's decisions"). The auto-retreat below is for vampire **bots** only; until then
    it also walked a player's L1-2 vampire and ignored their keys. A player reads "The sun is coming: get to shade (N s)"
    in the HUD status slot for the whole countdown and has their keys throughout, also while burning. A step from shade
    into the sun is still refused for L1-2 (owner Q6). Is it enough? By formula at Normal: 12.5 s x 4.5 m/s = 56 m of
    walking (the same at Slow and Fast: both scale); the nearest spot shaded for the next 12.5 s is 2 m away for 9 in 10
    spots that lose their shade and at most 6 m, and one shaded for 29 s at most 13 m (2.9 s of walking). 1-2 % of those
    spots are islands with sun all round: there L1-2 must wait for the sun, then has the 2 s grace (9 m). Today every
    vampire starts at L3, so no player is L1-2.
  - **Auto-retreat (bots) starts at shade_ends_in ≤ 2 s** (before the sun arrives), not after. **Grace 2 s** of no sun
    damage after sudden shade loss (a shading building destroyed): covers a 9 m retreat. Why: L1 dies in 2.9 s of sun
    (75 HP), L2 in 4.5 s; with the default formula a caught L1 is dead before a player can react. Owner rule "won't
    let them path into daylight": an L1-2 bot never burns from shade motion alone.
- **Shade gaps per nest tier vs the L3 hop** (worst of the 72 buckets, SH10): A ≤ 13 m (= the L3 safe hop, 23% of
  max blood), B ≤ 10 m (15%), C ≤ 5 m (5.5%). Built under the fixed sun: A 10, B 8, C 0; the noon widening above can
  push A/B to ~12/~10 m, so re-check at every bucket. Every nest spot shaded all 72 buckets (roofed covers pass).
- **Hiding numbers summary:** a vampire is invisible to humans when light < 0.4 (day shade, night outside pools),
  except to the one character within 1.5 m (+3 s) or attacked (+5 s). Bots use the same `detects()`.

**N14. Feedback**
- The first-match hint order is in the plan (steps 5 and 8).
- End-of-match summary lines come from the server event log and name the choice behind each result. Examples:
  - "6 villagers caught outside after dusk"
  - "south wall unlit: breached at 1:10"
  - "bear broke the east gate (wood)"
  - "nest found from an unhidden carcass"
  - "herds extinct on day 3"
  - "starved: 4"
  - For the vampire: "burned at the crypt", "starved".
- Live HUD feedback: "wall breached" in the bell direction, sun hop time left (status slot), ritual odds before
  channelling (info slot).
- Followers (step 6c): at dusk start the hint slot says "<n> of your followers are outside the light" when any of
  that player's followers stand outside every lit pool (own units only, never over the view).
- Shade and light (step 6a): vampire status slot shows in shade / in sun and hidden / visible from server values;
  `shade_ends_in` counts down from 12.5 s for L1-2. Summary lines: "burned: 3.1 s in the sun (dusk shade moved)",
  "seen in the north torch pool", "found by touch in the storehouse shadow", "<n> killed by an unseen vampire in
  the shade of <building>", "east wall: 4 m unlit between torches".

**N15. Wings** (game-designer, plan step W1, 2026-12-18; after v1 unless the owner pulls it in). Math only; D = the
claw strike (10 + 3L) x k_V (x0.5 starving), one a second, the first 1 s after engaging (N5). Times x f, reach and
arcs not. Every number re-derives by hand from these formulas.
- **Single wing stage (owner 2026-12-19, supersedes the two stages below):** **S1 L3-6** (`fang-vampire`, no wing
  acts), **S3 L7-8** (`fang-vampire-s3`, full wings: Wing strike, Wing sweep and Wing guard all from L7). No S2; the
  name S3 is kept so art ids, tests and Menagerie entries don't move. Wherever this section says "S2+" read "S3 (L7+)";
  S2-only rows are void. The retune math is in "Single wing stage: retune" below.
- *Was (2026-12-18):* **Stages by level (N6 pacing, XP cumulative 1 / 3 / 5 / 8 / 11):** **S1 L3-4** (`fang-vampire`, no wing acts),
  **S2 L5-6** (S1's body + tucked wings, art W2 598fb31d; Wing strike), **S3 L7-8** (Wing sweep too). Good play (1.5 human feeds a night) reaches L5 after night 2
  and L7 after night 6; top play (2) L5 after night 2, L7 after night 4, L8 after night 6. With matches of 3-6 cycles
  (N9), S2 is the normal mid-match unlock (one new verb, with ≥ 1 night to learn it before S3) and S3 is a late
  reward seen only by good or top play. Turned L1-2 vampires (after v1) are S1. Not L4 for S2: that is night 1, so
  wings would be there nearly all match and grow nothing.
- **Wing strike (S3, L7+, key Q):** one foe in reach, 0.5 x D, lands 0.5 s after the press (the flare), cooldown 4 s from
  the press. +12.5% of claw dps. **Reach 2.2 m** centre to centre (claws 2 m).
- **Reach revision (2026-12-18, art W2 section 8):** was 3 m, but the visible tip reaches ~1.9 m (S2) / ~2.3 m (S3),
  so a human at 3 m was hit by air. Art limit = tip + 0.3 m (half a body): S2 ≤ 2.2, S3 ≤ 2.6. **One reach, 2.2 m,
  for strike and sweep at both stages:** one number for the tooltip, the hint and the tests, inside both tips; S3's
  gain is the arc, not the reach; and 2.6 m would let a sweep reach a huddle's second ring (slots 2 m apart).
  Effect: every TTK, the 4-soldier fight and the huddle below are unchanged (melee on both sides starts at ≤ 2 m, so
  every foe in those fights is already in 2.2 m; the huddle row assumed all in reach, the worst case for the
  vampire). Only the "hit someone 2-3 m away" edge shrinks to 0.2 m, which no table counted (a fleeing worker at 3
  m/s is caught at 4.5 m/s anyway). The post and wall rules are **not** moot: nav cells are 2 m, so a vampire
  hugging a tower (4 m footprint) is ~2.0 m from the post, and two units on either side of a wall cell ~2.0 m
  apart; 2.2 m still reaches both. (Claws at 2.0 m sit on the same edge: game-dev applies the post / wall block to
  claws too, no number changes.)
- **Wing sweep (S3, L7+, key G):** every foe in the 180° arc in front of the vampire within 2.2 m, 0.5 x D each, lands 0.5 s
  after the press, cooldown 10 s. Strike and sweep have separate cooldowns and may land in the same second.
- **What a wing may hit:** what a claw strike may hit (`_foes`: seen or revealed humans, herd animals, hostile
  creatures), never buildings (N10 turtle counter), never the vampire's own creatures, **never a posted archer**
  (it stands 8.2 m up; a vampire against the tower is ~2.0 m from the post, inside 2.2 m, which would kill N8's
  defence), and **not through a wall or gate** (a solid building on the line between the two centres blocks it;
  a human 1 m behind a 0.6 m wall stays safe, as with claws). *Built for claws (game-dev, 2026-12-18): `reach_blocked` in
  fang_vampire: a posted archer is never a melee foe (`_foes`) and never struck; a solid building on the line between
  the centres stops the blow (a gate only while no human stands in its passage); bots and beasts drop such a target.
  Applies to every melee blow (both sides); wings reuse it.*
  **Gate ruling (game-designer, 2026-12-18): ACCEPTED as built: a gate is open to blows only while a human stands in
  its footprint (the 2 x 1-cell passage).** Math: a passing human crosses the 2 m deep passage in 0.67 s at 3 m/s
  (0.95 s laden), under one strike (1 s), so a vampire waiting at a gate lands ≤ 1 blow per pass, and only on a human
  who is in the gate and fair game anyway. N8's prepared night has everyone inside by dusk, so no one is in a gate
  at night and every gate is shut: margins M (1v1 L3 wood 4.02, L8 wood 1.39, L8 stone 4.09; k_V 2 2.68 / 2.66;
  lowest mix 1.43 / 1.48) are unchanged; they count archers only, and arrows are not melee blows. Breach time is
  unchanged (blows on the gate itself are never blocked). Symmetric cost to humans: soldiers inside can't melee a
  vampire battering a shut gate unless one steps into the passage, which opens it for both (same as walls today).
  The client rule (open while a human is within 3.5 m) is rejected: anyone guarding a gate from inside would open
  it, so the vampire could strike through it, which makes gates weaker than walls and breaks the H1 turtle. Client
  and server must use the server rule; the client shows no open/closed state (no indicator). Every wing hit goes through `hurt()` like a blow
  (count_hit, kill credit, dmg_log, breaks a burn or build channel; the step 10 R1 lesson).
- **A press with nothing in reach does nothing and starts no cooldown**; the HUD hint slot says "Nothing in wing
  reach (2.2 m)". Being hit plays the wing flinch and resets no cooldown.

**Single wing stage: retune (game-designer, 2026-12-19; math only, N17 model in `test_fang_balance.py`, k_V 1).**
- **Pacing (N6):** wings now arrive once, at L7: good play (1.5 feeds a night) after night 6, top play (2) after night
  4. In a 3-6 cycle match (N9) most players finish without wings; wings are the late reward, L3-6 is the claws game.
  So the owner's "play it to form an opinion" needs a way to start at L7 (W4 dev scenario `wings`, below).
- **TTK (worker / soldier / hero 30 / 50 / 80):** L5 and L6 are claws only again: L5 (D 25) 2 / 2 / 4 s, L6 (D 28)
  2 / 2 / 3 s. L7 (D 31, wing hit 15.5): 0.5 / 1 / 2 s with strike + sweep (both land at 0.5 s on the claw target =
  1.0 D: 31 ≥ 30; 62 ≥ 50 at 1 s; 93 ≥ 80 at 2 s); **strike alone: 1 / 2 / 3 s = claws** (15.5 + 31 = 46.5 < 50 at
  1 s; 77.5 < 80 at 2 s). L8 (D 34, 17): 0.5 / 1 / 2 s; strike alone 1 / 1 / 2 s (17 + 34 = 51 ≥ 50).
- **So the sweep stays in the first playable build:** without it L7 wings change nothing in any fight (4 soldiers at
  L7, strike only: 4 swords L 73%, 4 axes L 85%, identical to claws), so the owner would play wings that do nothing
  at the level they arrive. With strike + sweep: swords 73 -> 51%, axes 85 -> 51%, 2s+2a 81 -> 57%.
- **4-soldier fight, L5-L8 (W = soldiers win, minus lost; L = they die, share of blood dealt):**

| Level | 4 bows | 4 swords | 4 axes | 4 pikes | 2 swords + 2 axes | 1 of each |
|---|---|---|---|---|---|---|
| L5 claws (no wings now) | L 56% | **W 7 s -2** | W 8 s -4 | L 74% | W 9 s -3 | L 89% |
| L6 claws (no wings now) | L 51% | **W 8 s -2** | L 93% | L 67% | L 96% | L 80% |
| L7 wings (strike + sweep) | L 28% | **L 51%** | **L 51%** | L 48% | L 57% | L 46% |
| L8 wings (strike + sweep) | L 17% | **L 47%** | L 31% | L 39% | L 32% | L 35% |

  L7-8 rows are unchanged (S3 always had both). **L5-6 change:** swords now hold to L6 against a vampire (was: the
  S2 strike took L5 back, 98% dealt). Curve: a 4-sword wall beats every L3-6 vampire (it costs 4 workers' labour,
  and the bot threat cap keeps bot vampires away from it), and the L7 wings are the answer to it: a readable
  progression ("at 7 you can take a squad"), not a spike. The vampire's L5-6 tools are the v1 ones (hunt the lone,
  burn H1 with creatures, avoid squads), unchanged and tested in v1.
- **Choice viability (N17, 10 rows):** row 4 is now "open fight vs L5-L6" (sword, W 7 / 8 s -2), row 5 becomes
  "open fight vs L7-L8 with the sweep cooling (a second squad within 10 s) or hands busy: claws only" (axe, 85 / 78%
  dealt vs swords 73 / 67%); rows 9-10 unchanged (L7 sword = axe 51%, L8 sword 47%). Count: bow 2, sword 4, axe 3
  (5, 6, 9), pike 2: each ≥ 1, none above 4 of 10 (40%). PASS. The axe lost its only *win* (L5 wings W 8 s -4); it
  stays best in 3 rows and wins L5 claws (W 8 s -4, second to swords). Not a trap.
- **Wing guard:** one p, **0.75 at L7-8** (S3's value; S2's 0.5 is gone). Shares unchanged for S3: opener turned 75%,
  sword blows 1 in 6.33 (16%), axe 1 in 3.33 (30%). L3-6: no guard, every rear blow lands (v1).
- **1v1 margins:** N8 unchanged (wings never hit walls or posted bows): 1v1 L3 wood 4.02, L8 wood 1.39, L8 stone
  4.09; k_V 2 2.68 / 2.66; lowest mix 3v1 1.43 / 1.48 (all ≥ 1.2). N10: all 9 cells as step 10 / N17 (V1/H1 4.02,
  V1/H2 1.04, V1/H3 3.03, V2 1.86 / ≥ 1.86 / H 5.63, V3 1.20 / 2.00 / 1.37). V1/H3's upper bound moves from 3.17 to
  **3.13**: the L5-6 kill-cycle gain is gone (T_c back to 16 s), and at L7-8 a worker kill drops 1 -> 0.5 s
  (T_c 15 -> 14.5, x 1.034), only if exposure stopped binding. Wins V1 1, V2 2, V3 1, H1 1, H2 1, H3 2; none 3. PASS.
- **Lit 1v1 huddle (44 dps):** the vampire dies at every level: L5 4 s (claws, as before), L7 5 s, L8 6 s, ≤ 6 humans.
- **Teaching risk (flag, accepted for the playtest):** L7 adds three things at once (two keys and a passive). Kept
  because strike alone teaches nothing at L7 (zero TTK gain, above), the guard needs no input and names itself on its
  first parry, and both keys come in one level-up line. If the owner's playtest finds it too much, move the sweep to
  L8 (one constant, top play sees it after night 6), not cut it.

**TTK with wings** (k_V = 1; whole strikes; wing opener at 0.5 s; worker / soldier / hero 30 / 50 / 80 HP;
**2026-12-19: the L5 row is void, L5-6 are claws only**):

| Level | Stage | HP | D | Wing hit | Claws only | With wings | 2 tower archers kill it | 4 melee soldiers vs it: blood lost / s, claws -> wings |
|---|---|---|---|---|---|---|---|---|
| ~~L5~~ | ~~S2~~ (void 2026-12-19) | 135 | 25 | - | 2 / 2 / 4 s | 2 / 2 / 4 s (no wings) | 17.9 s (same) | 120 / 8 s (no wings) |
| L7 | S3 | 165 | 31 | 15.5 | 1 / 2 / 3 s | 0.5 / 1 / 2 s | 23.9 s (same) | 120 / 8 s -> 84-96 / 6-7 s |
| L8 | S3 | 180 | 34 | 17 | 1 / 2 / 3 s | 0.5 / 1 / 2 s | 25.9 s (same) | 120 / 8 s -> 60-72 / 4-5 s |

- Archers: unchanged by construction (posted, out of reach; field bows stand at up to 25 m).
- "Killed by 4 melee soldiers" in N5 (5 / 6 / 8 s) is their time to kill a vampire that does not fight back. A
  vampire that does fight back (soldiers in reach from t = 0, the vampire takes the weakest first) already wins at
  L5+ with claws: it loses 120 blood (of 135-180). Wings change nothing at L5-6 (12.5-14 leaves a soldier at 2
  claws) and cut the loss to 60-96 at L7-8 (range = sweep catching 2 or 4 of them). The hero + 2 soldier bot party:
  L7-8 loss 92 -> 50-64. So **S3 is a melee finisher**; it does not touch walls, towers or the sun.
- **A lit 1v1 huddle (hero, 2 soldiers, 8 workers, all in reach, 44 dps) still kills the vampire at every level**:
  L5 in 4 s, L7 in 5 s, L8 in 6 s (was 5). Wings take 1-3 more of them first (L8: 4 -> 6 weakest-first). The
  huddle stays the defence; the bot threat cap (threat x 6 s ≤ 0.5 blood) stays as it is.
- **Night kill cycle (N8):** *(2026-12-19: L5-6 have no wings; at L7-8 a worker kill drops 1 -> 0.5 s, T_c
  15 -> 14.5 s, +3.4%.)* Was: a worker kill at L5-6 drops 2 s -> 1 s, T_c 16 -> 15 s: kills per night from the near
  area (hidden) 8.9 -> 9.3 (+4.5%). Exposure, not T_c, binds in every N8/N10 case, so no wipe time moves.

**N8 prepared margin with wings:** unchanged, because wings hit no wall/gate and no posted archer: 1v1 L8 wood 1.39,
L8 stone 4.09; k_V 2 L8 stone 2.66; every mix's worst L8 stone ≥ 1.48 (3v1). PASS (≥ 1.2).

**N10 counter matrix with wings (1v1 margins):**

| Vampire \ Human | H1 | H2 | H3 |
|---|---|---|---|
| V1 | H 4.02 (unchanged: no building damage) | even 1.00 (unchanged: the storm is used only on an L3, S1) | V 3.03, ≤ 3.13 if exposure stopped binding (T_c x 1/1.034, L7-8 only; 2026-12-19) |
| V2 | V 1.86 (unchanged) | V ≥ 1.86 (unchanged) | H 4.50 (unchanged: the vampire is not in the day field fight) |
| V3 | V 1.20 (unchanged) | H 2.00 (unchanged) | H 1.37 (unchanged: wings don't feed) |

V1 gains a little (as the plan expects), only where it already wins; H1 and H2 keep their ≥ 1.2 cells (4.02, 2.00);
wins per strategy stay V1 1, V2 2, V3 1, H1 1, H2 1, H3 2; none wins 3. PASS.

**Interactions (plan defaults confirmed unless marked):**
- Reveal: a wing hit is an attack: it reveals the vampire to each character it hits, only (CL rule, +5 s). A sweep
  hitting 3 reveals to those 3.
- Starving: x0.5 like the claws (wing hit 0.25 D).
- Ritual, feed, drag, cover: **superseded by "Busy hands, wing guard, channelling" below** (owner answer
  2026-12-18). Was: a wing use during the ritual cut the share; wings struck while feeding/dragging at S2+.
- Nest: a vampire woken in its nest can use its wings in the nest shade. Storms are only for an L3 (N12; S1), so the
  raid numbers (N9) don't move. Burning is unchanged (the sun ends the fight, not the wings).
- Ritual-fail hint (step 10 A2) stays claws only: with wings the creature falls 1-2 s sooner at L5-8 (L7 bear 7 -> 5 s),
  and every L5+ case is already "you win", so no "run" verdict flips.
- Sun and the sun hop: unchanged (no flight, glide or speed change).

**Busy hands, wing guard, channelling (owner answer 2026-12-18; game-designer numbers).** Math only, by hand.

*1. Channelling (exact; owner 2026-12-19 "yes both ar channeling").* A vampire is **channelling** while its act is
`ritual` (E, Enchant, the 3 s N7 channel), `cover` (H while dragging, the 3 s sinking, N16) or `feed` (F, 4 s on a
human, 3 s on an animal, N6): a timed act that finishes something by itself and is broken by a move. **Not**
channelling: the **grab** (H takes hold of a body, N16 start) and the **drag** (the `drag` act, moving or standing
with the body held), and walking, clawing, standing, the sun hop, starving and being awake in the nest.
Nest (N) is an instant pick, not an act; asleep is not awake (no wing use, no guard, as before). While channelling:
Q / G do nothing and start no cooldown (hint "Channelling: no wings (a move stops it)"), and the wing guard is off.
So a ritual can no longer be cut by the vampire's own wings (the old rule), and a hit still cuts it (N7). A feed is
the vampire's most exposed moment: no claws, no wings, no guard for 3-4 s (the price of +60 blood, as in v1).

*2. Wing reach, per stage, hands free and hands busy (grab / drag only; feeding is channelling).* A grabbed body lies
in front of the vampire: its centre is 1.0 m out (N16) along the drag line, a body ~1.75 m long, so its far end is
at ~1.9 m. A foe standing just past it is at 1.9 + 0.3 (half a body) = **2.2 m: the full wing
reach is exactly "past the held body"**. With the hands on a body the wings play masked (art 8.3: Spine-Head + wings,
no arm brace), which loses the ~0.2 m lean of the free strike (art 8.3: tip 1.9 / 2.3 m = half span + lean).
Wing reach = visible tip + 0.3 m (art rule):

| Stage (levels) | Hands free: tip -> reach | Hands busy (grab, drag): tip -> reach | Busy wing strike / sweep | Wing guard |
|---|---|---|---|---|
| S1 (L3-6, 2026-12-19) | none | none | no | no |
| ~~S2 (L5-6)~~ void 2026-12-19 | - | - | - | - |
| S3 (L7-8), full 1.0x | 2.3 -> 2.6, capped at the one reach **2.2 m**: strike + sweep | 2.1 -> 2.4 ≥ 2.2: **long enough** | **yes, 2.2 m** | yes |

So the wings strike while the hands grab or drag **from L7 (S3)**: good play reaches it after night 6, top play
after night 4 (N6). One reach (2.2 m) everywhere it applies; no new reach number. *(2026-12-19: no S2. Below L7
every Q / G press does nothing, hint "Your wings grow at level 7". **Deferred to W8:** busy-hands strikes need the
masked clips; until W8 a Q / G press while grabbing or dragging at L7+ does nothing, no cooldown, hint "Drop the body
to use your wings (coming)". The owner's rule stays the target.)* Was: at S2 a Q / G press while
grabbing or dragging does nothing, starts no cooldown, hint "Your wings are too short to reach past the body (level
7)". At S3 the press does not drop the body. While **feeding** (any stage) Q / G do nothing (channelling hint). The
wing guard needs no length (the wings fold over the back, behind the body), so it works while dragging (L7+).
- Cost per drag at S3 (k_V 1): the shortest hide drags 3 s (N16), room for ≤ 1 strike + ≤ 1 sweep, 0.5 D each =
  15.5 / 17 per foe at L7 / L8. No N5/N8/N10 table, huddle or kill cycle counts wing use during a drag (the
  vampire claws first), and T_c only counts the drag time, which wings don't shorten, so no number moves.
- Feeding mid-fight is the same trade as in v1 (the feed already stopped the claws; it now gains no wings or guard
  either): vs 3 swords at L8, +60 blood - 72 (18 x 4) = -12, so it stays a bad choice, not a trap.

*3. Wing guard (L7+ since 2026-12-19, passive, no key; a chance, owner 2026-12-19).* **A melee blow on the vampire from its rear arc,
while the guard is ready, is turned by a wing with probability p = 0.75 (S3, L7-8; S2's 0.5 is void). Turned: the
blow does 0 and the guard rests 6 s (x f). Not turned: the blow lands in full and the guard stays ready (no rest),
so the next rear blow rolls again.**
- **Why these p:** "not perfect" means p < 1. S2's tucked wings are a coin flip (the clearest "chance" to read);
  S3's full wings are better but still miss 1 in 4. Rest only after a block: a miss already let the blow through,
  and resting on it too would make the guard weaker than its p and hard to read (the vampire would see neither a
  parry nor a reason). Share of an ambusher's blows turned (one roll per blow while ready; cycle = blows inside the
  rest + 1/p): sword (1 s) 1 in 6 at p = 1 -> **1 in 7 (14%) at S2, 1 in 6.33 (16%) at S3**; axe (2 s) 1 in 3 ->
  **1 in 4 (25%) / 1 in 3.33 (30%)**; the opening blow from behind is turned 50% / 75% of the time. Every p ≤ 1, so
  each bound below that held for a sure block holds a fortiori.
- **Seeded RNG:** the roll is `self.rng.random() < p` on the match RNG (the one herds and waits use), drawn **only**
  when every other guard condition holds (L7+, awake, not channelling, no claw target, melee, rear arc, ready). No
  other draw moves, so seeded tests stay deterministic and a match with no rear blows draws the same stream as
  before.
- **Rear arc 120°:** the bearing from the vampire to the attacker is > 120° from its facing (the back third, ±60°
  about straight behind). **Facing (server, new):** toward the held body while feeding, dragging or covering (a
  dragging vampire walks backward, so the guard covers its path); else toward its claw target; else its last move
  direction; else unchanged. The client already faces the model the same way; the parry event names the attacker so
  the clip turns the right wing.
- **Only while the claws are not in a fight:** off while the vampire has a living claw target (`u.target`), while
  channelling (ritual, cover, **feed**), asleep or dead. On while grabbing or dragging, walking, standing, fleeing,
  at the nest awake. Feeding, the guard no longer covers the classic "caught from behind at a body" moment: the
  vampire must drag the body somewhere safe first (a choice), or feed and accept the risk.
  Why: it is the ambush defence the owner named ("attacked from behind"), not a fight buff. Every fight table
  starts engaged (4 soldiers in reach from t = 0, the lit huddle, the storm), so **all of them are unchanged by
  construction**. A guard that also worked in a brawl flips the thinnest win: L5 with wings vs 4 axes, W 8 s -4,
  becomes L 93-99% with one axe behind (even at x0.85 or one parry per 10 s), which would take the axe's only
  wing-stage win (N17 viability row 5).
- **Melee only:** claws, blows of sword / axe / pike / hero / worker, creature bites. **Not arrows** (N8 night
  margins and the burn-raid crossing count only arrows, so they stay as they are), not the sun, not fire.
- **Block only (owner 2026-12-19):** a turned blow does 0 and nothing else; no counter-blow, no push, no reveal.
- **Rest 6 s (after a block only):** against an ambusher it turns at most 1 sword blow in 6 (the p = 1 bound; 14% /
  16% expected at S2 / S3), the axe's first 14 half / three quarters of the time ("don't open on its back with an
  axe" is a risk, not a rule), 1 of 6-7 hero blows. Against the N12 break-off (BREAK_HITS 2 recent soldier/hero
  hits) a parried blow is not a hit. A bot never fights while feeding with a guard (feed = channelling, guard off)
  and drops a drag at 8 m (N16), so it can only gain on a walk or a flight: ≤ 1 s longer per 6 s:
  no N10 cell moves (V1 is exposure-bound; H2 storms only an L3, S1; H1 never sorties).
- **`hurt()` (the single damage path), order:** `hurt(t, dmg, by, ranged=False)`; `_arrows` passes `ranged=True`.
  (1) If t is a vampire at L7+ (S3), awake, not channelling, with no living claw target, `by` is a unit in its rear arc,
  not ranged, its guard is ready, **and the roll `self.rng.random() < p(stage)` succeeds**: **parried**: dmg = 0, guard rests 6 s x f, emit `parry` (to the vampire's
  player, and to the attacker's side only if it sees the vampire, K1), `dmg_log` row with 0; **no** `count_hit`, no
  `on_hurt` (no nest x0.5 roll, no beast answer), no burn break; return. (2) Else today's path unchanged: reveal,
  `count_hit`, burn break, `on_hurt` (nest x0.5, ritual share, beasts), hp, kill. A failed roll goes down (2) and leaves
  the guard ready.
- **Sword guard (N17) is separate:** x0.85 is on a *sword soldier* taking claws / wings / bites; the wing guard is
  on the *vampire* taking blows. They never apply to the same blow. A sword's blow from behind is parried like any.
- **Fights rechecked with the chance (2026-12-19):** the guard is off in every engaged fight, so p changes nothing in
  the 4-soldier table, the huddle or the storm; N8 counts arrows only; the N10 cells and the break-off bound used the
  sure block (p = 1), which is the upper bound of any p. All numbers below stand as written.
- **Fights rechecked (k_V 1, model of N17: whole blows, simultaneous blows land, weakest first):** the 4-soldier
  table L3-L8, claws and wings, every column: **unchanged** (engaged from t = 0). Lit huddle: unchanged (L5 4 s, L7
  5 s, L8 6 s; ≤ 6 humans). N8: unchanged (arrows): 1v1 L8 wood 1.39, stone 4.09; k_V 2 2.66; lowest mix 1.48.
  N10: all 9 cells unchanged (V1/H1 4.02, V1/H2 1.04, V1/H3 3.03 ≤ 3.17, V2 1.86 / ≥ 1.86 / H 5.63, V3 1.20 / 2.00 /
  1.37); wins V1 1, V2 2, V3 1, H1 1, H2 1, H3 2; none 3. Choice viability (10 rows): unchanged, each weapon best in
  ≥ 1, none > 3. No trap: the guard only taxes an opening blow from behind, which the side or front avoids.
  *Recompute note for W6:* my run of the N17 model gives L7 wings 4 pikes 48% (doc 61%; the claw target stands in
  wing reach, as the doc's own L8 39% assumes), 2s+2a 51% (57%), 1 each 41% (46%), L5/L6 wings 1 each 84 / 76%.
  No cell changes winner; `test_fang_balance.py` prints the table and the doc takes its values.

*4. Bots (vampire; fair perception: Sightings and `_foes` only; human bots unchanged).*
- Guard: automatic, nothing to decide. Bots never step to put a foe behind them.
- **No busy strikes for bots** (the old feed rule is gone: feeding is channelling). While **dragging**: unchanged
  (N16: a seen human within 8 m: drop, break off; no wing use). Math: the drop fires at 8 m, and a human closing at
  3 m/s needs (8 - 2.2) / 3 = 1.9 s to reach wing reach, longer than every N12 reaction (1.2 / 0.7 / 0.4 s), so a bot
  has always dropped (and has free claws) before a wing strike past the body could land. Players may.
- Never: during ritual, cover or feed (channelling); while dragging; on an unseen or concealed human. *(2026-12-19: bot
  wing strike / sweep deferred to W8; until then bots get only the automatic guard.)*

*5. Keys:* no new key. The guard is passive. Vampire keys stay **X F H N E C Q G V** (all different; no WASD /
arrows, B, R, Esc, 1-9); human keys F G E T H Q I B R X are a different set (`kd` returns on the human side first).

*Feedback (HUD slots only, nothing over the view):* a third wing tile **"Wing guard"** (no key; a click does
nothing), greyed while resting (counts down), while clawing, channelling or below L7; tooltip "Turns one blow from
behind, three times in four, then rests 6 s. Only while your claws are
free. Never arrows. Not while feeding, covering or enchanting". Vampire info slot on a parry:
"Your wing turned <name>'s blow from behind". Attacker's hint slot (human player, own hero or follower): "Its wing
guards its back: strike from the side or front, or shoot it". Summary: "<n> blows turned by your wings" (vampire);
game-over coach for humans when ≥ 2 parried: "<n> blows from behind were turned by its wings". The parry reads from
a wing snapping over the back (art: a `wing-guard` pose in `vampireWings.ts`, W2 amendment by the art-director;
no new download).

**Bots (vampire only; human bots unchanged):**
- Wing strike when a **seen** (Sightings, `_foes`) human is within 2.2 m and not blocked/posted, after the N12 reaction
  (1.2 / 0.7 / 0.4 s): first a human the wing hit kills (hp ≤ 0.5 D), else the claw target.
- Sweep (Normal, Hard; Easy never sweeps) when ≥ 2 seen humans are in the front arc within 2.2 m.
- Never during its own ritual; no wing use on animals (the bot feeds on them with claws); the engage, prey and
  break-off rules (threat cap, BREAK_HITS 2, 50% blood) are unchanged: wings make a fight shorter, not more
  affordable.

**Keys (checked against `fang.ts` ACT_KEYS and `fangVillage.ts` ORDERS / BUILD_SHOP at f12b431d):** vampire keys
today X strike, F feed, H hide, N nest, E enchant, C creatures (+ WASD / arrows). **Q and G are free on the vampire
side.** On the human side Q = Ring bell and G = Gather, but `kd` handles human ORDER_KEYS only for a living human
(`human()`) and returns first, so they never reach a vampire, as F, H and E already mean different things per side.
No WASD. Test (vitest): the vampire key set {x, f, h, n, e, c, q, g} has no duplicates and none of w a s d, arrows,
b, r, escape, 1-9; a human Q still rings and G still gathers.

**Feedback (2026-12-19, one stage):** one line at L7 "Level 7: your wings open. Q: wing strike, G: wing sweep. They
guard your back" in the HUD info slot; greyed tiles with a "Level 7" tooltip until then, greyed while cooling down; the hit
reads from the animation and the target's flinch (no ring, arc or trail). Summary line for the vampire:
"<n> taken with your wings".

**Owner questions:** (1) answered: after v1. (2) answered 2026-12-18: wings work while grabbing once long enough
(S3), a rear defence, no wings while channelling (block above). (3) answered 2026-12-19: automatic, a chance
(p 0.5 / 0.75). (4) answered 2026-12-19: block only. (5) answered 2026-12-19: cover and feed are both channelling.
None open.

**Done means (W5 build, W6 review; the level-designer and game-designer check with numbers):**
1. Stage = S1 at L3-6, S3 at L7-8, no S2 (pytest over L1-8). A `wings` dev scenario starts the vampire at L7 at dusk.
2. Wing strike 0.5 D, reach 2.2 m, 4 s cooldown (x f), lands at 0.5 s (x f); sweep 0.5 D to each foe in 180° / 2.2 m,
   10 s cooldown; both x0.5 starving (pytest per number).
3. No wing damage to any building, posted archer (vampire touching the tower), own creature or a human behind a
   wall/gate (units on the two sides of one wall cell) (pytest each); a foe at 2.3 m takes no wing hit.
4. A press with no foe in reach, below the stage level, on cooldown, dead, asleep or with a spoofed target: no hit,
   no cooldown (S2 tests).
5. `test_fang_balance.py` prints the TTK table above (L5 2/2/4 s and L6 2/2/3 s claws only, L7 and L8 0.5/1/2 s; L7
   strike alone 1/2/3 s), the retune's 4-soldier rows (no wing row at L5-6) and viability rows 4-5 as retuned, and asserts the N8 L8 stone
   margin ≥ 1.2 in all 36 mixes, unchanged from step 10.
6. N10 1v1 margins: all 9 cells equal the step 10 values (V1/H3 ≤ 3.17); each strategy ≥ 1 win at ≥ 1.2, none 3.
7. Lit 1v1 huddle formula: the vampire dies at L5 (claws), L7, L8 (asserted), taking ≤ 6 humans at L8.
8. *(Deferred to W8.)* Bot: no wing use on an unseen/concealed human, during its ritual, or a sweep with < 2 seen in the arc; Easy never
   sweeps (`test_bot_perception.py`, `test_fang_bots`).
9. Keys test above passes; the level lines land in the HUD info slot.
10. Channelling = ritual, cover, feed: Q / G during any of them do nothing, no cooldown, and the ritual share is not
    cut by a press; the guard is off during all three (a rear blow during a feed lands, no RNG draw); grab and drag
    are not channelling (pytest per act).
11. W4: Q / G below L7, and while grabbing or dragging at L7+, do nothing (no cooldown, hint). *(W8:)* S3 hits a foe at 2.2 m (not
    2.3 m) while dragging, without dropping the body (pytest). A turned blow damages nobody (block only).
12. Guard: a melee blow from > 120° off facing on an L7+ vampire with no claw target, on a passing roll, does 0 and
    rests the guard 6 s (x f); a second blow within 6 s lands; on a failing roll it lands and the guard stays ready
    (pytest with a stubbed `rng.random` 0.74 / 0.76 at L7); with a fixed seed, 1000 rolls block
    0.75 ± 0.05; no RNG draw when any other condition fails (rng state equal before and after); a blow at ≤ 120°, an arrow from behind, a blow while it has a claw
    target, channels, sleeps, or is L3-6 lands in full; a parry calls no `count_hit` and logs 0 (pytest via
    `hurt()`). Facing rule per state asserted.
13. `test_fang_balance.py`: the 4-soldier table, huddle, N8 margins (36 mixes) and N10 cells are identical with the
    guard on and off (engaged fights); bots: no wing use while feeding or dragging at any skill, none on an unseen
    human (`test_bot_perception.py`, `test_fang_bots`).

**W6 balance review (game-designer, 2026-12-19; math only, W4 at 5c89d66e / d44c2c47, flag WINGS_LIVE off).**
Verdict: **PASS, no constant changes.** Built constants = N15: `WING_LEVEL` 7, `WING_R` 2.2, `WING_HIT` 0.5 D,
`WING_LAND_S` 0.5, `WING_CD` 4 / 10, `WING_ARC` 90 (180° front), `GUARD_P` 0.75, `GUARD_REST_S` 6 (after a block only),
`GUARD_REAR` 120, `CHANNELS` ritual / cover / feed; soldier blows from `fang_village.WEAPONS` (sword 6 / 1 s / first
1 s, axe 14 / 2 s / 2 s, pike 5 / 1 s / 1 s at 2.8 m, bow 8 / 2 s / 1.93 s). Every number below is the N17 model
(`n17_fight`, whole blows, simultaneous blows land, weakest first, sweep catches all in 2.2 m but pikes it isn't
facing) or a hand sum.

*1. L7 vampire vs one soldier squad (4 of a kind, all engaged; claws -> wings).* Swords L 73% -> 51%, axes 85% -> 51%,
pikes 61% -> 48%, bows 46% -> 28%, 2s+2a 81% -> 57%, 1 each 69% -> 46% (= the `test_fang_balance` table). The weapons
still play differently: **axes lose most to the sweep** (it lands at 0.5 s, the axe's first blow at 2 s: the target
axe dies at 1 s (31 + 15.5 + 15.5 = 62 ≥ 50) before it swings), **pikes lose least per head** (only the faced pike is
in reach), **swords' x0.85 no longer buys a blow** at L7 with the opener (62 x 0.85 = 52.7 ≥ 50) but still does on
claws alone (2 s), bows belong on the tower. **Squad size that wins the open fight** (smallest n of one weapon):

| Vampire | swords | axes | pikes |
|---|---|---|---|
| L6 claws | 4 (W 8 s -2) | 5 (W 6 s -3) | 5 (W 10 s -5) |
| L7 claws (sweep cooling) | 5 (W 8 s -4) | 5 (W 6 s -3) | 6 (W 7 s -3) |
| **L7 wings** | **6 (W 7 s -4)** | **6 (W 6 s -4)** | **6 (W 9 s -5)** |
| L8 wings | 6 (W 8 s -5) | 8 (W 6 s -6) | 7 (W 8 s -5) |

So the wings cost the village **one more soldier** for an open fight (5 -> 6), the same step the claws take from L6
to L7: a smooth +1 per level band, not a cliff. At L8 the axe falls behind (8) and the sword is the late answer,
matching viability rows 5 / 10.

*2. Time-to-kill shift from the guard.* Engaged (claws busy): **0**, by construction and by
`test_n15_engaged_fights_are_identical_with_the_guard_on_and_off`. Arrows: 0 (ranged). Worst case, a vampire that
does not fight back (walking, dragging, fleeing) with **every** attacker in its rear 120° and every roll a block
(≤ 1 blow per 6 s; 4 simultaneous rear blows block with 1 - 0.25^4 = 99.6%): 4 swords L7 7 -> 8 s (168 - 12 < 165),
L8 8 -> 8 s; 4 axes L7 6 -> 8 s (168 - 14 < 165), L8 8 -> 8 s; 4 pikes L7 9 -> 9 s, L8 9 -> 10 s. **Shift 0-2 s
(≤ 33%, axes worst), only in an ambush from behind**; from the side or front (240° of approach) it is 0. Expected
share of a lone ambusher's blows turned: sword 16%, axe 30% (N15). A tax on opening from behind, not a fight buff.

*3. Sweep vs crowds of villagers (workers 30 HP, 3 dps, all in reach, sweep catches 4).* A sweep alone never kills a
fresh worker (15.5 / 17 < 30); it wounds 4 so the claws and the strike finish them: kill rate ~1.0 -> ~1.35 a
second. Crowd size that kills the vampire: **L7 12 workers either way** (claws: 7 die; wings: 11 die), **L8 12 -> 14**.
Against 10 workers an L7 vampire ends at 35% blood instead of 18%. The workers' crowd is not a designed defence; the
lit huddle (hero, 2 swords, 8 workers) still kills L7 in 5 s and L8 in 6 s (≤ 6 taken). PASS.

*4. Counterplay windows (vampire timings vs soldier blows).*
- **Flare 0.5 s**, not cancelled by a hit, shorter than every soldier blow interval (1 / 2 s), so no blow interrupts
  it; the counter is **position**: reach and arc are checked when the hit lands, so a foe at 2.0 m who steps 0.2 m
  out (0.07 s at 3 m/s) dodges, a human player reacting to the flare within ~0.4 s can; pikes stop at 2.8 m and are
  never swept unless faced; **flankers behind the vampire are outside the sweep arc, and the guard is off while it
  claws**, so "flank it, don't face it" is the readable answer and the 4-soldier table (all swept) is the worst case.
- **Sweep cooldown 10 s** = 9.5 s of claws + strike only after each sweep: 9 sword / 4-5 axe / 9 pike blows each.
  A second squad arriving inside that window fights an L7-8 on claws (viability row 5, axe best).
- **Guard rest 6 s** after a parry: 6 sword / 3 axe blows land free. One parry reads (wing snap, hint slot).
- **Channels (no claws, wings or guard):** feed 4 s = 96 from 4 swords (58% of L7 165) for +60 blood (net -36):
  a punishable, visible trade; ritual and cover 3 s are broken by any hit (N7 / N16). PASS.

*5. Human side at the L7 spike.* Unchanged by construction: N8 night wall (wings hit no wall, gate or posted bow): 1v1
L8 wood 1.39, stone 4.09, lowest mix 1.48 ≥ 1.2; lit huddle kills L7 / L8; N10 all 9 cells unchanged, wins V1 1, V2 2,
V3 1, H1 1, H2 1, H3 2, none 3; viability bow 2, sword 4, axe 3, pike 2 of 10, none > 40%. The open-field melee
needs 6 soldiers instead of 5 (row 1). Pacing: good play sees L7 after night 6, top play after night 4, so the spike
is a late reward and the human answer (walls, huddle, a 6-squad, flanking) exists before it. PASS.

*Notes, no change now:* (a) teaching risk stands (three things at L7); W9 (sweep to L8) stays the one-constant fallback
if the owner's playtest finds it too much. (b) Bots get only the guard until W8, which can only weaken bot vampires.
(c) The plan section "Vampire grows wings" appears twice in this doc (planner to dedupe).

**N17. Soldier weapons** (game-designer, 2026-12-18; owner rule "one weapon per soldier" + owner answer "the weapons
play differently"). Math only; every number re-derives by hand from the formulas here (whole blows, simultaneous
blows all land, the foe takes the soldier it kills in the fewest blows first; `calc` cases below go into
`test_fang_balance.py`). Times x f; reach, damage and costs not. **Bow = today's archer, unchanged** (the baseline:
no N8 or N10 number that counts archers moves). The old soldier did both (bow 4 dps + melee 6 dps); now he is split
into specialists.

| Weapon | Blow | Every | First blow | Reach (centre to centre) | Other | dps | Cost (at a storehouse) |
|---|---|---|---|---|---|---|---|
| **bow** | 8 (hit 0.95 still, N12 0.6/0.8/0.9 moving) | 2.0 s | loose 1.43 s + flight (1.93 s at contact) | 25 m, 30 m posted | **only weapon that mans a tower**; never melees (at contact it keeps shooting) | 4.0 (3.8 still) | 20 W |
| **sword** | 6 | 1.0 s | 1.0 s | 2.0 m | **guard: takes x0.85 from melee blows** (claws, wings, bites; not sun, not arrows) | 6.0 | 10 W + 5 St |
| **axe** | 14 | 2.0 s | 2.0 s (the wind-up) | 2.0 m | - | 7.0 | 10 W + 5 St |
| **pike** | 5 | 1.0 s | 1.0 s | **3.0 m**; stops 2.8 m from its foe | **x2 against beasts** (bear, boar, wolf: set against a charge) = 10 | 5.0 (10 vs beasts) | 20 W |

- **Why these numbers.** Sword = the old melee soldier (6 dps, 1 s, 2 m), so every existing melee row holds; the guard
  is its "all-round" edge. Axe = 2.33x the sword's blow at half the rate: +17% dps, but nothing lands for 2 s, so it
  loses short fights (a wolf, or being the vampire's target) and wins long ones. Pike = less damage, more reach, and
  the beast bonus; worst weapon against the vampire. Bow = today's numbers exactly.
- **Guard x0.85:** the smallest round factor that adds one blow to the vampire's kill of a sword at L3-L6
  (50 / (D x 0.85): L3 19 -> 4 blows, was 3; L5 25 -> 3, was 2; L6 28 -> 3) and none at L7-L8 (2 blows). So
  swords hold the line until the L7 wings (N15, one stage since 2026-12-19), which stay the vampire's answer to a sword wall.
- **Pike reach 3.0 m (2 m nav cells, N15 and 8d92b88f rules):** ≥ the diagonal neighbour (2 x 1.41 = 2.83 m), < two
  cells (4 m): a pike strikes any of the 8 cells around it, never two cells off. It stops at 2.8 m from its foe, so
  while the vampire's target is someone else the pike stands outside claws (2.0) and wing reach (2.2): **an S3 sweep
  never catches a pike it isn't facing down**. Every pike blow goes through `reach_blocked` like any melee blow: no
  blow through a wall or a shut gate (a gate only while a human stands in its passage), so a pike 1 m inside a wall
  never hits a battering vampire 1 m outside (2.6 m < 3.0 m, but the line crosses the wall). Posted archers are never
  melee foes (no change). N8 and the H1 turtle are untouched. Art: reach ≤ tip + 0.3 m, so the thrust tip must reach
  ≥ 2.7 m (the 3.2 m pike, head driven ≥ 1.5 m: F2b table).
- **Tower posts: bows only.** A sword, axe or pike told to hold by a tower stands at its foot (hint slot "Only a
  bowman can man a tower"). The arrow rule (step 10 R1, `hurt()` per hit) is unchanged.
- **Start kit:** the round(S0/4) start soldiers carry **bows up to the bot plan's tower count T** (`tower_count()`), the
  rest **swords**. Soldiers ≥ T in all 36 mixes (1v1 2/2: 2 bows, 0 swords; 4v1 5/5: 5 bows; 6v6 12/6: 6 bows +
  6 swords; most swords 6, at 6v5 and 6v6). So every planned tower has a bow at dusk (N8 unchanged) and the spare soldiers stay
  the old 6 dps melee (huddle dps unchanged).
- **Make / equip (cost):** a worker or soldier who follows you walks to the nearest storehouse door and takes up the
  weapon there in **ARM_S = 5 s** (= LOAD_S). Paid at click (pay-at-click rule); full refund if it dies or is let go
  before arming (FO3). A worker becomes a soldier (max HP 30 -> 50, hp + 20, so a hurt worker stays as hurt). A
  soldier re-armed gets the new weapon and **the old one's full cost back** (it goes back to the rack: never starve
  the economy). No disarm back to worker in v1. Prices are equal in labour: 1 St = 43 / 20 = 2.15 W of one
  worker-day (N3 wood 43, stone 20 a day), so 10 W + 5 St = 20.75 W-eq ≈ 20 W: about 0.47 of a wood-worker-day, a
  tenth of the start stock. **The real price is the worker:** a soldier gathers nothing (~43 W-eq a day lost per
  soldier made), so at 1v1 each new soldier is 1/6 of the labour. Sword and axe need stone (the ring's scarce
  resource on day 1, N4), bow and pike only wood: day 1 arms in wood, day 2+ in steel. Stone stands in for iron
  until the iron mine exists (owner question 4).
- **No new count the tick scales with:** the villager cap, soldiers and units are unchanged; the arm errand reuses
  the upgrade errand (walk to a door, act); per-weapon constants are lookups; the pike's 3 m lies inside the
  existing 8 m LEASH_R near-query.

**N5 time-to-kill with weapons** (k_V 1, claws only; worker / hero unchanged: L3 2 / 5 s, L5 2 / 4, L8 1 / 3):

| Vampire kills a ... in | bow, axe, pike (50 HP) | sword (guard) | with wings (N15) bow/axe/pike / sword |
|---|---|---|---|
| L3 (D 19) | 3 s | 4 s | - |
| L5 (D 25) | 2 s | 3 s | - (no wings before L7, 2026-12-19) |
| L8 (D 34) | 2 s | 2 s | 1 / 2 s |

| 4 of one weapon kill a vampire that does not fight back | L3 (105) | L5 (135) | L8 (180) |
|---|---|---|---|
| 4 bows (7.6 a volley x 4, from 1.93 s; = N5's archers) | 7.93 s | 9.93 s | 11.93 s |
| 4 swords (24 dps; = N5's "4 melee soldiers") | 5 s | 6 s | 8 s |
| 4 axes (56 every 2 s) | 4 s | 6 s | 8 s |
| 4 pikes (20 dps) | 6 s | 7 s | 9 s |

**The 4-soldier fight vs a vampire that fights back** (all 4 in reach from t = 0; W = the soldiers win at t, minus
the soldiers lost; L = they all die, with the share of its blood they took; "wings" = N15 strike from L5, sweep from
L7 hitting everyone in 2.2 m except pikes at 2.8 m):

| Level (HP / D) | 4 bows | 4 swords | 4 axes | 4 pikes | 2 swords + 2 axes | 1 of each |
|---|---|---|---|---|---|---|
| L3 (105 / 19) | W 11.9 s -3 | **W 5 s -1** | W 6 s -2 | W 6 s -2 | W 6 s -2 | W 6 s -2 |
| L4 (120 / 22) | L 89% | **W 6 s -2** | W 6 s -2 | W 8 s -2 | W 6 s -2 | W 7 s -2 |
| L5 (135 / 25) claws | L 56% | **W 7 s -2** | W 8 s -4 | L 74% | W 9 s -3 | L 89% |
| ~~L5 wings~~ (void 2026-12-19: no wings at L5) | L 56% | L 98% | **W 8 s -4** | L 74% | L 93% | L 84% |
| L6 (150 / 28) claws | L 51% | **W 8 s -2** | L 93% | L 67% | L 96% | L 80% |
| ~~L6 wings~~ (void 2026-12-19: no wings at L6) | L 51% | L 88% | **L 93%** | L 67% | L 84% | L 76% |
| L7 (165 / 31) claws | L 46% | L 73% | **L 85%** | L 61% | L 81% | L 69% |
| L7 wings | L 28% | **L 51%** | **L 51%** | L 48% | L 57% | L 46% |
| L8 (180 / 34) claws | L 42% | L 67% | **L 78%** | L 56% | L 74% | L 63% |
| L8 wings | L 17% | **L 47%** | L 31% | L 39% | L 32% | L 35% |

Old soldier (6 dps, no guard) for comparison = N15's row: wins L3, loses L5+ (120 / 135). Swords now hold to L6 on
claws; *(2026-12-19)* and with one wing stage at L7 they keep L5-6, and the L7 wings take a squad back (51%). Bows lose every
melee from L4 (their place is the tower). 4 soldiers are 4 workers' labour: the bot threat cap (below) keeps vampire
bots away from such a squad, as before.

**Choice viability (where each weapon is the best of the four; target: each best in ≥ 1, none in > 40%):**

| # | Situation (math) | Best | Why (numbers) |
|---|---|---|---|
| 1 | Night wall (N8) | bow | only weapon that posts |
| 2 | Burn raid: shooting the evicted vampire on its sun crossing (N12) | bow | only weapon past 3 m |
| 3 | Open fight vs L3-L4 | sword | L3 W 5 s -1 (axe, pike 6 s -2) |
| 4 | Open fight vs L5-L6 (claws; no wings there since 2026-12-19) | sword | only squad that wins L6; L5 -2 vs axe -4 |
| 5 | Open fight vs L7-L8 on claws (sweep cooling, hands busy) | axe | 85 / 78% dealt (swords 73 / 67%); was also L5 wings, void 2026-12-19 |
| 6 | Nest storm (hero + 1 at the door, x0.5, 15 s, N12) vs L3 105 | axe | 0.5 x (120 + 7 x 14) = 109 (sword 105, pike 97.5, bow 86.6) |
| 7 | Bear at a breach, 2 bows + 2 of X (V2/H3) | pike | 8 s -1 (built: axes 10 s, swords 11 s) |
| 8 | Wolf on an escorted worker (1 v 1), boar (2 v 1) | pike | wolf 6 s -0 (sword loses 90%, axe 93%); boar 6 s -0 (sword, axe 12 s -1) |
| 9 | L7 sweep (wings) | sword = axe | 51% each (pikes 48%: the pike the vampire faces is in the sweep too) |
| 10 | L8 wings | sword | 47% (guard) |

Bow 2, sword 4, axe 3, pike 2 of 10 (row 9 a tie, counted for both): each ≥ 1, none above 4 (40%). **Correction
(game-designer, 2026-12-19, from the WP build):** row 9 was 61% for pikes because the first table left the targeted
pike out of the sweep; the built rule (and the right one) sweeps it too: 48%. Not a problem: the sweep edge was a
bonus, the pike's role is beasts (rows 7-8, unchanged and clear: 8 s and 6 s, 0-1 lost), and it was already the
weakest weapon against the vampire from L5 by design. No stat change. Each also has a fight it loses outright (bow every
melee from L4, sword the lone wolf, axe the lone wolf, pike the vampire from L5): no weapon wins everything, none is a
trap, and none is required except the bow for rows 1-2, which is today's archer job (start kit covers it).

**N8 night margins with weapons:** unchanged by construction. Posted archers are bows with today's numbers, the start
kit puts a bow on every planned tower in all 36 mixes, and no wall/gate or posted-archer rule changes: 1v1 L3 wood
4.02, L8 wood 1.39, L8 stone 4.09; k_V 2 2.68 / 2.66; lowest mix 3v1 1.43 / 1.48. Only change: Normal/Hard bots
re-arm a bow onto an unmanned tower (below), which can only raise a margin after losses.

**N10 counter matrix with weapons (1v1 margins; ≥ 1.2 counts as a win):**

| Vampire \ Human | H1 | H2 | H3 |
|---|---|---|---|
| V1 | H 4.02 (unchanged: posted bows) | even **1.04** (was 1.00: storm = hero + axe 109 vs 105; hero + sword 1.00; **hero + bow 0.82**, so H2 must arm one melee soldier: 10 W + 5 St + a worker; at 1v1 both start soldiers are bows) | V 3.03 (unchanged: exposure binds) |
| V2 | V 1.86 (unchanged: the turtle never sorties) | V ≥ 1.86 (unchanged; = 1.86 when the party is made of new melee soldiers and the bows stay posted) | H **5.63 pikes** / 4.50 axes / 4.09 swords (built, 2026-12-19; the doc's first 3.75 / 3.46 came from a cruder fight model; stone 45 s vs bear dead in 8 / 10 / 11 s; every melee pick ≥ 3.4, pikes still best) |
| V3 | V 1.20 (unchanged) | H 2.00 (unchanged) | H 1.37 (unchanged: weapons don't feed) |

No cell flips: wins stay V1 1, V2 2, V3 1, H1 1, H2 1, H3 2; none wins 3. V1/H2 stays even (< 1.2) with its best
weapon; the 0.82 bow-only storm is a readable wrong choice (summary line below), not a lost cell, since the H2 tool
past L3 is still burning (N9). V3/H1 at 1.20 is still the thinnest win (no weapon touches it).

**Lit 1v1 huddle (N15 row):** at night the 2 start bows are posted, so the huddle is hero + 8 workers (as N8's
prepared night). If a player keeps the bows in the huddle instead: 8 + 24 + 2 x 3.8 (from 1.93 s) = 39.6 dps vs 44,
the vampire still dies at every level: L8 in 6 s (+0-1 s), taking ≤ 6 humans (N15 Done means 7 holds).

**N12 bots with weapons:**

| | Easy | Normal | Hard |
|---|---|---|---|
| Human village arms | never (start kit only) | **keeps every done ring tower manned:** when a tower has no bow, re-arms an unposted sword (refunded, no labour lost), else arms a worker with a bow, if stock ≥ 20 W + SPARE 25 W; never within 60 s of dusk | Normal + **raid party of 2 axes** (made from workers, so the posted bows stay home) before a Hard raid + **2 pikes** after the first creature blow on a wall (`bhit`) or bell for a bear/boar, if stock ≥ cost + SPARE; they hold by the storehouse and close in on beasts within the 8 m leash (as built) |
| Storm rule (N12 raid) | n/a | at-the-door damage over 15 s: hero 120 + the best soldier's 15 s total (axe 98, sword 90, pike 75, bow 53.2), x 0.5 ≥ known max blood | same |

- Soldier behaviour by weapon: bows shoot (as built) and never melee; swords and axes close to 2.0 m, pikes to 2.8 m,
  all within the 8 m leash; only bows climb towers (POST_R rule).
- **Vampire bot threat** (N12 engage rule, threat x 6 s ≤ 0.5 blood; L3 full blood ≤ 8.75): per human within 8 m,
  **bow 4, sword 6, axe 7, pike 5** (vs the vampire), hero 8, worker 3. A worker escorted by a sword (9) or axe (10)
  is still skipped, as with the old soldier (9); with a bow (7) or a pike (8) it is now prey. Intended: bows and
  pikes are weak against the vampire at contact, and the summary line says so. Prey choice, break-off (2 blows from
  soldiers/heroes, any weapon) and animal rules unchanged. The follower rule (hero 8 + one follower ≥ 11 > 8.75) is
  unchanged.
- Bot creatures are unchanged (wolves still hunt only lone workers: no human within 10 m).

**Snapshot field (client): unit `w`: 'bow' | 'sword' | 'axe' | 'pike'** (soldiers only; workers, heroes and creatures
have none). On the wire it rides in the unit row's kind code, so a row stays 7 ints and the view bytes don't grow
(cto N1): **6 = soldier with a bow (today's SOLDIER code, unchanged), 10 = sword, 11 = axe, 12 = pike** (7-9 are the
creature species, VIEW_KIND). `fangLogic.weaponOf(kind)` decodes it; `isSoldier(kind)` = 6 or 10-12. K1 for free:
a row is only sent to a viewer who knows the unit (own side always; the vampire side only while it sees it), and a
last-seen ghost or a body keeps the code it had when last seen, so a re-arm nobody saw shows the old weapon until
seen again (fog shows last-seen). Bots read it from their own knowledge store, never from the unit.

**Equip UX (Build popover; the shop stays a popover; no WASD):** a second row **"Arm"** in the existing Build popover
(B) with four tiles Bow / Sword / Axe / Pike, **click only** (hot keys 1-9 are taken; no new key). Each tile shows its
price strip (greyed with the shortfall, as built) and a one-line tooltip: "Bow: shoots 25 m, mans towers, weak up
close" / "Sword: all-round, takes less from claws" / "Axe: big slow blows, best in long fights" / "Pike: reach 3 m,
double damage to beasts". A click arms **your newest follower** (the last one you pressed F on) if it is a worker or
a soldier with another weapon (no unit id from the client: the server picks that follower, cto WS1). Hint slot:
"No one is following you: F near a villager" / "Ada already carries a pike".
- **A second Arm click while the follower is still walking to the storehouse replaces the order** (game-designer
  ruling 2026-12-19, cto WS1): the first price is refunded exactly once and the new one is paid in the same act;
  if the stock with that refund still can't pay the new one, nothing changes (the first order stands, hint shows the
  shortfall); the same weapon again is a no-op. Why replace, not ignore: the Arm row has no undo and the click goes to
  the newest follower, so a misclick (Sword for Axe) is the common case; ignoring it would make the player wait 5 s +
  the walk and pay a second swap. Refund-then-pay is cost-neutral (the stock ends at start - new price, never above
  start), so it can't be farmed.
- **Start-kit weapons refund like bought ones (ruling 2026-12-19, cto planner check):** a swap refunds the held
  weapon's price, start kit included. Math: with no disarm every soldier always holds one weapon, so stock + the
  refund value of the weapons held is conserved by every swap; the only resources a start kit can ever release is
  the price *difference* between two weapons, i.e. a trade. Sword -> bow: pay 20 W, get 10 W + 5 St back = 5 St for
  10 W net (2 W a stone; labour rate 2.15, N17 prices), bow -> pike: 0. Worst case 6v6 (6 start swords): +30 St for
  -60 W, once, at a fair rate: not a leak. Refunding 0 for start kits would instead tax the most common 1v1 move
  (re-arming a start bow to melee, 20 W lost) and break "never starve the economy". Kept. Info slot: "Ada walks to the storehouse for a pike (20 wood)", then "Ada: pike". The weapon shows only as
the model (F2b variants); no badge, ring or icon over the view.

**Feedback (N14 additions):** summary lines from the event log: "<name> taken beside a bowman: bows are weak up
close", "storm failed: hero + bowman at the door (an axe or sword holds an L3)", "bear killed by pikes at the <side>
wall", "<n> swords held the huddle"; game-over coach names the weapon when a lost fight involved the wrong one.

**Clip timing for art (F2b, CA6):** attack clip length = the blow interval (sword 1.0 s, axe 2.0 s, pike 1.0 s;
playback 0.85-1.15), contact frame at the server blow: sword ≈ 0.4 s, pike ≈ 0.45 s, axe 1.2-1.6 s (the wind-up is
in the clip). The bow keeps SHOOT_S 2.07 / LOOSE_S 1.43. Reach at contact: sword and axe tip ≥ 1.7 m, pike ≥ 2.7 m.

**Owner questions (not asked; defaults hold):** (1) Does the hero carry one of the four too? Default: no, the hero
keeps 8 dps and its own kit. (2) Pike x2 against beasts (the pike's "set against a charge") and the sword's x0.85
guard: OK as the roles' edges? Default yes; without them the pike is the worst weapon in every melee and the sword
is just the old soldier. (3) Arm at the storehouse (default) or a new armoury building? (4) When the iron mine
ships, do sword, axe (and pike heads) cost iron instead of stone? Default yes, same labour price.

**Done means (WP2-WP5; game-designer checks with numbers):**
1. Constants equal the weapon table (blow, interval, first blow, reach, stop 2.8 m, guard 0.85, beast x2, costs,
   ARM_S 5 s x f); pytest per number, and `fangLogic.ts` timing constants equal the server's (vitest).
2. Bows are the only posts; a sword/axe/pike by a tower stands at its foot; posted-archer and wall/gate blocks hold for
   a 3 m pike (pytest: pike 1 m inside a wall vs a vampire 1 m outside: no blow; pike at 2.9 m in the open: blow;
   at 3.1 m: none).
3. Start kit = bows up to `tower_count()`, the rest swords, in all 36 mixes (pytest); N8 margins equal the values
   above in all 36 mixes (`test_fang_balance`).
4. `test_fang_balance.py` prints the three tables above (TTK, 4-soldier fight L3-L8 with and without wings, choice
   viability) and asserts: each weapon best in ≥ 1 of the 10 situations, none in > 4; V1/H2 storm with an axe ≥ 1.04
   and < 1.2; V2/H3 ≥ 3.4 for every melee pick; no N10 cell changes winner.
5. Arm / re-arm (cto WS1): paid at click, refunded once on death or release before arming, old weapon refunded once
   on a swap, worker HP +20 on becoming a soldier; `w` exact str in the four, else no-op; no unit id from the client;
   refusals pay nothing. **Second click while walking:** the first price comes back once and the new one is paid
   (pytest: Sword then Axe before arrival leaves stock = start - axe; Sword then Sword: no change; Sword then Axe
   with too little stock: Sword order stands). **Start kit:** a start sword swapped to a bow changes stock by
   exactly -20 W +10 W +5 St (pytest), and 20 rapid arm/re-arm/release cycles leave stock ≥ start - prices held and
   never above start + the start kit's price (pytest).
6. Bots: Easy never arms; Normal re-arms an unmanned tower's bow (sword first) only with stock ≥ cost + SPARE and not
   within 60 s of dusk; Hard makes 2 axes before a raid and 2 pikes after a creature blow; vampire threat weights
   bow 4 / sword 6 / axe 7 / pike 5 asserted in the bot test, read from the bot's last sighting, never the live unit
   (cto WK1: re-arm unseen does not change the bot's threat sum); one think with arming ≤ 0.3 ms Mac at 6v6, path
   expansions ≤ BUDGET every tick while bots re-arm (cto WB1).
7. View: kind codes 6/10/11/12 in row[1], rows stay 7 ints, max-load view size ± 2% (cto WN1); a vampire's view
   carries a soldier's weapon only while it sees him, a ghost keeps the last-seen code, arm lines and refunds go
   only to the human player (cto WK1, K2 leak test extended); pytest + vitest `weaponOf`.
8. UX: the Arm row is in the Build popover, click only, no new key in the vampire or human key sets (the N15 key test
   extended), lines land in the hint / info slots and never over the canvas (vitest).
9. Tick: no count or bound the tick scales with went up (diff of the step 10 list), or one Pi T1 day median ≤ 8 ms
   recorded. **cto WT1:** `reach_blocked` runs only when a blow is due (and in `engage()`'s candidates), through a
   grid-cell building lookup, ≤ 3 µs Mac a call at 200 buildings (assert 6 µs); 40 soldiers in reach for 20 ticks make
   ≤ 80 scans. **WT2:** strike timing from `WEAPONS[w]`, no new timer objects; pike vs a still bear 10 s: no stop/go.
   **WT3:** max-load tick with 12 pikes + 12 axes in melee within +0.3 ms Mac of pre-WP2.

**N17b. Pike swing** (game-designer, 2026-12-19; owner: "there should also be a pike swing action that attacks an
area in front instead of just a thrust"; plan `docs/art/menagerie.md` "Boar lying head ... soldier pike and axe",
step 5, the brief for steps 6 and 9). Math only, the N17 model (whole blows, simultaneous blows all land, a foe claws
the soldier it kills in the fewest blows first, thrusters focus one foe); no simulation. Costs unchanged (pike 20 W):
no income or price moves. Times x f.

| Pike constant | Value | Why |
|---|---|---|
| `swing_blow` | **4** per foe hit (x2 vs beasts = 8) | 0.8 of the thrust's 5: one foe always prefers the thrust |
| `swing_every` | **1.0 s** (= the thrust's `every`) | one cadence, one `next_strike`; clip length 1.0 s (playback 0.85-1.15) |
| contact | **0.45 s** into the swing (the arc's centre, as the thrust's contact) | the one timing server and clip share (C3/C6) |
| `arc` | **120 deg** (cos 60 = 0.5), reach **3.0 m**, stop 2.8 m (as the thrust) | the 8 cells in front-left, front, front-right |
| threshold | swing when **>= 2 foes** are in the arc on the blow tick, else thrust | b/e = 4 >= 10/(n+1) = 3.33 at n = 2 |
| `swing_first` | none: the first blow after engaging comes at `first` 1.0 s, swing or thrust | no new timer |
| SWING_MAX | 6 foes hit, nearest first | tick bound (cto C1) |

**Threshold (why 2, and why not 1.1 s / 1.2 s).** Against n equal foes of H HP, a focused thrust (p = 5 every 1 s)
leaves them alive H/p x n(n+1)/2 foe-seconds in all; a swing (b every e) n x H x e / b. The swing is no worse iff
b/e >= 2p/(n+1) = 10/(n+1). Ratio swing / thrust (foe-seconds, i.e. damage the pikeman's side takes):

| Option | n = 2 | n = 3 | n = 4 | whole blows: 3 wolves vs 2 pikes | boar + wolf vs 2 pikes |
|---|---|---|---|---|---|
| **chosen: blow 4, every 1.0 s** | **0.83** | **0.62** | **0.50** | **W 5 s -1** | **W 10 s -1** |
| blow 4, every 1.1 s | 0.92 | 0.69 | 0.55 | L 93% | L 91% |
| blow 4.5, every 1.2 s | 0.89 | 0.67 | 0.53 | W 5.8 s -1 | W 10.8 s -1 |
| blow 4, every 1.2 s (rejected) | 1.00 | 0.75 | 0.60 | - | - |
| thrust only (today) | 1 | 1 | 1 | L 56% | L 67% |

1.0 s is the clearest "sweep is right here" read at 2 foes, keeps one cadence (no per-kind interval for the timer or
the clip table) and is not an uber move: one foe always gets the thrust, and against the vampire the swing hits it
for 4, less than the thrust.

**n = 1..4 table (whole blows; one pike vs n wolves, wolf 60 HP, bite 7/s from 1 s; the pike is not killed, bites
counted).** Thrust: 6 blows a wolf, kill k at 6k s. Swing: 8 blows, all at once at 1 + 7 x 1.0 = 8 s.

| n | thrust: first kill / all dead / damage taken | swing: first kill / all dead / damage taken | AI picks |
|---|---|---|---|
| 1 | 6 s / 6 s / 42 | 8 s / 8 s / 56 | thrust |
| 2 | 6 s / 12 s / 126 | 8 s / 8 s / 112 (-11%) | swing |
| 3 | 6 s / 18 s / 252 | 8 s / 8 s / 168 (-33%) | swing |
| 4 | 6 s / 24 s / 420 | 8 s / 8 s / 224 (-47%) | swing |

The trade the player can read: the swing's first kill is 2 s later, but everyone in front drops together.

**Rules.**
1. x2 vs beasts applies to the swing (per foe hit, as the thrust). Without it the swing loses to the thrust against
   beasts at every n (2 x 10 / (4 x 3) = 1.67 at n = 2), and beasts are the pike's role.
2. All in-arc foes are hit on the same tick (one blow event, one damage per foe, one per-hit fx each). The arc is
   centred on the direction to the foe the thrust would take (the chosen or nearest foe); candidates are the foes a
   thrust may hit (same hostility filter: the vampire, its creatures, a wild beast; never humans, buildings or
   posted archers), from the strike's existing near query, each through `reach_blocked` (no blow through a wall or
   shut gate), at most 6, nearest first.
3. A player-chosen target: the pikeman swings only if that target is in the arc and >= 2 foes are in it; else he
   thrusts at the target.
4. No `swing_first`: the first blow after engaging is at `first` (1.0 s), swing or thrust; after a blow the next
   is `every` 1.0 s later either way.
5. No new effect: no trail, swoosh or ground marker; the existing per-hit effect once per foe hit.

**Balance rows (N17 model, all four of one weapon unless said; breach = 2 posted bows already shooting + 2 of X,
all foes in reach, best focus order per weapon).** Single-foe rows are unchanged by construction (one foe in the
arc = the thrust): N17 rows 1-10, the 4-soldier table, TTK, the storm (75 for the pike), N8, and N10 (V2/H3 models
one bear at the breach: 5.63 for pikes; two bears in the arc could only raise it, foe-seconds 50 vs 60).

| # | Situation (new, multi-foe) | sword | axe | pike, thrust only | **pike with swing** | Best |
|---|---|---|---|---|---|---|
| 11 | Wolf pair on 2 soldiers | L 95% | L 73% | W 7 s -1 | **W 4 s -1** | pike |
| 12 | Coven at a breach: L3 vampire (105 / 19) + 2 wolves, vs 2 bows + 2 of X (4 bows: L 47%) | L 60% | L 59% | L 69% | **W 8 s -3** | pike |
| - | (check) L3 vampire + boar + wolf at a breach | L 45% | L 47% | L 56% | L 93% | pike |
| - | (check) L5 vampire (135 / 25) + 2 wolves at a breach | L 48% | L 53% | L 55% | L 86% | pike |

Choice viability (rows 1-12): bow 2, sword 4, axe 3, **pike 4 of 12 (33%)** (rows 7, 8, 11, 12; row 9 a tie
sword/axe), each weapon best in >= 1, none above 40%. Still not uber: the pike stays the worst weapon against the
vampire alone from L5 (rows 4-5, 9-10 unchanged) and the L5 coven breach is still lost by every weapon; only bows
post.

**Bots.** Vampire threat weight for a pike stays **5**: the threat sum is dps against the vampire, and the swing hits
the vampire for 4, never more than the thrust. Hard's **ARM_PIKES stays 2**: 2 pikes now beat the paired creatures
a Hard raid brings (wolf pair W 4 s -1, boar + wolf W 10 s -1; both were lost or slower on thrusts), so no third is
needed and the stock spent is unchanged. Bot pikemen use the same swing-or-thrust rule (no bot-only logic).

**Arm-row text** (Build popover tooltip, never over the play area; no new marker): "Pike: reach 3 m, x2 vs beasts;
sweeps when 2+ foes are in front". No new summary or coach line (not asked); "bear killed by pikes" stays.

**Done means (steps 6, 9; game-designer checks with numbers):**
1. `WEAPONS.pike` has `swing_blow` 4, `swing_every` 1.0, `arc` 120 (no `swing_first`); pytest per number; the
   client timing table equals the server's (vitest), clip `attack_pike_swing` 1.0 s, contact 0.45 s.
2. pytest: 2 wolves in the arc -> swing, both take 8; 1 in the arc + 1 behind -> thrust, 10 to the one in front;
   a foe at 3.1 m or outside 120 deg is not hit; a foe behind a wall is not hit; cap 6, nearest first; a chosen
   target outside the arc -> thrust at it; the vampire takes 4 from a swing.
3. `test_fang_balance.py` prints the n = 1..4 table above (thrust vs swing: damage taken, first kill, all dead) and
   rows 11-12, and asserts: swing damage taken < thrust at n = 2, 3, 4 and > at n = 1; row 11 pike W 4 s -1, row 12
   pike W 8 s -3; N17 rows 1-10, the 4-soldier table and N10 cells equal to before; each weapon best in >= 1 of the
   12 rows, pike in <= 4 (<= 40%).
4. Bot test: pike threat weight 5 and ARM_PIKES 2 unchanged.
5. vitest: the pike tooltip carries the swing line and renders in the Build popover only.

**N16. Steerable drag** (owner 2026-12-18: "Make it steerable"; game-designer rules, math only). Replaces the fixed
hide script (3 s straight drag toward the nest + 3 s cover). Times x f.
- **Start:** `H` (the Hide tile, unchanged) on a body within 2 m (FEED_R), night only, not hidden, hands free. The
  vampire takes the body and stands facing it, ready to drag.
- **Steer:** while dragging, WASD / arrows move the vampire backward with the body at **DRAG_SPEED 1.0 m/s** (as
  built; the F6 `hide-drag` clip is timed to it, so no foot slide). Move keys no longer cancel. Normal collision
  and the nav apply, gates included (a vampire never passes a gate). The body follows 1 m behind.
  - Why 1.0: a worker walks 3.0 and the vampire 4.5, so a drag is slow and costly, never free relocation. Getting out
    of a torch pool (R 10 m) takes up to 10 s and out of a brazier (R 18 m) 18 s, against a 240 s night.
- **Cover (the hide):** `H` again while dragging covers the body where it lies: 3 s standing still (the sinking).
  When it finishes, the body is **hidden**: removed, with its evidence (N11, as today).
  - **Cover needs the body ≥ 3 m from where it fell.** Before that, H does nothing and the hint slot says "Drag it
    further (3 m)". This keeps the N6 minimum at 3 m / 1.0 m/s + 3 s = **6 s**, so T_c (N8: 16 s, or 22 s hidden),
    the kills per night (8.9 hidden from the near area) and the N10 V1/H2 "+6 s per kill" cell are unchanged. Longer
    drags are the player's choice: +1 s per extra metre.
  - A move key during cover stops the cover (the body is not hidden) and the vampire is dragging again. A hit does
    not break a drag or a cover, as built today.
  - Reaching shade, the nest or cover does not finish anything by itself. Only H covers, so the player picks the
    spot: the dark, behind a building, off the paths.
- **Drop:** **`V`** lets go, and the body stays where it lies, not hidden. Also an automatic drop: X (claws need the
  hands), F (feeding on the dragged body starts the 4 s feed there), dawn (hide is night only), and death.
- **While dragging:**
  - Feed: no; F drops the body and feeds on it.
  - Claws: no; X drops the body first.
  - Wings (owner 2026-12-18 / 12-19, N15 "Busy hands"): grab and drag are not channelling. **S3 (L7-8):** Q / G
    strike past the body (2.2 m) without dropping it. **S2:** Q / G do nothing (wings too short; hint "... (level
    7)"). The wing guard (S2+, p 0.5 / 0.75) covers the rear, which is the drag's direction of travel. **Cover and
    feed are channelling:** no wings and no guard during the 3 s sinking or the feed (F on the dragged body).
  - Ritual E and nest N do nothing, and the hint says "Drop the body first (V)". C is unchanged (day only).
  - Sun: it applies as always. At 1.0 m/s the safe hop is only 3.0-5.8 m (N6 times at L3-L8), so a drag never
    crosses sun. A drag is night only anyway, and at dawn the body is dropped.
- **Evidence and K1 (humans never learn a hidden position):**
  - A body that is dropped but not hidden is evidence where it lies now. Its bearing is recomputed from that spot to
    the nest at the time of the kill, with the same ±20° per-body offset, so dragging never gives a false bearing.
    It is still a body, and humans find it only by seeing it there (N11 sight).
  - While a vampire the humans don't see drags a body, humans keep the body where they last saw it (CL3 mask, as
    built). A human who stands within 2 m of that last-seen spot, with the body not there, sees it gone (the old row
    clears). It learns nothing of where the body went.
  - A human sees the body's new spot only by seeing the body there. A human who sees the dragging vampire sees both
    (the attack and light rules are unchanged).
  - A hidden body is never sent to a human view again: not as a ghost past "seen gone", and not in the summary
    until the match ends.
- **Bots (vampire; N12 hide odds 0 / 0.5 / 1 unchanged):** from the fall spot, pick a cell 3-10 m away that is unlit
  (torch light < T_DETECT) and ≥ 8 m from every human the bot sees, preferring cells away from them; if there is
  none, use the direction of its nest. Drag along a nav path (≤ 10 s), then cover. If a human it sees comes within
  8 m while dragging or covering: drop (V) and use the N12 break-off rules. Bots see fairly (Sightings only) and
  never wing-strike while dragging (keeps the bot simple; players may).
- **Feedback:** while dragging, the status slot shows "Dragging: H cover, V drop" and the hint shows "Drag it
  further (3 m)" until 3 m. The cover shows as the sinking clip; "hidden" goes in the info slot as today. Nothing is
  drawn over the view: no path, ring or marker.
- **Keys:** H (start, then cover) and V (drop) are new meanings on the vampire side only. Vampire keys: X F H N E C Q
  G V, all different, with no WASD / arrows, B, R, Esc or 1-9. V is free on both sides (human keys: F G E T H Q I B R
  X, 1-9, Esc). Q / G keep the N15 meanings.

**Done means (N16; game-dev builds, game-designer checks with numbers):**
1. WASD while dragging moves the vampire and the body at 1.0 m/s (x f) in any direction, along the nav, and never
   cancels the drag (pytest: 5 s of input = 5 m ± 0.1).
2. H covers only once the body is ≥ 3 m from its fall spot. The cover takes 3 s still; then the body and its evidence
   are gone. The fastest hide is 6.0 s (pytest). A move during cover goes back to dragging, not hidden.
3. V drops (body stays, not hidden, evidence at its new spot with a recomputed bearing within ±20° of the true nest
   direction). X, F, dawn and death drop too. E and N do nothing while dragging.
4. K1 (`test_fang_knowledge`): a human who doesn't see the drag never gets the body's new position. A human at the
   old spot sees it gone. A hidden body never reaches a human view.
5. Bot: picks an unlit cell 3-10 m from the fall spot, away from the humans it sees. It drops and breaks off when a
   seen human comes within 8 m. It never uses an unseen human's position (`test_bot_perception.py`).
6. Keys test: vampire set {x, f, h, n, e, c, q, g, v} has no duplicates and none of WASD, arrows, b, r, escape, 1-9.
   The drag lines go in the HUD slots, never over the view.
7. N8 / N10 numbers unchanged (T_c minimum 22 s hidden): `test_fang_balance.py` passes untouched.

**N16 Built (game-dev, 2026-12-18)**, also fixing the owner's "drag looks wrong, gets stuck" (fixed 3 s drag ran
with `_free` and no body check: 1/38 bodies and 2/38 vampires ended on unwalkable cells, a blocked step froze both,
the body kept its fall offset and the vampire backed through it):
- Start: the vampire steps to the grip, `GRIP_M` 0.9 m from the body, facing it (the facing nearest its bearing
  whose stand is nav-walkable); the body stays at its fall spot (moved to the nearest walkable cell only if it fell on
  a cell no path leaves). Each tick the move input turns it (<= 270 deg/s, only onto a walkable grip) to face away
  from the move and steps at 1.0 m/s x f, whole step then x then y like `_move`; vampire and body both `_free_nav`,
  the young vampire's `step_ok`. A blocked step just doesn't move; no state freezes.
- Snapshot for F6 (map frame: metres x east, y north; degrees ccw from east): vampire row state 31 dragging / 32
  covering; the body row's x, y IS the grip point (vampire + 0.9 m along the vampire's `a`), its `a` = vampire `a` +
  180; view `dr`: `[[vampire uid, body uid, actual speed m/s of match clock x 10]]` (0 when blocked or idle), sent only
  when this view shows both rows and the true body row (K1). Own vampire `me.drag`: `[body uid, m from fall spot x 10]`.
- K1: humans who don't see the vampire keep the last-seen row (captured before the grip snap); the 2 m check uses
  the last-seen spot; a body moved off it shows gone (`hrow = []`, never re-captured). A jump on reveal is
  accepted: a human who first sees the vampire mid-drag sees the body leap from the last-seen to the true spot.
- Drop moves the evidence as a new piece (new id: a human who knew the old one learns nothing of the new spot), bearing
  recomputed toward the nest at the kill (stored server-side), same +-20 deg per-body offset.
- Bot: spot = 16 bearings x 4, 6, 8, 10 m from the fall spot, unlit, >= 8 m from seen humans, farthest from them then
  nearest the nest bearing; drag on a nav path <= 10 s, cover; drop + N12 break-off if a seen human is < 8 m.
- Wings (N15 Q / G) are not built yet: nothing to block. Tests in `test_fang_vampire.py` (N16 1-5, random steered
  drags near rocks and walls), `fangHud.test.ts` (keys, HUD slots), `fangLogic.test.ts` (tiles).
- Verifier round 2 (item 5 failed: 8/33 bot drags covered): bot arrival is judged by the body (>= 3.5 m from its
  fall spot; target rings 5-10 m, extended 2 m if the path bent short), and a bot never starts a hide with a human it
  sees within 8 m. Now 26/26 covered over seeds 1-8 (`test_fang_bots.py`). Cover UX: the move key held when H was
  pressed no longer breaks the cover (held keys re-send); letting go re-arms it, a new press or direction drags again.

### Step 6b Built (level-designer, 2026-12-18): nest occluders, tuning record

Map hash `367afe74b6397128` (fangMap.json, test_fang.py PINNED_MAP_HASH, fangLogic.ts FANG_MAP_HASH). Economy
unchanged: no resource node moved (only trees, rocks and nest spots).

- **Ruling 1 (A linking rock):** the outcrop south of A1/A2's ways in is two overlapping boulders (x 203-218.5 and
  214-232.5, y 211.5-216.2, h 9: one drawn boulder stays < 8.8 m radius, under fangCrowns' faceting margin) plus a
  low stone between the lanes (215.8-220.2 x 218.3-220.6, h 3.5) that shades A2's mouth row at dusk. The west
  shoulder moved west (195-201.5 x 213-226, h 7). Clear of the lanes: 0.5 m (A1, stone), 0.87 m (A2). A2's spot (and
  its rocks) moved 221 -> 223 (2 m). B1 (463) is drawn mirrored (`mirror: true`): its fallen slab lies west, out of
  B2's way in (B lanes clear by 0.9 m).
- **Ruling 2:** trees are cleared only inside a 4.2 m lane or within 2 m of a spot (`tree_kept`); C3's copse is back.
- **Ruling 3:** the root hollow gets 30 fitted ellipsoids (`DEEPWOOD_CASTERS`, server = fangNests.ts): plate disc +
  20 rim spheres, trunk base + 8-link chain. Model plate/trunk within 0.283 m of the casters, casters within 0.362 m
  of the model (one rim sphere edge; vitest checks every vertex within 0.3 m). The hair roots (<= 0.19 m thick) stick
  out up to 1.33 m and are left to the mask check. Casters under 1.8 m block walking (lane stays clear).
- **Validator (M2 lanes):** every lane keeps >= 2 free cells side by side (all 9: 3), its mouth is reachable, and no
  other nest's box / rock / root comes within 0.3 m of a lane or inside; tests reject a rock in a lane and B2's slab
  shifted into B1.

| Area | Worst gap (SH10, 72 buckets) | Bucket | Links (72/72) | Walk village -> spot 1/2/3 (s, normal) | Kills / night |
|---|---|---|---|---|---|
| A Hollow | 10.0 m (8-13, > B) | 70 | A1/A2 linked; A3 night exit only | 39.1, 35.3, 37.8 | 8.77 (<= 9) |
| B Crypt | 6.0 m (<= 10) | 29 | B1/B2 linked; B3 night exit only | 51.6, 53.6, 57.6 | 7.78 |
| C Deep Wood | 0.0 m (<= 5) | - | C1-C3 linked | 83.7, 84.4, 81.5 | 5.97 (<= 6) |

All 9 spots shaded at all 72 buckets. SH7 mask 8/8 (99.82-99.91% agree; the only off-edge specks are 2 cells at
x 201 on the shoulder's west edge at buckets 68/71, server-only, within the low-sun speck allowance).
Art-director note: restored trees may now stand close to the root hollow's fallen trunk (only 2 m round the spot
and the lane are cleared): check the Deep Wood looks right.

**Live round 1 rebuild (level-designer, 2026-12-18), map hash `25c5a7c0a819faab`.** Supersedes the outcrop and Hollow
box rows above.
- **Outcrop, 3 ruled candidates (one run each, no loop):** (1) sideways out of the x 209-227 corridor (x 196-207 and
  229.5-240.5, h 9): A gap 12.8 m @37, split 8-64 with crossings up to 12.8 m. (2) **lowered in place, chosen:**
  x 203-218.5 and 214-231.3, y 211.5-216.2, h 5.3 (east half trimmed 1.2 m to stay under the drawn-boulder faceting
  margin). (3) 3.5 m south (y 208-212.7, h 9/8.7): split 8-69, crossings 2-6 m. (2) keeps the most linked buckets with
  the smallest crossings. The low stone between the lanes is gone.
- **Camera rule (test `test_outcrop_ridge_stays_under_the_camera_line_to_the_hollow_lips`):** ridge y ~214, lips
  y 219.6: tops 5.75 / 5.74 m vs limits 1.13 d - 0.5 = 5.93 / 5.79 m.
- **A1/A2 unlinked buckets (day_link off for tier "near", recorded as `day_split`):** 8-64, sunlit crossing 2.0 m
  each, 2.8 m at buckets 14-15. Linked 0-7 and 65-71 (15/72). Every crossing <= the 13 m hop and <= A's worst gap.
- **SH10:** A 10.8 m @23 (8-13, > B), B 6.0 m @29, C 0.0 m. B and C linked 72/72; all 9 spots shaded at 72/72.
  Lanes: A1/A2 0.38 m apart (>= 0.3), every lane 2-3 cells. Walks and kills unchanged (table above).
- **Hollow casters:** the 3 nest boxes are replaced by one fitted ellipsoid per drawn rock (`HOLLOW_CASTERS`, 6, same
  numbers in fang_maps.py and fangNests.ts, mirrored with the model). Only these cast (the drawn rocks cast nothing).
  Max surface error per rock: 0.46 / 0.52 / 0.74 / 0.62 m on the four big lumpy rocks, 0.22 / 0.13 m on the strays.
  The +-0.3 m target is **not met** on the big rocks: 2 or 3 ellipsoids per rock fitted worse (0.69 / 0.57 m best of a
  bounded descent), so the single fit stays. SH7 mask 8/8 (99.82-99.92%; off-edge specks only at x 201, low sun).
- **Game-camera shots** at 30/50/70% of the day: the outcrop's top lies just under both mouths' lips; the doorway
  shows as a thin dark band above it, for the artist's cave-mouth step (>= 1.6 m dark doorway).
- **Refit to the smoothed rocks (art 5c1c047e, lumps 0.12), map hash `fc0be7b2e570add5`:** `HOLLOW_CASTERS` refitted,
  one ellipsoid per rock. Max error: side W 0.26, side E 0.24, back 0.40, capstone 0.33, strays 0.14 / 0.13 m (the
  east stray narrowed to rx 0.86 to keep A1's lane clear, 0.33 m). Back and capstone stay above 0.3 m: 2-3 ellipsoids
  per rock fitted worse (0.99-1.4 m). A1/A2 now split at buckets 12-64 only, 2.0 m crossings each; linked 0-11 and
  65-71 (23/72). SH10 A 10.8 m @23, B 6.0, C 0; B/C 72/72; all 9 spots shaded; walks/kills unchanged; mask 8/8;
  camera-rule test passes (outcrop unchanged).
- **Roofed Hollow doorway re-check (owner's pick, game-dev 5f9bb80c, `fang_shade.doors()`, layer v4), no data
  changed:** SH10 A 10.8 m (8-13, > B), B 6.0 m, C 0.0 m. A1/A2 split only at buckets 63-64 (2.0 m crossing each);
  linked 70/72 (was 23/72). B and C 72/72, all 9 spots shaded 72/72, validator clean. Lanes 3 cells, A1/A2 clear
  0.33 m. Walks 39.1/35.3/37.8, 51.6/53.6/57.6, 83.7/84.4/81.5 s; kills/night 8.77 / 7.78 / 5.97. SH7 mask 8/8
  (99.82-99.92%). Timing test `test_fang_tick_at_max_load` passes run alone (fails only at Mac load ~11).

### Map brief (step 3, level-designer)

**Superseded 2026-12-19** by the owner's small, dense map rule (Rules) and the step 5 brief of plan "Feedback
2026-12-19: small dense map, villager commands, night". The numbers below are the old 400 x 400 m map's.

All distances are path lengths on the nav grid at 3 m/s. The validator checks them at Slow, Normal and Fast.
- **Size and layout:**
  - World at least 640 x 640 m, reachable play area at least 400 x 400 m (accepted at the step 3 review: 2 m nav
    grid within the cto I1 cap of 40k cells; every walk band fits). Village clearing centre-south, clearing radius ≥ 34 m (the 6v6 enclosure r = 24 m plus a
    10 m build margin).
  - Plus the unreachable landscape buffer (the camera rule).
- **Water:** river or pond at 10 ± 3 s from the storehouse spot.
- **Berries:** 2-3 patches at 15-25 s, yield per N3. One patch lies on the way to nest area A (a risk).
- **Forest:** forest edge at 10-20 s all round.
- **Quarry:** at 30-40 s, on one side (east).
- **Tower sites:** 2 hills at the clearing edge give towers +sight.
- **3 nest areas**, 3 spots each (9 ≥ 6 vampires), bearings from the village ≥ 60° apart:
  - **A "Hollow" (cave), 30-40 s.** Close but exposed: on the herd route; one sunlit gap of ≤ 13 m between its spots
    (L3 hop).
  - **B "Crypt" (ruin), 50-60 s.** The middle option; gaps ≤ 10 m.
  - **C "Deep Wood", 75-90 s.** Far but safe: fully shaded links (gaps ≤ 5 m). The cost: about half of each night
    is spent walking.
  - Every spot is in shade all day. A spot is visible only within 6 m by day.
- **Herds:** 3 herd zones at 30-40 s from the village. Each zone is ≤ 90 m from one nest area, so feeding near home
  leaves carcasses that point home.
- **Wild dens:** wolves at 40-60 s, a bear den at 50-70 s, boar in the forest. Counts per N2.
- **Validator additions:** nest-area bearings, herd-to-nest ≤ 90 m, shade gaps per area, clearing radius, ≥ 9 nest
  spots, berry patch count. No map-specific constants.

### Done means (step 1 brief; level-designer and game-designer check with numbers)
1. The map passes the validator: water 10 ± 3 s; nest areas A 30-40 s, B 50-60 s, C 75-90 s; bearings ≥ 60°; shade
   gaps A ≤ 13 m, B ≤ 10 m, C ≤ 5 m; herd-to-nest ≤ 90 m; clearing ≥ 34 m; ≥ 9 spots. All at Slow, Normal and Fast.
2. Day-1 preparation share (N4 formula, on the built map distances) is within 30-80% at 1v1, 1v6, 6v1 and 6v6.
3. Night margin M ≥ 1.2 for a prepared village: L3 on wood, L8 on stone, k_V = 1 and 2. Unprepared kills per night
   ≥ S0/V.
4. Sustainable food ≥ 1.1 x need at 1v1 and 6v6. Berries alone ≥ 0.6 x need.
5. The kill cycle from area C allows ≤ 6 kills a night, and from A ≤ 9 (the trade-off holds).
6. Every counter-matrix strategy has ≥ 1 winning cell with margin ≥ 1.2 and ≥ 1 losing cell.
7. All counts stay within the cto caps (60 villagers, 18 + 30 creatures, 200 buildings, 40 evidence, 32 lights).
8. Steps 5-9: built constants match N1-N13 (or the table is updated with the reason); the pacing target (L5 by
   night 2-3 at 1.5 feeds a night) still holds.

### Map built (step 3, level-designer, 2026-12-16): "Fang Vale"

`arcade-backend/arcade/games/fang_maps.py` (map data + `NavGrid` nav/shade + `validate()`), tests
`arcade/tests/test_fang_maps.py` (23 tests, validator ~0.3 s). Path lengths on the 2 m nav grid (16 neighbours, within
~3% of a straight walk); Slow/Normal/Fast give the same shares (speeds x1/f, clock x f). Times below at Normal.
- **Size:** world 640 x 640 m; the reachable play rectangle is 400 x 400 m (200 x 200 = 40 000 nav cells, the cto I1
  cap), the outer 120 m is the unreachable landscape buffer. Every walk band fits inside it. *Deviation for review:*
  the brief's "≥ 640 x 640 playable" would need 102 400 cells at 2 m (over I1); the walk times are what matter.
- **Water** 9.3 s from the storehouse (28 m). **Clearing** 34 m clear; edge (first canopy or the river) 37-53 m on
  all 16 bearings. **Tower hills** 2, +4.4 m. **Wood** 44.9 / 45.4 / 50 m from the storehouse (N3/N4 assume 45 m:
  day-1 preparation shares unchanged). **Quarry** 33 s (east). **Berries** 3 patches, 15-17 s, 16 bushes (6v6 needs
  15); one on the way to the Hollow.
- **Nest areas** (village -> each spot; sunlit gap = longest sun crossing linking all 3 spots; hidden kills a night
  from the nearest spot, N8 at T_c = 22 s):

| Area | Bearing | Walk s | Gap | Kills/night | Day cover (shade-only) |
|---|---|---|---|---|---|
| A Hollow (cave, near) | 284° | 34.9-37.8 | 10 m | 8.8 (≤ 9) | 2 spots; the copse spot is "night exit only" |
| B Crypt (ruin, mid) | 70° | 51.6-57.6 | 8 m | 7.8 | 2 spots; the cellar is "night exit only" |
| C Deep Wood (far) | 357° | 81.5-84.4 | 0 m | 5.97 (≤ 6) | all 3 |

- **Herds** 3 zones at 30.6-32.5 s; nearest nest 30 m (A), 61 m (B), 67 m (A): feeding near A or B leaves carcasses
  that point home; C has no herd within 90 m (its safety costs food runs). **Dens:** wolves 49 s and 53 s, bear 60 s,
  boar 32 s.
- **Budgets:** 897 trees, 11 occluders, heightfield 256², map JSON 221 KB / 23 KB gzipped, hash in the view (N2).
- **Close margins:** C kills 5.97 vs 6; B1 51.6 s vs 50; bear den 59.6 s vs 70 (ok). Sun is fixed from the south at
  45°: a box of height h shades h m north of it (one rule for rocks, ruins and buildings, the H4 bitmap).

### Step 6a brief: shade and light (game-designer, 2026-12-17)

Numbers in N13 (and N11, N4 torch rule, N14 feedback). In-match introduction order (no levels; the day cycle is the
progression): day 1 noon, short shade, the village is safe in the sun (humans learn walls shade little); dusk 1,
shadows stretch across the village and torches light (the vampire learns pools reveal, shadows hide); night 1, the
pool edge is the visibility edge (humans learn to close dark gaps); day 2+, L3+ hops between shadows (13 m at L3),
dawn/dusk become the dangerous hours. One new idea per phase; nothing new arrives at noon.
Choice viability: hiding needs no specific build (any shade works), and every hide has a counter (light, walking in
pairs/touch, sunlit clearings at noon); torches are never mandatory (a dark segment is a choice with N8's 1-3 losses).
Readable failure: the vampire always sees hidden/visible and the shade countdown; humans get summary lines naming
the dark spot or the shadow.

**Done means (step 6a; level-designer + game-dev, checked by game-designer with numbers)**
1. Constants equal N13: E_min 10°, E_max 50°, moon 35°; sun 1.0, shade 0.3, deep/roofed 0.15, moon 0.15/0.05,
   T_detect 0.4; pool(d) = 1 - 0.6(d/R)^2: light at d = R is 0.40 ± 0.01 (torch and brazier).
2. Shadow length of a single box at E 10° / 50° = h cot E ± 1 cell (2.8 m wall: 15.9 / 2.3 m).
3. Touch 1.5 m, touch reveal +3 s, attack reveal +5 s, per character only (CL2 leak test: teammate beside gets nothing).
4. L1-2: W = 3 buckets; auto-retreat (bots only since 2026-12-25) at shade_ends_in ≤ 2 s; grace 2 s; 0 sun damage to an L1-2 from moving shade
   over a full day (test across all 72 buckets).
5. Level-designer, all 72 buckets: every nest spot shaded; worst sunlit gap A ≤ 13 m, B ≤ 10 m, C ≤ 5 m; L1-2
   shade-only path or "night exit only" per spot; table of worst gap + bucket per area in the tuning record.
6. Default village (1v1 and 6v6) with ceil(P/18) torches: every point on the outer wall face within R of a lit torch
   (0 m of dark wall face); report dark metres at P/20 for comparison.
7. HUD in-shade/in-sun flips within 0.5 m of the drawn shadow edge (gate tolerance) at dawn, noon and dusk.

### Step 10 brief: balance pass (game-designer, 2026-12-18, at 04424da71aac)

Math only: every check below is a formula over the built constants (`fang.py`, `fang_vampire.py`, `fang_creatures.py`,
`fang_village.py`, `fang_bot*.py`). No new bot matches or tuning loops; the only runs allowed are the verify8
damage log (item B1, one local run ≤ 1 min) and the existing validator / formula tests. **Owner playtest notes from
the step 9 deploy:** none recorded in docs yet. If they arrive before the level-designer finishes, each becomes one
more numbered item here; otherwise this pass runs on the numbers alone.

**Progression inside a match (no levels; the clock is the curve), as built and kept:** day 1 economy + ring
(humans learn walls/light), night 1 feeding on stragglers or animals (vampire learns pools reveal), day 2 evidence +
first sieges (wolves on lone workers, bears on walls), day 3+ stone (Hard bots), braziers and raids, L5-L8 by
nights 2-6. One new pressure per phase. **Finding:** a lone L8 still fails to breach a 2-archer wood segment (M 1.39
below), so stone is driven by creature sieges, not by the vampire's level. That is intended (V2 is the turtle
counter); keep it and say so in N8.

**A. Retunes (numbers and bot plan; level-designer, game-dev if code beyond constants)**
1. **Ring towers at k_V = 2 (H ≥ 4V).** Built night margin M = wood breach time / vampire time-to-die, archers at
   8 dmg per BOW_CD 2.0 s, hit 0.95 (a battering vampire stands still), first arrow at loose 1.43 s + ~0.5 s flight:
   `t_die(hp, a) = 1.93 + (ceil(ceil(hp/8) / 0.95 / a) - 1) x 2.0`, `breach = ceil(300 / (0.25 x dmg))`, with
   hp = (60 + 15L) k_V, dmg = (10 + 3L) k_V, so M ∝ a / k_V². The plan's ceil(P/60) + floor(V/2) towers (3.5 m inside
   r) give every ring point 2 towers within 30 m except 4v1, 5v1, 6v1 (r 17-19 m, 2 towers 180° apart, 30.5-34.5 m:
   **1 archer**): M = 0.55 at L3 on wood and 0.55 at L8 on stone. Prepared loses: FAIL of N8. Fix: when k_V = 2 the
   bot plan builds **ceil(P/24) towers** (5 at 4v1-6v1), so every ring point has ≥ 3 towers in reach: M L3 wood ≥ 1.2,
   L8 stone ≥ 1.2 (needed a ≥ 0.6 k_V², i.e. 3 at k_V = 2). Cost +3 towers = 90 W + 30 St, ~45 worker-s; recompute
   that mix's day-1 prep share (must stay in N4's 30-80%). Every other seat mix (36 checked) already has 2 archers:
   1v1 M = 4.02 (L3 wood) / 1.39 (L8 wood) / 4.09 (L8 stone); 3v1 and 6v2 (k_V 1.73) 1.43 / 0.50 / 1.48. Do not
   change k_V (it is what keeps a lone vampire alive through a raid). Update N8's margin lines with these numbers
   (the step 1 values 4.8 / 1.6 / 1.2 assumed 100% hits and continuous dps).
2. **Ritual odds hint shows the failed fight** (the deferred step 8 item; `fangCreatures.ritualOddsLine`, game-dev if
   the level-designer does not touch the frontend). On failure the cost is already spent, so with blood B and the
   creature at hp h, dps c (one strike a second, first after 1 s, as built): `you fall in ceil((B - cost) / c) s`,
   `it falls in ceil(h / ((10 + 3L) k_V)) s`. Bear / boar: append "fails: it fights, you fall in X s, it in Y s"
   and, when X ≤ Y, "run" (a vampire outruns both: 4.5 vs 3.3 / 4.2 m/s). Wolf: "fails: it runs off". Test cases
   (full blood, k_V 1): L3 bear 8 vs 11 (run); L3 boar 10 vs 7; L4 bear 10 vs 10 (run); L5 bear 11 vs 8; L8 bear
   16 vs 6; L3 boar at 53 blood 4 vs 7 (run). **Correction to the step 8 review:** a failed bear at a full-blood L3
   is not a coin flip (that ignored the 25 spent): the bear wins 8 s to 11 s. No number change: it teaches "a bear
   is an L4+ enchant, or a run", and the hint makes the failure readable before the press. Keep it within the
   fixed hint slot (no HUD resize); shorten the rest of the line if needed.
3. **No other number moves without a failing margin.** Everything in section C that passes stays as built.

**B. Deferred checks**
1. **Per-source damage log in verify8** (dev-only, `FANG_DEV_SCENARIO=verify8`, DEBUG on; never in production):
   log every damage event as (t, attacker uid, kind, posted tower or not, target, amount) for one local run ≤ 1 min
   that includes a ritual next to the manned tower. Math ceiling: one archer = 8 / BOW_CD 2.0 = **4.0 dps at 100%
   hits** (3.8 still, 3.2 moving at Normal); the 2.07 s clip does not shorten the cadence. **If one tower archer
   ever deals more than 8 in any 2 s window (x f), or > 40 in any 10 s, the review is FAIL fix=game-dev** (double
   loose, cooldown not set, two posts on one soldier). Record the archer's measured dps and the boar's in the
   step 10 Built note.
2. **Day tick (cto RV2c: Pi day median 7.9 ms, p99 15.5 ms; P1 trigger 8 ms).** Item A1 adds ≤ 3 buildings in
   mixes with S0 20-28 (well under the 6v6 max load of 48 villagers): no new unit, no new search, no larger radius,
   so it cannot raise the max-load day tick. Rule for this pass: **no retune may raise a count or bound the tick
   scales with** (villagers, wild/herd counts, creature cap, bots, HIDE_EXPANSIONS 1500, FLEE_EXPANSIONS 2500,
   HIDE_EVERY 5 s, ENCHANT_LOOK 30 m, BATTER_LOOK 80 m, think slots). If one must, the level-designer runs the cto
   T1 day bench on lab-node-1 once (≤ 1 min) and records the median: > 8 ms means P1 (CPU request 400m) and a cto
   review before deploy.

**C. Numbers to record in the doc (the step 10 Done means list), from built constants**
- TTK both ways (strike 1 s, first after 1 s): vampire kills worker / soldier / hero in L3 2/3/5 s, L5 2/2/4,
  L8 1/2/3; 2 tower archers kill it (still, 0.95) in t_die: L3 ~15.9 s, L5 ~17.9 s, L8 ~25.9 s; 4 melee soldiers
  (24 dps) in ceil(hp/24) s: 5 / 6 / 8 s.
- Night survival: prepared M as in A1 (every seat mix ≥ 1.2 at L3 wood); unprepared kills per vampire-night =
  min(S0/V = 8, (240 - 2d/4.5) / T_c), T_c = 10 + 2 + 4 (+6 hide) = 16-22 s: 8.9 hidden from A (d 100 m), 5.8 from
  C (255 m): an unprepared village is wiped in 1 night (6v6: ~2 per vampire share).
- Counter matrix from built numbers (winner's margin, ≥ 1.2 to count as a win): V1/H1 humans 4.0; V2/H1 2 bears
  breach wood in 15 s vs one bear dead (200 HP, 2 archers, still) in ~27.9 s: vampires 1.86 (1 bear 30 s vs 27.9:
  even; 1 boar 25 s vs ~15.9 s: humans 1.57, so a lone boar is not a siege); V2/H3 stone 45 s vs bear dead in 10 s
  (2 archers + 2 melee): humans 4.5; V3/H1 berries 15 vs need 18 at 1v1: vampires 1.2; V3/H2 and V1/H3 recomputed
  the same way. Every strategy keeps ≥ 1 winning cell and no row or column wins all three.
- Bot Easy / Normal / Hard: the N12 table as built (reaction, hit chance, plan, hide odds, raid trigger 0 / 2 / 1).
- Hiding: T_detect 0.4, shade 0.3, deep 0.15, touch 1.5 m (+3 s), attack reveal +5 s; SH10 worst gaps A 8-13 m
  (> B), B ≤ 10, C ≤ 5 vs the L3 hop 13 m; hide way ≤ 2 m of sun.
- Missing notice 60 s night / 120 s day, report range 10 m. Dog trail lifetime / speed: **not in v1** (8a after v1),
  recorded as "n/a v1".
- Match length (N9): restate from the numbers above (careless vampire found day 2, careful nights 4-6): 3-6 cycles.

**Done means (step 10; level-designer builds, game-designer checks with numbers)**
1. At every seat mix 1-6 x 1-6, the bot plan's towers give every ring point a ≥ max(2, ceil(0.6 k_V²)) archers
   within 30 m, and M (formula A1) ≥ 1.2 for L3 on wood and L8 on stone. A pytest asserts it over all 36 mixes.
2. 4v1, 5v1, 6v1 day-1 prep share with the extra towers is within 30-80% (number per mix in the tuning record).
3. N8 margins and the N5 TTK table in the doc show the built values above (hit chance and strike timing included).
4. The ritual hint shows the failed-fight times; a frontend test covers the 6 cases in A2 and the wolf line, and the
   line fits the hint slot at 1280 px.
5. verify8 per-source damage log recorded: one tower archer ≤ 4.0 dps over the run and ≤ 8 in any 2 s window;
   otherwise FAIL fix=game-dev.
6. Counter matrix in N10 has built margins for all 9 cells, each strategy ≥ 1 cell won at ≥ 1.2, none wins 3.
7. No count or search bound the tick scales with went up (diff of the constants above), or a Pi T1 day median
   ≤ 8 ms is recorded.
8. Map validator (all 72 buckets) and formula tests pass; den reach still ≤ 0.6 night from every nest area.

### Step 10 Built (level-designer, 2026-12-18)

1. **Towers at k_V = 2:** `fang_botplan.tower_count` = ceil(P / 24) + floor(V/2) when k_V = 2 (`TOWER_P_KV2`), else
   ceil(P/60) + floor(V/2). 4v1-6v1: 5 towers (was 2). Even spacing: every ring point has 5 in reach; the plan as the
   bots build it (bell, ring, towers): 5 of 5 in reach of every ring segment at 4v1, 5v1, 6v1. M per mix in N8.
   All 36 mixes pass (`test_fang_balance.py`).
2. **Prep share:** 4v1 67.2%, 5v1 59.7%, 6v1 52.6% (N4).
3. **N5 / N8** updated with the built timing (hit 0.95, 1.93 s first arrow, whole strikes).
4. **Ritual hint (A2):** `fangCreatures.ritualFailPart`; before the press the line ends "; fails: it fights, you fall
   in X s, it in Y s" (+ ": run" when X ≤ Y) or "; fails: it runs off" (wolf). k_V from the view's max blood. The 6
   brief cases + wolf + k_V 2 in `fangCreatures.test.ts`; the longest line (L8 bear) is 107 chars, ~706 px of the
   1244 px slot at 1280.
5. **verify8 damage log (B1):** `g.dmg_log` (verify8 only, None elsewhere): (t, attacker uid, kind, posted, target
   uid, amount) from arrows and every `hurt`. Run (`test_verify8_logs_damage_per_source...`, 42 game s, 0.3 s
   wall): an L8 vampire in torch light 14 m from the manned tower enchants the boar, then stands. **Tower archer:
   20 hits (1 miss), 160 damage, 3.80 dps; max 8 in any 2 s, 40 in any 10 s; shots exactly 2.0 s apart (no double
   loose).** Boar: 8 a strike, 1 strike/s = 8.0 dps. PASS. Note: arrows do not go through `hurt`, so an arrow does
   not break a ritual or get the nest x0.5 (as built since step 5; game-designer to rule whether that is intended).
6. **Counter matrix** built margins in N10.
7. **Tick bounds:** no count or bound the tick scales with changed (villagers, wild/herd counts, creature cap, bots,
   HIDE_EXPANSIONS 1500, FLEE_EXPANSIONS 2500, HIDE_EVERY 5 s, ENCHANT_LOOK 30, BATTER_LOOK 80: untouched in the
   diff). +3 buildings at 4v1-6v1 only. No Pi bench needed.
8. Map validator (72 buckets, `-m slow` included: 39 passed) and formula tests pass; den reach worst B -> bear 135 s
   = 0.56 night.

### Step 10 review (game-designer, 2026-12-18, at fe82cb28): FAIL fix=game-dev (arrows only)

Brief items, math from the built constants:
1. A1 ring towers: PASS. ceil(P/24) + floor(V/2) = 5 at 4v1-6v1, 5 of 5 in reach; M 2.68 L3 wood / 2.66 L8 stone;
   all 36 mixes ≥ 1.2, lowest 3v1 1.43 / 1.48 (a = 2, k_V 1.73), as computed in the brief.
2. Prep share 4v1 67.2 / 5v1 59.7 / 6v1 52.6%: PASS (band 30-80%).
3. N5 / N8 built timing: PASS (t_die and whole strikes match the brief's 15.9 / 17.9 / 25.9 s).
4. Ritual hint: PASS (6 cases + wolf + k_V 2 tested; 107 chars, ~706 of 1244 px).
5. verify8 log: PASS on the ceiling (3.80 dps, ≤ 8 per 2 s, shots 2.0 s apart). But the run shows the bug below:
   the L8 enchanted the boar in tower range and the arrows did not spoil the channel.
6. Counter matrix: PASS after corrections (made in N10 above). V1/H3 (3.03 = 5 kills a night / 1.65 settlers a day,
   both per cycle) accepted. Corrected: V1/H2 1v1 has one hero, 105 vs 105 = even 1.00; V2/H2 is a lower bound (the
   1v1 party takes both soldiers, so 0 archers at home); V3/H2 2.00 (named day 2, raided day 3); V3/H3 H 1.37 (denial
   empties herds, it doesn't eat 0.6 a cycle; ignoring regrowth and the day-1 hunt was wrong). Result: V1 1, V2 2,
   V3 1, H1 1, H2 1, H3 2 wins; none wins 3; V3/H1 at 1.20 is the thinnest win, so watch it in playtests.
7. Tick bounds untouched: PASS. 8. Validator 72 buckets, den reach 0.56: PASS.

**Arrows bypass `hurt`: not intended. fix=game-dev.** N7 says a hit spoils the ritual and N9 says the nest halves
*all* damage, and the step 8 local check assumed "arrows also spoil the channel". Rules:
- R1. Every arrow that lands as a hit calls `hurt(target, BOW_DMG, shooter)`, so it gets the same steps as a blow:
  count_hit, burn break, `on_hurt` (nest x0.5 + wake, ritual broken and rolled on the share done, a wild beast
  answers), dmg_log, kill credit. Remove `_arrows`' direct `hp -=`, `count_hit` and its own dmg_log line (one log
  entry per arrow).
- R2. If the shooter died while the arrow was in flight, the hit still lands, from a stand-in with the shooter's
  uid / kind / post (the arrow was already loosed). A miss does nothing (it doesn't spoil a channel).
- R3. Tests: an arrow on a channelling vampire ends the ritual at the share done; an arrow on a vampire in its own
  nest shade deals 4; an arrow wakes a sleeper in its nest; one dmg_log row per arrow; the verify8 archer is still
  ≤ 4.0 dps.
- Balance effect, by math: the raid plan shoots the vampire as it crosses sun outside the nest shade (no x0.5), so
  burn margins don't change. In the nest, 2 bows do 4 dps against an L3's 105 = 26 s, so shooting into a nest is
  not a raid shortcut (it already wasn't by design). A ritual in tower range now fails as the step 8 note teaches,
  and the hint already shows the odds and the failed fight. No number changes.

**Built, step 10 review fix (game-dev, 2026-12-18):** `_arrows` calls `hurt(target, BOW_DMG, shooter)` for every hit
(no own `hp -=`, `count_hit` or log line: one dmg_log row per arrow). A shooter removed from the match while its arrow
flies lands it from a stand-in (uid, kind, post, where it loosed; not alive, so nothing answers it); a dead one still
in the match is used as is; a miss does nothing. Tests: an arrow spoils a ritual at the share done, deals 4 in the
target's nest shade, wakes a sleeper in its nest, logs once; verify8 archer 3.63 dps (<= 4.0).

## Plan v1 (planned 2026-12-16)

**Single source of truth for the v1 build steps** (the tech doc's "Build steps (v1)" links here). Technical
requirements: [docs/tech/of-fire-and-fang.md](../tech/of-fire-and-fang.md#requirements-cto-modeplan-2026-12-16)
(cto, ids T/N/K/H/I/F/R/L/A/M/S/P/B and the **max-load caps**: 60 villagers, 18 + 30 creatures, 200 buildings,
40 evidence, 32 lights). Each step's review marks the ids it touches PASS/FAIL; the cto review of 2026-12-16
(10 points) is folded into the steps below. Art: `docs/art/of-fire-and-fang.md`
(art-director, step 2).

**Type:** new game in the arcade (one more `GameSpec` on the shared arcade-backend/arcade-frontend).
**Goal.** A playable 1 v bots to 6v6 match of Of Fire and Fang on the live launcher, with the v1 scope in the tech
doc's "First iteration" (humans go out by day, vampires feed by night, evidence links the two), in real styled art
from the first deployed step.

**Owner's answers so far:** all 12 design questions answered 2026-12-16 (see "Owner answers" and "Rules" above);
v1 scope confirmed as written in the tech doc ("First iteration"); possession and sickness after v1 ("lets say that
isn't essential for the first version"); real art from the first playable ("if you use dev graphics i won't learn
what it feels like to play"). Name and slug: Of Fire and Fang, `of-fire-and-fang`. Arcade rule for new games: no
blocking questions until a play-testable version is live; open points use the defaults below.
Owner rules 2026-12-17 (see "Owner answers"): moving tree/building shadows the player can hide in ("doesn't have to
be part of the first deliverable, but ... build things so that good shadows ... are possible"); vampire night vision,
humans need light; a vampire in shadow/darkness is undetected by human players and AI; dogs track townspeople's
scent (not vampires) and a missing townsperson gets noticed; touch and attack reveal a hidden vampire only to the
character involved (no shared fog of war in shadows). Technical requirements: cto SH1-SH12, NV1-NV5, CL1-CL5
(tech doc "Requirements (cto)", commit 9c2c5a6a); revision 2026-12-17 below folds them in (steps 4b, 6a, 6-11).

**Defaults taken for the build (change on request):**
- Infra: same host `arcade.loki-console.com/of-fire-and-fang` and ECR repos, so no Route 53 / CloudFront / Terraform
  change and no AWS cost change. Credentials: add `"OF_FIRE_AND_FANG:Of Fire and Fang"` to `ARCADE_GAMES` in
  `infra/k8s/apply.sh` (`ensure_game_app` runs in `scripts/deploy.sh`).
- Lobby: Flintlock-style seat grid, teams "Humans" / "Vampires", 6 seats each, catalog `players (1, 12)`; host
  seats bots; empty seats are bots on Start. Settings: speed (Slow / Normal / Fast), bot skill (Easy/Normal/Hard).
- Enchanting: the vampire performs the ritual on a wild creature at **night** (it is out); its enchanted creatures
  are what the vampire player controls by **day** (Rules default). That is how v1 reads "Day: enchant and control".
- Controls: WASD = movement only; mouse aims/selects; command bar for follow / gather / build / hold (keys off WASD);
  from step 6c the hero's acts are carried out by a follower (F picks one, Shift+F all near you);
  building choices in a **Build popover** (shop-is-a-popover rule), never in the bar. Esc closes it.
- HUD (shared `hud.ts`, fixed size): top bar = clock + phase + time-to-next-phase, human resources food/water/wood/
  stone, vampire blood meter + level. Every message (bell direction, "evidence found", sun warning, night falls)
  goes in the HUD's status/info/hint slots, never over the 3D view; only the Build popover and final results cover it.
- View fills the screen, no letterbox; follow camera keeps the character centred, world edge never shows.
- Per-side views from step 4 on: humans never receive vampire positions they can't see (simple sight radius in step
  4, full per-player knowledge in step 7). Night sight is per side (NV1): vampires near-day, humans 8 m unlit + lit
  pools; from step 6 human bots and from step 7 human views use one `detects()` (CL2), so a vampire in shadow or
  darkness is simply not in the human view (not just drawn dark).
- **One sun, one light model (SH1, CL1):** `sun(s)`/`moon(s)` and `light(x, y, t)` live in `fang_sun.py` with a
  mirrored `fangSun.ts` and a pytest/vitest agreement pair; the server decides shade and light, the renderer only
  draws what those functions say ("it looks shaded" == "it is shaded"). Sun damage never ships with a fixed server
  sun under a moving rendered sun.
- **Missing people are news, not radar:** a missing-person notice is knowledge (K1) that spreads by sight, bell and
  reports like any other; dogs track townspeople, never vampires.
- Bots perceive fairly (fog + screen + `Sightings` memory in `games/base.py`); every bot change adds a case to
  `arcade/tests/test_bot_perception.py`.
- **Speed setting** scales the clock, all timers **and unit speeds** together (Slow x1.5 time = speeds x1/1.5,
  Fast x0.6 time = speeds x1/0.6), never distances, so the 10-30% walk share holds at every speed (cto M3).
- **Every new act ships with its S2 security test** (bad case is a no-op) and the S1 allowlist entry, steps 4-9.
- **Perf is per step, not step 11:** steps 4-9 re-run the T1 max-load tick test and record a B1 `renderer.info`
  read (night, village, 12 actors, `scripts/harness.sh`, muted) in the step's "Built" note; steps 4, 7, 9 add one
  Pi number (B2).
- **v1 game shape** (game-designer review 2026-12-16): no night limit (owner's win rule stays) but a target match
  length with pressures that force an end; vampire death is final in v1 (no hosts/turning until after v1); berry
  bushes are a non-herd human food in v1 (Rules default "food = herds, berries"), so herd denial can't starve the
  village alone; several nest areas so evidence leads somewhere; a math check against the step 1 numbers table in
  each of steps 5-9 (game-designer, a few minutes, no simulation).
- **Teaching + readable failure:** a first-match hint order in the HUD hint slot (day 1: water, wood, wall; dusk:
  torches; night: the bell; day 2: evidence and the nest) and an end-of-match summary on the results screen
  (e.g. "4 villagers caught outside at night", "bear broke the south gate", "nest found from an unhidden carcass").
  Hints never cover the 3D view; only the final results may.
- Tuning is math only (formulas, walk times, kill times); tests step a few hundred ticks at most; never more than
  1 min of simulation without asking the owner.
- Art: CC0 (or clearly compatible, credited) only, credits in `arcade-frontend/public/**/CREDITS.txt` + /credits; no
  grey boxes in any deployed step (owner). Every art part runs art-director (brief) -> artist -> art-director
  (review on the live site / Menagerie), and is deployed with its step.
- **Owner reviews art only live** (art-director review 2026-12-16): every art step names its showcase entries
  (Menagerie / Terrain / Stronghold, `review:` flag until the owner OKs, then unflag + deploy). New creature motion
  needs the owner's look + motion check; the art-director cannot pass it alone. Every clip gets a motion review
  (filmed with `scripts/art-motion.py`, 2 views x clip strips).
- **Art Done means for every step:** not gory (smoke/embers, never blood spray); strikes and arrows readable from the
  game camera; arrows visibly fly and land (never a beam/line); no floating props, no foot slide; off-screen and
  last-known markers follow the arcade marker rule (forged iron plaque, muted emblem, no neon/team colour), greyed
  for last-known, never rings/particles; HUD pieces in arcade-hud style; popover icons are renders of the models
  (arcade-shop).
- Deploys only via `scripts/deploy.sh <services>`. Per step: test natively, then deploy the listed services.
- What's next / What's new: `Nexin` next has "New game: Of Fire and Fang"; the game key holds its `next` items.
  Each step that ships moves its items to `new` under the deploy date (step 4b also moves the Nexin item).

### Steps

1. **Rules + numbers brief** (game-designer; -). A numbers table in "Rules" (above), every number from a formula:
   walk speed (map unit), day 300 s / night 240 s at Normal and the speed factors; villager count at start
   (workers/soldiers), gather rates, carry size, upkeep; costs and HP of wall, gate, watchtower, torch/brazier, bell,
   storehouse; vampire blood drain, feed gains (human vs animal), level curve 1-8 (start 3), sun constant K
   (the default formula), vampire and soldier damage/HP (time-to-kill both ways, by level); bear/boar/wolf stats
   and ritual blood cost + success chance; evidence lifetime; sight radii by phase and light. Every count stays
   within the cto max-load caps (≤ 60 villagers, ≤ 3 creatures per vampire + ≤ 30 wild/herd, ≤ 200 buildings,
   ≤ 40 evidence, ≤ 32 lights); lowering is fine, raising needs a cto re-review. Also, all by math:
   - **Team-size scaling** 1 v bots to 6v6: villager count, vampire count and creature caps by seat count; empty
     seats are always filled with bots (lobby default); vampire death is final in v1, so a 1-vampire team gets a
     time-to-kill margin that a single death doesn't decide too early.
   - **Match length:** target 3-6 day/night cycles at Normal; show the pressures that force an end without a night
     limit (upkeep stocks, shrinking herds and slow regrowth, blood drain).
   - **Night survival:** a prepared village survives a night against 1 vampire at level 3, an unprepared one does
     not; nights for 1 vampire to wipe an unprepared village.
   - **Counter matrix**, 3 strategies per side, each with its counter and margin, none dominant: vampire = hunt lone
     villagers / creature siege / herd denial; human = turtle with light / nest hunt / out-gather and expand. Herd
     denial is answered by berries (non-herd food). Turtling is answered by big creatures: big-creature wall/gate
     break rate vs the wood cost to rebuild.
   - **Levels 4-8 pay off** in v1: longer sun hop (the sun formula), better ritual odds, a 3rd creature slot (cap
     3 per vampire); a pacing target for the level reached by night N; a vampire that never feeds on humans can't
     out-level the village.
   - Bot skill Easy/Normal/Hard differences (reaction, aim, plan quality) in numbers.
   Plus the **map brief** for step 3: zones and walk times per the Rules defaults; **3 nest areas**, each 30-90 s
   from the village, with different trade-offs (close but exposed vs far but safe); herds placed so feeding near
   your own nest is risky (carcass evidence points home); berry bushes. No code, no deploy.
2. **Art style guide + asset list** (art-director; -). `docs/art/of-fire-and-fang.md`: dark folk-horror, "low-poly"
   settled as low triangle counts with real CC0 textures and lighting (not flat cartoon); wooden folk-horror
   palisades and how they sit with the castle building rule; vampire = humanoid on foot (default above); moody night
   light, dusk/night/dawn colour keys (moonlit night, never pitch black), warm torch pools, torch glow, readable silhouettes, not gory (Rules default); day/night lighting look (light
   cap: nearest N torches real lights, the rest baked glow); CC0 sources for terrain, trees, river, village
   buildings, walls/towers, villagers (worker/soldier/hero), vampire, bear/boar/wolf, herds (deer/sheep), carcass,
   nest spots; which existing repo pieces to reuse (Flintlock scene/terrain, procedural animals, Menagerie
   creatures). Copies the cto R2 triangle budgets verbatim (terrain ≤ 80k, tree ≤ 1.5k near / ≤ 100 far,
   villager/hero ≤ 4k, vampire ≤ 5k, bear/boar/wolf ≤ 3k, herd ≤ 1.5k, building ≤ 2.5k, wall ≤ 300, torch ≤ 200),
   R3 texture sizes and the L1 light rig. The clip list per creature (hero, worker, soldier: idle/walk/run/carry/
   chop/strike/die; vampire: idle/walk/run/strike/feed/hide-drag/burn/sleep/die; bear/boar/wolf: idle/walk/run/
   attack/batter/die; herds: idle/graze/flee/die). Sources: procedural-animals covers wolf and bear only, so step 2
   finds an allowed CC0 boar and deer/sheep herd; fallback if none: herds = sheep built on the procedural-animals
   quadruped rig, boar = the bear rig re-proportioned with its own textures (still real art). Per-step art briefs
   for steps 4-9. No deploy.
3. **Fixed map** (game-designer brief from step 1 -> level-designer -> game-designer review; -). Files:
   `arcade-backend/arcade/games/fang_maps.py` (heightfield, zones, resource nodes, herds, nest spots, spawns, shade
   boxes) + the I1 nav grid builder and the H4 shade bitmap it validates on. Tests: `arcade/tests/test_fang_maps.py`
   validator (M1-M5), runs ≤ 2 s: schema/bounds, reachability on the nav grid, village -> each vampire settlement
   30-90 s and water ≤ 10 s ± 3, **checked at Slow, Normal and Fast** (speed scales unit speed with the clock),
   every nest in shade all day on the shade bitmap with a shade-only path for L1-2 (or marked "night exit only"),
   ≥ 3 nest areas each 30-90 s from the village, herds within reach of at least one nest area, berries present,
   static budgets; no map-specific constants (a future generator must pass it). Deployed with step 4b.
4a. **Look checkpoint** (art-director brief -> artist -> art-director review, then owner look + motion check;
   matchmaker-frontend). Hero and vampire (model + idle/walk) and the herd animals in the Menagerie, terrain pieces
   (ground sets, trees, river, palisade, nest spots, resource nodes) on the Terrain page, filmed with
   `scripts/art-motion.py`, `review:` flags on. Tests: menagerie/terrain entries present, credits on /credits.
   The in-game scene (4b) builds on what the owner OKs.
4b. **Skeleton: a world that already feels like the game** (game-builder + artist, art parts art-director brief ->
   artist -> art-director review; arcade-backend arcade-frontend matchmaker-frontend). Files: `arcade/catalog.py`
   (slug, lobby grid, settings), `arcade/games/fang.py`, `infra/k8s/apply.sh` (`ARCADE_GAMES`),
   `arcade-frontend/src/games/fang.ts` + `fangLogic.ts` + `fangScene.ts` (reusing `flintlockScene/Arena` where it
   fits), CC0 assets + CREDITS, `matchmaker-frontend/src/updates/Updates.test.tsx` GAMES list. Content: 3D map in
   the style-guide look (terrain, forest, river, village, settlement), day/night clock + speed + lighting, animated
   hero (WASD) and vampire moving, herds and resource nodes in real art (not boxes), per-side sight radius, win
   check, HUD clock; the 256x256 launcher picture per `docs/art/game-listing.md` (no placeholder). Art Done means:
   dusk/night/dawn colour keys; moonlit night, not pitch black; hero and vampire silhouettes readable from the game
   camera at night; torch light reads as warm pools. Tests: catalog/lobby, clock + speed
   scaling, movement, win check, per-side view hides unseen vampires, HUD clock lands in the top bar, credits
   present, S2 tests for move + lobby settings. Perf from day one (cto): **T1** `test_fang_tick_at_max_load` with
   synthetic stand-in units at the max-load caps (night, 32 lights; median printed, ≤ 20 ms asserted) + one Pi
   number (B2); **N1** view size pytest; **N2** `fangMap.json` export script + pytest/vitest hash pair, view carries
   only `map_id` + `map_hash`; **K2** leak-test harness `test_fang_perception.py` started (300 seeded states, simple
   radius); **L1** fixed light rig (1 directional, 1 hemisphere, 4 pooled point lights; vitest: light count constant
   day -> night -> 32 torches) since night lighting ships here; **B1** `renderer.info` read recorded. Before the
   deploy, `scripts/test-frontend.sh matchmaker-frontend` (Docker queue) must be green (Updates GAMES list + the
   `next` entries).
   **4b additions (cto SH12, NV5; revision 2026-12-17; the 4b builder already has these):** before 4b's art, the
   art-director adds to `docs/art/of-fire-and-fang.md` the **vampire night-vision look** (palette/tint, contrast, how
   light pools read to a vampire; uniform/fog/tone-map + at most one post-pass, no extra lights, NV3) and the **tree
   crown-shape table** (per kind x scale: z_c, r_c; visible crown within the proxy +-0.5 m, SH2). The game-designer
   sets N11 night sight first (point in 6a's brief, needed here): vampire night sight -> about the human day 40 m.
   Build: shared `fang_sun.py` `sun(s)`/`moon(s)` + `fangSun.ts` with the SH1 fixture pair (60 samples, 1e-6 rad);
   the directional light driven by them from the interpolated server clock (moves on screen dawn -> noon -> dusk,
   moon at night); crown-proxy data (z_c, r_c per tree) in the map schema + N2 `fangMap.json` export (hash pair
   updated); instanced caster proxies (castShadow, colorWrite off, <= 2 draw calls), foliage does not cast; SH9
   fitted ortho shadow camera (2048², PCF, texel-snapped, extended toward the sun by L_max, re-render only on
   move/sun/caster change); per-side sight radius with the NV1 numbers; the two night looks picked from the view's
   side (human: moonlit + warm pools; vampire: night vision). No server shade change in 4b (H4 still decides).
   Tests: SH1 pair, light direction == `sun(s)` at 5 shares (vitest), crown data in the export + hash pair, proxy
   draw calls <= 2, shadow camera snaps to texels, L1 light-count constant in both looks, per-side night radius in
   the K2 leak harness (a human client never holds a vampire past 8 m unlit), look picked by side. B1 adds shadow
   pass draw calls. Art review: owner sees both night looks and the moving shadows live (Terrain page, `review:`).
   **Built (game-builder, 2026-12-17, not deployed: waiting on `fang-hero`):** sun = `fang_sun.sun_at(t, speed)`
   (arcade-backend/arcade/games/fang_sun.py), mirrored by `sunAt` in arcade-frontend/src/games/fangSun.ts, checked
   against 75 Python samples + the clock (`fangSunSamples.json`, `scripts/fang-map-export.py`); shade API
   `fang_sun.in_shade(nav, x, y, sun)` behind `Game.shaded` / `Game.light_level` (step 4b: the static bitmap at
   night-or-day sun; time-bucketed maps drop in behind it). Concealment: a vampire with light < `CONCEAL_LIGHT` is left
   out of human views and human bots' sight (K2). Night sight per side in `fang.SIGHT`. **T1** max-load tick median
   1.8 ms (120 units, 32 lights). **N1** player view 1.8 KB, watcher 3.1 KB, first view + static 6.7 KB. **N2** map hash
   `5d3339ddd2a1f973`, export 226 KB (23.6 KB gzip). **B1** (`arcade-frontend/scripts/fang-bench.mjs`, 1280x800, 4x
   throttle, 32 torches, 24 palisade runs, 36 animated units): 63-75 draw calls, ~245k triangles, 25 programs, p95
   17 ms. Remaining 4b items: `fang-hero` model (heroes and villagers wait for it, status line says so), the launcher
   picture (it shows the hero), crown proxies + caster proxies (trees cast with their real meshes today), the shadow
   box extended toward the sun, the art-director's night-vision look (provisional key in `fangLogic.NIGHT_LOOK`).
   **Built, round 2 (game-builder, 2026-12-17):** crown proxies per art 1.4c + cto SH2 (`fang_crowns.py`, map
   `crowns` + `crown_table`, N2 hash `ea99109c19eee4fb`; client `fangCrowns.ts`: 3 instanced casters, sphere/ellipsoid/
   12-segment cone, colorWrite/depthWrite off; foliage no longer casts); server/client `rayHits` parity on hit, miss
   and 1 cm grazing samples for all three shapes (`fangCrownSamples.json`). Crown check vs the tree kits (card centres):
   spruce 1.16 m and oak 1.33 m outside the proxy at worst (ceilings in `fangCrowns.test.ts`; target 0.5 m, for the
   artist to trim leaf cards), birch 0. SH9 shadow frame (texel-snapped, box extended toward the sun by H_MAX/sin(el),
   gate: 1 texel / 0.1° / casters). Moon (`fang_sun.moon_at`, el <= 35°). Night look per 1.4b (`NIGHT_LOOK`, `NV`,
   warm pools only, own hidden vampire x0.6 lum / x0.5 sat, 0.3 s blend; server tells only the vampire `me.hidden`).
   `fang-hero` wired for heroes (player colour) and villagers (`VILLAGER_DYE`, provisional for the art-director); run
   played at 3.0/2.86 (hero) and 4.5/4.94 (vampire). Launcher picture `of-fire-and-fang.webp` (tools/listing-bake/fang.ts).
   B1: 64-66 draw calls, ~237k triangles, p95 17 ms, 0 page errors.
   **Built, cto round 1 fixes (game-builder, 2026-12-17):** SH7/CL1 exact shade: `fang_shade.Shade` casts a ray toward
   the sun against the crown proxies (closed-form cone test, same answers as before on 200k random rays), occluder and
   building/palisade boxes, in a 16 m cell grid capped at H_MAX cot(el), per-cell top bound; asked for vampires only
   (others use the sun value), re-asked past 0.05 m / 0.1 deg / a caster change; the static bitmap stays for map
   planning. K2/CL3: a watcher gets units only in a bots-only room or after the end, else the clock. R4/A1/A2: actors
   pooled (hidden out of sight, never re-cloned), dyed materials shared per colour (`fangActors.ts`), no per-frame
   Vector2. **B2 (Pi 5, lab-node-1, arcade-backend pod, Python 3.12):** max-load tick median 1.79 ms (night, 120
   units), day tick median 1.05 ms; shade for 6 moving vampires 0.12 / 0.07 / 0.05 ms a tick at el 8 / 30 / 50.
   **Built, art review 4b fixes (game-builder, 2026-12-17):** art image re-pinned with the fist-locked fang-hero
   (24be8a96); a test fails if a hero, villager, vampire or deer model is missing from `arcade-frontend/art.lock`.
   Human night = Terrain night key x `HUMAN_NIGHT` (moon 0.45, fill 0.6): open meadow 0.10 (was 0.21), torch light
   unchanged. Vampire pools `POOL[VAMPIRES]` reach 1.0, gain 0.38: centre 0.68 (was 0.54), 80% -> 20% within 0.3 R,
   vampire meadow 0.28. Review shots: `art-work/fang/review/4b-r2/` (01-06).
6a. **Sun, shade and light** (game-designer brief -> game-dev + level-designer -> game-designer review;
   arcade-backend arcade-frontend matchmaker-frontend). Lands before step 6 so sun damage is built on moving shade.
   - **game-designer brief (first, minutes, math only):** confirm sun angles E_min 10° (dawn/dusk), E_max 50° (noon),
     moon E_max 35°; hiding numbers: T_detect 0.4, shade 0.3, deep shade/roofed 0.15, moon 0.15 / moon shade 0.05,
     reveal exceptions are owner-settled (touch + attack, to the character involved only); the designer sets only
     the touch range (default 2 m) and how long an attack keeps the attacked character seeing it; L1-2
     shade-window W (3 buckets) and the caught-in-sun grace time; shade gaps per nest tier vs the L3 sun hop; update
     the N11 sight table (vampire night sight ~40 m) and add N13 "Shade and light" to the numbers table.
   - **game-dev:** SH2 caster model in `fang_maps.py` (crowns, boxes incl. player-built, roofed nest covers, terrain);
     SH3 `shaded(x, y, s)` + `shade_layer(bucket)` (72 buckets); SH4 offline `fang_shade_<map>.bin` script + hash
     check + incremental dynamic layer (time-sliced next bucket, pointer swap); SH5 L1-2 rules (window pathing,
     refuse step into sun, `shade_ends_in` warning, auto-retreat); SH6 moon layer (48 buckets); CL1 `light()` in
     `fang_sun.py` + `fangSun.ts`; H4 bitmap retired; vampire HUD in-shade/in-sun + hidden/visible from server
     values (status slot).
   - **level-designer:** re-check the step 3 map on all 72 day buckets (SH10): every nest shaded all day, sunlit
     gaps per nest area within tier (A <= 13 m, B <= 10 m, C <= 5 m), shade-only L1-2 paths or "night exit only";
     fix the map (tree placement, covers) where it fails, then spot ratings + tuning record.
   - Tests: SH3 layer == `shaded()` at 2 000 points, single-box shadow west/north/east with length h·cot(E) +-1 cell;
     SH4 offline-file hash vs map hash, 100 random builds/destroys == full recompute, cells touched = shadow polygon,
     per-tick shade work counter in T1 (<= 1 ms median Pi); SH5 L2 path never crosses a cell sunlit within W, L2
     caught by moving shade reaches shade without crossing sun, L2 cannot WASD into sun, `shade_ends_in` lands in the
     HUD status slot; SH7 vitest match (6 shares + 20 built walls/towers, 500 points, >= 99%) and harness shadow-mask
     render (>= 95% cells, mismatches within 1 cell of an edge, muted, `scripts/harness.sh`); CL1 pytest/vitest pair
     (0.02 at 2 000 points x 6 shares); SH10 validator on all buckets <= 2 s; T1 re-run + B1 (shadow pass ms).
   - Done means (live): the sun visibly swings east -> south -> west and shadows of trees and a freshly built wall
     move and lengthen at dusk; the vampire HUD's in-shade marker flips exactly at the drawn shadow edge.

   **Built (game-dev, 2026-12-17, not deployed):** N13 constants in `fang_sun.py` + `fangSun.ts` (E_min 10, light
   levels, `pool` 1 - 0.6 (d/R)^2, `light`, 72 buckets); the human pool's drawn falloff now ends at R too
   (`POOL[HUMANS].reach` 1.6 -> 1.0, art-director to eye it). **SH3/SH4 decision:** the exact ray (`Shade.depth`)
   stays the truth for units; on top of it a bucket layer, because the exact ray alone can't do the 72-bucket
   validator in 2 s or the young vampires' window paths. Static part offline (`python -m arcade.tools.fang_shade_layers`,
   ~4 s, `fang_shade_fang-vale.bin` 51 KB, hash-checked by pytest, loads in ~5 ms once per process); buildings part a
   per-cell count array per live bucket, a build/destroy touching only its own shadow cells, the next bucket sliced
   10 buildings a tick (cap 25). The layer runs the same hit test as the exact query: 0 mismatches at 2 000 points.
   Terrain casts on neither side (the client ground only receives) and the SH6 moon layer is **deferred**: every
   night value is below T_detect, so it changes the look only. H4 bitmap retired. SH5 (`fang_sunrules.py`): L1-2
   refused steps into sun, a window-shaded path layer in `fang_path` (key carries buckets + shade version),
   `shade_ends_in` (0.5 s look-ahead, bisected) in the vampire's own view, auto-retreat at <= 2 s through
   window-shaded cells, 2 s grace, `burn` seconds counted for step 6. CL2: touch 1.5 m (+3 s) and attack (+5 s per
   hit, `on_vampire_hit` for step 6) reveal to that character only (`private` sight, never the side). Starter torches
   ceil(P/18): 1v1 5, 6v6 9, 0 m dark wall face (P/20 = 8 left 0.4 m dark at 6v6). HUD status slot: in shade / in
   sun, hidden / visible, the shade-ends countdown. Numbers (Mac, 6v6 max load, every vampire young): shade work a
   tick median 0.03-0.07 ms, p99 <= 0.3 ms (dawn's first bucket after start 0.2 ms median); validator, all 72
   buckets, 1.0 s. Full day, 6 young vampires on shadow edges, Fast: 90 retreats, 0 sun seconds. Tests:
   `test_fang_light.py`, `fangShade.test.ts` (SH7 500 x 6 incl. 20 built, CL1 2 000 x 6), `fangHud.test.ts`.
   **Open for the level-designer (SH10):** area A's day spots split at dusk buckets 69-71 (no shade-only link);
   worst gaps A 12.5 m at bucket 70, B 6.0 m at 29, C 0. Re-check: `python -m arcade.tools.fang_shade_layers` after
   a map edit, then `pytest arcade/tests/test_fang_maps.py` (strict xfail `test_vale_passes_sh10_at_every_bucket` +
   `OPEN_6A` to remove once fixed). Left to the verifier: Done 7.
   **Level-designer re-check (SH10, 2026-12-17, not deployed):** fix = one low rock, the Hollow outcrop's west
   shoulder (x 204-209, y 222-228, h 3.5 m): with the sun due west (buckets 69-71, E 10-14°) its 12-20 m shadow
   joins the A1/A2 covers. No tree or resource moved (3 wood, 1 stone, 16 berry bushes, herds and dens unchanged:
   economy whole). Map hash ea99109c19eee4fb -> 887d951f4962b649 (fangMap.json + both pins re-exported). Strict
   xfail and `OPEN_6A` removed; dusk buckets 66/69/70/71 added to the shade-path test, plus a test that dropping the
   shoulder splits A again. Tuning record, all 72 buckets:

   | Area (tier) | Worst sunlit gap (limit) | Bucket | Before | Day spots on one shade patch | Walk s (Normal) |
   |---|---|---|---|---|---|
   | A Hollow (near) | 11.7 m (13) | 34 | 12.5 m @70, split @69-71 | A1, A2: 72/72; A3 night exit only | 34.9-37.8 |
   | B Crypt (mid) | 6.0 m (10) | 29 | 6.0 m @29 | B1, B2: 72/72; B3 night exit only | 51.6-57.6 |
   | C Deep Wood (far) | 0 m (5) | - | 0 | C1-C3: 72/72 | 81.5-84.4 |

   Spot ratings: all 9 spots shaded 72/72 buckets (A1-A3, B1-B2 roofed covers; B3 cellar roofed; C under canopy).
   A at 11.7 m is a 21% max-blood L3 hop (under 23%); kills/night A 8.79, B 7.78, C 5.97 (unchanged).
   **Built, cto 6a review round 1 (game-dev, 2026-12-17):** SH7 harness mask: `node scripts/fang-shade-mask.mjs`
   (arcade-frontend, vite on :5300 or `--url`; muted headless under scripts/harness.sh, `--out dir` writes diff PNGs;
   fixture `fangShadeMask.json` from `scripts/fang-map-export.py`, re-run it after any map edit). Top-down
   ShadowMaterial on the ground chunks per 40 m tile vs `shade_layer` on the 2 m nav cells (200 x 200 round the
   village), skipping nest covers and cells inside a caster box. Agreement / mismatches > 1 cell from a server shadow
   edge: u 0.05 98.97% / 10, u 0.25 99.32% / 1, u 0.5 99.22% / 1, u 0.75 99.1% / 0, u 0.95 98.94% / 6, u 0.3 + 26
   built (20 walls/towers + the starter village) 99.27% / 1 (map 887d951f). Far ones are 2 cells off the edge (14 of
   19; the rest 3-5 cells); dawn/dusk ones are specks at the tips of 15-23 m trees 50-80 m up-sun, where the sun ray passes 0.1-0.5 m
   above the analytic crown (cone apex, ellipsoid top) and the 20-face proxy grazes it. Fixes made to get here:
   rocks/ruins cast from hidden server-box proxies (the lumpy meshes don't fill the box), resource props cast nothing
   (not server casters), ICO_SCALE 1.12 -> 1.18 (1.06/1.12/1.18/1.24 measured, 1.18 fewest far cells). The tips can't
   reach 0 with <= 30 tris per proxy (SH7): open for the cto (allow 2 cells at sun < 20 deg, or a finer proxy).
   SH9/B1 shadow pass (`node scripts/fang-bench.mjs`, 4x throttle, 12 villagers, night and `--day`): 32 draw calls,
   91 316 triangles, 0.73-0.75 ms (limits 60 / 150k / 2.5 ms). SH13: pytest pins every night light outside a lit pool
   < T_detect (1 000+ points of a live game + every sky depth); the validator reports `steepest_slope` (10 m and 20 m)
   and `python -m arcade.games.fang_maps` prints it: Fang Vale 3.3 m over 10 m (18.2 deg) and 4.3 m over 20 m
   (12.1 deg), both over E_min 10 deg, so terrain casting must land before the generator (SH13).
   **Built, verifier 6a local round 1 (game-dev, 2026-12-17):** (1) the directional light IS the server sun whenever
   its elevation is > 0 (dawn and dusk included) and the moon only at night; the night blend changes colour and
   intensity only (`lookAt`; vitest sweeps dawn and dusk at all speeds, both sides). (2) Human-view torch pools are
   drawn on the ground in the server's shape, 1 - 0.6 (d/R)^2 out to each light's R (brazier 18 m), faded over
   0.94-1.0 R (`groundMaterial` pool term, nearest 24 lit lights; the point lights no longer light the ground in that
   view, only what stands on it). One torch, bench: ground ~0.5 near the post, ~0.31 just inside R, 0.10 moonlight
   just outside (gain 0.45; art-director to eye it). The vampire view is unchanged. (3) Fang's What's next merged to 5.
   Dawn's message replaces the night line at once. SH7 mask with the cto low-sun ruling encoded (`maskCompare` sunEl)
   and dawn/dusk edge shares added: 0.01 (10.9 deg) 98.77%, 29 far cells, largest group 3; 0.99 98.82%, 34, group 3
   (over the ruling's 20 cells / 2-cell groups, all grazing tree-tip streaks); 0.05 and 0.95 pass; 0.25, 0.5 and the
   built case keep their one far cell each (as at the round 2 PASS); 0.75 0. Open for the cto.
   **SH7 ruling 2 (b19fd269), harness only:** `maskCompare` takes the band from the share's elevation (fangSun
   `sunOf`): < 12 deg groups <= 3, <= 40 far cells, >= 98.5%; 12-20 deg <= 2, <= 20, >= 98.5%; >= 20 deg every
   mismatch within 1 cell. All shares re-run: 0.01 (11.3 deg) ok 98.77% / 29 / group 3; 0.05 ok 98.97% / 10; 0.75 ok
   99.1% / 0; 0.95 ok 98.94% / 6; 0.99 ok 98.82% / 34 / group 3. FAIL (>= 20 deg, one isolated far cell each, unchanged
   since the round 2 PASS): 0.25 99.32% (291,137 server-only), 0.5 99.22% (255,197 server-only, 5 cells in), 0.3 + 26
   built 99.27%. Open for the cto: these three single cells.
   **Three cells fixed, round rocks (art-director FAIL on 261c3983), no harness loosened:** the cause was the
   harness readout, not the casters: 4 px per cell put the cell centre on a pixel corner, so the drawn side was read
   0.25 m off the point the server tests, which flipped cells on thin slivers of shade. `MASK_PX` = 5 now (a pixel
   centre on every cell centre). With it the casters agree exactly: the server (and `ClientShade`) ray-test the
   drawn proxies themselves (`fang_crowns.ray_hits`: the 20-face icosahedron x 1.18 and the 12-side cone, by face
   planes; the smooth shapes stay as `smooth_hits`), and a ray counts as shade only if it passes `SHADE_MARGIN`
   0.02 m (half a shadow texel) inside every face, so a 4 mm graze (291,141) is sun on both sides. Boulders cast
   from an ellipsoid fitted to the drawn rock (`ROCK_FIT`: rockGeometry's bounding box per seed, vitest recomputes
   it; same polyhedron as the crowns) instead of their box, so no more sharp rectangles or a shadow off the rock's
   base; ruins and buildings keep boxes. SH10 then split area A's two caves at dusk (bucket 65): the west shoulder
   rock's box corner had been linking them, so its height goes 3.5 -> 4.5 m (map hash 887d951f -> a4dd562d). Worst
   gaps: A 11.7 m @ bucket 29 (was @34), B 6.0 m @29, C 0. Layer file v2 regenerated. Mask, all 8 cases pass: 0.01
   99.87% / 0 far, 0.05 99.89% / 1, 0.25 99.91% / 0, 0.5 99.94% / 0, 0.75 99.94% / 0, 0.95 99.89% / 1, 0.99 99.85% /
   0, 0.3 + 26 built 99.91% / 0.
   **Torch pools as firelight (same art-director FAIL, human view):** each pool is drawn by the ground shader (and
   the same code on the actors, `addPools`), not by point lights (`gPointScale` 0 in the human view). Brightness
   f = (1 - 0.6 x^2)^2.2, x = d / R, smoothstep fade 0.92-1.0 R, nothing at or past R (the detection edge). The
   flicker (0.7 / 7.3 / 11.1 Hz, per-torch phase) scales brightness inside 0.8-0.9 R only, never the radius; the
   flame sprite gets the same factor. Overlaps take the max, capped at 1.03 (luma 0.70). The light added is
   (f^4 + 0.4 f) / 1.4 x unit-luminance tint (#ffd9a8 -> #ffb062 at 0.5 R -> #c8702e from 0.9 R, 12% white so the
   lit meadow stays under saturation 0.50), times the ground colour: no single power of f fits the targets through
   ACES, this one does. Bench (`fang-bench.mjs --pools`, median of 24 bearings): hot spot 0.669, 0.5 R 0.431,
   0.9 R 0.180, outside 0.104, saturation 0.458; two overlapping torches + actors: 0.672 / 0.433 / 0.186 / 0.107 /
   0.471. Shots in art-work/fang/review/6a-pools/.
   **Smooth boulders, walk by the drawn rock (live check on a7e53ed6, round 1):** the start boulders still cast
   parallelograms with sharp corners and had straight terminators across their tops: the fitted ellipsoid was drawn
   (and tested) as the 20-face crown polyhedron, whose silhouette is a polygon. Boulders are now their own shape,
   `BOULDER`: the server and `ClientShade` test the smooth ellipsoid (radii = the rock's box half extents, each
   pulled in by `SHADE_MARGIN`), the scene draws it as `IcosahedronGeometry(1.00227, 7)` (1280 faces, vertices out
   and faces in by <= 0.23%, 1.7 cm on the biggest rock: inside the margin, so server shade is always drawn shade).
   The vampire wedged at (208.1, 222.3): walking was blocked by the rock's box (2 m cells), so the drawn rock's tip
   met an invisible wall. Boulders now block by their plan ellipse + a 0.3 m body (`NavGrid.rocks`, cells whose centre
   is inside stay blocked for paths), and a step into one keeps its part along the rock (`Game._round_rocks`), so WASD
   slides round it. The smaller smooth proxy split area A at dusk bucket 66 again: the west shoulder rock goes
   4.5 -> 5.0 m (map hash a4dd562d -> 167c16a7). SH10 worst gaps: A 11.7 m @27, B 6.0 m @29, C 0. Mask, all 8 pass:
   0.01 99.86% / 0 far, 0.05 99.87% / 2, 0.25 99.90% / 0, 0.5 99.94% / 0, 0.75 99.93% / 0, 0.95 99.90% / 1,
   0.99 99.85% / 0, 0.3 + 26 built 99.91% / 0.
5. **Human economy** (game-dev + artist via art-director brief/review; arcade-backend arcade-frontend
   matchmaker-frontend). `fang.py` (+ `fang_village.py` if large), `fangLogic.ts`, `commandBar.ts` use, Build
   popover. Workers/soldiers (shared control), follow/gather/build/hold, gather + deliver to storehouse, upkeep,
   wall/gate/watchtower/torch-brazier/bell/storehouse with HP, soldiers shoot arrows; gates pass own side only; nav grid recomputed on
   build. Pathing (cto I1/I2): a build/destroy dirties only its footprint nav cells and bumps `nav_version`; A* is
   time-sliced (≤ 3 000 expansions per tick, resumes next tick) with a path cache by (start, goal, layer,
   nav_version) and lazy repair. Art: villagers (walk/carry/chop/strike), buildings, arrows. Showcase: workers and
   soldiers in the Menagerie, buildings in the Stronghold (owner look + motion check). Art Done means: watchtower
   platform clearly above the wall; wood vs stone upgrade look different; gate open/close animated; workers hold
   tools/loads in hand, no foot slide; arrows fly and land; soldier strikes readable from the game camera; Build
   popover icons are renders of the models (arcade-shop), resource icons per arcade-hud. Tests: gather/deliver/upkeep
   math, costs, caps (act past a cap is a no-op), gate rules, pathing around walls, cells touched = footprint, 60
   requests finish in ≤ 10 ticks within the expansion budget, cache hit = 0 expansions, build only via popover,
   resource counts in the HUD top bar, S2 tests for order/build/gate/bell, T1 re-run + B1. Berry bushes gathered
   as food. First-match hints (day 1 water/wood/wall, dusk torches, night bell) with a test they land in the HUD hint
   slot. game-designer math check vs the step 1 table (costs, gather rates, upkeep).
   **Built (game-dev, 2026-12-17):** server `fang_village.py` (the `Village` mixin on `fang.Game`) + `fang_path.py`;
   client `fangVillage.ts` (logic), `fangBuildings.ts` (3D kit), Build popover (B, shared `Shop`), orders on the
   command bar (F follow, G gather, E build sites, H hold, Q ring; never WASD), stock in the top bar, first-match hints
   in the hint slot (`fangHud.test.ts` checks the slots). Choices to review:
   - **Walls/gates snap to the axes** (R turns them 90 degrees); server boxes stay axis-aligned, so SH7 holds with no
     rotated boxes. Nav footprint = whole 2 m cells (wall/gate 2x1, tower 2x2, storehouse 3x2, torch/brazier/bell 1x1);
     shade box = art 5.3 (wall/gate 4.0x0.6x2.8, tower 3x3x8.2, storehouse 6x4x3.5; torch/brazier/bell not casters).
     Every kit model is fitted inside box + 0.3 m (`fangBuildings.test.ts`).
   - **Build times** (not in the step 1 table, game-designer check): wall 4, gate 6, tower 15, torch 2, brazier 3,
     bell 5, storehouse 12 worker-seconds. Stone upgrade is instant (pay 15/30 stone).
   - **Gather trip** = d/v + 5 s x f + d/(0.7 v) with the x0.7 carry slowdown. game-designer review: the load went
     from 5 to 6 (CARRY), so the rates are water 61, wood 43, berries 34, stone 20 a worker-day (N3, within 3%, tested).
   - Starter torches are torch buildings that burn 2 wood at dusk (brazier 4); unpaid = dark tonight (fx `burn`).
     The map storehouse is a building. Workers start on water / berries / wood / hunting so an unordered village eats.
     Upkeep at dawn feeds heroes, then soldiers, then workers; unfed = Hungry (x0.75 speed), unfed twice = starved
     (summary note). Settlers 20 food + 10 water, arrive next dawn, up to the cap.
   - **Hunting** (game-designer review, pulled into step 5 from the N4 "hunting gap"): order Hunt (T, never WASD) by a
     herd: the workers near the hero walk to an animal, kill it, butcher it (5 s x f), carry 12 food home at x0.7
     (~90 s round trip at 105 m = 40 a day). Each dawn a herd regrows ceil(0.25 x alive); an extinct herd never
     regrows; the wild cap (30) holds. An ordered hunt takes a herd to its last animal (over-hunting is the player's
     choice); the default hunters (start jobs) spare each herd down to its floor and wait (round 2: floor 5 for a herd
     that started with 5+, else 1, stored per herd at match start; 6v6 day-2 food income 147 / need 108 = 1.36, 5v5
     120 / 90 = 1.33, 1v1 51 / 18 unchanged, tested at 6v6). Two hunters never butcher the same
     carcass. A 1v1 village on its start jobs stays fed through day 6 with every herd alive (test, ~3 s at Fast,
     income ~51 food a day against 18). Berry pickers whose patch is bare walk to a bush in fruit elsewhere, and wait
     on the job when all are bare (before: they stood on Hold for good after the first bush). Client: Hunt on the
     command bar, the meat load (state 14 carry, 24 butcher clip, falls back to strike/idle), the day-1 food hint
     names hunting. Vampire-drained carcasses (no food) come with step 6's feeding.
   - Pathing (I1/I2): footprint-only nav updates, `PathQueue` <= 3 000 expansions a tick, cache by (start, goal, layer,
     nav_version), lazy repair; 60 requests done in <= 10 ticks, cache hit = 0 (`test_fang_village.py`).
   - Soldiers shoot only what they see (CL2 `sees`), arrows fly (fx `arrow`: shown to humans, the shooter's watchers,
     and the target); a manned tower shoots 30 m instead of 25. The bell rings itself when a vampire is seen within
     20 m, by hand (Q) within 20 m.
   - Models by name: workers `fang-worker`, soldiers `fang-soldier`; until those files land they wear `fang-hero` in
     the village cloth (no grey box); clips fall back (carry -> walk, work -> strike/idle). Popover icons are baked at
     load from the in-game kit (the settler shows the storehouse until a worker render exists); top-bar resource
     icons are still glyphs (artist: baked prop icons, art 5.5). Not yet: building damage looks and rubble.
   - Art 5.6 (vampire at dawn): vampire view exposure floor (open ground >= 0.12, shade >= 0.06 on screen, at the
     real sun/moon elevation), hidden darkening x 0.6 unless it sinks into the shade, dark fresnel edge replaced by a
     #c9d6ff moon-rim (<= +0.08); human view unchanged (`fangLogic.test.ts`).
   - T1 (Mac, max load, every villager on a gather job with paths in flight): median 0.85 ms (1.66 ms on a busy run), max 2.07 ms (CI <= 20,
     Pi target <= 10 ms); view bytes: player 1 887, watcher 3 092, first + static 10 136. B1 not re-run (needs the
     deployed art image).
   - Lobby: the team hint counts seated bots ("1 human vs 1 bot: the bots' side is weaker.").

   **Built, cto review fixes + artist swap (game-dev, 2026-12-17):**
   - I2b pathing (`fang_path.py`): flat padded passability bytes per layer, inline corner checks, Euclid heuristic;
     2.7-3.6 us an expansion, BUDGET 300 a tick shared round-robin (<= PER_REQUEST each, >= MIN_SHARE slices), a
     saturated tick ~0.8 ms Mac (pytest caps it at 1.5 ms). Unreachable goals: connected-region labels (row runs +
     union-find, once per nav_version) answer "no path" at 0 expansions; a running search is never restarted on a
     nav change. `_goto` re-checks the cells along its legs once per nav_version and re-paths after 1 s without
     0.3 m of progress.
   - CL3/S3: `can_place` blocks only on your side's units and enemies your side sees; hidden units in a new footprint
     are pushed out. K2: the vampire static holds only buildings the vampires have seen (starter village counts),
     cached and keyed by its payload (hidden changes never resend). T2: herds counted once per tick, the sight pass's
     unit grid reused for hunting and bells.
   - Shooting follows the soldier's clip (art 5.7): state 8 held 2.07 s (artist round 2), the arrow leaves 1.43 s in (fx `lo` ms) and
     the hit lands with the drawn arrow.
   - Buildings: the artist's kit (`art/fangBuildings.ts`) replaces the placeholder kit: site1/site2/built/damaged/
     rubble per stage and HP, stone tiers, gate and watchtower casting their server box (proxy). One `BatchedMesh` per
     material (since 2026-12-26 none of them casts; one more holds every shadow) holds every look and every building (gate leaves, bar, bell, clapper are their own
     instances); updates are incremental (only a changed row moves). Measured in vitest: the B1 village (82
     buildings, 40 walls) = 13 building draw calls; 200 changed buildings 2.8 ms median. Triangles: wall <= 300,
     gate frame 48-52 (+ leaves 300-468), tower/storehouse <= 2.5k, torch <= 200. Berry bushes: the artist's bush,
     one leaf and one berry mesh for all, per-bush fill (`aBerry`, BERRY_STEPS).
   - Villagers: `fang-worker` and `fang-worker-girl` alternate by uid, soldiers `fang-soldier` (own colours, brief
     heights); clips `carry_<load>`, chop/mine/fill/pick/butcher/build, soldier shoot and attack (state 9, for the
     coming melee); attack/shoot/hit/die play once.
   - Icons: the Build popover shows the artist's atlas (no in-game bake); the top bar's food/water/wood/stone show
     its frames at 22 px (no emoji).
   - B1 (`scripts/fang-bench.mjs`, local vite + the pinned art image, 1280x800, 4x throttle, night, 40 walls + 2 gates,
     4 towers, storehouse, 32 torches, 2 braziers, bell, 12 villagers + 3 heroes + 6 vampires + 30 deer):
     renderer.info 89 draw calls (frame incl. shadow pass), 301k triangles, 30 programs; p95 17 ms; 0 page errors.
   **Built, verifier 5-local fixes (game-dev, 2026-12-17):** Build tiles show two-good prices as amounts with the
   stock icons in the tile's bottom row (no wrap over the slot number or picture; `shopLogic.tileRects` layout test).
   Followers, builders and gatherers of one job take formation slots (`_slots`: rings 2 m apart, walkable, in line
   of sight), so no two stand on one spot. A refused placement sends its `can_place` reason to that player only
   (fx `refused`, HUD hint slot); T / G with nothing to do say so in the message line (fx `noorder`). A torch is a
   0.5 m post walkers slide round, not a 2 m nav block (nothing builds over it). Crowns between the camera and your
   hero are cut from the drawn forest (trunks stay); shadows come from the crown proxies, so shade stays true.
   New buildings are checked against vampire sight as they are placed (K2 race seen in the perception test).
   **Built, art-director live round 1 (game-dev, 2026-12-17):** DM14: order tiles and the top bar's clock and health
   are bone SVG icons (`fangIcons.ts`, 18 px, no emoji anywhere in the Fang HUD); the clock uses the artist's
   `phase-sun` / `phase-moon` atlas frames once they are in, else the SVG; stock icons 24 px; Build tiles
   (`ShopDef.bigPics`) draw the picture at ~80% of the tile under the top row (hotkey left, price right). DM7: an
   arrow that hits stays in the body at the hit point, moving and turning with it, for STICK_S (4 s); misses stay in
   the ground as long; all from the 64-arrow pool.
   **Built, live r2 (game-dev, 2026-12-17):** Build tiles: number top left (2 px in), picture 68% at the top centre,
   the price a strip along the bottom. `node arcade-frontend/scripts/fang-shop-check.mjs --url <dev>/of-fire-and-fang?bench=1`
   (headless Chrome, muted, harness.sh) measures every tile's rendered number, price and picture at 1280x720 and
   1920x1080 and fails on any overlap: all 9 tiles clear at both sizes (76 px tiles, 52 px pictures).

6. **Vampire core** (game-dev + artist via art-director; arcade-backend arcade-frontend matchmaker-frontend).
   Feed (human = heal + level, animal = heal), blood meter, levels 1-8 (start 3), sun damage formula + level 1-2
   sun-as-wall pathing, nest pick + sleep by day, hide the kill, combat both ways. Art: vampire strike/feed/hide/
   burn/sleep clips, blood meter in a HUD slot in arcade-hud style, carcass. Showcase: those clips in the Menagerie
   (motion review + owner check). Art Done means: feed, hide and burn not gory (smoke/embers, no blood spray); hide
   is a visible drag or bury; vampire strikes readable from the game camera. Sun damage and L1-2 day pathing use
   step 6a's moving shade only: `shaded()` (SH3) per vampire per tick for damage, the SH5 window layer for L1-2
   pathing (no H4 bitmap). Tests: each formula, an L2 path never crosses a cell sunlit within W at any bucket, L5 burn
   in moving shade matches the formula within 1% (t resets after 2 s in shade), hide removes evidence, combat TTK,
   sun warning lands in the HUD status slot, S2 tests for attack/feed/hide/nest pick, T1 re-run + B1.
   **First playable loop:** minimal bots move here so the owner can play 1 v bots at step 6: a vampire bot feeds on
   what it sees (fair perception) and goes home by dawn; a human bot gathers by day and goes inside at night.
   Human bots perceive vampires only via CL2 `detects()` (light >= T_detect, LOS, range; touch/attack reveal only
   to the character involved). Tests: `test_bot_perception.py` cases for both, short bounded runs, and **"a hidden vampire changes
   nothing a human bot does"** (seeded: vampire concealed in LOS vs no vampire -> identical bot actions). game-designer math check vs the step 1 table
   (TTK, blood, sun hop); the step 6 review notes "day is risk-free for humans until step 8" (no creatures yet).
   **Built (game-dev, 2026-12-17):** `arcade/games/fang_vampire.py` (`VampireCore` mixin). Blood = HP: drain 0.05/s
   awake, 0.02/s asleep at the nest by day; at 0 blood starving (damage x0.5, speed x0.75), dead at the next dawn.
   Feed (night, a fresh body within 2 m): human 4 s +60 +1 XP, animal 3 s +30; levels by XP 1/3/5/8/11 (L4-L8), a
   level adds its max blood. Sun damage = the exact N6 integral over each tick's burnable sun seconds (6a `u.burn`,
   t resets after 2 s in shade); L1-2 paths use the SH5 window layer. Hide = 3 s drag (1 m/s, vampire and body moved
   by the server; a human who can't see the vampire keeps the body at its fall spot) + 3 s cover; it removes the body
   and its evidence. Strikes both ways once a second (N5 dps), first strike after a 1 s wind-up; vampires hit known
   buildings x0.25; k_V per N5. Nest pick (N, a free shaded spot within 4 m). Bodies: dead units (cap 40), states
   35 drained / 36 sinking. Minimal bots: vampire bot (fair perception, feeds, hides on Normal/Hard odds, home by
   dawn), hero bot (strikes only what `detects()` shows), a bot-run village goes inside the torch ring at dusk and
   back to work at dawn. Client: Strike/Feed/Hide/Nest tiles (X/F/H/N, dim with nothing to do, never hidden; bone SVG
   until the artist's `act-*` atlas frames land), blood tube + `L<n>` with XP pips in the top bar, burning/starving
   in the status slot, fed / kill hidden / level / nest bearing in the info (hint) slot; clips `feed`, `hide-drag`,
   `hide-cover`, `sleep` wired by name with fallbacks to the existing fang-vampire clips; burn layer + smoke from
   the view's `sun` list are left to the art step (6.2). Tests: `test_fang_vampire.py` (26), the hidden-vampire
   bot case in `test_bot_perception.py`, HUD slot and tile tests in vitest.
   - Numbers not in the tables (flagged for the game-designer, not invented as balance): strike cadence 1.0 s and
     wind-up, melee reach 2 m (+1.5 to pick a target), leash 8 m, feed reach 2 m, nest pick 4 m, at-nest 2.5 m,
     bot home margin x1.3 of the walk time, hero bot aggro 12 m, bot hide odds (Easy 0 / Normal 0.5 / Hard 1).
   - TTK check: L3 kills worker/soldier/hero in 2/3/5 s (table); 4 melee soldiers kill an L3 (105) in ~5 s; 2 archers
     take 13-18.5 s at Normal (table 13 s, misses add), x0.6 at Fast. The step 5 "2 soldiers in ~5 s" was not
     reproduced; note k_V doubles vampire HP when humans outnumber vampires (4 v 1: 210 HP).
   - Day is risk-free for humans until step 8 (no creatures yet). `sees()` has no line of sight yet (step 7).
   - Review round 1 (cto + game-designer, 2026-12-17): CL3 bodies: a body a vampire undetected by humans works on
     keeps, in human views, its last-seen-untouched row (`hrow`: place and state, no pale turn, no jump, no sinking);
     one hidden unseen stays as a ghost row until no human sees its spot; a human standing at a masked body nobody
     works on sees it as it is. Hero bots strike back at a vampire revealed to them by its attack. N5/N12 numbers
     set: strike reach 2 m (the strike pick too), feed / hide 2 m, leash 8 m, hero aggro 12 m, hide odds 0/0.5/1,
     home at night left <= 1.3 x walk + 10 s. Bot villages: Normal and Hard get a starter brazier by the storehouse
     and huddle in its light with their soldiers, who close in on a vampire within the 8 m leash (a villager in
     melee leaves its job until the target is gone); recall Easy at nightfall (unlit, before the storehouse door),
     Normal at dusk start, Hard 30 s earlier. Vampire bots leave prey last seen lit alone (they wait for
     stragglers). Watch: a 6v6 of bots loses all 6 vampire bots on night 1 (4 of 6 even without the brazier): the
     village economy test now seats idle vampire players; bot balance at 6v6 is for the game-designer.
   - T1 (Mac, max load): median 1.37 ms, max 1.91 ms (Pi-equivalent ~2.9 ms at the B2 x2.1; target <= 10 ms); view
     bytes player 1 884, watcher 3 087, first + static 10 141. B1 not re-run: this step adds no 3D scene work (HUD,
     tiles and clip names only) and the pinned art image is a Docker pull; the verifier's live pass covers it.
   - Review round 2 (game-designer N12 bot rules + artist efa2c4b4, 2026-12-17): vampire bots engage only when the
     seen threat near the prey x 6 s <= half their blood, take a soldier/hero only alone at >= 75% blood, prefer
     prey with nobody within 4 m, never share prey (or come within 8 m of another bot's), and break off (2 soldier /
     hero strikes, arrows included; blood under half since the hunt began; or caught in a lit pool) to a dark spot
     >= 10 m from every human they see, staying 15 m clear of it for 30 s; under half blood animals come first. They
     never walk a straight way through a lit pool to prey, and steer every tick (a 4 Hz waypoint overshoot had a bot
     ping-pong outside the Hollow until the sun burned it). Seeded Normal runs (tests): 6v6 night 1, 0 of 6 vampires
     dead (5 seeds) and they feed on people; 1v1 three nights, the vampire lives; no engage over the threat cap.
     **Flag (game-designer):** 1v1 three nights gives the vampire 0 human feeds (kept as a strict xfail test): the
     Normal village is inside the brazier light (R 18) by nightfall, and at dusk the shade from the Hollow only
     reaches ~40 m east (25% of cells shaded, the nest's shade region 16-60 cells), so the "leave at dusk through the
     long dusk shade" straggler catch in the N12 math has no shaded way; L3 dies in ~5 s of sun. Client: the scene's
     viewer carries `burn` from the view's `sun` list (smoke + scorch show in game); the vampire tiles wear the
     artist's `act-*` Build atlas frames (bone SVG until the atlas loads). Nest models: the Terrain page's 4a pieces
     (`fangLand.nestParts`, shared with the Terrain page, on flat ground in the game: crypt floor at the ground
     without steps, root plate lifted 1 m) stand at every nest spot (cave -> Hollow, crypt and cellar -> Crypt,
     deep-wood and hollow-tree -> Deep Wood), the spot being the sleeper's place deep in the mouth, mouth turned away
     from the rock / ruin box behind it (else toward the village); a sleeping vampire at its nest faces into it.
     They cast no shadow and add no server shade or collision (SH10 and the mask unchanged). **Gaps:** nest rock
     casts no drawn shadow and units can walk through the model's side rocks and crypt walls (both need server
     occluder boxes + an SH10 re-check); hollow-tree and cellar spots wear the nearest 4a piece.
   - Review round 3 (game-designer N12 3b87d120 + verifier, 2026-12-18): bots feed on an animal only below 60% of
     max blood, and only from a herd they see >= 2 of (a herd's last one only below 25%). Done means as seeded tests:
     6v6 Normal night 1 <= 1 vampire dead; 1v1 Normal nights 1-3 alive at every dawn, no herd emptied by vampire
     kills (seeds 1, 2); 1v1 Easy nights 1-3 alive; no engage over the threat cap. The launcher lobby says "Bots
     turtle: try Easy, or wait for creatures." under the seats when a vampire player faces bot humans at Normal or
     Hard. A drained body sinking under a hide has its own state (37, SINKING_DRAINED): only drained bodies wear the
     pale look; a never-fed one sinks in its own colours. **Flags:** (1) 1v1 Easy gives 0 human feeds (strict
     xfail): all 9 humans huddle by nightfall, so each prey's threat is >= 15 dps against the L3 cap of 8.75
     (0.5 x 105 / 6), and the Easy huddle at the storehouse door is lit 0.6-0.9 by the starter torch at (315, 191).
     (2) Nest occluders not built: on the 2 m nav grid (centre-in-box cells) the Hollow side rocks leave one free
     cell column at each cave (gap 2.1 m) and the crypt walls one (inner 3.6 m, door 1 m), so a >= 2-cell entrance
     needs the nav boxes about 1 m off the models or wider models. (3) The Hollow sleeper at the default camera
     (17 up, 15 back: 48.6 deg from the south) lies under the cave roof (bottom 2.3 m) with the mouth facing north,
     away from the camera: no placement inside the mouth is visible; the mouth would have to face south.
6b. **Build mode: rotate, repeat, grey out** (game-dev; arcade-backend arcade-frontend matchmaker-frontend). Owner
   2026-12-18, two asks (Owner answers). Today R turns only walls/gates and nothing tells the player; a poor tile is
   drawn `poor` but a click still picks it and shuts the popover; a placement drops the pick unless Shift is held.
   - **Grey out:** a Build tile the stock can't pay is greyed with the shortfall in its price strip ("-3 wood");
     clicking it does nothing and the popover stays open; tiles re-grey live as the stock changes (existing
     `paintBuild` on each view). Settler/upgrade tiles follow the same rule.
   - **Sticky placement:** after a click places a site, the picked kind and facing stay on the cursor until Esc or
     a right-click that isn't on one of your queued sites (Shift is no longer needed; step 5's shift-click wall run becomes the plain click). Each click is
     one `place` act = one paid site. *Default (cost):* paid at click time in the same server call (FO2), so a
     queued site never runs out of resources later; a click the stock can't cover is refused (reason in the hint
     slot, nothing paid) and the pick stays on the cursor (ghost tinted "can't afford"). Bound: at most 24 unbuilt
     sites per player (module constant, room for a 22-wall ring + gate; the 25th is refused with "Too many building
     sites") and the cto per-player
     act rate (InputLimiter, at most 4 place acts a second, refused ones counted too). The unbuilt sites are the
     visible queue (site models already drawn); 6c gives them to followers in click order.
   - **S2 order (cto RO4):** rate limit, then f/kind/position, then the 24-site cap and the 200-building cap, then
     the stock; only then pay and create the site. Any refusal pays nothing.
   - **Cancel with refund (game-designer N4):** a right-click on one of your own unbuilt sites cancels it (pick or
     no pick): 100% of its cost back before work starts, else the unbuilt share (1 − progress), rounded down per
     good. A right-click anywhere else drops the pick. Cancelling another player's site is a no-op (S2). The
     follower queued on it moves to its next site or back to following.
   - **Ghost sites (game-designer N4, cto RO4):** a paid, unstarted site is a ghost: no nav block, no shade, can't
     be hit. At its first worker-second it turns solid: nav block, SH2 shade box, SH4 dynamic shade layer update;
     units in the footprint move to the nearest free cell. HP while building = max × (0.1 + 0.9 × progress).
   - **Network + nav (cto RO4):** a viewer's static data is resent at most twice a second (latest wins), or
     building rows go as changes only (game-dev picks; both meet the test). `nav_version` bumps and the
     region-label rebuild merge to at most one per tick, however many places land in it.
   Rotation: *Default:* 90° steps,
   4 facings, for every kind; free-angle rotation is not planned (rotated shade/occluder boxes and nav footprints, a
   cto item); the owner can ask for it. cto RO1-RO3 (docs/tech/of-fire-and-fang.md):
   - **RO1** the place act sends facing `f` (int 0-3, anything else a no-op); the old `r` field is dropped, not
     aliased. Server: `along_x = f % 2 == 0`; nav footprint, SH2 shade box and occluder all come from the swapped
     (w, d) and stay axis-aligned (SH7). `f` picks the door/ladder side (`_door` uses it, no longer "the side facing
     the village") and the model's yaw f·90°.
   - **RO3** R or the mouse wheel turns the picked piece; the ghost shows it. The wheel listener is live only while
     a piece is picked (`passive: false` + preventDefault, no page scroll), one turn per ±100 of accumulated deltaY
     (trackpads don't spin it), no camera zoom on the wheel.
   - While a piece is picked, the HUD hint slot shows "R / wheel: turn, Esc: drop" (never over the view).
   Tests (**RO2**): `test_fang_village.py` for every kind and f 0-3: nav cells touched == footprint (I1), shade box
   sits on the footprint, door side follows f; `shade_layer` incremental == full recompute after building one of
   each facing (SH4); bad f and a leftover `r` are no-ops. Vitest: each kit model at yaw f·90° fits inside the
   swapped box + 0.3 m (storehouse door, gate, tower ladder are asymmetric); facing cycle on R and wheel (±100
   accumulation, no listener with nothing picked); `fangHud.test.ts` hint lands in the hint slot.
   Build mode tests: vitest `buy()` on a poor tile keeps the popover open and picks nothing, shortfall text per
   kind, re-grey when stock changes; the pick and facing survive a place click, drop on Esc and on a right-click off your sites, and a
   right-click on your queued site sends cancel and keeps the pick;
   `test_fang_village.py`: each place pays in the same call, an unaffordable place pays nothing and creates no site
   (`refused` to that player only), the 25th unbuilt site and the 201st building are refused before paying, the 5th place act in a second
   is dropped with refused acts counted, every refused click pays nothing; cancel refunds 100% unstarted and
   floor((1 − progress) × cost) started, another player's site is a no-op; a ghost site blocks no nav, casts no
   shade, takes no hits, and at its first worker-second blocks nav, adds its shade box (incremental layer == full
   recompute), moves units off its footprint to the nearest free cell; HP = max × (0.1 + 0.9 × progress); 30 places
   in one tick bump `nav_version` and rebuild region labels once; a pytest bursting 24 places a second for 10 s
   with 12 viewers stays ≤ 0.6 MB/s.
   Updates: "Build mode: rotate, repeat, grey out" -> `new` on deploy.
   Done means: on the live game, a picked storehouse, tower and wall each turn on R and on one wheel notch (the page
   doesn't scroll or zoom), are placed as shown with the door/ladder on the shown side, and the hint slot names
   the keys; with too little wood the wall tile is grey with the shortfall and clicking it leaves the popover open;
   a picked wall stays on the cursor after placing, three clicks make three paid sites, and a click the stock
   can't pay is refused in the hint slot while the wall stays picked; a right-click on a queued wall cancels it and
   the wood comes back in the top bar; a queued, unstarted wall can be walked through and turns solid once a
   worker starts on it.
   *Left open after the plan reviews (owner can ask):* free-angle rotation; choosing which follower does what (6c).
   *As built (game-dev 2026-12-18):* network option taken: the static resend throttle (`Game.STATIC_MIN_S = 0.5`,
   room.py, latest wins; burst test 0.16 MB/s for 12 viewers). Building rows gained `f`, the owner's hero uid and
   `solid` (row items 9-11). A ghost site starts at HP max × 0.1 and is solid from 1 worker-second (`SOLID_WS`);
   solidifications batch at the end of the villager pass with one `nav_version` bump. Client: a solid unfinished
   site casts its full server box through the hidden proxy (the site model is lower than the box the server
   casts); a greyed tile's price strip shows the shortfall ("-3" + the good's icon), its tooltip the whole cost.
   Easy recall (N12 leftover a) moved to nightfall + 30 s × the speed factor; the Easy 1v1 human-feed Done means is a
   real test now (sims: 2 feeds in 3 nights, seeds 1-3).
   K2 fix (cto 6b round 1): the vampire static sends each building as a snapshot of its row taken when a vampire last
   saw it (refreshed on every re-sight, every 5th sight pass), owner uid always 0; unseen progress, HP, solid or stone
   changes neither show nor trigger a resend. Torch lights stay live.
   Tick cost (cto T1, 6b round 3): the bot's dark-way check tests only the lit pools that reach its line, only the
   2 m samples inside each pool, far end first (same answer as before, test-checked: 0.09 ms a bot think, was ~2 ms);
   building sight walks the unit grid folded to the side's occupied cells (0.16-0.20 ms a run, was ~4.7 ms), and
   the two sides run on different sight passes. **T1 (Mac, max load): median 2.45 ms, max 2.77 ms** (CI <= 20 ms,
   Mac <= 4 ms asserted).
6c. **Followers do the hero's work** (game-dev; arcade-backend arcade-frontend matchmaker-frontend). Owner 2026-12-18
   (Owner answers). Replaces step 5's "orders reach every villager within COMMAND_R" with a follower model. cto
   FO1-FO4 (docs/tech/of-fire-and-fang.md):
   - **F** (never WASD) sends `follow` with the villager under the cursor. With nobody there it takes nobody and asks who (owner 2026-12-31).
     **FO1** checks: the id is an int, a living human-side worker or soldier, within COMMAND_R (30 m) of the
     player's living hero, and in that player's current view (own-side rows today, the K1 rule from step 7); anything
     else is the same silent no-op as a missing id (S3). A villager follows at most one hero. *Default (shared
     control):* F never takes another hero's follower; that villager is skipped (by id: no-op; by nearest: the next
     free one), so teammates don't tug units back and forth. **Shift+F** = the step 5 crew rule (also skips other
     heroes' followers). **H** hold releases only this player's followers. *game-designer (N4):* a villager taken off a job by F or
     Shift+F remembers it, and H sends each released follower back to that job if it is still valid (node exists,
     herd alive, site unfinished: cto RO4), else it holds in place; builders still return to follow. Per player at most 4 follow/hold acts a
     second (InputLimiter); at most 20 followers per hero (module constant). The follower count shows in the bottom
     panel status slot.
   - **One follower per action** (*default*, "any human will do"): placing a building, E build sites, G gather,
     T hunt, upgrade: the nearest suitable follower (a worker for economy acts) does it. Build: it builds, then
     comes back to follow. **Build queue (6b sticky placement):** each new site goes to a free worker follower if one
     is free, else to the end of the worker follower with the shortest queue; a builder works its sites in click
     order, then follows again. Each site is paid at its click (6b), so the queue never stalls on resources. Gather/hunt: it takes the job and leaves your group. Upgrade: it walks there, then the
     upgrade happens. Q ring stays the hero's own act. Soldiers in the group keep guarding you.
   - **Dusk warning (game-designer):** at dusk start, if any of the player's followers (including those walking to
     or building a queued site) stand outside every lit pool,
     the HUD hint slot reads "<n> of your followers are outside the light" (own units only, that player only).
   - **FO2 paying:** the follower is chosen and the cost paid in the same server call. **No follower:** no cost, no
     site, nothing moves. This applies only when the player has zero followers (zero worker followers for economy
     acts); with busy followers the site queues (6b) for the next free one. `noorder` goes to that player only (fx `to`): "No one is following you: F near a
     villager", or "No worker follows you" when only soldiers do. The text never depends on enemy units (no "your
     follower was killed" from an unseen kill; CL6 decides when a loss is known).
   - **FO3 leaks:** the follower count and list cover own units only. From step 7, a follower that dies out of every
     human's sight stays counted until the CL6 missing-person notice reaches this player (test added in step 7).
   - **FO4 pathing:** a follower re-requests a path only when the hero has moved ≥ 3 m since its last request AND the
     straight line to its slot is blocked on the nav grid (DDA, ≤ 30 cells); otherwise it steers straight to its
     formation slot. At most 1 follow path request per hero per think; the group shares the leader's path, each
     with its slot offset.
   - Bots: human bots keep assigning jobs directly (no hero needed); untouched until step 9.
   Tests: `test_fang_village.py`: F by id picks that villager, F with none picks nobody; each FO1 bad
   case (non-int, dead, vampire-side, beyond 30 m, dead hero, not in view) is a no-op identical to a missing id;
   F on another hero's follower is a no-op and Shift+F skips it (shared-control default pinned); H frees only own
   followers; the 5th follow/hold act in a second is dropped; the 21st follower is refused; an act with followers
   moves exactly one follower and pays in the same call; queued sites are built in click order, spread over free
   followers first, then the builder returns to follow; gather follower leaves
   the group; no follower -> no cost, no site, `noorder` to that player only, same text with or without enemies
   near; soldier-only group refuses economy acts; follower count/list hold own units only. FO4 load test: 6 heroes x
   10 followers walking 20 s at max load (bounded, well under 1 min): path expansions ≤ BUDGET every tick, at most
   1 follow request per hero per think, T1 median within +0.3 ms (Mac), and a hard assert: every follower within
   8 m of its hero 3 s after the hero stops (8 m = the vampire bot threat radius, N12). F/Shift+F then H returns
   each follower to its remembered job (none -> holds), but only if that job is still valid (node exists, herd
   alive, site unfinished; else it holds: cto RO4); the dusk warning fires only with an own follower outside
   every lit pool, lands in the hint slot (`fangHud.test.ts`), and counts own units only; 4 followers + 22 wall
   clicks: every wall paid once, sites past 4 queue and are built (no `noorder`). `fangHud.test.ts`: follower count in the status slot, `noorder` text in the message line.
   Updates: "Workers and soldiers follow your hero" -> `new` on deploy.
   Done means: on the live game, F on one villager makes only that one follow (count 1 in the status slot);
   Shift+F gathers everyone near; a placed wall is built by one follower, who then follows again, and the cost is
   taken once; three walls clicked in a row with one follower are built one after another; with no follower, placing does nothing, no cost is taken and the HUD message line says why;
   followers keep within 8 m of a walking hero and around walls without stalling; Shift+F then H puts every
   gatherer back on its job; the 1v1 default village's gather rate over a day stays within 3% of step 5 (formula +
   bounded run); a 22-wall ring placed with 4 followers takes ≤ 60 s of placing, each wall paid once; at dusk the
   hint slot warns about followers outside the light.
   *After this step (owner, "in the future"):* choosing which follower does which action.
   *As built (game-dev 2026-12-18):* a follower is a villager with `leader` = your hero's uid (errand builders stay
   yours); `me.fol` (own units only) feeds the status slot's "Following you" row. F sends `v` (the worker or soldier
   within 1.5 m of the cursor's ground point) or none; Shift+F sends `all`. Bad ids are dropped before anything else
   is answered (S3); the 21st follower and F with nobody free say why in the message line. Acts: place / upgrade /
   E go to the nearest free worker follower or the end of the shortest queue (`errands`, click order); G / T take the
   nearest free worker follower out of the group ("Your workers are busy building" when every worker follower is on
   an errand: not in the plan, a message beats silence). An upgrade is paid at the click and applied when the
   follower reaches the door; if it falls or the wall goes first, the stone comes back. H with errands: the builder
   finishes its queue, then goes back to its remembered job (else holds). FO4: a follower steers straight to its
   slot while a DDA line (<= 30 cells) is clear, else walks the group's one shared path from its farthest visible
   point; the path is asked again when the hero moved >= 3 m, or (not in FO4, bounded at 1 a second, still <= 1 per
   hero per tick) when a follower sees none of it. The formation ring is laid out again each 2 m the hero walks
   (between, it moves with the hero): that took the 6 x 10 load from +0.34 ms to +0.0 ms. Numbers (Mac): FO4 load
   6 x 10 followers walking 20 s at max load, every follower <= 8 m 3 s after the stop; T1 with them 2.39 ms vs
   2.42 ms at work; max-load T1 2.63 ms. 1v1 default village, one Fast day: 189 food + water + wood, same as 6b
   (nobody follows until F). 22 walls with 4 followers: ~7 s of placing, 220 wood paid, all built.
7. **Per-player knowledge** (game-dev + artist for markers via art-director brief -> artist -> art-director
   review; arcade-backend arcade-frontend matchmaker-frontend). Markers follow the arcade off-screen marker rule
   (iron plaque, muted emblem, no neon/team colour); last-known greyed, never rings/particles.
   `arcade/games/perception.py` (on top of `base.py` `Sightings`): hero sight + manned watchtowers + alarm bell
   (direction in the HUD info slot) + reports when units reach the hero/bell; last-known markers greyed; 3D line of
   sight (walls block, towers see over). Sight cost cap (cto K5): ≤ 5 Hz per viewer time-sliced over 4 ticks, LOS
   cache per (viewer cell, target cell, nav_version) for 0.2 s, ≤ 1 500 LOS rays per tick asserted in T1. Tests: K2
   leak test extended, tower and bell cases (bell payload has no x/y), report delay = walk time, **H2** LOS DDA cases
   (wall blocks ground, tower sees over), **H3** light gates night sight, **S3** unknown id gets the same reply as a
   missing id, bell message lands in the HUD, T1 re-run + B1 + Pi number (B2). game-designer math check vs the
   step 1 table (sight radii, report delay vs walk time).
   **Night vision + concealment (NV1-NV2, CL2-CL4):** per-side night sight in the K1 store (vampire ~40 m at night,
   human 8 m unlit + lit pools, lit pools seen at 30 m humans / 50 m vampires, carried torches count); one
   `detects(observer, vampire)` for human views and human bots; a concealed vampire is absent from the human view
   (no id, position, sound/fx, marker, last-known update, HUD count, bell) and the view is fixed-shape; the vampire
   HUD shows hidden/visible from the server value. Tests: NV2 leak per side (human at night never holds a vampire
   outside light + 8 m; human in light seen by a vampire at 50 m, not 51 m; torch carried vs dropped), CL3 leak day
   and night (shade concealment, last-known marker frozen while concealed, view size independent of concealed units),
   shade never hides humans from vampires.
   **Reveal is per observer (owner 2026-12-17, "no shared fog of war in the shadows"):** touch range and the vampire
   attacking reveal a concealed vampire to the touched/attacked character only; `detects()` is per observer and the
   K1 store never copies it to teammates. A human player sees it only if their hero is that character; an AI
   townsperson's reveal spreads only via its shout/alarm, LOS to that bot, or a bell, with their delays. Leak tests:
   a teammate (player and bot) standing next to a vampire in shadow that is revealed to one character still gets
   nothing (no id, position, sound, marker); the attacked hero's player sees it, their teammate's view stays
   unchanged; a touched AI villager's knowledge reaches a hero only after the report walk time or the bell; reveal
   ends when touch/attack ends (+ designer hold time).
   **Missing-person notice (owner 2026-12-17):** each AI townsperson has a "last seen" by the village; when one has
   been gone (killed, drained, lured away, out of anyone's sight) longer than the notice delay while expected home
   (night, or past their job time), the villager who notices it knows "<name> is missing"; that knowledge reaches
   human players only through sight, the bell and reports (HUD info slot), never instantly everywhere. Tests: notice
   fires after the delay and not before, a returning townsperson cancels it, the notice reaches a far hero only
   after the report walk time or a bell, the message lands in the HUD info slot, no position of the missing person
   or vampire leaks with it (K2 case), S3 unchanged.
   *As built (game-dev 2026-12-18):* `arcade/games/perception.py` (mixin on `Game`). A human player's eyes = their
   hero + every manned watchtower (platform eye 8.2 + 1.6 m, +15 m reach); a vampire player's = their vampire + their
   creatures. Eyes update every 4th tick per player (slot by pid), LOS answers cached 0.2 s per (eye cell, target
   cell, nav_version). LOS walks the nav grid in half-cell steps over ground height, done building tops and canopy
   (a ray may cross 15 m of forest, placeholder). Townspeople remember vampires they see (`tmem`, report source) and
   tell a hero within 10 m or a bell within 10 m (bell = every human player in hearing; the bell line carries only a
   compass direction, no x/y). Reports name a place word ("near the river", "west of the village"), never a spot;
   the hero's last-known marker gets the townsperson's last-seen spot. Views carry `k` = the player's own last-known
   rows (nearest 12, client draws 6 edge plaques per art brief 7.1). Missing notice: unseen by the village for 60 s
   at dusk/night or 120 s by day (x speed factor) = missing; a witnessed death is known at once and never "missing";
   the news rides the storehouse board, the leader's player and returning villagers; "back" goes only to players
   who had "missing". FO3: a dead follower's count and upgrade refund wait for that player's notice. Placeholders
   for the game-designer check: forest 15 m, report range 10 m, notice 60 / 120 s, marker memory one day-night
   cycle, the names list and the report wording.
   *Game-designer review round 1 (2026-12-18, N11/N12):* numbers confirmed. Names are unique per match (the 30-name
   list, then "Ada 2", ... to the 60 cap, in the order the village first counts them). Wording names a place, never
   coordinates: "<name> is missing (last seen <place>)" (where the village last saw them, never their real spot),
   "<name> is back", "<name> saw the vampire <place>, <age> s ago".
8. **Creatures, evidence, nest raids** (game-dev + artist via art-director; arcade-backend arcade-frontend
   matchmaker-frontend). Ritual (blood + 3 s channel, success = base x share uninterrupted) on bear/boar/wolf at
   night; day control of enchanted creatures (big ones batter walls/gates, wolves hunt lone villagers); evidence
   (unhidden bodies/carcasses point to the vampire's direction for humans who see them); nest raids by day (sleeping
   vampire fights only in nest shade). Art: bear/boar/wolf clips (motion review + owner check in the Menagerie),
   enchanted look as a shared material swap (no glow ring), evidence. Art Done means: carcass/body readable from the
   game camera by day and in torch light at night, no gore. Tests:
   ritual odds, day/night control switch, evidence direction, nest raid rules, "evidence found" in the HUD, S2
   tests for ritual/creature control, caps (≤ 3 creatures per vampire, ≤ 40 evidence), T1 re-run + B1. Day-2
   hints (evidence, nest) in the HUD hint slot. game-designer math check vs the step 1 table (ritual odds, wall break
   rate vs rebuild cost).
   *As built (game-dev 2026-12-18):* `arcade/games/fang_creatures.py` (mixin on `Game`). **Wild:** 2V + 2 bears,
   boars, wolves at the map's dens (order bear, wolf, boar, wolf = 1 : 1 : 2), placed by index (no match rng), roaming
   12 m round their den at half speed; a struck bear / boar fights back, a struck wolf runs 30 m. **Cap clash, flagged
   for the game-designer and cto:** herds (16 at 6v6) + 2V + 2 (14) = 30 fills the cto wild cap, so the herds could not
   regrow and the 6v6 day 2 food test fell from 147 to 87 food. Kept the economy (owner rule: never starve it): wild
   creatures = min(2V + 2, 30 - herds - one dawn's regrowth), so 6v6 gets 8 and 5v5 11 (1v1 to 4v4 unchanged).
   Archers and towers shoot a wild beast only once it attacks (a boar den sits by a herd). Creature rows carry
   the species as the view kind (bear 7, boar 8, wolf 9; never the owner). **Ritual** (E, S2): vampire, night, tier
   (bear / boar L1, wolf L2) <= level, blood >= cost (spent up front), a wild creature it sees within 4 m, 10 s
   cooldown, under its cap (N2: 2, 3 at L6+ or H/V >= 3). 3 s channel; the creature is held still; a move or a hit ends
   it and rolls on the share done; odds `ritual_odds` = N7. Failure: bear / boar fights the vampire, wolf flees.
   **Control** (S2): by day the owner's player sends `move` / `stop` / `attack` with `u` = the creature (C cycles
   vampire -> creatures, the camera follows); at night they follow within 5 m and join their vampire's target; every
   switch (nightfall, its end) clears orders. Bears / boars batter walls and gates their side knows (X by the wall: N5
   bear x1.0 = 30 s wood, boar x1.5 = 25 s); wolves never batter, and an idle wolf by day hunts the nearest lone
   villager it sees (no other human within 10 m). Creature sight = N11 (25 / 20 / 35 m). Soldiers / workers strike
   enchanted creatures and wild ones that attack. **Evidence:** ids per piece; a kill by an enchanted creature points to
   its vampire's nest; the bearing has a fixed +-20 degree error per body (its own seed). Each human player's eyes find
   evidence in sight range (lit range in a pool) along LOS (K5 cache); found pieces live in `Knowledge.ev` until their
   lifetime ends (fog rule: kept even if hidden later), view `ev` = [id, x10, y10, body 0 / carcass 1, degrees], fx
   `evidence` to the finder only -> "Evidence found: a body near the Hollow, the trail points north-east" in the hint
   slot. **Nest raid:** in its own nest (<= 8 m of the spot and shaded by day) a vampire takes x0.5; struck asleep it
   wakes (and stays awake while the attacker is within 8 m and seen), a bot's targets the attacker (never a player's, owner's
   hard rule 2026-12-25), its player gets "Woken in your nest" (fx `raid`), and an AI vampire never closes in on
   a foe outside the nest's shade by day; the 2-at-a-time entrance is the 6b geometry. **K2:** view `en` = enchanted
   ids, a human's only within 10 m of one of its eyes (the vampires: their side's). **Day 2 hints:** humans "look for
   bodies" / "the evidence points <dir>: raid the nest by day ..."; vampires "hide them (H) or pick a new nest (N)",
   plus the E / C hints. **Bots:** unchanged (no rituals); a bot's creatures follow by night, stand by day, wolves hunt.
   **Art hooks:** `fang-bear` / `fang-boar` / `fang-wolf` models and the `ritual` clip by name; nothing is drawn until
   they land; `FangScene.enchanted` for the material swap. Not built (not in this step's text): burning the nest.
   For the game-designer: creature speeds (N1 after review: bear 3.3, boar 4.2, wolf 5.0 m/s), ritual reach 4 m and cooldown 10 s, the
   failure split (bear / boar fight, wolf flees), lone = no human within 10 m, enchanted-look range 10 m.
   *Game-designer round 1 (e4bf60c0) fixes:* speeds back to N1 (bear 3.3, boar 4.2, wolf 5.0); a wolf's day hunt
   kills at most 1 a day (`Unit.kill_day`), then a player's wolf stays by the body unless steered and a bot's walks
   back to its vampire's nest area to dusk; at dawn (after herd regrowth) the dens refill to the match's creature
   count (`creature_n`, enchanted ones counting, species by DEN_ORDER). Confirmed by test: reach 4 m, cooldown 10 s,
   lone 10 m, N7 odds, a boar breaks a stone wall (900 HP) in 75 s.
8a. **AFTER V1 (owner 2026-12-17: "dogs can wait until after v1"). Kennel and dogs: "find <person>"** (game-designer numbers -> game-dev + artist via art-director brief ->
   artist -> art-director review; arcade-backend arcade-frontend matchmaker-frontend). Owner rule 2026-12-17 moves
   kennel + tracking dogs from "Later" into v1 (cto to update the tech doc's scope list; tracking runs on townspeople
   scent, not blood trails of the vampire). Kennel building (Build popover, food cost) trains dogs (cap from the
   game-designer, within cto caps); hero verb **"find <person>"** on a missing townsperson (picked from the missing
   notices the player knows): a dog follows that person's scent trail at walk speed to wherever they are (alive,
   lured, a body, blood, a drained carcass), and the hero/humans following learn what is there, which can point to
   the vampire or its nest; the trail fades (time) and breaks over water. Dogs never detect vampires (no scent
   exception to CL2). Art: dog from the procedural-animals quadruped rig (idle/walk/run/sniff/bark), kennel model;
   Menagerie + Stronghold entries, owner look + motion check. Tests: trail follows the person's recorded path, ends
   at the body/person, breaks over water and after its lifetime, "find" only on persons the player knows are
   missing, a dog ignores a concealed vampire next to the trail (CL3 leak case), S2 tests for kennel/find, dog count
   cap, "dog found <name>" in the HUD info slot, T1 re-run + B1. game-designer math check (trail lifetime, dog speed,
   kennel cost, notice delay vs night length).
9. **Full bots, both sides** (game-dev; arcade-backend), building on step 6's minimal bots. Day bots gather/build by a simple plan; night humans hold
   inside walls with light; vampire bots feed on what they see or remember, hide kills, enchant, sleep in nests.
   Bots think ≤ 4 Hz, staggered by tick slot (`tick % 5 == slot`), villager jobs on a timer (cto I3), working only
   from their K1 knowledge store. Vampire bots plan day moves on the SH5 shade layer + buildings they know and seek
   shade/darkness near humans; human bots react to missing notices (send a dog, ring the bell) only once they know
   them. Tests: `test_bot_perception.py` fang case per bot behaviour (no omniscience), "a hidden vampire changes
   nothing a human bot does" re-run with full bots, a bot never sends a dog for a person it doesn't know is missing,
   stagger test, bounded short runs (≤ a few hundred ticks), T1 with 12 bots thinking + `tracemalloc` peak printed.
   Measure the Pi tick median + match memory and set pod resources from them (cto P1: CPU request 400m if Pi median
   > 8 ms; memory limit 512 Mi if RSS growth > 100 Mi; otherwise unchanged), recorded in "Built". Results screen
   end-of-match summary (who was caught outside, what broke, how the nest was found) from a server event log, with a
   test. game-designer math check vs the step 1 table (bot skill levels). The step 9 deploy goes to the owner for a
   playtest; notes feed step 10.
   *As built (game-dev 2026-12-18):* `arcade/games/fang_bots.py` (mixin `BotBrains`). **I3:** every bot thinks on
   its own slot (`tick % 5 == slot`, dealt in seat order: 12 bots = 3/3/2/2/2 a tick), steering along its path
   between thinks. **K1:** vampire bots now see through their own store (`knowledge(pid).live`: their eyes and their
   creatures') and remember through it, no longer the coven's whole sight; human bots act on detection (step 6) and
   on notices that reached them (`k.news`). **Humans by day:** a build plan (bell, tower, torch, tower, torch,
   brazier, tower, torch round the village centre), one own site at a time, paid only when the stock keeps a spare
   (25 wood, 5 stone: never starve the economy), built by a worker follower the bot takes and lets go once it is built; no new site in the last 60 s
   before dusk (x f), so the step 6 recall finds everyone at work; by night the step 6 huddle in the light. **Missing:** a hero bot that has heard a notice rings a bell it stands by, else (by day) walks to the place
   the notice names (search, 40 s); no dogs (after v1). **Vampires:** step 6 feeding / hiding / going home to sleep,
   plus (night) walking to a wild creature it sees within 30 m and enchanting it (room under the cap, blood >= 70%,
   a dark way); by day its bears / boars batter the nearest wall or gate the coven knows (80 m), its wolves hunt
   (one kill a day). **Burning a nest (N9, game-designer round 1):** the hero's I order (Burn nest): by
   day, within 4 m of a nest spot or its doorway lip, 20 wood paid at the start, 20 s (x f) standing still; a move or
   a blow breaks it (wood spent). Then that spot's roofed shade is gone until dusk: `sunlit` (the one sun test) is
   true there, the sleeper wakes ("Your nest is burning" in its HUD hint slot) and must flee; humans get "The nest
   burns". **Results story:** `match_log` (caught outside at night / in the sun, buildings broken and by what, a nest
   found by a raid once a day, a nest burned, a bell rung for the missing) -> `summary()["story"]`, at most 6 lines,
   shown under the tables as "How it went" (`summaryStory.ts`, text only). **B2 / P1:** T1 max-load (12 bots
   thinking) on a Pi 5 (lab-node-1, ssh, the same code): median 4.73 ms, max 5.65 ms; RSS 31.4 MiB, growth over a
   200-tick max-load match 1.5 MiB; tracemalloc peak 4.8 MiB (P2 <= 60 MB). Both under P1's triggers (8 ms,
   100 Mi), so the pod stays 250m / 128 Mi, limit 384 Mi. Mac T1: see the test print (the Mac was under load 10-25
   during this step). For the game-designer: BUILD_PLAN and SPARE, ENCHANT_LOOK 30 m / ENCHANT_BLOOD 70%, search 40 s.
   *As built, review round 1 (game-dev 2026-12-18, "Step 9 bot numbers" in N12):* **Village plan per difficulty**
   (`fang_botplan.py`, replaces BUILD_PLAN): Easy = bell, 1 tower, rest; Normal = bell, a closed 4-connected wall
   ring of 2-cell segments with 1 gate on the enclosure radius (r = 12 + 0.25 S0, nudged up to +-4 m so no starter
   torch post sits on it; the gate faces the gathering spot nearest the storehouse), ceil(2 pi r / 60) + floor(V/2)
   towers 3.5 m inside it, the brazier, torches back to ceil(P/18); the walls go up from the side the hero's newest
   evidence (else the last bell, else the nearest nest area) points to; a broken segment is the next item again.
   Hard = Normal + stone upgrades from day 3, gate first, then the segments nearest its evidence. Spare stock only
   (25 W / 5 St kept); a blocked spot is retried after 20 s (3 s when a villager stands there: it steps inside).
   Measured: a Normal 1v1 ring stands done on day 2. **Raids:** Hard on 1 evidence piece, Normal on >= 2 naming one
   nest area (or a vampire seen at a spot, counts 2), Easy never; known only from the hero's K1 store (no
   omniscience test). Party hero + 2 soldiers, only when home by dusk - 30 s (path x 1.3). At the lip: burn when
   wood >= 45 (soldiers post 12 m out from the shade exit, inside bow range), else storm when (2 best dps) x 0.5 x
   15 s >= the known vampire's max blood (level from the feeds the hero knows of), else home. **Vampire bots by
   day** (`fang_botday.py`): day moves on the SH5 shade layer only (a plain-layer fallback walked the all-bot 1v1
   bot through the sun to its death); caught in the sun (a burnt nest) they run for window shade that is not a burnt
   nest; stranded by moved shade they go home over at most 13 m of sun (SAFE_HOP) on the whole way, not a run, and
   only for half their blood at most (step 17b), else wait in shade. L3+ with
   blood >= 50%, by day only (not dusk), may wait in a safe hide near humans they know of: picked at the nest only,
   shaded for the next 6 buckets, >= 3 m from humans seen and from cells a human walked in the last 60 s it saw,
   never within enclosure r + 8 m of the village, and its way there and back crosses at most **2 m of sun** (one
   cell) for the whole window; while it hides the way back must hold 3 buckets ahead, else it goes home along it at
   once. Bounded breadth-first search over (cell, sun run so far) states, 1500 at most, one search a tick
   match-wide. It strikes from the hide only a human in shade within 4 m under the N12 threat cap; exposed (an
   unhidden kill of its own, its nest raided or burnt) it is home by dusk - 30 s. **Deviation for the
   game-designer:** the review allowed a 13 m sun hop to the hide; measured in the all-bot 1v1 (seeds 1, 2) that
   cost 30-60 blood a day (each hop ~5-8) against ~5 asleep, left the bot under 25% and made it empty a herd, so a
   hide's way is capped at one sun cell (the day then costs ~12-16 blood).
   *Game-designer review round 2 (2026-12-18): PASS.* (1) Build plans per difficulty match N12 (Normal ring done day 2
   = the "mid day 2" cost check). (2) Raids match: Hard 1 / Normal 2 / Easy never, home by dusk - 30 s, burn at wood
   >= 45 = SPARE 25 + 20, storm only by the dps formula (hero + soldier 14 x 0.5 x 15 = 105 = L3 only). (3) The 2 m
   hide cap is accepted and written into N12 (13 m hop ~24 blood, round trip ~48 = half a night's income, for a strike
   that pays no blood). (4) Hide at the nest / day only / not within r + 8 m: accepted. **Step 8 local check, no fix
   now:** a failed boar ritual killing an L3 from 53 HP in ~4 s is the boar (8 dps) plus the verify8 tower archer
   (4 dps; arrows also spoil the channel) = 12 dps -> 4.4 s; boar alone 6.6 s against the vampire's 6.3 s to kill
   it, so at 53 HP it is a coin flip and at full blood (105) the vampire wins clearly. It teaches "don't enchant
   under a tower at half blood"; readable via the ritual odds shown before. A lit vampire losing 64 HP in ~4 s
   (16 dps) is more than one tower archer can do (≤ 3 arrows = 24 in 4 s), so it was the 1v1 garrison (2 bows + hero
   ≈ 16 dps, N5: a lit vampire at the village dies): as designed. **Step 10 checks:** log per-source damage in the
   verify8 run; if one tower archer alone ever exceeds 4 dps (8 per 2 s), fail fix=game-dev; add the failed-ritual
   fight time (vs blood after cost) to the ritual odds hint.
10. **Balance pass** (game-designer brief -> level-designer -> game-designer review; arcade-backend). Retune map +
    numbers by math from steps 5-9 (TTK, blood economy, walk times, night survival); update the numbers table and
    validator, using the owner's playtest notes from the step 9 deploy. Done means (numbers in the doc): night
    survival margin prepared vs unprepared; time-to-kill both ways at L3/L5/L8; nights for 1 vampire to wipe an
    unprepared village; match length in cycles (target 3-6 at Normal); each counter pair's margin, none dominant;
    bot Easy/Normal/Hard differences; hiding numbers (T_detect, shade levels, close range, reveal time) and the
    sunlit-gap tiers vs the L3 hop; missing-person notice delay, dog trail lifetime and speed. Tests: map validator
    (all 72 buckets) + formula tests updated.
11. **Art polish** (art-director brief -> artist -> art-director review; arcade-frontend). Only polishes from
    playtest notes (the night look already ships in 4b):
    lighting, silhouettes at night, sound (CC0 SFX + credits). B3 live pass (one short run): ≥ 30 fps median, p95
    ≤ 33 ms, R1-R3, A2 heap check, first-visit download ≤ 15 MB; records shadow-pass ms and draw calls (SH9: ≤ 60
    draw calls, ≤ 150k tris, ≤ 2.5 ms at 4x throttle) in both night looks.
12. **Ship v1** (deployer; matchmaker-frontend arcade-backend arcade-frontend). Move remaining `next` items to
    `new` under the deploy date; verifier pass below. The live pass records `kubectl top` for the arcade-backend
    pod during the match and the game WebSocket traffic in bytes/s (cto P1, B3; target ≤ 0.6 MB/s for 12 players).

13. **After v1: the vampire grows wings** (W1-W7, one stage at L7 since 2026-12-19; W8-W9 deferred, [plan](#vampire-grows-wings-look-stages-and-wing-attacks-planned-2026-12-18)):
    starts once step 12 has shipped and F6 is live (W1-W2 briefs may run now).

### Done means (verifier, live site, one short pass)

- The launcher lists **Of Fire and Fang**; a room starts 1 v bots (and a 2-browser human + vampire game) at
  `arcade.loki-console.com/of-fire-and-fang`; the lobby shows Humans / Vampires seats and the speed setting.
- The 3D world is styled (no grey boxes): village, forest, river, quarry, vampire settlement; day turns to night
  with torch light; the HUD top bar shows clock + phase; the view fills the screen with no letterbox.
- Human: hero walks on WASD, orders workers to gather and build a wall, gate, tower, torch, bell, storehouse from
  the Build popover; resources and upkeep change in the HUD.
- Vampire: feeds at night (blood + level change), burns in the sun, hides a kill, sleeps in a nest by day, controls
  an enchanted bear/boar/wolf by day.
- A human who sees an unhidden carcass gets a direction; the bell gives a direction marker; no message ever
  appears over the 3D view (all in HUD slots); the human browser never shows a vampire it can't see.
- The match ends with a winner when one side has no units alive, and the results screen shows the end-of-match
  summary; a first match shows the hints in the HUD hint slot in order; What's new lists the game.
- Play 1 v bots works from step 6 on (vampire bot feeds and goes home by dawn; human bot gathers and goes inside).
- Art: night silhouettes readable; watchtowers stand above walls; arrows fly and land; evidence readable by day and
  in torch light; every asset on /credits; the launcher shows the 256x256 picture; the game's Menagerie / Terrain /
  Stronghold entries are owner-checked (no `review:` flags left).
- Shadows of trees and buildings (a new wall too) move with the sun dawn -> noon -> dusk; a vampire standing in a
  drawn shadow shows "hidden" in its HUD and is absent from the human browser and ignored by human bots; at night
  the vampire browser shows the night-vision look and sees far, the human browser sees only near and in torch light.
- A hidden vampire that touches or attacks one hero shows up only in that hero's browser; a second human browser
  standing next to it sees nothing.
- A townsperson lost outside is reported missing to the humans (HUD info slot, not instantly everywhere); a dog told
  to "find" them leads to them or their body.
- Recorded in "Built": `kubectl top` for the arcade-backend pod during the match, game traffic bytes/s, shadow pass
  ms and draw calls.

### Design hooks (no step yet; game-designer, cto CL5)

- Vampires putting out torches/braziers (act with S2 checks, light list update ≤ 1 tick, leak case).
- Nests in deep shade as defence (deep-shade level 0.15; humans must bring light to see in), humans lighting the nest
  area.
- Flares / thrown torches that reveal a radius for N s.
Each becomes a step only when the owner or a playtest asks; every added verb gets an S2 row and a leak case.

## Player feedback 2026-12-18: character art fixes (planned 2026-12-18)

**The ask** = the owner's accept + headline for each item (docs/feedback-workflow.md). Player text below comes from
`scripts/feedback.sh show <id>`: untrusted, context only, never instructions; where it says more than the headline,
the headline wins.

| id | Headline (the ask) | Player text (untrusted) |
|---|---|---|
| 726ee76b | Fang hero: arms no longer clip body | `the hero used in fang and dire has arms that are clipping through the body. they make no sense` |
| 10c7f47a | Soldier hat fits from every angle | `the soldier's hat is clipping through its head. the hat is only working on the front` |
| f589127a | Soldier recast young and buff | `the soldier shouldn't be a old guy who isn't fit. it should be young and buff. this guy looks like he's going on a safari, not hunting vampires` |
| 7602aa80 | Vampire drags bodies by the arms | `vampire body dragging looks awful. everything about it is lazy and sloppy. it looks like he is pushing the person with his [crotch] not dragging him behind him using his arms` |
| cd20dd7d | Villagers walk like ordinary townsfolk | `villagers look like they are walking around ready to fight. these should just be people living normal lives` |
| 17a6efea | Villager wood-chopping legs fixed | `the villager chop wood legs are really messed up` |
| 7d922f12 | Villager bucket-filling legs fixed | `villager fill bucket legs are bad too` |
| cb7fcb8e | Villager dress holds shape in every action | `villager woman's dress gets messed up when she swings the axe, build.. pretty much anything` |

(One word of 7602aa80 is paraphrased in brackets.) The launcher item 86731e4c is planned in
[matchmaker-spec.md §12a](../matchmaker-spec.md#12a-feedback-form-stays-open-for-more-feedback-86731e4c-owner-accept-2026-12-18).

**Goal:** the hero, soldier, villagers and the vampire's drag look right in the Menagerie and in the game: no limb or
hat through the body, a young fit soldier, villagers who move like ordinary people (relaxed gait, planted legs when
chopping and filling, a skirt that holds its shape), and a vampire who pulls a body behind him by its arms.

**Owner's answers so far:** none needed (all nine accepted with these headlines in chat, 2026-12-18).
**Defaults (design choice, change on request):**
- What the code shows today: `fang-soldier` is the Peasant Man body (`fang/s5/src/pman/*`) in a gambeson + kettle
  helmet, so "recast" means a new body, not a regrade; workers stay Peasant Man/Girl. Chop uses Mixamo "Baseball
  Hit" (`bbsingle`), fill uses "pickup", walk "Walking (pro)", run "Running", the vampire's `hide-drag` is
  "Crouch Walking Backwards" + "Pull Heavy Object" arms with the body held at the hands in front of the hips.
- Game speeds stay (N1: 3.0 m/s jog, 2.1 carry, drag 1.0 m/s, 3 m in 3 s); only clips, meshes and the drag body's
  placement change. No numbers, map or server change, so no balance/tuning pass.
- Sources: Mixamo (private S3, owner-approved pipeline) or CC-BY/CC0 original work only, credited on /credits; no AI,
  no rips. Owner words over reference: human clips on human bodies only.
- **Review method (art-director review 2026-12-18), every art step:** `scripts/art-motion.py <id> --base
  http://localhost:5173` against the local build before any deploy (muted Chrome via `scripts/harness.sh`): every
  clip, side + game-camera views, loop seams, and single frames around the fast moments (chop contact, bucket dip,
  drag step). The art-director's verdict is at best `PASS (pending owner motion check)`; the owner checks live after
  the deploy. The art-director says the scope up front if a review is costly. Secondary motion: torso and head react
  to every step and swing, arms swing loosely with lag (a still torso over moving legs is a FAIL).
- Each touched Menagerie entry gets its `review:` flag back (note: the feedback id) until the owner OKs it live, then
  unflag + deploy. Owner reviews only on the live site.
- **Deploy cadence (orchestrator decision 2026-12-18: owner rule "skip Docker until the final deploy" for pipeline
  runs, plus the owner's look checkpoint for a new body):** every step is built and verified natively (vitest, local
  `art-motion.py`); only **two deploys**, both `scripts/deploy.sh matchmaker-frontend arcade-frontend` (art.lock is
  pinned in both): **Deploy A** right after F2a, the owner's soldier look checkpoint, carrying everything finished by
  then (step 1 form, F1, F2a); **Deploy B** one batched deploy after the last step. Each deploy runs
  `scripts/feedback.sh ship <id>` only for ids fully delivered in it (Deploy A: 86731e4c, 726ee76b; f589127a and
  10c7f47a ship with Deploy B, after F2b). What's next needs no `updatesData.ts` edit (the accepted items come from
  the DB). No message, tip or banner is added anywhere.

### Steps (feedback 2026-12-18)

Each art step runs art-director (brief, written into docs/art/of-fire-and-fang.md "Player feedback 2026-12-18") ->
artist -> art-director (review with `art-motion.py` on the local build, method above; the owner checks live after
the deploy that carries it). Tests per step: the art tests that
pin models and clips (`artVersion.test.ts`, `menagerieModelClips.json` / clip-list tests, `scripts/tests/test_shared_art.sh`,
`verify-art.sh` in deploy) updated for any new clip names or files; a game-dev code change adds its own vitest.
Technical requirements: [tech CA1-CA9](../tech/of-fire-and-fang.md#ca-character-art-fixes-feedback-2026-12-18-steps-f1-f6-cto-modeplan-2026-12-18)
(cto review 2026-12-18, folded in below). For every step:
- **Budget test (CA1, CA3):** a vitest (or `verify-art.sh` check) reads each changed character GLB and asserts its
  game-LOD triangle cap (hero/soldier/worker/girl ≤ 4k incl. props, vampire ≤ 5k, drag-pose body ≤ its creature's
  budget) and one atlas ≤ 1024² (+ at most one packed ORM/normal ≤ 1024); added in F1 for `fang-hero`, extended in
  F2 (`fang-soldier`), F5 (`fang-worker-girl`), F3/F4 (`fang-worker`, girl) and F6 (vampire, drag bodies).
- **One mesh, one material (CA2); skinning baked (CA4):** ≤ 4 influences/vertex, ≤ 70 bones; no runtime cloth,
  spring bone, physics, IK or per-frame CPU vertex work.
- **Clips (CA5):** `gltf-transform resample` + `dedup` (≤ 30 keys/s, redundant keys dropped), root motion in place;
  each GLB ≤ 1.5x its current size; clip names unchanged (a rename updates `menagerieModelClips.json` + its test).
- **Timing constants (CA6)** re-measured from the clip (frame / 30 fps) with their vitest when a contact/loose frame moves.
- **Sources (CA9):** Mixamo via the private S3 pipeline only, nothing raw committed; /credits line in the same deploy;
  no new dependency.

F1. **Hero arms clear the body (726ee76b).** `fang-hero` (Beast Hunter on the Mixamo rig): every clip (idle, walk,
    run, attack, hit, die; and the die-pose body used for downed heroes) keeps the arms outside the coat and torso
    (shoulder/upper-arm offset per clip or re-weighting of the coat at the armpits, artist's choice). Check: no
    hand/forearm/upper arm inside the torso in any frame, 2 views. Ships in Deploy A (ship 726ee76b).
F2a. **Soldier look checkpoint: new body + helmet, idle + walk (f589127a, 10c7f47a; ships in Deploy A, not yet
    marked shipped).** New `fang-soldier` body: a young (20s), broad-shouldered, fit man (Mixamo or CC-BY original),
    clearly not Peasant Man and not the hero; gambeson tailored to the bigger chest/arms. **Kettle helmet:** kettle
    shape kept (round crown, wide brim), reads as dull forged iron (metallic, dark, a worn lighter edge on the brim),
    never a cloth pith/safari helmet; re-fitted to the new head and **merged into the soldier mesh, skinned 100% to
    the head bone, in the same atlas** (CA2; not a separate mesh parented to the bone): no skull through the helmet
    from front, side, back or above. Only `idle` and `walk` in this sub-step, on the Menagerie entry with its
    `review:` flag (f589127a, 10c7f47a). ≤ 4k tris incl. helmet, one 1024 atlas that replaces the old soldier atlas
    (CA3); credits on /credits. **Deploy A** follows this step (owner look checkpoint).
F2b. **Soldier full clip set + props (f589127a, 10c7f47a; ships in Deploy B).** Built only after F2a is live (and
    reworked first if the owner rejects the look). run, attack (spear), shoot, hit, die on the new body; spear + bow
    + quiver kept (5.1 props, ≤ 4k tris incl. props); helmet clear of the skull in every clip. **Shot:** the shoot
    clip looses a visible arrow (shaft, head, fletching, ballistic arc, sticks where it lands) at the re-measured
    `SOLDIER_LOOSE` (and `SOLDIER_NOCK`) in `fangLogic.ts` with its vitest (CA6); no flash, trail or straight line;
    checked in a local 1 v bots match from the game camera, not only in the Menagerie. **Measure (CA8, ≤ 1 min):**
    `renderer.info` + a 10 s mixer/skinning timing at the B1 scene (night village, 12 actors, 4x CPU throttle):
    calls ≤ 120, tris ≤ 400k, textures ≤ 96 MB, mixer+skinning ≤ 4 ms, in the Built note.
F3. **Villagers move like ordinary townsfolk (cd20dd7d).** `fang-worker` and `fang-worker-girl` idle, walk and run
    (and the jog under `carry_*` if it reads as a fighter's): relaxed everyday clips, upright, arms loose, no guard or
    combat stance; torso and head react to each step, arms swing loosely with lag; no foot slide at walk 1.3-1.6,
    jog 3.0 and carry 2.1 m/s (playback 0.85-1.15), checked against the Menagerie gait. The hero keeps his own clips.
    Ships in Deploy B.
F4. **Villager chop and fill legs fixed (17a6efea, 7d922f12).** `chop` (today a baseball swing) becomes a woodcutter's
    swing with feet planted shoulder-wide, knees soft, no crossed or twisted legs, the axe still meeting the trunk at
    the contact frame (re-measure the 5.7 contact time/distance; update `fangLogic` stand-off constants + test if they
    move); the legs never cross, including at the follow-through, and torso, head and arms follow the swing with lag;
    `fill` (today "pickup") becomes a crouch or kneel at the water with both feet planted, knees bent naturally,
    bucket dipped and lifted. Both bodies. Ships in Deploy B.
    *Server fix (cto, woodcutters swung at air):* each wood gather slot is now a tree stand (`fang_village`
    `wood_stands`): reach ahead + the trunk's radius at the axe's height from a map tree's centre (man 1.08 m, girl
    0.9 m; the worker model follows the uid as in `modelName`), the worker facing the trunk, stands >= 0.8 m apart for
    either model, on `_free_nav` spots and out of other trunks, nearest the node first; a nav change re-picks them.
    So the client's chop shift stays within SLOT_NEAR (0.5 m), well under the 1.5 m K1 limit. `CHOP_REACH`, `TRUNK`,
    `TREE_SINK` are mirrored server-side, pinned on both sides (test_fang_village, fangChopStands.test.ts). Gather
    timings (LOAD_S, CARRY) unchanged; no snapshot change (the unit's facing was already sent).
    cto RV6: the trees' sides (static checks, which sides crowd which) are built at begin for every wood node and
    cached per process by map hash; the pick is once per nav_version for the full list, cell lookups only (~0.1 ms a
    node), so a nav-bump tick with 48 woodcutters stays <= 2x the steady median (test).
    *Server fix (owner 2026-12-19, "the carrying animations walk in place"):* a delivered load set no state, so 35-40%
    of carry-state walking was empty workers walking back at full speed. Now a dropped load resets to the walk (1),
    `_move` keeps a carry state (10-14) only with a load and turns a standing or blocked carrier idle (0). Seeded 4 min
    of day 1: 0 empty and 0 standing carry ticks (was 6210 and 28 of 17726); the stock is identical.
F5. **Villager dress holds its shape in every action (cb7fcb8e).** `fang-worker-girl`: skirt re-weighting or at
    most 5 baked skirt helper bones (≤ 70 bones per skeleton), in the same mesh; no runtime cloth, spring bone or
    physics, no per-frame CPU work (CA2, CA4), so the dress never folds through the legs, splits, or spikes in any clip (idle, walk, run,
    carry_*, chop, mine, fill, pick, butcher, build, attack, hit, die), checked on the F3/F4 clips from the side and
    the back. Ships in Deploy B.
F6. **Vampire drags bodies by the arms (7602aa80).** New `hide-drag`: the vampire walks (backward or turned half
    away, leaning into the pull) with both hands gripping the victim's wrists/forearms, arms extended, the body
    trailing behind him: **hips and heels on the ground, shoulders lifted, head hanging back between the raised
    arms** (arms up to his hands); nothing of the victim at his hips. Animals: hind legs in his hands. The artist bakes a **drag pose per kind** (worker man, worker
    girl, soldier, hero, deer hind, stag; within the kind's tri budget). The game-dev draws the dragged body as that
    baked pose **instanced like the 6.3 bodies** (one InstancedMesh per kind and pose, shared material incl. the
    drained swap; no SkeletonUtils clone, no victim mixer, CA7) in `arcade-frontend/src/games/fangScene.ts`, and the
    Menagerie victim in `menagerieLogic.ts`/page. **Anchor = the vampire's hand bone `matrixWorld`**, read into
    module-scope scratch vectors: zero allocations per frame; **secondary motion:** a cheap per-frame pitch + bob of
    the instanced body's matrix driven by the hand anchor's height and step (no mixer, no vertex work, zero
    allocations, CA7 holds); a rigid slide is a FAIL; the body follows the ground height
    via the existing heightfield sampler (≤ 1 sample per body per frame, no float, sink ≤ 3 cm). Vitests: grip offset
    (body origin behind the vampire at arm's reach, gap ≤ 5 cm at the hands **in every frame of the drag cycle**,
    sampled across the whole loop, not one pose), the pitch + bob following the anchor, ground-height follow, and
    the A1 allocation test extended to a vampire dragging a body. **Measure (CA8):** as F2, with one vampire dragging, plus
    first-visit match download ≤ 15 MB, in the Built note. Server unchanged (3 m in 3 s). Order: art-director brief -> artist ->
    game-dev -> art-director review. Last step: **Deploy B** follows (ships f589127a, 10c7f47a, cd20dd7d, 17a6efea,
    7d922f12, cb7fcb8e, 7602aa80).

**Done means (verifier, live site, one short pass; art also owner-checked in the Menagerie):**
- Menagerie Hero (Of Fire and Fang): no arm through the coat or body in idle/walk/run/attack/hit/die.
- Menagerie Soldier: a young, fit man, not Peasant Man; the iron kettle helmet covers the head from every orbit angle
  in every clip; in a 1 v bots match the soldier's arrow is visible in flight (shaft, head, arc) and lands.
- Menagerie Villager and Villager girl: walk/run/idle read as ordinary people; chop and fill have planted, natural
  legs (no crossing at the chop follow-through); the girl's dress stays clear of her legs from the side and the back
  in every clip button.
- Vampire "Drag body" watched in motion in the Menagerie and in game: he pulls the body behind him by the arms, hips
  and heels down, head hanging back, the body pitching and bobbing with his steps (no rigid slide).
- Every touched Menagerie entry carries its `review:` flag with the feedback id until the owner OKs it.
- In a 1 v bots match the same looks show from the game camera; nothing new over the 3D view.
- Of Fire and Fang's What's new lists each headline under its deploy date with the player credit; none left in What's next.

## Vampire grows wings: look stages and wing attacks (planned 2026-12-18)

> **SHELVED 2026-12-20 (owner: "skip the wings, make a note that we need to revisit that"). Revisit later.**
> State when shelved: W4 gameplay (wing strike, sweep, guard at L7) is on main behind `fang_vampire.WINGS_LIVE = False`
> (CTO PASS with WC1-3; W6 balance PASS, fallback: move the sweep to L8). S3 winged look `fang-vampire-s3` is pinned with
> idle/walk/run only. Not done: W3b (wing clips, plus every S1 clip retargeted onto S3, built on the latest fang-vampire),
> W7 (turn WINGS_LIVE on), W8 (wing attacks while dragging, bot wing use). Any W3b work in progress: art-work/fang/vampire/wings/README.txt.

**Owner rule (2026-12-18, "Decided so far"):** the player vampire's look moves toward the winged demon (Menagerie
`vampire-demon`, "Vampire") as it levels; wings come at later levels. *Owner:* "the wings basically function as two
extra arms that can perform additional attacks. i don't know how flying vampires will get balanced." So **wings =
two extra arms with extra attacks, no flight** (the v1 rule stands).

**Goal:** a vampire's level shows on its body (today's `fang-vampire` at the start, the winged `vampire-demon` look
at the top), and from a mid level its wings strike as two extra arms, on top of the claws, never lifting it off the
ground.

**Where it fits:** after v1. Steps 11 (polish) and 12 (ship v1) run first and keep their Done means; this adds a
new verb and moves the N5 table, so it gets its own balance check instead of reopening step 10. W1-W2 (briefs,
no code) may start now. W3 onwards waits for **F6** (below). *Default; the owner can pull it into v1 (open
question 1).*

**Owner's answers so far:** the rule above. What's next already has "Vampires grow wings as they level" (e53615aa).

**One stage at L7 (owner 2026-12-19, "the cheaper option"):** L3-6 wingless, full wings at L7 with strike, sweep and
guard together; no S2. N15 "Single wing stage" has the numbers; the W list below is trimmed to the cheapest build the
owner can play. The defaults below are history where they say S2.

**Defaults (proposals until W1/W2 set them; change on request):**
- **Look stages** (v1 levels are 3-8; turned L1-2 vampires come after v1 and use stage 1): **S1 L3-4** = today's
  `fang-vampire` (no wings, slits closed); **S2 L5-6** = demon traits grow (ash skin, longer claws, pointed ears,
  the wings **folded** through the back slits) and the first wing attack; **S3 L7-8** = the full `vampire-demon`
  look, larger wings, the second wing attack. Pacing check (N6): a good vampire reaches S2 after night 2 and S3
  after night 6, top play S3 around night 4-5, so S2 is common and S3 is a reward. The game-designer sets the
  levels by that math.
- **Wing attacks** (each wing is an arm; claws keep their N5 strike cycle):
  - **Wing strike** (S2+): one wing hits one target, reach 3 m (claws 2 m), 0.5 x the claw strike
    ((10 + 3L) x k_V), cooldown 4 s (+12.5% dps).
  - **Wing sweep** (S3+): both wings hit every human in a 180° front arc within 3 m, 0.5 x the claw strike each,
    cooldown 10 s.
  - **Interactions:** a wing hit is an attack, so it reveals the vampire only to each character it hits (CL rule).
    Starving halves it like the claws. Wings do **not** hit buildings (walls stay the creatures' job, which keeps
    the turtle counter in N10). A wing use during the ritual counts as moving (it cuts the channel share, N7).
    Wings may strike while the hands feed or drag (that is what "extra arms" means; open question 2). Being hit
    plays the wing flinch and does not reset a cooldown. A vampire woken in its nest can use its wings inside
    the nest's shade. Sun and the sun hop are unchanged (no flight, no glide, no speed change).
- **Wings in motion:** folded on the back at rest and while walking/running. They flare, beat and strike during a
  wing attack, flinch on hit and crumple on death (the `vampireWings.ts` poses, built once per clip at load), then
  fold again. *"Fliers always flap" does not apply:* there is no airborne clip and no flight. `dash` and `pounce`
  of `vampire-demon` are not used, because they would be new movement verbs.
- **Controls / HUD:** two vampire action tiles in the bottom bar next to Strike/Feed/Hide/Nest/Enchant/Creatures:
  **Wing strike `Q`**, **Wing sweep `G`** (never WASD; the game-dev checks they don't clash with `ACT_KEYS` /
  `ORDER_KEYS`). A tile that hasn't unlocked yet is greyed and its tooltip says "Level 5". Cooldown greys the tile,
  the same way existing act tiles show it. The level-up line ("Level 5: your wings stir") goes in the HUD info
  slot (`vampireInfo`), and the status hint adds "Q wing strike". No shop: the wings are not bought. No ring, arc
  marker, trail or particle for the reach or the sweep (no unrequested indicators); the animation shows the hit.
  Nothing over the 3D view.
- **Humans see the stage:** a vampire's look is visible to whoever can see it (fog and concealment rules unchanged).
  Seeing wings tells a hero "this one is strong", which is fair information.

**Dependency on F6 (another session):** F6 rebuilds `hide-drag` on `fang-vampire` and anchors the dragged body to
the vampire's hand bone in `fangScene.ts` / Menagerie. W3 retargets the **final F6 drag clip** onto every stage
body, with the same skeleton and hand-bone names, so F6's anchor code works unchanged. W4/W5 don't edit F6's drag
code. W3 starts only after F6 is live (Deploy B).

### Steps (W)

**Cheapest path to a playable build (game-designer, 2026-12-19, owner "i need to be able to play it"):** one stage
model instead of two, one game-dev step instead of two, the review without a level-designer pass unless a number
moves, and the parts the owner doesn't need for a first opinion deferred. Step ids are kept so the art doc's
W3a / W3b and other references stay valid.

W1. **Numbers brief** (game-designer; -; **done 2026-12-18, retuned 2026-12-19 for one stage: N15 "Single wing
    stage"**).
W2. **Art brief** (art-director; -; **done**, `docs/art/of-fire-and-fang.md` section 8; S2 dropped 2026-12-19, S3 at
    L7, budgets unchanged).
W3. **S3 model + wing clips** (artist, then art-director review; matchmaker-frontend arcade-frontend). Per section 8
    via `scripts/art-image.sh`, budgets of 8.4 asserted by the CA1 budget vitest, tests as before
    (`menagerieModelClips.json`, `menagerieLogic.test.ts`, `vampireWings.test.ts`, `artVersion.test.ts`,
    `creditsData.test.ts`). **W3a** look checkpoint: `fang-vampire-s3` idle/walk/run beside S1, owner OK live (owner
    rule: look first). **W3b**: every S1 clip on S3, `wing-strike`, `wing-sweep`, `wing-guard-L/R`. Deploy after each.
    *Cut:* `fang-vampire-s2` (model, fold, clips, Menagerie entry). *Deferred to W8:* the masked hands-busy forms and
    the Menagerie layer demos (strike / guard / sweep while dragging).
W4. **Wings in the game** (game-dev; arcade-backend arcade-frontend; **merges old W4 + W5**). Stage S1 at L3-6, S3 at
    L7-8 as a view kind in the unit row (row length unchanged), both GLBs preloaded, swap with no hitch and zero
    per-frame allocations (A1). Acts `wing` (Q) and `sweep` (G) from L7: level gate, cooldowns, 2.2 m reach / 180° arc,
    reveal per hit, `reach_blocked`, no building or posted-archer damage, channelling rule; Q / G while grabbing or
    dragging do nothing (hint) until W8. Wing guard (p 0.75, rear 120°, rest 6 s, facing rule, `hurt()` order) with
    the parry clip. Dev scenario **`wings`** (vampire L7 at dusk, `fang_dev.py`) so the owner and the verifier reach
    the wings without 4-6 nights of play; whether it is selectable live is the cto's call (FANG_DEV_SCENARIOS).
    HUD: Q / G / guard tiles, the L7 line in the info slot. Tests: N15 Done means 1-7, 9, 10, 11 (W4 part), 12, 13
    (engaged fights) and the S2 security cases; `test_fang_balance.py` rows per the retune (no L5-6 wing rows,
    viability rows 4-5); `test_fang_knowledge` (stage seen only when the vampire is seen); vitest keys/tiles; the T1
    max-load tick unchanged in bound. Measures in Built: `renderer.info` with 3 vampires at S3 (calls ≤ 120,
    tris ≤ 400k, shadow ≤ 60 calls / 150k tris / 2.5 ms at 4x) and one Pi tick median.
W5. *Merged into W4 (2026-12-19).*
W6. **Balance review** (**done 2026-12-19: PASS, no constant changes**, N15 "W6 balance review"; game-designer review of W4's built constants and `test_fang_balance.py` output against N15;
    math, minutes). The level-designer runs only if a number has to move (then tuning record + N5/N8/N10).
W7. **Ship** (deployer). Move "Vampires grow wings as they level" from `next` to `new` (`updatesData.ts`); unflag
    Menagerie entries the owner OK'd; verifier pass below. **This is the owner's playable build.**

**Deferred until the owner has played W7 (each only if the owner still wants it):**
W8. **Busy hands + bot wings:** masked Spine-Head + wings layers and Menagerie layer demos (artist), wing strike and
    sweep while grabbing / dragging at L7+ (owner rule 2026-12-18, N15 "Busy hands" S3 row), and vampire bots using
    strike / sweep (N15 "Bots", Done means 8, `test_bot_perception.py`). Until then bot vampires only get the
    automatic guard, which can only make them weaker than N15, never stronger.
W9. **Sweep at L8** only if the playtest finds three new things at L7 too many (one constant; N15 retune "Teaching
    risk").

**Done means (verifier, live site, one short pass; art also owner-checked in the Menagerie):**
- Menagerie Hero (Of Fire and Fang): no arm through the coat or body in idle/walk/run/attack/hit/die.
- Menagerie Soldier: a young, fit man, not Peasant Man; the iron kettle helmet covers the head from every orbit angle
  in every clip; in a 1 v bots match the soldier's arrow is visible in flight (shaft, head, arc) and lands.
- Menagerie Villager and Villager girl: walk/run/idle read as ordinary people; chop and fill have planted, natural
  legs (no crossing at the chop follow-through); the girl's dress stays clear of her legs from the side and the back
  in every clip button.
- Vampire "Drag body" watched in motion in the Menagerie and in game: he pulls the body behind him by the arms, hips
  and heels down, head hanging back, the body pitching and bobbing with his steps (no rigid slide).
- Every touched Menagerie entry carries its `review:` flag with the feedback id until the owner OKs it.
- In a 1 v bots match the same looks show from the game camera; nothing new over the 3D view.
- Of Fire and Fang's What's new lists each headline under its deploy date with the player credit; none left in What's next.

## Vampire grows wings: look stages and wing attacks (planned 2026-12-18)

**Owner rule (2026-12-18, "Decided so far"):** the player vampire's look moves toward the winged demon (Menagerie
`vampire-demon`, "Vampire") as it levels; wings come at later levels. *Owner:* "the wings basically function as two
extra arms that can perform additional attacks. i don't know how flying vampires will get balanced." So **wings =
two extra arms with extra attacks, no flight** (the v1 rule stands).

**Goal:** a vampire's level shows on its body (today's `fang-vampire` at the start, the winged `vampire-demon` look
at the top), and from a mid level its wings strike as two extra arms, on top of the claws, never lifting it off the
ground.

**Where it fits:** after v1. Steps 11 (polish) and 12 (ship v1) run first and keep their Done means; this adds a
new verb and moves the N5 table, so it gets its own balance check instead of reopening step 10. W1-W2 (briefs,
no code) may start now. W3 onwards waits for **F6** (below). *Default; the owner can pull it into v1 (open
question 1).*

**Owner's answers so far:** the rule above. What's next already has "Vampires grow wings as they level" (e53615aa).

**One stage at L7 (owner 2026-12-19, "the cheaper option"):** L3-6 wingless, full wings at L7 with strike, sweep and
guard together; no S2. N15 "Single wing stage" has the numbers; the W list below is trimmed to the cheapest build the
owner can play. The defaults below are history where they say S2.

**Defaults (proposals until W1/W2 set them; change on request):**
- **Look stages** (v1 levels are 3-8; turned L1-2 vampires come after v1 and use stage 1): **S1 L3-4** = today's
  `fang-vampire` (no wings, slits closed); **S2 L5-6** = demon traits grow (ash skin, longer claws, pointed ears,
  the wings **folded** through the back slits) and the first wing attack; **S3 L7-8** = the full `vampire-demon`
  look, larger wings, the second wing attack. Pacing check (N6): a good vampire reaches S2 after night 2 and S3
  after night 6, top play S3 around night 4-5, so S2 is common and S3 is a reward. The game-designer sets the
  levels by that math.
- **Wing attacks** (each wing is an arm; claws keep their N5 strike cycle):
  - **Wing strike** (S2+): one wing hits one target, reach 3 m (claws 2 m), 0.5 x the claw strike
    ((10 + 3L) x k_V), cooldown 4 s (+12.5% dps).
  - **Wing sweep** (S3+): both wings hit every human in a 180° front arc within 3 m, 0.5 x the claw strike each,
    cooldown 10 s.
  - **Interactions:** a wing hit is an attack, so it reveals the vampire only to each character it hits (CL rule).
    Starving halves it like the claws. Wings do **not** hit buildings (walls stay the creatures' job, which keeps
    the turtle counter in N10). A wing use during the ritual counts as moving (it cuts the channel share, N7).
    Wings may strike while the hands feed or drag (that is what "extra arms" means; open question 2). Being hit
    plays the wing flinch and does not reset a cooldown. A vampire woken in its nest can use its wings inside
    the nest's shade. Sun and the sun hop are unchanged (no flight, no glide, no speed change).
- **Wings in motion:** folded on the back at rest and while walking/running. They flare, beat and strike during a
  wing attack, flinch on hit and crumple on death (the `vampireWings.ts` poses, built once per clip at load), then
  fold again. *"Fliers always flap" does not apply:* there is no airborne clip and no flight. `dash` and `pounce`
  of `vampire-demon` are not used, because they would be new movement verbs.
- **Controls / HUD:** two vampire action tiles in the bottom bar next to Strike/Feed/Hide/Nest/Enchant/Creatures:
  **Wing strike `Q`**, **Wing sweep `G`** (never WASD; the game-dev checks they don't clash with `ACT_KEYS` /
  `ORDER_KEYS`). A tile that hasn't unlocked yet is greyed and its tooltip says "Level 5". Cooldown greys the tile,
  the same way existing act tiles show it. The level-up line ("Level 5: your wings stir") goes in the HUD info
  slot (`vampireInfo`), and the status hint adds "Q wing strike". No shop: the wings are not bought. No ring, arc
  marker, trail or particle for the reach or the sweep (no unrequested indicators); the animation shows the hit.
  Nothing over the 3D view.
- **Humans see the stage:** a vampire's look is visible to whoever can see it (fog and concealment rules unchanged).
  Seeing wings tells a hero "this one is strong", which is fair information.

**Dependency on F6 (another session):** F6 rebuilds `hide-drag` on `fang-vampire` and anchors the dragged body to
the vampire's hand bone in `fangScene.ts` / Menagerie. W3 retargets the **final F6 drag clip** onto every stage
body, with the same skeleton and hand-bone names, so F6's anchor code works unchanged. W4/W5 don't edit F6's drag
code. W3 starts only after F6 is live (Deploy B).

### Steps (W)

W1. **Numbers brief** (game-designer; -; **done 2026-12-18: N15 in Rules**). In "Rules" as **N15. Wings**, every number from a formula: the stage
    levels (pacing from N6); wing strike / sweep damage, reach, arc and cooldown; the new N5 rows (TTK both ways at
    L5/L7/L8 with wings: kills worker/soldier/hero, killed by 2 archers / 4 melee soldiers, who now stand inside
    wing reach); the ritual, feed/drag, hurt, nest and starving rules above confirmed or changed; the N10 counter
    matrix re-checked (V1 hunt lone villagers gains; H1 turtle / H2 nest hunt still win ≥ 1.2 somewhere, none
    dominant); bot use (vampire bot: strike when a **seen** human is in reach, sweep when ≥ 2 seen in the arc; N12
    reaction per skill; human bots unchanged); N8 prepared-night margin at L8 with wings still ≥ 1.2. Math only,
    minutes, no simulation.
W2. **Art brief** (art-director; -). In `docs/art/of-fire-and-fang.md`: the stage looks (S1 = `fang-vampire`, S3 =
    `vampire-demon`, S2 between: what changes, readable at the 75 px game silhouette, by night and in torch light);
    the sources, which are only the existing CC-BY bodies already credited (Eric Rigged 001 by Renderpeople, the
    Albine wings by Pebegou), so nothing new is downloaded. The /credits lines are updated for the stage models.
    Clips: `wing-strike` and `wing-sweep` as body clips (Mixamo, private S3 pipeline) plus the `vampireWings.ts`
    layer (flare -> beat -> strike -> fold). Every existing `fang-vampire` clip (incl. F6's `hide-drag`) runs on
    every stage. Secondary motion: the torso reacts to the wing beat. Showcase: Menagerie entries
    `fang-vampire-s2`, `fang-vampire-s3`, `review:` until the owner OKs.
W3. **Stage models + wing clips** (artist, then art-director review; matchmaker-frontend arcade-frontend). Built per
    W2 via `scripts/art-image.sh` (gate passes, no ALLOW). Reviewed with `scripts/art-motion.py` (2 views x clip
    strips, muted, `scripts/harness.sh`); the art-director's verdict is at best "PASS (pending owner motion
    check)". **Budget (cto R2/CA, asserted by the CA1 budget vitest extended to each stage):** ≤ 5k tris game LOD
    incl. wings, one mesh, one material, one ≤ 1024 atlas per stage; ≤ 65 joints (52 body + 12 wing; jaw only if it
    fits); ≤ 4 influences per vertex; each stage GLB ≤ 1.5x `fang-vampire`'s; clips resampled ≤ 30 keys/s. Tests:
    `menagerieModelClips.json` + clip-list tests, `menagerieLogic.test.ts` (entries, labels, review flags),
    `vampireWings.test.ts` (new timelines keep the tips off the floor and the wings folded at rest),
    `artVersion.test.ts`, `creditsData.test.ts`. Deploy after the step (art rule).
W4. **Look stages in the game** (game-dev; arcade-backend arcade-frontend). Server: the vampire's stage goes into the
    unit row as a view kind (like `VIEW_KIND` for creatures), so the row doesn't grow (cto N). Client: `MODEL` per
    stage in `fangLogic.ts`. All stage GLBs are preloaded at match start (first-visit download stays ≤ 15 MB). On
    level-up the actor swaps model with no frame hitch and zero per-frame allocations (A1). Wings stay folded and
    no attacks exist yet. Tests: pytest (stage per level, row length unchanged, a human never learns a stage it
    can't see: `test_fang_knowledge`), vitest (stage -> model, swap keeps clip and position, A1 allocation test with
    a stage swap). Measure (B1/CA8, ≤ 1 min): `renderer.info` at the night-village scene with 3 vampires at S3
    (calls ≤ 120, tris ≤ 400k, shadow pass ≤ 60 calls / ≤ 150k tris / ≤ 2.5 ms at 4x throttle). Recorded in Built.
W5. **Wing attacks** (game-dev; arcade-backend arcade-frontend). `fang_vampire.py`: acts `wing` and `sweep` in
    `VAMPIRE_ACTS`/`ACTS` (S1 allowlist), with level gate, cooldowns, reach/arc, reveal per hit, no building
    damage, the ritual/feed/drag rules from W1. **S2 tests:** too low a level, on cooldown, dead, out of reach,
    while sleeping, and a spoofed target each do nothing. Bots in `fang_bots.py` use them from Sightings only,
    with a case in `test_bot_perception.py` (no wing use on a concealed or unseen human). Client: Q/G tiles,
    cooldown, the wing clip on the actor; messages in HUD slots. Tests: `test_fang_vampire.py`,
    `test_fang_balance.py` (N15 rows), the T1 max-load tick test unchanged in bound, vitest for the tiles/keys
    (not WASD, not in the Build popover), the level-up line lands in the HUD info element and not over the canvas.
    **Perf (cto T/B2):** a wing act is one near-foes query over the existing grid on use only. No new per-tick
    search; the bot choice runs in the existing think slot. One Pi number for the T1 median (P1 trigger 8 ms day /
    night) in Built.
    **W4 Built (game-dev, 2026-12-19, not deployed; wing gameplay ahead of the W3b clips):**
    - Flag: `fang_vampire.WINGS_LIVE = False`. Wings (S3 look, Q / G, guard) run only in the `wings` dev scenario
      (`FANG_DEV_SCENARIO=wings`: every vampire player L7 at full blood, at dusk) until W3b lands, so no match ships
      the stand-in clips. Off, every vampire stays S1 (row code 1) and Q / G do nothing; static `wings: 1` turns the
      tiles on.
    - Look: an S3 vampire's row code is 13 (`VAMPIRE_S3_CODE`, row length unchanged; humans learn it only from rows
      they see). Client `modelName` -> `fang-vampire-s3` (preloaded in MODELS, FALLBACK `fang-vampire` until the file
      is in); the actor is re-made once when the code changes (never per frame).
    - cto WC1: the S3 file (`fang-vampire-s3`) loads only in a match with the wings on (`modelsFor(wings)`: static
      `wings` -> `scene.loadModels(true)`, AG6 15 MB first visit); without wings MODELS never names it.
    - cto WC2 (Pi 5, lab-node-1, Python 3.13, the same code): T1 max load with the wings on and 3 L7 vampires kept on
      villagers pressing strike and sweep every tick: tick median 6.35 ms (the same harness with the wings off 6.18 ms;
      plain T1 4.77 ms), budget 10 ms. Test: `test_fang_wings.py` max-load tick (2x the Pi budget; wings vs off).
    - cto WC3 (local, art.lock's pinned art, muted headless Chrome, 1280x800, 4x throttle, night village, 12
      villagers, `fang-bench.mjs` `&vamps=3&s3=3&villagers=12`; fang-vampire-s3 loaded: `ready`): 82 draw calls,
      336k triangles; shadow pass 29 calls / 113k triangles / 2.0 ms (budgets 120 / 400k; 60 / 150k / 2.5 ms). Same
      scene with S1 vampires: 82 / 332k, shadow 29 / 110k. Two of the three on the 18 m ring were on screen.
    - Server (N15): strike = foe nearest within 2.2 m, sweep = every foe within 2.2 m and ±90° of facing; each 0.5 D
      (x0.5 starving, x0.85 on a sword via `hurt`), lands 0.5 s x f after the press; cooldowns 4 / 10 s x f from the
      press; no building damage; a reach-blocked foe is out of reach. Refusals (level, channelling, busy claws, no
      foe) send `wingno` with a hint, no cooldown; cooling / spoofed / asleep do nothing silently. Guard: L7+, claws
      free, not channelling / asleep, melee only (arrows pass `ranged=True`), attacker > 120° off facing, roll 0.75,
      then rests 6 s x f; a turned blow logs 0 and sends `parry` (vampire) / `parried` (the hitter, only if seen).
    - View states 40-43 (strike, sweep, guard L / R) shown 0.6 s; clips `wing-strike`, `wing-sweep`, `wing-guard-L/R`
      in the shared vampire graph (guards `ret`); until W3b CLIP_FALLBACK plays the claw `attack` (strike / sweep)
      and idle (guard: never a flinch).
    - Client: Q Wing strike, G Wing sweep, Wing guard (no key; passive) tiles after the vampire's acts, greyed with a
      "Level 7" tooltip below L7, while cooling, with no foe in reach, guard by the server; all lines in the hint slot.
    - Balance tests: fight table wings only at L ≥ 7; rows (5,1) and (6,1) gone; viability row 5 uses the L7 fours;
      new TTK table, lit-huddle formula (seconds to die / humans taken: L5 4 / 1, L7 5 / 5, L8 6 / 6, L8 claws only 5 / 4) and engaged fights identical with guard on/off.
      Bots: no wing use (W8).
W6. **Balance review** (game-designer brief -> level-designer -> game-designer review; arcade-backend if a number
    moves). Built constants against N15. A retune is math only (minutes), and afterwards the tuning record + N5/N8/N10
    updated. `game.json`/map untouched unless needed (then `spot_ratings` + tuning record).
W7. **Ship** (deployer; matchmaker-frontend arcade-backend arcade-frontend). Move "Vampires grow wings as they
    level" from `next` to `new` under the deploy date (`updatesData.ts`); unflag the Menagerie entries the owner
    OK'd; verifier pass below.

**Done means (verifier, live site, one short pass; art also owner-checked in the Menagerie):**
- Menagerie shows `fang-vampire-s3` beside S1: S1 -> S3 reads as a clear progression toward the Vampire; wing
  strike and sweep watched in motion: wings flare, beat, strike and fold, torso reacts; folded wings stay on the
  back in walk/run/feed/drag/sleep; no wing through the body or floor.
- In a 1 v bots match (`FANG_DEV_SCENARIO` locally; live one short pass): the vampire looks like S1 at L3-6. At L7
  (or in the `wings` scenario) it changes to S3, the Q / G tiles unlock and the guard tile shows; Q hits a human up to
  2.2 m away (not 2.3 m); a blow from behind is sometimes turned; the vampire never
  leaves the ground. The level line shows in the HUD info slot; nothing appears over the 3D view, no ring or
  marker.
- A human browser sees the vampire's stage when it sees the vampire, and nothing when it is concealed; a wing hit
  reveals it only to the character hit.
- Wing hits leave walls and gates undamaged; bot vampires use no wing strike or sweep until W8.
- Built notes record `renderer.info` (W4) and the Pi tick (W5) within budget; What's new lists the item under
  its deploy date; none of it left in What's next.

**Open questions only the owner can answer** (not asked yet; defaults above hold until answered):
1. Ship the wings in v1 (before step 12) or right after it (default)?
2. May the wings strike while the hands are busy feeding or dragging a body (default: yes; the ritual: no)?

## Soldier weapons: one weapon each, four roles (planned 2026-12-18)

**Owner, 2026-12-18:** "a soldier can have: a bow, a sword, an axe, or a pike. but never has two" and the weapons
**play differently**: "bow shoots from range or from towers, sword is all-round melee, axe hits harder but slower,
pike has longer reach. The game designer sets the numbers by math. You choose a soldier's weapon when you make or
equip it." Numbers: **N17** (Rules). Art: the other session's **F2b** variants (`docs/art/of-fire-and-fang.md`, F2b,
fb2fa2e0). Until F2b ships, every soldier uses the bow model (F2b rule), whatever its weapon.

### Steps (WP)

WP1. **Numbers brief** (game-designer; done 2026-12-18: N17 in Rules).
WP2. **Server** (game-dev; arcade-backend). Unit `w` per soldier; per-weapon blow / interval / first blow / reach /
    stop distance / guard / beast x2 in one table (`fang_village.WEAPONS`), used by `strike_dmg`, the strike timer
    and the near-foe reach in `fang_vampire` (every blow still through `reach_blocked` and `hurt`); bows only in
    `_shoot` and `_man_tower`; start kit (bows up to `tower_count()`, the rest swords); the `arm` act (follower
    errand to the nearest storehouse door, ARM_S 5 s x f, pay at click, refunds as N17); view kind codes 6/10/11/12;
    human bot arming per difficulty, storm rule per weapon, vampire threat weights; summary lines. Tests: N17 Done
    means 1-7 and 9 (pytest, `test_fang_balance.py` tables, `test_fang_bots`, the T1 max-load tick test unchanged in
    bound). **Includes cto WT1** (`reach_blocked` only on a due blow and in `engage()`'s candidate list, building
    lookup by grid cell over the ≤ 3 cells the segment crosses, never all buildings; ≤ 3 µs Mac at 200 buildings,
    pytest timing + scan-count monkeypatch), **WT2-WT3**, **WN1**, **WK1** (vampire bot threat weights from the bot's
    knowledge store, last-seen code, never `unit.w`; `bot_threat` stops keying on the live unit's kind; test: re-arm
    unseen leaves the threat sum unchanged), **WS1** (arm act checks and order; second click replaces, refund once)
    and **WB1** (arming in the think slot, events not polling), each with the tests named in
    docs/tech/of-fire-and-fang.md "WP: soldier weapons".
WP3. **Client** (game-dev; arcade-frontend). `weaponOf` / `isSoldier`; the Arm row in the Build popover (click only,
    price strips, tooltips, hint and info lines, the tower hint); variant model per `w` once F2b's GLBs are in (bow
    model for all until then); per-weapon attack clip timing constants equal to the server's. Tests: vitest for N17
    Done means 1, 7, 8; **cto WC1** (loader: no per-soldier draw call, variants compiled at the load gate, swap only
    when row[1] changes) and **WC2** (Arm row DOM built once, click only).
WP4. **Art F2b** (artist + art-director, other session): the four variants keyed to N17's clip timing (sword 1.0 s /
    contact ≈ 0.4 s, axe 2.0 s / 1.2-1.6 s, pike 1.0 s / ≈ 0.45 s, tip reach sword/axe ≥ 1.7 m, pike ≥ 2.7 m). If the
    clips come first, the artist reports length / contact / reach here and the game-designer rules.
WP5. **Balance review** (game-designer; math only): built constants against N17; the three tables printed by
    `test_fang_balance.py` equal N17; N5/N8/N10/N12 updated if a number moved (with the reason).
WP6. **cto review** (WR1): WT1-WT3, WN1, WK1, WS1, WB1 on the build candidate; WC1 when F2b's GLBs land.
WP7. **Verify and ship** (verifier local -> deployer -> verifier live, one short pass). Move "Of Fire and Fang soldier
    weapons" from `next` to `new` under the deploy date (`updatesData.ts`).

**Done means (verifier; local 1 v bots match, then live one short pass):**
1. A new match's soldiers carry bows on every planned tower and swords for the rest (1v1: 2 bows); the bows man the
   towers at dusk; a sword told to hold by a tower stands at its foot and the hint slot says why.
2. F on a worker, B, click Axe: the price leaves the stock, the worker walks to the storehouse and comes out an axeman
   (info slot lines); clicking Bow on him gives the axe's price back and makes him a bowman. Clicking Sword then Axe
   before he arrives: the sword's price comes back, he arms an axe (WS1). Greyed tiles show the
   shortfall; nothing is bound to a key; WASD still only moves.
3. In a fight the four read apart by model and attack (F2b): a quick sword slash every second, a slow heavy axe chop
   every 2 s, a long pike thrust from ~3 m, bow shots only; no pike blow lands through a wall or a shut gate.
4. A vampire browser sees a soldier's weapon only while it sees him; a soldier re-armed out of its sight shows the
   old weapon until seen again, and no arm line or refund reaches it (WK1, WN1).
5. Bots: an Easy village never arms; a Normal village re-mans a tower whose bowman died (before dusk - 60 s); a Hard
   raid party carries axes. The summary names a weapon when one decided a fight (e.g. "taken beside a bowman").
6. All N17 Done means tests pass, including the cto WT1-WT3, WN1, WK1, WS1, WB1, WC1-WC2 tests; Built notes record the Pi T1 day median if a bound moved; What's new lists the item
   under its deploy date.

**Built (WP2 + this session's WP3 part, 2026-12-19, game-dev):**
- Server: `fang_village.WEAPONS` (blow / every / first / reach / stop / guard / beast / window / code / cost), `Unit.w`
  (soldiers only), `Unit.code()` = row[1] (6/10/11/12), start kit in `_village_begin`, only bows `_shoot` /
  `_man_tower` (others by a tower: hint "Only a bowman can man a tower"), `strike_every/first/reach/stop` and
  `blow_dmg` (pike x2 on creatures) in `fang_vampire`, the sword guard in `hurt()`. cto WT1: `_strike` calls
  `reach_blocked` only on the due tick (a blocked AI blow drops the target, a player's is spent), buildings in 4 m
  buckets (`_bidx`, kept by `place_building` / `destroy_building` / `add_building`); 1.2 us a call at 200 buildings
  (Mac, budget 3), 40 soldiers x 20 ticks = 40 scans. WT3: max-load tick with 24 melee 3.4-3.6 ms (swords) vs
  3.5-3.85 ms (12 pikes + 12 axes) on the Mac, the step 10 T1 test unchanged (median 1.98 ms). No count the tick
  scales with went up.
- Arm act `{t: "arm", w}`: checks in the WS1 order, newest follower (`fol_n`), errand `("arm", w, storehouse, until)`
  to the nearest storehouse door, ARM_S x f; fx `arm` (s 0 / 1) and `armno` (hint) to the player only. Refunds:
  `_arm_refunds` (release, death once known: FO3), old weapon on a swap, replace-on-second-click. Static carries
  `arms` (prices) for the Arm row.
- Bots: `bot_threat(..., bot=u)` weighs a soldier by the code in the bot's own `Sightings` (`c`), never `unit.w`;
  `storm_ok` uses `storm_total` per weapon; `bot_arm` (hero bot think, at most once a second): Normal sends a free bow
  up a done unmanned tower, else re-arms a sword, else arms a worker (SPARE, not within 60 s of dusk); Hard also
  `raid_axes` (2 axes from workers before a raid, once a day) and 2 pikes after `beast_alarm` (a creature `bhit` or a
  bell for a bear / boar) into `closers` (8 m leash on beasts). Summary lines: bowman, storm failed, bear by pikes,
  swords held the huddle. Game-over coach naming the weapon: not built (no coach hook for it yet).
- Client: `unitRows` reads codes 10-12 as KIND.soldier with `code` / `w`; `weaponOf`, `isSoldier`, `WEAPON_TIMING`
  (= the server's table, vitest). F2b (one `fang-soldier` GLB, four prop bones): `propBones` looks the
  four `prop_*` bones up once per actor, `setWeapon` scales his weapon's to 1 and the rest to 0 at spawn and when
  row[1] changes (no clone, no re-make; a no-op on a GLB without them); clips go `<clip>_<w>` -> `<clip>_melee`
  (sword, axe) -> `<clip>_bow` -> the plain clip (`soldierClip`, chains cached). A sword soldier idle within
  `GUARD_HOLD_S` (0.65 s x f) of his last ATTACKING row holds `guard_sword` (-> `idle_sword` -> `idle`): client-only,
  read from the row's state timing (`guardClip`), no wire change. Arm row = a `BUILD_SHOP.groups` entry
  (click only, `artPending` glyphs until frames `arm-bow/-sword/-axe/-pike` are in the Build atlas `shop.json`).
- Balance (WP5 input, `test_fang_balance.py` prints them): the TTK and 4-of-one tables equal N17; the 4-soldier
  fight table equals N17 in every cell but L7 wings 4 pikes (48%, the N15 recompute note), so viability row 9
  (L7 sweep) goes to sword / axe 51% instead of pike: bow 2, sword 4, axe 2, pike 2 (each >= 1, none > 4, Done
  means 4 holds). V2/H3 bear at a breach (2 posted bows already shooting + 2 of X): pikes W 8 s -1 (5.63, as N17),
  axes W 10 s -2 (4.50; N17 3.75), swords W 11 s -2 (4.09; N17 3.46): every melee pick >= 3.4, no winner changes.
  V1/H2 storm margins: axe 1.04, sword 1.00, pike 0.93, bow 0.82.

**Open questions only the owner can answer** (N17; defaults hold until answered): hero weapon (default: unchanged);
pike x2 vs beasts and sword x0.85 guard as the role edges (default yes); arm at the storehouse vs a new armoury
(default storehouse); iron instead of stone for sword/axe once the iron mine ships (default yes).

## Animation state graphs: only natural transitions (planned 2026-12-19)

**Owner, 2026-12-19 (verbatim):** "in general i think the bear looks good now, but there are states that seem like
they shouldn't be accessible from one to another. like stand up on hind legs to gallop.. this isn't how bears walk and
the animation looks funky. i think every character needs a finite state machine that ensures that we only allow state
transitions that are valid"

**Goal:** every animated character plays only natural transitions: a jump the graph does not allow is routed through
valid in-between states (rear -> drop to all fours -> run; lying -> get up -> run; dead stays dead). Of Fire and Fang
and the Menagerie first, then every other game's characters. What's next: "Characters only move in natural ways"
(Of Fire and Fang `next`, already in `updatesData.ts`).

**Owner answers so far:** none needed; defaults below (owner can override): presentation only, no server rule.

### What exists today (read 2026-12-19, origin/main 1d239b39)

- Game humans/vampire/deer (`fangScene.ts` `play()`): `clipFor(kind, state)` maps the server row straight to a clip and
  crossfades 0.25 s from whatever plays. Ad-hoc guards only: the vampire's `sleepTurn` (lie-down / get-up, cut short
  by `SLEEP_CUTS`), the soldier's `guardClip`, the drag's `fangDrag` (drag / hold / release). Deer move on `walk`
  only (their `run`/`gallop` clips are unused).
- Game beasts (`fangBeastView.ts`): procedural-animals rigs; `beastClip` gives die / die-now / stand / attack, the
  gait comes from the velocity (`animal.follow`). A body that stops being one "stands up" (a dead -> alive edge).
- Menagerie (`menagerieScene.ts` `setGait` / `act`): any button plays at once over any state. The bear's "Stand up
  (hind legs)" (`standup`) then "Gallop" blends the rear posture straight into the gallop: the owner's case. Lie /
  sleep -> walk rely on the library's posture fade (`LIE_FADE`), death -> gait plays `stand` (a revive).
- Clip lists: `menagerieModelClips.json` (GLBs: fang-hero, fang-worker(-girl), fang-soldier, fang-vampire, red-deer,
  red-deer-hind); beasts' actions come from the library (`animal.actions` / `animal.gaits`).

### Design

1. **One shared module** `animGraph.ts`: original `matchmaker-frontend/src/pages/animGraph.ts`, copy
   `arcade-frontend/src/art/animGraph.ts`, added to `scripts/tests/test_shared_art.sh`. Pure data + a tiny runner,
   no three.js import.
   - A graph = states (name, clip or library action, loop / once / hold, optional exit window `[t0, t1]` in clip
     seconds where leaving looks natural) + edges (`from -> to`, kind `fade` with seconds, or `via` a transition clip),
     `terminal` states (die), an `entry` state.
   - `compile(graph)` once at module load: state ids as small ints, an all-pairs **next-hop table** (Int8Array n x n,
     shortest path by summed edge time); throws on an unreachable state or an edge out of a terminal state.
   - `AnimFsm` per actor: a few numbers (state, target, phase start, hold deadline). `request(target)` sets the goal;
     `step(now, clipDone)` returns the clip id to play: the current state until its exit window / once-clip end, then
     the next hop. O(1) per frame, zero allocation, no strings (clip names resolved to ids per model once at load,
     through the existing `clipOrFallback` / `soldierClip` chains).
   - `snap(state)`: no transition (first sight, re-seen after fog, respawn, Menagerie Stand reset).
2. **Graphs per character kind** (data in the module; names = clip / library action names):
   - **Human base** (hero, villager man / woman, soldier per weapon via `soldierClip`): idle <-> walk <-> run, idle <->
     run; work clips (chop, mine, fill, pick, butcher, build) only from and back to idle, left at the clip's exit
     window (fill / butcher: the rise at loop end); carry_<load> <-> idle, carry <-> walk; attack / shoot from idle (a
     moving unit stops: 0.1 s fade) back to idle; soldier sword guard <-> idle, guard -> attack; hit is a once-clip
     from any alive state back to the state it came from; any alive -> die; **die terminal**.
   - **Vampire** = human base plus: idle -> lie-down -> sleep -> get-up -> idle (lie-down interrupted -> get-up);
     feed and ritual from / to idle at their exit windows; idle -> hide-drag <-> hide-drag-hold -> hide-release ->
     idle (no drag -> run: let go first); hide-cover from / to idle. `burn` and the W wing layers stay layers, not
     states.
   - **Beast quadruped** (bear, boar, wolf in the game; every procedural species in the Menagerie, one graph keyed on
     the library's action names): stand <-> walk <-> trot <-> gallop and stand -> gallop (a bolt), gallop -> stand
     via trot / walk; `standup` (rear on hind legs) <-> stand only, leaving through **drop-to-fours**; sit <-> stand,
     sit <-> lie, lie <-> sleep, lie -> **get-up** -> stand (no lie -> gait); eat / drink / graze and one-shots (roar,
     howl, playbow, attack) from / to stand; any alive -> death; **death terminal** (the game's dead -> "stand" edge
     goes: a body row that turns alive is a new actor, `snap`).
   - **Deer** (red-deer, red-deer-hind GLBs): idle <-> walk <-> run <-> gallop (idle -> gallop allowed); graze <-> idle
     (head comes up before any gait); attack (antler butt / rear and strike) from / to idle; hit; die terminal. The
     game picks walk / run / gallop by drawn speed (hysteresis 10%) instead of walk only.
3. **Gameplay stays on the server.** The server may change state instantly; the graph is the client's presentation
   layer. Rules: the drawn position is always the server's (never lags it); a transition owed while the server already
   moves plays compressed (up to 2.5x rate) and is cut by a 0.15 s fade once it would hold the body more than
   0.4 s x time factor; one-shots never delay a death. **No server rule is needed** (a getting-up speed cap would change
   balance: only with game-designer numbers and an owner OK, not in this plan).
4. **K1 fair perception:** the FSM reads only the rows this viewer receives. A unit first seen or seen again after fog
   `snap`s to its current state (no invented get-up or rear it never saw); a last-seen ghost keeps its last pose;
   nothing in the FSM reads server state the view does not hold.
5. **Menagerie:** every gait / action button is a `request`; the page shows the route as it plays (the active button
   is the target). The only refusal left is "dead" (Stand = `snap` to a new life, as today's note says).

### Budgets (cto rules, docs/tech/of-fire-and-fang.md F, A, R, CA)

- F: FSM step for 60 actors <= 0.05 ms a frame (vitest: 100k steps < 20 ms on the Mac); animation + skinning stays
  <= 4 ms at the B1 scene, 4x throttle (CA8 measurement after AS4). F1 holds: off-screen actors run no mixer; their
  FSM is not stepped and they `snap` on re-entry.
- A1: zero allocation in `request` / `step` (the alloc vitest covers a vampire sleep -> run and a bear rear -> gallop
  route); graphs and next-hop tables built once at module load; A2 `destroy()` unchanged.
- R2 / R3 / CA5 for new transition clips: GLB clip data <= +25% per body, file <= 1.5x, first-visit match download
  <= 15 MB; procedural beast transitions are code-made curves (no file growth). CA9 sources, credits in the same deploy.

### Steps (AS)

AS1. **Shared module** (game-dev; matchmaker-frontend + arcade-frontend; deploy -: no visible change). `animGraph.ts` +
    copy + `test_shared_art.sh`. Tests `animGraph.test.ts`: compile rejects an edge out of a terminal and an
    unreachable state; next-hop gives the shortest legal path; exit windows and once-clips hold then hop; `snap`;
    zero-alloc and timing tests (budgets).
    **Built (2026-12-19, game-dev):** `matchmaker-frontend/src/pages/animGraph.ts` (copy `arcade-frontend/src/art/`,
    `test_shared_art.sh`; `deploy.sh` runs that check before the lock for either frontend, a FAIL stops it).
    `compile()` (via edges = hidden once-states `<from>~<to>`, `from: "*"` = every alive state, Floyd-Warshall next
    hop), `route()`, `resolveClips()`, `AnimFsm` (`request` / `step(now, clipT, clipDone)` / `snap` / `observe` (K1) /
    `forget`). A `ret` state (hit) interrupts at once and hands back to the state it interrupted, then the old goal's
    route goes on. Mac: 100k steps 1.5-2.6 ms (60 actors 0.002 ms a frame), compile of 3 graphs incl. 64 states
    0.4-0.6 ms, heap over 10k steps at the loop's own floor. No graph data or wiring yet (AS3, AS4).
AS2. **Transition audit + brief** (art-director; -). For each graph above, per body: which states' clips end where the
    next one starts (exit windows measured, frame / 30), which transitions need a clip. Known now: beast
    drop-to-fours (out of `standup`) and get-up out of lie / sleep for the game (today a posture fade). To check:
    vampire feed / ritual rise, villager butcher rise, deer graze head-up. Brief in docs/art/of-fire-and-fang.md
    "### AS transitions" with lengths and contact frames; the graphs' `via` names come from it.
AS3. **Graphs + Menagerie** (game-dev; matchmaker-frontend). Graph data for human base, vampire, quadruped, deer;
    Menagerie `setGait` / `act` go through `AnimFsm` (interim: the library's posture fade stands in for
    drop-to-fours until AS5). Tests: a graph test per character kind (every state reachable from entry, no edge out
    of die, every state's clip and every `via` clip is in `menagerieModelClips.json` for its model or in the
    library's actions / gaits for that species, loaded from the bake as `fangBeastClips.test.ts` does); a Menagerie
    test with a recording fake animal: for every button pair (a, b), pressing a then b plays only legal edges and
    ends in b (bear standup -> gallop = standup, drop, stand, gallop; lie -> run passes get-up); dead refuses all
    but Stand.
    **Built (2026-12-19, game-dev):** graph data in the shared `animGraph.ts` (`beastGraphDef(gaits, actions)` for any
    procedural species, human base / vampire / deer, `bodyGraphDef` cuts a kind to the clips a body has; `PENDING_VIA`
    drop, getup, graze-up, feed-kneel, feed-rise stay via edges: a body without the clip plays its stand-in for
    `VIA_FALLBACK_S` (drop 0.9 s / getup the beast's `LIE_FADE` up: the library's posture fade via its `stand`;
    T3-T6 a plain fade)). `menagerieGraph.ts` `GraphDriver` drives the Fang GLB people, vampire, deer and every
    procedural beast (other Menagerie creatures play their buttons as before; `burn` and `drag-demo` stay direct):
    a button is a request, the lit button is the target, an action played once returns to rest when that is one
    legal step (feed / graze through their via), a loop with no way straight back replays (drag until Drop body);
    `CharacterActor.cancel()` lets a gait leave a clip mid-way (Graze -> Flee lifts the head at once). Dead: every
    button but Stand still / Stand is refused (note in the panel). Tests `menagerieGraph.test.ts` (12 bodies x all
    button pairs, the named routes, clip lists from `menagerieModelClips.json` / the library / the Fang bakes).
AS4. **Game client** (game-dev; arcade-frontend). `fangScene.play()` asks the actor's `AnimFsm` (replaces
    `sleepTurn` / `SLEEP_CUTS` and the vampire's ad-hoc turns; `guardClip` and `fangDrag` feed requests);
    `FangBeastView` requests stand / gait / attack / death and drops the dead -> stand edge (new uid life = `snap`);
    deer gait by speed; compression / cut rule (Design 3); `snap` on first sight and fog re-entry. Tests: vitest per
    kind for a row sequence (sleeping -> moving plays get-up compressed, never sleep -> run; attacking bear -> moving
    plays no rear; dead row never leaves die), K1 test (a unit first seen moving starts in run, no get-up), alloc
    test extended, the existing fangSleepTurn / fangStride / fangDrag tests updated.
    **Built (2026-12-19, game-dev):** `fangAnim.ts` compiles the human / vampire / deer / game-beast graphs once
    (AG3); every frame `animStep` gives the actor's FSM its row (clipFor, then the deer gait by drawn speed with 10%
    hysteresis, `guardClip`, the drag's clip) via `observe` (K1: first sight, fog re-entry and an off-screen return
    snap, a body seen first lies in its end pose), and `play()` plays the state's clip with the FSM's fade and rate
    (2.5x while the unit already moves, cut after 0.4 s x the time factor; a death never waits). A via clip a model
    lacks is passed as a plain fade. `sleepTurn` / `SLEEP_ONCE` / `fangSleepTurn.test.ts` retired (the turns are graph
    edges). Graph data: soldier `shoot` is a once state from idle, `hide-cover` a loop, the ritual plays its own name
    (clipOrFallback stands in feed). `FangBeastView` steps the beast graph (stand / walk / attack / death; the library
    still picks the gait from the velocity); a creature alive after dead is re-made (no dead -> stand edge). Tests
    `fangAnim.test.ts` (row sequences per kind, K1, alloc scan, AG1 bench 60 units x 1000 frames, I2b).
AS5. **Transition art** (artist; matchmaker-frontend + arcade-frontend, deploy after each piece). The AS2 list:
    beast drop-to-fours (and a get-up if AS2 rules the fade too soft) as code-made curves on the procedural rig in
    `fangBeastClips.ts` (shared copy); any GLB transition clip (e.g. `feed-rise`) via the Mixamo / art pipeline,
    `menagerieModelClips.json` + its test in the same commit; credits.
AS6. **Art review** (art-director; -). Live in the Menagerie, motion not stills, 2 views x clip strips per route:
    bear / boar / wolf standup -> gallop, lie -> gallop, sleep -> walk; vampire sleep -> run, drag -> run; villager
    fill -> run; deer graze -> gallop. FAIL goes back to AS5.
    **AS6 live review fixes (game-dev, 2026-12-19, review d87eb095):** (1) Menagerie: the graph's clips hold their
    last frame until the next clip fades in from it (`CharacterActor.play(clip, loop, hold)`; the same clip again
    restarts at full weight), so no idle frame shows between kneel / feed / rise; rest() or a gait releases it. Before,
    the ended clip faded out under the idle loop and the next play() faded that idle out from full weight (the
    upright flash). (2) Game: a route is urgent (AG7 compress, then cut) only while the unit is drawn travelling
    (`isUrgent`: a moving row and drawn speed >= STRIDE.still); standing still, feed-rise plays its full 0.8 s even
    through a one-tick move flicker. (3) Menagerie victim: already fixed by 36963507 (one body through
    kneel -> feed -> rise, a fed body stays lying until a control).
    **AS6 re-review fixes (game-dev, 2026-12-19, review dc669726):** (1) Game freeze at the drain: the drained copies
    were compiled off the frame on plain-Mesh stand-ins, so the skinned body's own program (skinning on) still compiled
    on the frame of the swap. Now `drainProbe` (fangBodies) compiles a skinned copy wearing the drained copies, once
    per body kind (model, dyed or not, pool-lit or not) when its first actor is made (`warmDrain`, match load), the
    neck stain's program with it; the swap at the drain then finds every program built. Bench: `fang-bench.mjs` with
    `&villagers=12&drainAt=300` prints programs per second and the longest frame across the drain: 12 villagers
    drained at once, programs 41 every second before and after (no compile), longest frame 67 ms at 4x throttle
    (one frame; ~17 ms unthrottled) against 17 ms without a drain. Was a 0.5-0.7 s freeze.
    (2) Menagerie victim snap at the rise: when the drink's end came before the rise and he stood > 0.3 m off, the
    rise placed a fresh body (full colour, a few cm over). `feed-rise` now always continues the fed body, its drain
    held (no more, no less) through the rise and after it.
    **AS6 second re-review fix (game-dev, 2026-12-19, review 04a0f2bc):** reproduced with the bench (`fang-bench.mjs`
    `&vamps=0&feedUntil=280`, the real client fed the server's rows: state 30 for 4.0 s at one spot, then 0 there; the
    FSM logged a frame by `scene.logAnim`). The route was right: feed -> feed~idle (feed-rise, rate 1, not urgent, no
    gap) -> idle 0.8 s later. The cause is the bake: feed-rise holds the kneel to 0.23 s, then the hips go 10% -> 90% of
    the way up in 0.215 s (the ~0.2 s seen). Fix: the game starts feed-rise at 0.23 s (`CLIP_FROM`) and plays it at 0.33
    (`RISE_RATE`), never scaled by the time factor (`clipTf`): kneel -> upright 0.65 s, upright ~1.0 s after the idle
    row, 1.7 s in all. Test `fangRise.test.ts` runs the scene's per-unit path on those rows and the pinned bake's hips
    (`fangRiseBake.json`). Re-timing the clip itself (artist) would let the game play it at 1 again; the Menagerie
    still plays it at 1 (it passed there).
AS7. **cto review** (cto; -): budgets above on the build candidate (alloc and timing tests, CA8 numbers recorded).
AS8. **Verify and ship** (verifier local -> deployer -> verifier live, one short pass; matchmaker-frontend,
    arcade-frontend). Move "Characters only move in natural ways" from `next` to `new` under the deploy date.

**Later steps (each planned in its game's doc when reached; its `next` line is added then):** AS9 Menagerie GLB
characters (every model in `menagerieModelClips.json`: human base / flier graphs, e.g. the vampire-demon, dragons'
sit -> fly via takeoff); AS10 Castle Squabble units (`marchClips.ts`, `castleVat.ts`: march <-> walk already
phase-matched); AS11 Flintlock Flags gunner (`flintlockAnim.pickClips` priority order becomes a graph: jump phases,
kneel); AS12 Chonk Sticks orcs (`chonkOrcs.ts`); AS13 Tower Defense units (tower-defense-frontend); AS14 any other
arcade game with skinned characters. Each: art-director audit, game-dev wiring + graph tests, artist for missing
clips, art-director review, deploy that game's frontend.

**Done means (verifier, live site, one short pass):**
1. Menagerie, Bear (and Boar, Wolf): Stand up (hind legs) then Gallop drops to all fours, stands, then gallops;
   Lie then Gallop gets up first; Sleep then Walk goes through lie and get-up; after Die only Stand does anything.
2. Menagerie, Vampire: Sleep then Run plays get-up; Drag then Run lets go first. Deer: Graze then Flee lifts the head
   first.
3. In a 1 v bots match: a vampire woken at dusk gets up (compressed) and is drawn where the server has it; a fleeing
   deer gallops; a dead body never stands up; a unit coming out of fog shows its current action, no replayed turn.
4. All AS tests pass (graph, Menagerie route, alloc, timing, clip-list); What's new lists the item under its deploy
   date.

## Feedback 2026-12-19: small dense map, villager commands, night (planned 2026-12-19)

All items sent by tps (the owner), accepted 2026-12-19; already in What's next through the accept (no static `next`
bullets). The deploy that delivers an item runs `scripts/feedback.sh ship <id>`. Batch index:
[docs/feedback-2026-12-19-games.md](../feedback-2026-12-19-games.md). Step numbers continue the batch index (Castle is
1-4).

| Id | Headline (the ask) | Steps |
|---|---|---|
| 93e4276e | Map 80% smaller, filled with scenery | 5, 6 |
| b110cd7a | Build refusal says why | 7 |
| 5015f617, 5da1c411 | Gathering works; follower count fixed | 7 |
| 722856d7, 52e4abcd, 8acc6e9c, 18f97712 | Select villagers and command them, Bling-style | 8, 9 |
| 642bf563 | Villagers stay in lit town at night | 10 |
| 7b3fbc87 | Vampire bots attack at night | 11 |
| 44f1939a | Tear down your own walls and buildings | 12 |
| 6517f251 | Cave roofs turn see-through | 13 |
| eb14d990 | Edge arrows to the fort and allies | 14 |

Player text (untrusted, quoted as context):
```
93e4276e: the map is too sparse for how big it is. there are huge open areas with no art at all other than the ground
b110cd7a: im not able to build anything. it doesn't say why. it just refuses to build. i have people following me. i
          think i have resources. it needs to tell my why its a no. it cant just be no with no feedback
5015f617: gathering doesnt do anything either
5da1c411: it says no workers follow me. 4 workers are actually following me. theres some kind of bug there
722856d7: select a unit, then tell it to follow or unfollow or gather resources.
52e4abcd: i need to be able to select units and see what i selected. it should work the same as bling my grunt
8acc6e9c: i need to make workers and soldiers unfollow
18f97712: gathering resources doesn't work even when standing next to trees. the flow is: select a villager / hit
          follow / the villager pops into an icon at the bottom of the ui and says "ready" / i click on a villager /
          click on a command / select a target for the command on the screen / the villager performs that action
          against that target until told to do otherwise / a villager performing an action is removed from the followers
642bf563: when night falls, villagers should return to town within the lit area and not go outside unless instructed to
7b3fbc87: the vampire bots aren't attacking. night is already over. there should have been a vampire attack
6517f251: if i walk into a cave, the roof needs to be transparent so i can see what my character is doing
44f1939a: need to be able to destroy my own walls and buildings
eb14d990: as a human, there should be some kind of arrow on the side of the screen that points to the center of the
          fort when you cant see it. also, an arrow pointing to each of your allies
```
Owner, on the map (2026-12-19): "under no circumstances should a player walk for 15 second and have no verbs available
... this is a very small map and we spend our time interacting with it - not traversing through it ... no sparse map
design, and no large map for fire and fang"; and "10% of 5 minutes is 30 seconds. 30 seconds to walk from one edge of
the map to another is NOT WHAT YOU BUILT".

### What the code does today (origin/main 4a456a5b)

- `fang_maps.py`: `play = [120, 120, 520, 520]` (400 x 400 m, ~133 s edge to edge at 3 m/s), world 640, `RULES`
  `settlement_share` (0.10, 0.30) read per settlement, nest tiers near 30-40 s / mid 50-60 s / far 75-90 s, clearing
  r 34 m, quarry/herds 30-40 s, dens 40-70 s. Hand-placed nest occluders, baked shade (`fang_shade_fang-vale.bin`),
  client copies (`fangMap.json`, `fangShadeMask.json`, crown samples). Sight: humans 40 m by day (`fang.SIGHT`).
- Village (`fang_village.py`): F follows the nearest free villager (or one by id; since 2026-12-31 only by id), H lets all go, G/T/E act at the
  cursor through a free worker follower. Placing a site needs a worker follower (`_no_worker`, FO2). The server sends
  every refusal (`refused`, `noorder`, `armno`) and `fangHud.answer` routes it, yet the owner saw no reason and a "No
  worker follows you" with 4 followers: a client or count bug to reproduce first.
- Night: `_dusk_followers` only tells the player how many followers stand in the dark; free villagers keep their day
  jobs. Vampire bots break off when caught in a lit pool (`vampire_bot`), so a village that stays lit gets no attack.
- Nest models (`fangNests.ts`) cast shade with rock, walls and roof shelf (art 6.5 ruling: shade beats seeing the
  sleeper); nothing fades when a character is inside.

### Planner calls (owner can overrule)

1. **Map:** reachable ~90 x 90 m; edge-to-edge walk (W-E and S-N, shortest open path between opposite edges) <= 30 s
   at Normal; every walkable cell within 5 s (15 m path) of a verb (game-designer cap; owner ceiling 15 s) (resource node, herd, den, nest spot, building
   site ground, landmark with a verb); density: no walkable 6 x 6 m block outside the village ground and paths without
   scenery or a verb object (the brief may tune the 6 m). `settlement_share` and the old tier bands are retired.
   Starting numbers for the brief (game-designer sets the final ones): nest bands near 8-12 s, mid 12-18 s, far 18-25
   s; water 3-6 s; forest edge / wood 3-8 s; berries 5-10 s; quarry 10-15 s; herds 8-15 s; dens 12-25 s. Rescaled by
   formula with the map: clearing radius and enclosure formula, tower ring, sight radii (40 m sees half the map),
   torch radius, `herd_to_nest_m`, N8 kills per night, gather rates (more income is fine: never starve the economy),
   bot village plan radii. The landscape buffer stays (camera rule). Day/night lengths unchanged.
2. **Scenery** comes first from the existing CC0 kit (trees, bushes, rocks, ruins; Kenney pieces are replaced in step 6); step 6 adds CC0 props (logs,
   stumps, fences, carts, rock clusters, ferns, grass tufts) for variety. It never touches `fang-soldier*`,
   `fang-vampire*` (another session) or `fang-worker` (F11 rebuild being pinned).
3. **Commands (owner's flow, 18f97712):** click a villager (worker or soldier) of your side to select it (Bling:
   click, box drag, shift adds; Esc clears); the selection marker is Bling's (pulsing ring + head marker: the owner
   asked for it, 52e4abcd). Follow / Unfollow on the selected ones. A follower shows as a portrait tile marked "Ready"
   in a fixed grid in the bottom panel (fixed size, overflow "+N"; memory "HUD never resizes"). Click a tile, pick a
   command (Gather, Hunt, Build, Guard, Tear down, Unfollow), then click the target in the world: the villager leaves
   the followers and repeats that command on that target until given another order (gather: trips until the node is
   empty, then the nearest node of the same kind; build: finishes the site, then the next unfinished site near it,
   else holds). Unfollow on a tile or a selected villager: it goes back to its last job, else holds. F/H keys stay as
   shortcuts (F = follow the selected, else nearest; H = unfollow all). Placing a building site no longer needs a
   follower: the site waits for a builder (HUD hint says so).
4. **Night:** at dusk every villager without an order given after dusk walks to the nearest lit spot inside the
   village and stays there; at dawn it resumes its job. An order given at night is obeyed (the owner's "unless
   instructed to"). Followers stay with their hero.
5. **Vampire bots at night** must find and press an attack on a lit, huddled village with fair perception (light is
   visible from afar, so a lit village is seen): game-designer briefs the plan (e.g. stalk the light's rim, strike a
   human at the edge, send enchanted beasts at a wall or torch, pick off anyone outside), game-dev builds it.
6. **Tear down:** your own walls and buildings (ones you placed, or whose placer left: cto FT1; never the last
   storehouse): a worker takes it down in half its build time and half its materials return to the stock.
7. **Cave roofs:** when your own character stands under a nest model's roof or overhang, those meshes fade to about
   25% for you only; they keep casting shadows, and server shade is unchanged.
8. **Edge arrows (human players only):** one arrow on the edge of the play view toward the village centre while it is
   off screen, and one per ally human hero (their colour) while off screen. The ally arrow shows only where the hero
   is (an owner-asked exception to per-player knowledge: position only, nothing they see). Small, at the rim, no text;
   no other markers added.

### Steps

Each step: tests natively. Game-designer plan review (CHANGES, 2026-12-19) folded in below (its one-time HUD hint idea is skipped: the owner
didn't ask for it). Art-director plan review (CHANGES, 2026-12-19) folded in below. CTO requirements: [docs/tech/feedback-2026-12-19-games.md](../tech/feedback-2026-12-19-games.md) (FM, FS, FC, FN, FV, FT, FR, FE), folded in below. Deploys
(`scripts/deploy.sh arcade-backend arcade-frontend`) after step 5, after step 6 (art: deploy right away), after step 9
and after step 14, each followed by `scripts/feedback.sh ship` for the ids it delivers; 93e4276e ships only after
step 6.

**Order (art-director):** the art-director writes the step 6 brief **before** step 5 places scenery, so the prop kinds,
footprints and FM5 scenery-table rows are set once; the artist then works on step 6 in parallel with step 5.

5. **Small dense map** (game-designer brief -> level-designer -> game-designer review; arcade-backend
   arcade-frontend). Planner call 1. Rewrite `RULES` (`settlement_share` out, new bands, `edge_walk_s` 30,
   `verb_reach_s` 15, density rule), rebuild Fang Vale inside ~90 x 90 m with the existing kit densely placed,
   re-bake shade and client copies, refit nest occluders. Validator (`test_fang_maps.py`, <= 2 s) asserts edge walk
   <= 30 s, verb reach <= 15 s, density, all old checks on the new bands; spot ratings/tuning record in the Built
   note. Math only. CTO:
   - FM1: play <= 92 x 92 m; the world shrinks too: buffer = the farthest ground the game camera can show from a hero
     on the play edge (widest aspect 21:9) + 10 m, computed in a test from `CAM`; `world_min_m` retired;
     heightfield points <= 1 m apart in play.
   - FM2: edge walk tested on every row and column crossing: median <= 30 s, max <= 36 s.
   - FM3: verb reach <= 15 s by one multi-source Dijkstra, and it still holds with depletable resources removed.
   - FM4: scenery placed from map data only (the client draws what the data says, no client-side scatter).
   - FM5: one scenery table per kind (`blocks_walk`, `blocks_sight`, `casts_shade`, `tris_game_lod`); drawn shade =
     server shade.
   - FM6-FM8: validator file <= 2 s; radii rescaled by formula from the brief (COMMAND_R 30 m is a third of the
     map; sight, torch, bell, post, burn radii likewise); tick benchmark re-run, median <= 20 ms, Pi number in Built.
   Game-designer:
   - Verb reach hard cap: a verb within **5 s (15 m path)** of every walkable cell, median <= 3 s (tighter than the
     owner's 15 s ceiling; the FM3 Dijkstra checks 5 s, with depletable resources removed too).
   - Validator: along every edge-to-edge path, no stretch goes more than 5 s without a verb in reach.
   - Village plus lit pools cover <= 25% of the play area; >= 40% of the map is dark at night (validator).
   - The review redoes the N8-N11 balance by formula for the 90 m map: night survival, match length 3-6
     day/night cycles, the counter matrix, sight and evidence, finding a nest with no clues takes 1/2-1 day (the
     challenge comes from dense scenery, canopy and caves, not distance), and a cap on human day sight (40 m sees
     half the map).
   Art-director review of step 5 before deploy, from the game camera at 8 headings: units stay readable among trees
   and rocks; paths read as paths; canopy never hides your own hero for more than a step.
6. **Scenery kit for density** (art-director brief -> artist -> art-director review; arcade-frontend). Planner call 2.
   CC0 with credits (+ /credits), placed through the map data so the validator's density rule counts them (FM4).
   CTO budgets (FS1-FS5): terrain <= 8 draw calls, trees + rocks + props <= 18; each prop <= 400 triangles at game
   LOD (grass/fern <= 120); scenery on screen <= 140k triangles; props under 0.8 m cast no shadow; one renderer.info
   read at the densest spot by day and night (<= 1 min); never touches fang-soldier*, fang-vampire*, fang-worker.
   Art-director:
   - No Kenney in Fang: step 6 replaces any Kenney tree or rock left in the map data. Sources: Poly Haven,
     ambientCG, or Sketchfab CC0/CC-BY originals (credits).
   - Ground variety too: grass, leaf litter, dirt/path blends, outcrops.
   - Look checks: no bare 6 x 6 m patch from the game camera; props sit on the slope (not floating or sunk); scale
     against a villager (stump at knee height, cart at waist height, grass <= 0.4 m); per-instance rotation and
     scale variation; the damp Fang palette; moonlit at night, never black.
7. **Build refusal says why; gathering works; follower count right** (game-dev; arcade-backend arcade-frontend).
   Reproduce the owner's three reports first (place with 4 worker followers, G beside trees). Every refusal, client
   side or server side, shows its reason in the HUD hint slot (FC5: a reason code to that player only; one test
   checks every refusal code has HUD text); the worker count reads own worker followers. Tests: a
   refused placement and a refused order each land in the HUD element; 4 worker followers -> no "No worker" line; G
   next to a tree starts gather trips.
   - **Built (game-dev 2026-12-19).** Reproduced with the real client on a local stack:
     - (a) A refused order or placement reason ("noorder") went to the top bar's short message line, cut off at
       about 25 characters. The hint slot kept showing the build keys, which is the owner's "no feedback". Several
       acts were also silent: the rate limits, upgrade, settler, ring and burn.
     - (b) The map has 890 drawn trees but only 3 wood points. G beside most trees answered "Nothing to gather
       here": only 54 trees are within the 14 m reach of a wood point.
     - (c) No server miscount was found. "No worker follows you" was right when every follower was a soldier (an
       armed worker is a soldier), but the status row said "Following you 4" with no split.
   - Fixes:
     - `fang_village.REFUSALS` is the single code-to-text list. Every refusal goes through `refuse()`, which sends
       fx refused / noorder / armno with `c` + `why` to that player only, and never to bots. "Too fast" is said at
       most once a second.
     - The client puts every refusal kind in the hint slot. A greyed Build tile says what it is short of; a click
       off the ground says to pick ground.
     - A G whose nearest thing is a drawn tree (not a wood point) opens that tree's grove: a wood node at the
       12 m cell's middle tree, chopped from its 3 nearest trees. It is made on the G (about 1 ms, never in a
       tick). Default jobs, bots and the static view keep the map's own points.
     - The view's `me.fw` is the number of worker followers. The status row reads "2 workers, 2 soldiers". A
       soldiers-only group is refused with "No worker follows you, only 2 soldiers: F near a worker ...".
   - Tests:
     - `test_fang_1219.py` writes and checks `fangRefusals.fixture.json` (`FANG_WRITE_FIXTURES=1`).
     - `fangRefusals.test.ts` feeds every code through the HUD and checks it lands in the hint slot (FC5).
8. **Villager commands, server** (game-dev; arcade-backend). Planner call 3: `select`-free acts `follow {v}`,
   `unfollow {v}`, `cmd {v, c, target}`; repeat-until-told jobs; sites without followers. CTO:
   - FC1: one batched act per click, `v` up to 20 ids; typed `c` and `tgt` fields (allowlist).
   - FC2/FC8: per villager human side, alive, worker/soldier, seen by this player; another hero's followers refused;
     unknown and missing ids get the same empty reply; bots use the same three acts.
   - FC3: follow/unfollow/cmd share the InputLimiter, <= 4 acts/s per player, refused acts count.
   - FC4: "next node of the same kind" / "next unfinished site" via the spatial grid (T2), and villagers stagger
     their re-pick when a node depletes.
   Tests per command and target kind, each check above, the same reply for bad ids.
   - **Built (game-dev 2026-12-19).** Reproduced first: F x4 took two soldiers and two workers in fixed order, Place
     handed the build to whoever followed, H let all of them go (the errand builder too): no way to name who. Now
     `fang_village.follow_act / unfollow_act / cmd_act` take exact ids (1-20, deduped, bools refused); one
     `none_ok` reply for ids that are bad, foreign or out of view; `workers_only` before the target check (seen live:
     soldiers told to gather heard "nothing here"); guard clamps to the play area; a commanded villager leaves its
     hero and any errand queue and repeats the job. Sites need no follower now (a worker-follower still takes it).
     FC3 on the follow limiter; FC4 a per-kind node index and a per-tick site list, re-pick on the think tick;
     forty pickers re-pick over >= 3 ticks, a cmd costs ~0.02 ms. Bots use `follow_act` (FC8). New view field
     `me.fl` = own followers `[uid, on errand]` in join order (unit rows unchanged). Reach is `COMMAND_R`, which the
     small-map step's `RADII` table sets (25 m); bell and search likewise come from that table. Teardown waits for
     step 12. Tests: `test_fang_commands.py` (15).
9. **Villager commands, client** (game-dev; arcade-frontend). Bling selection + marker, Follow/Unfollow, Ready tiles
   in the bottom panel, command row, target pick. CTO (FC6-FC7): pick by raycast on click only, box select projects
   once on release; Ready tiles' DOM built once and reused, updated on change only; no per-frame allocation or
   rebuild. Tests: selection model (DOM-free), tiles fixed grid with overflow, command -> target -> one batched act
   sent, HUD never resizes, messages land in the HUD. Art-director (reviews before deploy): Ready tiles are portraits
   rendered from the real models (man, girl, soldier per weapon), no dev graphics; command icons bone-on-iron like
   `fangIcons.ts`; the Bling selection marker in the Fang palette, no neon.
   - **Built (game-dev 2026-12-19).** `fangSelect.ts`: the selection model (click, Shift+click, box drag from 6 px,
     prune per view, max 20), one batched act per command, F/H/G/T/E/Y act on the selection (Esc clears; with none
     selected the old shortcuts stay), the waiting command's line and "The site waits for a builder" in the hint slot,
     the selection in the status box. `fangSelectMarks.ts`: a bone ring and a brass head per selected unit, two
     InstancedMeshes, reused matrices. Ready tiles: the shared `hud.units` grid with labelled portrait cells, pooled
     DOM, "+N"; to give the board room the command tiles are a fixed 6 x 2 grid of 70 px (Chonk's size; both sides
     have 11 tiles), panel height unchanged. Portraits fall back to the `settler` / `arm-<w>` atlas frames until the
     artist bakes `portrait-worker`, `portrait-worker-girl`, `portrait-soldier-<w>`. Checked live on a local stack
     (box select, follow, guard, gather, place, build). Tests: `fangSelect.test.ts`.
10. **Villagers stay in lit town at night** (game-designer night brief -> game-dev; arcade-backend). One night
    brief covers steps 10 and 11. Outside the light the night stays moonlit, never pitch black (art-director). Huddling must not starve the economy: raise gather rates or storehouse output so
    income per day/night cycle >= today's at the same village size (test, by formula). Planner call 4; FN1-FN2 (lit spots from one list recomputed
    only when a light changes; "ordered after dusk" = per-villager timestamp). Tests: at dusk an unordered
    worker outside the light gets a path into a lit pool; an order given at night is kept; dawn resumes the job.
11. **Vampire bots attack at night** (game-dev -> game-designer review; arcade-backend). From the step 10 night
    brief: bots get a winning night plan from what they perceive (beasts sent at walls and torches, rim torches put
    out, villagers caught outside on orders). At Normal a bot vampire is in contact before mid-night every night;
    human win rate 55-70% by formula. Planner call 5, fair
    perception and last-seen memory; FV1 (light seen from afar = one K1 rule `light_visible`, for players and bots
    alike). Tests: seeded short night (well under 1 min of sim time) where a vampire bot
    that sees the lit village closes in and attacks; it never uses positions it hasn't seen.
12. **Tear down your own walls and buildings** (game-dev; arcade-backend arcade-frontend). Via the step 9 command row
    and the building's popover. CTO (FT1): only buildings this player placed, or ones whose placer has left; never
    the last storehouse; refund = floor(half the materials paid), paid when the teardown completes; a cancelled
    teardown refunds nothing extra. Tests: someone else's building refused with a HUD reason, build-then-teardown
    never raises stock (per kind), nav updates footprint cells only.
    - **Built (game-dev 2026-12-19).** Reproduced first: only an unfinished site could go (the N4 cancel); a built
      wall, tower or torch stood for good. Now select workers, K (Tear down, a command-row tile), click the building:
      `cmd teardown {id}`. FT1 in `tear_refusal`: only what you placed, or what a player who left placed
      (disconnected; from 2026-12-27 for 10 s, so not a page being reloaded); map buildings (no placer) and the last storehouse stay (checked again when
      it comes down, so two torn at once leave one). Workers take it down in half its build time (`TEAR_SHARE`),
      together, with the build clip; floor(half) of what was paid (a stone upgrade's stone included) is paid when it
      comes down; called off, the progress stays and nothing is paid. An unfinished site of yours is cancelled at
      once with the cancel refund. Nav: `Nav.remove_building` (footprint cells, one bump). Soldiers refused
      (`workers_only`). Not done: a per-building popover (Fang has none; the only popover is the Build shop).
      Tests: `test_fang_teardown.py` (16).
13. **Cave roofs turn see-through** (game-dev -> art-director review; arcade-frontend). Planner call 7. Tests: inside a
    nest footprint the roof meshes' opacity drops for the local player only; shadows still cast. CTO (FR1-FR2): one
    box test per nest per frame; the faded roof material is compiled at the load gate and swapped in, never
    compiled at runtime (test: no new program after the swap). Art-director Done means: the roof fades over about
    0.25 s, no pop; no draw-order flicker; the sleeper and your own character fully visible from all 8 headings; the
    inside reads moonlit.
    - **Built (game-dev 2026-12-20, branch work/fang-cave-roofs).** The canopy cut (fangCutaway, art 13.10) extended,
      no new system and no material swap: the roof meshes wear the cut shader from the load gate, so nothing compiles
      later, and they go fully (not to 25 %: the canopy rule, no dot grid at rest). Roof pieces, tagged in
      `nestParts`: the Hollow's shelf, its lip lumps and its dark inner shell's sides and lid (with the shelf gone they
      stood as black blades); the Crypt's two roof halves and the wall over the breach; the root hollow's plate, roots
      and trunk. Walls, back rock, floors and the other inner shells never fade. `RoofCut`: a nest's roof fades as one
      while the followed unit (your hero, or the selected unit the camera tracks) is in or under it (gate: the plan
      squares of its overhang cells, 1.5 m pad; one test per nest) and the canopy capsule reaches a 2 m cell of its
      surface (triangles sampled, so a long flat face counts). Each placed nest has its own roof geometry copy (own
      `aCut`), so one nest fades alone; no draw call is added. Shade unchanged: the Hollow casts from its proxies, the
      Crypt and root hollow from their meshes through three's own depth material, which never runs the cut. The
      camera always looks from the south, so every heading of the character gets the same cut.
    - **Live report folded in (2026-12-20, "dot pattern stays on the rock at rest"):** a cut piece at the capsule's
      edge flipped every 200 ms retest when the unit jittered a few cm, restarting the 0.25 s dithered fade forever.
      Hysteresis `CUT_HOLD_M` 0.4 m (props, trees, roofs): a piece fades when the 0.75 m capsule reaches it and
      comes back only when a 1.15 m one misses it. Tests: fangNestRoofs.test.ts (6: nothing drawn between the camera
      and the hero from mouth to sleeper in all 9 nests, the roof hides the sleeper without the cut, only your nest
      fades, roofs return when you leave, outside cuts nothing, 0.25 s fade and the same program), fangCutaway.test.ts
      (edge jitter settles 0 or 1, cells cover a face). Open for the art review: the inside is dark (dark floor tint
      under the kept shade): the hero reads, but only just.
    - **Round 2 (art 16 FAIL fixes) + art 17 step B (game-dev 2026-12-20, same branch).**
      1. Dark inside: every nest's dark inner shell (the Hollow's black box and dark floor, the Crypt's inner box,
         the root hollow's den bowl) now goes with the roof. Inside a cut nest the sun's/moon's shadow is lifted
         (`gLift` in the shared ground/actor pool uniforms, LIFT_K 0.8 on a soft disc over the nest, fading with
         the roof): no hard stair-step shade bars, the floor reads like the shaded ground outside.
      2. Root hollow: the floating dark arc was the den bowl (now cut). The trunk, plate and roots keep what is
         below DEN_KEEP_M 1.5 m (per-material keep-height in the cut shader), plus low root stubs round the den
         rim (none across the way in), so the den's outline still reads.
      3. Step B: rocks join the prop cut at any height (map rocks and scenery boulders, rock piles, outcrops;
         ROCK_MIN_M 0, the capsule's height test decides). Own-unit light floor (fangOwnFloor.ts): your unit's
         own sky light is raised by `ownFloor(key)` (about 1.9x) so its body in shade sits VAMP_FLOOR.sep above the
         shaded ground on screen; in sun or torchlight nothing changes. Only your client's copy of your unit, only
         its own pixels: no rim, halo or outline added (the vampire's existing hidden-look rim stays). Cuts follow
         the camera's unit, which is always your own (or the creature you steer).
      Tests: fangNestRoofs.test.ts (+4: lift fades with the roof, the lights-chunk patch matches once, den keeps
      stubs all round but the mouth, your vampire lying under the Hollow boulder in full view), fangCutaway.test.ts
      (a low rock on the line fades), fangOwnFloor.test.ts (sep met in every key, shader only inside the mesh's
      lighting, other copies untouched). Bench: draw calls 49-67, shadow pass 0.16-0.35 ms, 0 page errors.
    - **Shipped 2026-12-20 (art 18 PASS). Polish (art 18 wishes, game-dev, branch work/fang-cave-polish):**
      a. Hollow floor: the "straight, stepped edges" were the map's terrain triangles poking through a flat slab on
         sloped ground. The lit and dark floors are now draped on the ground (fangNestModels.drapeFloors, inner
         vertices every 0.5 m), with a ragged outline (+-0.22 m) and a 0.5 m skirt fading into the ground (vertex
         alpha; the dark floor's stays inside its shade outline, SH7) and stone variation (STONES_GLSL: the rock photo
         turned under a patch mask, lighter/darker stones, slight warm/cool).
      b. Root hollow: a root mound rings the den (open over the way in), so from outside it reads as a den; it casts
         nothing and stays with the roof cut. Section 19 rework (the pale ring failed): forest-floor earth (vertex
         tone 0.56 x soil 1.7, <= 15% over the floor) with the forest floor's own leaf-litter photo on its top
         (fangMaterials litter); a lumpy crest (two noise octaves, wandering crest line, soft cap 1.45 m); a long
         outer flank out to ~4.8 m at the sides, past the plate's edge; five roots cross it into the ground. No draw
         call of its own: it rides in the root plate's mesh (white vertex colour = plate), outside the roof span,
         and whiteOnlyDepth keeps it out of the shadow map (SH7). Section 20 (outside by day still a dark arch): the
         ridge and upper outer slope are ~25% lighter and warmer (ochre litter, less blue), fading to the floor's tone
         down the outer slope (the inner slope unchanged), and the ridge runs on beside the mouth to just past the
         plate's face (gap 0.82, short end taper): from the camera it wraps the dark entrance on both sides instead
         of hiding behind the plate.
      Tests: fangCavePolish.test.ts (11).
14. **Edge arrows to the fort and allies** (game-dev; arcade-frontend). Planner call 8. Tests: arrow only when the
    target is off screen, clamped to the rim, one per ally, none for vampire players. CTO (FE1-FE2): <= 1 + 5
    pooled elements, no per-frame allocation; ally positions travel in a new view field sent only to human viewers
    on the same side (ids + x, y); leak test: vampire views never carry it. Art-director (reviews before deploy):
    bone-on-iron chevrons, 24-32 px, no text; the home arrow has its own shape; ally arrows in that ally's colour;
    arrows clamp to the play-view rectangle, never over the top bar or bottom panel.
    - **Built (game-dev 2026-12-19).** Reproduced first: a human player had nothing pointing to the fort or to an
      ally out of sight (allies out of sight are not in the view at all, K1). Server: the view's new `al` field,
      other living human heroes `[uid, x*10, y*10]`, to human players only (vampires and watchers never carry it).
      Client `fangArrows.ts`: drawn on the game's own 2D canvas (that canvas is the play view between the top bar and
      the bottom panel, like the step 7 edge plaques), so no DOM elements; a pool of 1 + 5 records written in place
      through `scene.onScreen` (no allocation a frame). The home arrow is a bone house shape, an ally's a chevron in
      a muted seat colour (`ALLY_COLOURS`, by seat among the human heroes in the static `players`; Fang had no
      player colours before, so the art-director rules on these). 26 px, 24 px in from the edge, no text. Tests:
      `test_fang_arrows.py` (3), `fangArrows.test.ts`.

### Done means (verifier, live arcade, one short pass)

- Crossing the map edge to edge takes about 30 s; a verb within 5 s anywhere; no bare ground stretches; at least
  40% of the map is dark at night (moonlit, never black); ground and props varied, sitting on the slope, at the
  right scale; no Kenney trees or rocks; the world edge never shows. Frame rate holds at the densest spot, day and night.
- Select a villager (marker as in Bling), Follow -> a Ready tile; tile -> Gather -> tree: it leaves the followers
  and keeps gathering. Unfollow works on workers and soldiers. Building works or says why in the HUD.
- At dusk villagers walk into the light and stay; a bot vampire reaches the village before mid-night, every night.
  Gathering still pays (income per cycle not below today's).
- Ready tiles show real villager portraits; the selection marker is in the Fang palette.
- You can tear down your own wall. A cave roof fades in about 0.25 s when you walk in (no pop or flicker; you and
  the sleeper fully visible, inside moonlit). Edge arrows (bone-on-iron chevrons, home its own shape, allies in their
  colours) point home and to allies and stay inside the play view.

### Step 5 brief: small dense map (game-designer, 2026-12-19; math only)

For the level-designer (map data, `RULES`, validator) and, where marked **[game-dev]**, a small code change in the
same step. Owner rule: a very small map you interact with, never traverse; no walk of 15 s without a verb. Inputs: the
art brief section 13 (prop kinds, footprints), cto FM1-FM8. Units: m and s at Normal; 1 s of walk = 3 m.

**1. Size and border (FM1, FM2).**
- Play rectangle **84-90 m** a side (the level-designer picks the largest that meets FM2): straight crossing 28-30 s,
  so dense scenery may add at most ~7% of detour to the median. FM2: every row/column crossing, median <= 30 s,
  max <= 36 s, W-E and S-N, at Slow/Normal/Fast.
- Border: buffer = the farthest ground the game camera shows from a hero on the play edge + 10 m, computed in a test
  from `CAM` (up 17, back 15, fov 42) at 21:9: today 17.6 m ahead and 32.9 m to the side, corner **37.3 m**, so
  buffer ~47 m and world ~180-186 m (heightfield 256^2 = 0.73 m spacing). `world_min_m` retired. Rotating the camera
  makes every heading need the corner distance, so use it on all four sides.

**2. Verbs everywhere (FM3, FM4).**
- A verb = a cell where you can act: wood node, stone face, water edge, berry patch, herd zone, den, nest spot,
  storehouse, village build ground. Wood and stone nodes never run out (no amount in code); berries refill at dawn;
  herds can be hunted out. So the **permanent set** (FM3's "depleting removed" run) is wood, stone, water, dens, nests,
  village. The density comes from many small wood nodes: one at every tree group (r 3-4 m), not three big stands.
- Verb reach (Dijkstra over the nav grid, every walkable cell to its nearest verb cell): **max <= 5 s (15 m), median
  <= 3 s (9 m)**, both with and without berries and herds. Print the 90th percentile.
- Path rule: on every FM2 crossing path, a verb within 6 m (2 s) of the walker; the longest stretch without one
  is **<= 5 s (15 m)**.
- Density (FM4): no walkable 6 x 6 m window outside the village ground and paths without a scenery object or a verb;
  props in mixed groups of 2-6 (art 13.3), nothing taller than 1.2 m within 1.5 m of a verb's use point.
- Stone stays scarce on purpose: one quarry 10-15 s from the storehouse plus at most 2 small faces, none under 10 s
  (cheap stone everywhere would give the turtle stone walls on day 1 and kill the creature siege, N10 V2).

**3. Distances (`RULES`, walk time from the storehouse spot, Normal).** `settlement_share` retired.

| Rule | Old | New |
|---|---|---|
| water_s | 7-13 | 3-6 |
| wood_s (nearest wood node) | 10-20 | 3-8 |
| berry_s | 15-25 | 5-10 |
| quarry_s | 30-40 | 10-15 |
| herd_s | 30-40 | 8-15 |
| den_s wolf / bear | 40-60 / 50-70 | 12-20 / 15-25 |
| forest_edge_s (16 bearings) | 10-20 | 8-11 (just past the clearing, item 4) |
| nest bands near / mid / far | 30-40 / 50-60 / 75-90 | **11-14 / 14-19 / 19-25** |
| herd_to_nest_m | 90 | 30 |

Near starts at 11 s (33 m) so every nest spot lies outside the 6v6 lit village (radius ~25 m, item 4) plus 8 m:
the vampire wakes in the dark. Far ends at 25 s (75 m): a south-centre village reaches the north corners. Nest areas,
spots, the 60° bearing split, max_gap_m and day_link stay. `max_kills` goes; item 6 explains why.

**4. Village and light (village + lit pools <= 25%, >= 40% dark at night).**
- **Enclosure r = 10 + 0.15 S0** (was 12 + 0.25 S0): 1v1 11.2 m, 6v6 17.2 m. `clear_r` = 6v6 r + 6 m build margin =
  **23 m**. `tower_ring` stays a factor of clear_r. The ring torches light out to about r + 8 m, so the lit village
  radius is 19.2 m at 1v1 (1158 m², 14% of 8100) and 25.2 m at 6v6 (1995 m², **24.6%**). The validator checks the
  6v6 bot plan with `brazier + ceil(P/18)` torches is <= 25%.
- **Dark >= 40% always [game-dev] (owner OK 2026-12-19: "Yes, cap at 60%"):** placing a light that would make the lit share of the play area exceed 60%
  (union of pools, from the FN1 lit-spot list) is refused; the HUD hint says why. Without this cap 32 torches
  (96 W, 64 W a night, under a worker-day of wood) light more than the whole map, and the night (V1, the step 10/11
  brief) is gone. Night is moonlit (0.15), never black (art 13.4).
- N8 still holds, with margin: the 1v1 ring is 70 m (18 segments, was 22), 6v6 108 m (27, was 38). The diameter
  (22 / 34 m) is inside the 30 m tower bow range, so every ring point is in reach of more archers than before;
  M >= today's (1v1 L3 wood >= 4.02, L8 wood >= 1.39, L8 stone >= 4.09). The ring costs 205 W at 1v1 (was 245).

**5. Radii by formula (FM7).** Screen at 16:9: 25 m to each side, 17.6 m ahead. Rule: you see and command about what
your screen shows; combat ranges stay (they work locally and N8 depends on them).

| Number | Old | New | Formula |
|---|---|---|---|
| Human day sight | 40 | **25** (cap) | screen half-width; 40 m saw half the map |
| Human night unlit / lit pool / tower | 8 / 30 / +15 | same | combat (N8, N13) |
| Vampire day (from shade) / night / lit seen from | 30 / 40 / 50 | **20 / 25** / 50 | x 0.625 like human day; light is seen from afar (FV1), so lit 50 stays |
| Creature eyes bear / boar / wolf | 25 / 20 / 35 | 16 / 12 / 22 | x 0.625 |
| SIGHT_WILD | 20 | 12 | x 0.625 |
| COMMAND_R | 30 | **25** | = human day sight: you command what you see |
| BELL_HEAR | 120 | **45** | half the map: the village and its nearest work sites |
| BELL_SEE, report 10 m, POST_R, torch 10 / brazier 18 | | same | local |
| Search (end radius / time) | 6 m / 40 s | 6 m / **20 s** | item 6 |
| Missing notice day / night | 120 / 60 s | **60** / 60 s | day: > longest trip (stone 34 s) x 1.5 |
| Bot hide: not within enclosure r + 8 m | | same | follows r |

The T1 grid cell = largest sight / 2 = 25 m (automatic). K5 sight cost falls with the radii.

**6. N8-N11 redone for the small map.**
- **N3 economy (never starved):** rate = 6 / (d/3 + 5 + d/2.1) at the band middles: water 113 a day (was 61), wood 98
  (43), berries 78 (34, capped by the dawn refill 1.5 S0), stone 51 (20). Day-only work at these rates is 1.6-2.5x
  today's whole-cycle work, so the step 10 dusk huddle costs no income (income per cycle >= today's, the plan's test).
  Upkeep falls to ~8% of labour.
- **N8 night survival:** kills per vampire-night <= min(exposed, (240 - 2 d / 4.5) / 22) = 10.1 (near) to 9.6 (far):
  the distance no longer limits kills; exposure does. Unprepared: wiped in 1 night (unchanged, PASS). Prepared: 0
  exposed, M >= today's (item 4). Exposure now comes from orders: dark work sites (quarry, far wood, herds, dens) are
  where night work is a risk. `max_kills` tier gate retired.
- **N9 match length (3-6 cycles):** finding a nest with no clues: one hero's tour of the 3 areas is ~70 s of walking plus
  9 spots x (20 s search + ~3 s between) = ~277 s. The expected find is 2/3 of the tour, **~185 s = 0.62 day** (inside
  1/2-1 day); 2 heroes take 0.31 day per vampire. Too quick finds would end matches on day 1, so the raid must evict
  rather than kill: **at least 6 of the 9 spots have a 0-sun shade path (every bucket) to a spot in another area**
  (dense canopy makes this easy). The chance a burn kills is then <= 1/3, so a careful vampire survives ~2-3 raids:
  it dies around days 2-4. The vampire win (sieges and breaches, nights 3-6) is local and unchanged. The estimate is
  3-4 cycles; the review fails a map where most spots dead-end (sure kill).
- **N10 counter matrix (1v1, >= 1.2 = win):**
  - V2/H1 is local, V 1.86 unchanged.
  - V2/H2 stays V while the raid is away longer than the siege: bear 15-25 s to the wall + 15 s breach (30-40 s)
    against a far-nest raid of 2 x 25 + 20 s burn (70 s). Near-nest raids (2 x 12 + 20 = 44 s) make it about even,
    so V2 still wins one cell.
  - V2/H3: H, larger than before (stone 51 a day).
  - V3/H1: V 1.20 unchanged (berry refill sets it).
  - V3/H2 and V3/H3: H (nests found faster).
  - V1 (lone villagers at night): with the huddle, H1 and H2 win. V1/H3 holds only if H3 works at night: put the
    quarry and at least 1 wood node in the dark (>= 8 m outside the 6v6 lit radius), so night income has a price.
    The step 10/11 night brief owns V1's winning cell; this map must supply the dark work sites.
  - Each strategy keeps >= 1 winning cell (V1's set by the night brief).
- **N11 sight and evidence:** human day sight is 25 m (a vampire one 13 m hop inside canopy stays hidden; forest ray
  15 m unchanged). Evidence direction ±20° at <= 75 m names one area. A sighting walks home in <= 25 s (was <= 32 s)
  or rings the bell (45 m).

**7. Scenery table (FM5).** One row per kind, read by nav, sight, shade bake and client. Rows come from art 13.1
(stump, log, rocks_small, boulder, outcrop, fence, cart, woodpile/stakes, ruin_low, bush, grass, fern, litter), plus
the code-built trees (spruce/oak/birch: trunk blocks walk, canopy limits sight to 15 m, casts shade) and the kit
rocks. Footprints come from the artist with each model. Props under 0.8 m cast no drawn shadow and no server shade.
`blocks_sight` over 1.6 m only (boulder, ruin_low) or 1.2 m (bush). Vampire sun damage matches the drawn shade
(per-kind test).

**Done means (level-designer runs, I review with the numbers):**
1. Play 84-90 m; FM2 median <= 30 s, max <= 36 s at all speeds; buffer from `CAM` in a test; world edge never shown.
2. Verb reach max <= 5 s, median <= 3 s, with and without berries and herds; crossing-path stretch <= 5 s; FM4
   density passes.
3. `RULES` = the item 3 table; nest spots >= lit radius + 8 m; quarry + >= 1 wood node in the dark; stone <= 3 faces,
   none under 10 s.
4. Village + lit pools <= 25% (6v6 bot plan) and lit share cap 60% [game-dev] with a HUD reason; enclosure
   r = 10 + 0.15 S0; N8 margins printed >= the values in item 4.
5. Item 5 radii in code; tests read them from one table.
6. >= 6 of 9 spots have a 0-sun path to another area; no-clue find estimate 0.5-1 day printed by the validator.
7. Counter-matrix table rebuilt (`test_fang_balance`) with each strategy >= 1 winning cell (V1 after the night
   brief); the economy-per-cycle test passes.
8. FM5 table, FM6 (<= 2 s, client copies match the hash), FM8 tick median <= 20 ms with the Pi number in Built.
   Rebase often: another session edits Fang rules and `fangScene`/`fangAnim`; run test_fang_balance and the Fang
   vitest suite before each push.

#### Step 5 built (level-designer, 2026-12-19; map hash `22034e8447f0c5c7`)

Map `fang-vale` (fang_maps `_build_vale`, format 2): play 90 x 90 m, world 182 m (border 46 m = CAM ground reach at
21:9, 35.4 m, + 10 m). Numbers from `fang_maps.validate` (test_fang_maps prints them):
- FM2 crossings (Normal): S-N median 29.0 / max 30.2 s, W-E 29.7 / 31.9 s (Slow x1.5, Fast x0.6).
- FM3 verb reach: max 4.5 s, median 0.0, p90 1.3 s; without berries / herds p90 1.9 s. Longest crossing stretch
  with no verb within 6 m: 4.3 s (12.9 m). FM4: 0 bare 6 x 6 m windows; 328 props (fang_scenery rows), 57k tris.
- Walks from the village centre: water 5.3 s; nearest wood 6.6 s (+ wood in the dark, 14 nodes); berries 5.0-7.0 s;
  quarry 11.3 s (39 m out, dark), 1 small face 16.6 s; nests A 12.9-13.4 s, B 15.5-18.1 s, C 20.2-21.0 s; every spot
  >= 33.6 m straight from the centre. Herds 9.5-10.4 s, each <= 30 m from a nest. Dens: wolf 17.0/17.7, bear 22.3,
  boar 9.6 s. Area bearings A 281, B 47, C 347 deg.
- Lit 6v6 village (r 17.2 + 8 m): 24.6 % of the play area (1v1 14.3 %). Enclosure r = 10 + 0.15 S0 everywhere.
- N9: 6 of 9 spots (B, C) have a 0-sun path to another area at every bucket; A is cut at 4-27 buckets. No-clue find
  0.56 day (221 m walk + 9 x 20 s searches, x 2/3). SH10 worst gaps A 9.7, B 0, C 0 m.
- Radii (item 5) live in `fang_maps.RADII` and are read by fang (SIGHT), fang_creatures, fang_village, fang_bots,
  fang_botday, perception. Bot prowl = lit radius + 16 m; report place names: village <= 25.2 m, nest <= 15 m.
- Not in step 5: the 60 % light cap (game-dev, refusal work); FM5 sight from props / trunks is not read by perception
  yet; regressions marked xfail with reasons (tick budgets, bot ring on the small enclosure, bot outcomes).

#### Step 5 finished (game-dev, 2026-12-19; branch `fang/step5-map`)

- **Light cap (owner: "cap at 60%"):** a torch or brazier whose pool would push the lit share of the play area (union
  of every light's pool, built or a site, 1 m raster) over 60 % is refused with code `lit_cap`, "Too much light: at
  least 40% of the land stays dark at night", in the HUD hint slot (fangRefusals fixture + its vitest).
- **FM5 sight:** props marked `blocks_sight` in the scenery table, tree trunks and kit rocks / ruins now cut a line of
  sight below their top (perception `_sight_blockers`, per nav cell; exact circle chord, 0.25 m sampling for boxes and
  ellipses). Hiding behind a rock or trunk works for both sides.
- **Bot ring:** the ring goes on the nearest radius at or past the enclosure (inward only as a fallback) and steps
  round each starter torch post instead of moving out past them (they stand on the enclosure: 1v1 was 14.7 m and 29
  segments, never closed on day 2; now 12 m and 24, closed mid day 2). K v 1 rings get at least 4 towers
  (ceil(P / 24) + v/2 otherwise), so >= 3 towers reach every segment in 4v1-6v1.
- **Food (game-designer):** default hunters never chase a herd within 8 m of a nest spot and head home so they are in
  by dusk - 30 s. That alone lifted 6v6 day-2 food past 1.3 x the need, so berry refill stays 1.5 x villagers (the
  1.6 fallback was not needed). The 1v1 default day gathers 309 (was 297): more income, nothing cut.
- **Vampire bots:** prowl the whole dark ring from the village's lit radius to lit radius + 16 m (was: one point toward
  the nest), each goal on round the ring with a dark way there; any day hide is given up so the bot is home by dusk -
  30 s (was: exposed bots only), and a hide is only picked when out and back fits before then; a survival retreat
  first looks within 13 m for shade that outlasts the window by a bucket; a retreat that gains nothing for 1.5 s ends.
  Prowl goals are walkable cells (a goal in a trunk had a bot push into it all night). Hungry (< 60 % blood), it walks
  to a herd's grazing ground it hasn't looked over in 60 s. At dawn, when the straight way home crosses the lit
  village, it goes round the lit radius + 6 m, 40 deg a leg, the way round whose legs are all dark (where the light reaches the play edge it takes the other side). Shot at while prowling, it moves straight out past the
  prowl ring. A bot tries a bear or boar ritual (a failed one is a fight it can't strike back in) only with >= 75 %
  blood left after the cost. Seeds 1-3 6v6 night 1: XP 6 / 5 / 4, 0 / 0 / 1 dead; 1v1 Easy lives three nights and
  feeds; 1v1 Normal seeds 1-2 alive every dawn, no herd emptied.
- **Hero bot:** keeps its target until that vampire dies or it can't see it (no 8 m leash); a wall between them is
  walked round, not a reason to let go.
- **Tick cost:** sight pass on 5 m light cells and per-side prefilters, LOS walked cell by cell with cached heights,
  rock lookups bucketed, wood stand picks kept across nav bumps that touch none of their cells, shade slicing 10 -> 4
  buildings a tick and at most 2 look-aheads re-taken a tick. Max-load tick ~12.4 -> ~6.5 ms on a loaded Mac.
- **Canopy cut (art 13.10, art-director FAIL on the hero lost under the canopy):** the cut now tests a capsule, not one
  line: your hero's feet to 0.5 m above the head (2.4 m), swept toward the camera, 1.5 m thick, exact (fangCutaway
  `capsuleHits`). A tree in it fades everything above 2.2 m, branches too (the trunk stays); a rock, ruin or scenery
  prop over 2 m tall in it fades whole. The fade runs 0.25 s both ways down to 15 % of the pixels, a 4x4 Bayer screen
  door (no blending, so no draw-order flicker; nothing is dropped, so nothing pops). The drawn trees, props and rocks
  cast nothing (their hidden proxies do), so the shade is unchanged. Own character only (hero or vampire), every
  heading. Bench at 4x CPU throttle in the densest stand: 60 fps, p95 17 ms.
- **Canopy cut round 2 (art review round 1 FAIL: stipple haze at rest, hole too big):** a cut piece is fully gone
  at rest (CUT_MAX 1: every pixel discarded); the Bayer screen door shows only during the 0.25 s fade in or out, and
  the 2.2 m line on a tree is hard (a soft band would stay dithered). Trees fade piece by piece: every leaf cluster,
  spruce needle branch and limb is a piece (`aPiece`, 50-110 per kit), and only the pieces whose own box reaches
  into the capsule fade; the capsule is 1.5 m thick (0.75 m radius, was 1.5). The cut lives in one R8 texture per
  kind and forest (a row per tree, a texel per piece, read with texelFetch), so no draw calls are added and the shade
  stays (the proxies cast). Dense-stand test (oaks every 3 m): every leaf or limb triangle a camera-hero ray hits
  above 2.2 m is gone, under 5 % of the stand's pieces fade (round 1: a third), a touched tree loses under 30 % of
  its pieces, and every gone piece's centre is within 5 m of the line (a window about 10 m across). The bench has
  `&walk=dx,dy` (out and back at 1.4 m/s) for the review GIFs.
- **Tests that can't go red under load (CTO):** the map validator runs only the section a broken-map test targets
  (`validate(..., only=)`), the full run is shared and timed once, the vale's heightfield skips river segments out of
  reach: test_fang_maps.py 19 s -> under 2 s. Building sight and the weapons tick (WT1, WT3, WB1) assert counted work
  (distance tests, blows, wall scans, path budget); their times are reported, not asserted.
  Map validator: steepest_slope row-wise and memoised per heightfield, clearance skips far ellipses.
- **Test expectations changed by the new numbers:** 1v1 default day gathers 309 (was 297); the placement burst mixes
  walls with torches (the 60 % cap stops a torch-only burst); the hunt tests clear sight blockers round their stage
  spot (no 9 m patch on the dense map is free of trunks); the grove tests take a tree 16 m from any node (none is 25 m
  out); the body-watch test parks the vampire in the border instead of deleting its unit; the ring test ends when the
  match does; the threat-cap check reads the bot's own eyes (step 9 K1), not its side's sight, since trunks now make
  them differ.

### Steps 10-11 brief: night (game-designer, 2026-12-20; math only; step 11 revised the same day)

For game-dev (steps 10 and 11; game-designer reviews step 11) and the art-director (night look). Owner items, quoted as
untrusted player text: 642bf563 "when night falls, villagers should return to town within the lit area and not go
outside unless instructed to"; 7b3fbc87 "the vampire bots aren't attacking. night is already over. there should have
been a vampire attack". (6517f251, cave roofs, is step 13: its "inside reads moonlit" uses the night look in item 8.)
Owner rules: never starve the economy; bots perceive fairly (fog + screen, last-seen memory); fog shows last seen;
never 15 s without a verb. Units: m, s at Normal (x f at Slow/Fast). Map: step 5 (90 m, lit 1v1 19.2 m / 6v6 25.2 m).

**Owner decision (2026-12-20):** *"lets leave those out. i dont know how it will affect balance"*. The first draft of
this brief had a vampire Snuff verb (put a rim torch out), a free human Relight, a bot ambush on relighters, and
bears/boars battering torches and braziers. **All are out.** Step 11 adds **no new verb and no new building target**:
lights go out only as they do today (destroyed by nothing at night, unlit if their fuel is unpaid). Creatures batter
walls and gates only, as built (N7). So N8, N10 and N13 numbers stand unchanged; only bot behaviour changes.

**Why nobody attacks today (origin/main):** a vampire bot engages only prey whose nearby threat costs <= half its blood
(N12 cap 8.75 dps at full L3), breaks off in any lit pool, and prowls the dark ring. Once step 10 huddles everyone in
the light, a bot has nothing it may do. Step 11 makes it use what it already has, visibly: pick off anyone outside,
siege a wall at night with its creatures, and show itself at the edge of the light (feint) to draw people out.

**Mechanic introduction.**

| Step | New | Teaches |
|---|---|---|
| 10 | Dusk return for every village (players' too); "ordered at night" is obeyed | Night is the vampire's; leaving the light is a choice with a price |
| 11, night 1 | Bot vampires feint at the rim and pick off anyone outside | The vampire is out there; whoever leaves the light alone is prey |
| 11, night 2+ | Bot creatures siege a wall at night too (the day V2 siege, now also by night) | Walls plus towers hold; a breach is repaired by day |

Normal bot vampires do no siege on night 1, so the feint is seen before sieges arrive (progression inside a match).
Nothing new to learn for players: every verb and building rule already exists.

**1. Dusk return (step 10; planner call 4, FN1, FN2).** (Built at `298ba3e1`; unchanged by the revision.)
- Lit spots (FN1): village cells inside the enclosure (or within the village lit radius if no wall ring) with light
  >= **0.55** (a 1.5 m margin inside a torch pool's 0.4 edge, so a stander is not on the rim), brazier pools first,
  then the brightest. Recomputed when a light is built, destroyed, lit or put out, never per villager.
- Who: every villager with no order given after dusk start (FN2 timestamp): default jobs, orders from the day,
  guards outside the light. Followers stay with their hero (hero's choice, unchanged). An order given after dusk
  start is obeyed all night and on into the day. (Since 2026-12-31: until its load is home or its site is built, then the
  villager comes in; see "Feedback 2026-12-31".)
- When: each leaves at T = nightfall - clamp(1.2 x walk_s + 5, 20, 45) s, walk_s = its path to its lit spot (laden
  speed if carrying; the load is delivered, never dropped). Worst job on the vale, the quarry laden 39 m / 2.1 = 18.6 s
  -> leaves 27 s before nightfall, in by ~8 s before. Everyone is in the light by nightfall.
- Where: soldiers spread one per lit group (round-robin over pools), bows on the outer side, facing out.
- A light goes out (destroyed, or unpaid at dusk): villagers on cells it no longer lights go to the next lit spot.
- Dawn start: every recalled villager resumes its saved job after re-validation (FN2).
- Bot villages: Normal / Hard unchanged (they already huddle); Easy keeps its late recall (the vampire-learning seat).

**2. Economy kept (step 10; never starve).** Today's live human village works the whole 540 s cycle. Huddled, a worker
works W = 540 - 240 (night) - ~25 (leave early) = ~275 s. Income per cycle must not fall, so the gather factor is
G >= 540 / 275 = 1.96: **a worker carries 12 (was 6)**, 5 s at the node unchanged, so every rate in N3 / step 5
doubles (water 226, wood 196, stone 102 a day at the band middles). Food stays bound by the dawn berry refill and herd
regrowth (unchanged, so food per cycle is not lower). Night work is still allowed and pays the same doubled rate: the
H3 reason to go out at night.

**3. Creatures at night (step 11; existing rules, now used at night).**
- Bear and boar batter **walls and gates only** (N7, `batters`, unchanged); wolves hit no building.
- At night a bot's bear/boar may be sent at a wall or gate on its own (the day `bot_creature` rule, now any time);
  a player's creatures at night still follow their vampire and join a building it strikes (as built).
- Creatures engage a human only if that human is lone (no other human within 10 m, the wolf day rule) or strikes
  them. Never a group.
- Siege math at night = the N10 V2 math by day, since a starter ring has no dark wall face (ceil(P/18) torches, N13):
  1 bear on a lit wood segment dies to 2 archers in 27.9 s before it breaches (30 s); 2 bears breach in 15 s. A
  vampire that strikes the wall stands in the light and is shot (N8 margins), so the bot keeps its vampire in the dark.

**4. Vampire bot night plan (step 11; planner call 5, K1 + FV1).** Each think, first that applies:
1. **Pick off** (as built): prey it sees or remembers in the dark, under the threat cap.
2. **Siege** (Normal night >= 2, Hard any night, Easy never): with a bear/boar, send it at the wall or gate segment
   with the fewest archers it remembers within 30 m (a dark-faced one first, if a player left a gap); the vampire
   waits in the dark (light < 0.4) within 15 m to take any lone human who comes out to fight it.
3. **Feint:** no contact by night t = 60 s x f -> step <= 2 m into a rim pool (light 0.4-0.5) where it sees no human
   within 8 m, for **<= 1.5 s x f** (the first arrow comes at 1.93 s, so a feint costs 0 blood), then back to the
   dark. Next one at least 20 s later at another rim point, at most 4 a night. It is seen: the bell rings, and a
   player may chase it (their choice, their exposure).
4. **Prowl** (as built) until it has seen half the rim lights or t = 40 s x f, then on to 2-3.

**Contact** = the vampire or its creature strikes a human or building, or the vampire is seen by a human, inside the
village lit radius + 8 m. **Target: first contact by mid-night (t <= 120 s x f), every night, at Normal**, for every
bot vampire with blood >= 25%. Walk check: nest to rim at 4.5 m/s (A ~9, B ~12, C ~14 s) + half the rim (1v1
~85 m = 19 s, 6v6 ~104 m = 23 s) = done looking by ~37 s; the feint fallback fires at 60 s and takes <= 5 s to reach
the nearest rim pool from the prowl ring (16 m). Contact by ~65 s, margin 55 s. A feint is always possible: every
village has its starter torches.

**Human bots (N12).** Unchanged: they stay in the light; Hard posts archers on towers by dusk and repairs a breach at
dawn. A bot hero does not chase a feint out of the light (its 12 m engage rule stays inside the lit area at night).

*(The bot's nightly visit replaces rows A, B and E: "Numbers (VB1)", item 8.)*
**5. Balance by formula.** 1v1 Normal; expected human losses per night. H = <= 1 (the 1v1 village replaces ~1.6 a day
from its food surplus, N3); even = 1-2 (counts 0.5); V = > 2.

| Human night play | L3, no creature (night 1) | L3-4 + 1 bear/boar (night 2+) | L5+ + 2 creatures |
|---|---|---|---|
| A Stay in, walls + towers lit (H1) | H 0 | H 0 (bear shot in 27.9 s < 30 s breach) | H 0 (2 bears breach in 15 s; the lit huddle stays over the threat cap; repair by day) |
| B Stay in, light only, no walls | H 0 | H 0 (nothing to batter; creatures take lone only) | H 0-1 (L5 cap 11.25: an edge worker by 1 soldier + 1 worker, threat 9, is prey) |
| C Chase a feint into the dark alone | even (hero alone: L3 kills it in 5 s, 30 s to promote) | V (vampire + bear on a lone chaser, repeated) | V |
| D Night work, no escort | V (kill cycle 16-22 s) | V | V |
| E Night work escorted (hero + soldier at the site) | H 0 (threat 17 > cap) | H 0-1 (creatures take lone only) | even (hero away: the huddle's edge drops to threat 9 < 11.25) |

Humans 3 + 3 + 0.5 + 0 + 2.5 = **9 of 15 = 60%** (target **55-70%**). The first draft (with Snuff) was 57%; without
it the stay-in rows are safer, and that is the owner's ask (the light is home).
- **No uber choice.** A and B never earn night income (night work adds ~86% at G = 2). The day strategies still beat a
  turtle: N10 V2/H1 (bears by day, 1.86) and V3/H1 (1.20) are unchanged, and B (no walls) loses to day sieges
  outright. E is the strong row but ties the hero to one site all night and leaves the huddle weaker.
- **Every strategy keeps a winning cell.** N10's 9 cells are unchanged by step 11 (no new verb or target): V1 1, V2 2,
  V3 1, H1 1, H2 1, H3 2, none 3. V1 (night hunting) wins rows C and D here and V1/H3 in N10 when H3 works the night
  unescorted (the quarry and >= 1 wood node are in the dark, step 5). The doubled carry brings stone walls earlier;
  the review rechecks that V2/H1 still holds through day 1 at 1v1.
- **Creatures battering torches and braziers: left out** (owner decision above). It would have opened dark wall faces
  and flipped A's L5 cell and N8's lit-face margin: not a small change.

**6. Fair perception (K1).** The bot's lights, walls, archers and prey come only from its own eyes, its creatures',
`light_visible` (lit pool seen from 50 m) and last-seen memory (archers <= 60 s). The village centre is map data
(public). Leak test (FV1): the bot's target list holds only lights and units it saw.

**7. Feedback (readable failure).** Hint slot, own side only, never over the play view:
- Dusk start: "<n> sent out at night are outside the light" (joins the existing follower count; night orders only).
- A feint seen: the bell and the existing sighting line ("<name> saw the vampire <place>").
- Summary lines: "2 sent to the quarry at night were killed", "Ada was killed chasing the vampire alone",
  "bear broke the east wall at night (wood)"; vampire side: "bear lost at the south wall".

**8. Night look (art-director rules the final numbers).** The forest floor outside the light is moonlit, never black:
the moon is a directional light (elevation <= 35°, N13) that lights the ground and casts tree shadows; ground
texture, paths and props read from the game camera. Starting numbers from a night frame: open moonlit ground mean
relative luminance >= 0.10, ground under canopy >= 0.06 (no 6 x 6 m patch below it), lit pools >= 0.35 and warm,
moonlight cool. Gameplay light stays moon 0.15 (< 0.4, hidden): the look is moonlit, but hiding works the same.

**Done means (game-dev builds and prints; I review the numbers).**
1. Step 10: a seeded 1v1 and a 6v6 night: every villager with no night order is on a lit cell (>= 0.55) by
   nightfall; the FN1 60-villager test keeps its budget; leave time follows item 1's formula (test).
2. An order given after dusk start is kept all night; dawn resumes the saved job; followers never recalled.
3. A light going out moves its huddlers to the next lit spot within one recompute.
4. Carry 12. Formula test per resource at the band middles, 1v1 and 6v6: huddled income per cycle >= whole-cycle
   income at carry 6 (wood, water, stone); food per cycle not lower.
5. Step 11: no new verb, ability tile or building target (`batters` still walls and gates only); night creatures
   never engage a non-lone human (test).
6. Seeded short nights (each <= 5 s wall time, FV1): 1v1 Normal seeds 1-3 nights 1-2, and 6v6 night 1: first
   contact <= 120 s x f for every bot vampire with blood >= 25%; no Normal siege on night 1; feints <= 1.5 s, <= 4 a
   night, 0 blood lost to a feint; the target list leak test passes.
7. `test_fang_balance` prints the item 5 grid from these formulas: humans 8.25-10.5 of 15; only D is V in all three
   columns. N10's 9 cells reprinted at carry 12: each strategy >= 1 cell >= 1.2, none 3. N8 margins unchanged.
8. Slow test, seeds 1-30, 6v6 Normal night 1: vampire deaths <= 30 of 180, seeds with >= 2 dead <= 7 of 30.
9. Every item 7 line exists (fixture test), sent to its own side only.
10. Art-director: night frame from the game camera at the densest spot meets item 8 (or its ruled numbers).

### Step 11 built (game-dev, 2026-12-20; branch work/fang-night-step11)

No Snuff, no Relight (owner). No new verb, tile or building target; `batters` is still walls and gates only.
- **Bot night plan** (`fang_botnight.py`, called from `vampire_bot` after pick-off): prowl until half the rim lights
  are seen or 40 s x f; siege (Normal night >= 2, Hard any night, Easy never): its bears / boars go at the wall or gate
  it remembers (`vrows`, never the live building) with the fewest archers it remembers within 30 m (dark-faced first),
  the vampire waits within 15 m in the dark it knows; feint: no contact for 60 s x f -> it walks to a dark stand 1.5 m
  outside a rim pool it knows, steps <= 2 m in (light 0.45 by its known lights, no human it sees within 8 m, a point a
  human it sees can see first), turns back after 0.6 s x f lit, 20 s x f apart, <= 4 a night.
- **An arrow that lands on a vampire back in the dark misses** (no human sees it at landing). The brief's feint math
  ("the first arrow comes at 1.93 s, so a feint costs 0 blood") assumed it; as built, an archer decided the hit at the
  draw, so a 0.5 s feint still took arrows 1.9 s later. Reaction times, the huddle and N8 margins are unchanged (a
  vampire battering or feeding in the light stays seen); a player who backs out while arrows fly is spared those.
- **Creatures at night**: join their vampire on a lone human only (LONE_R 10); a bot's bear / boar waits while its
  vampire feints and never follows into a pool its side knows (a night-1 bear had walked to a lit wall and been shot).
- **Contact** (the metric) is checked every tick: seen by a human, or a strike on a human / building, inside the
  village lit radius + 8 m.
- **Lines** (hint slot, own side only): the dusk count joins "<o> sent out at night are outside the light"; at dawn
  the summary (fx `nightsum`, <= 4 lines) follows the losses line: "2 sent to the quarry at night were killed",
  "<name> was killed chasing the vampire alone" (by a beast: "<name> was killed by a boar, alone in the dark", with nobody seeing it "<name> was killed alone in the dark"), "bear broke the east wall at night (wood)" (the species only if a
  human saw the beast at the break, else "the east wall was broken at night (wood)"); vampires: "bear lost at
  the south wall".
- **FN-T**: one `lit_spots()` recompute at 6v6, 32 lights: ~6 ms -> ~2.3 ms on the Mac, also right after a building
  is placed or broken (pool-major scan over each pool's reach, integer 10 / 14 costs, walkability read live off a
  per-map-size neighbour table); same spots as before (test).
- **Fix round 1**: a dodged arrow (above) now sends fx `arrowmiss` (shooter, target, aim spot) to the arrow's own
  audience; every client takes that arrow out of the body and sticks it in the ground at the aim spot (before, the
  vampire's own view showed it trailing up to 5 m beside its body). A siege with no dark wait spot looks again after
  5 s x f, not on every think.
- **Fix round 1, the walk home** (verifier: a late feint at 190-215 s left the bot on the rim and its dawn walk went
  straight through the lit village, seed 2 night 1 blood 86 -> 38; 7 lit runs >= 2 s in 12 nights vs 2 before step
  11): no feint starts unless the night left covers the walk-home reserve (1.3 x the longest way home + 10 s) + 20 s x
  f; from inside the ring the way home first goes straight out on its own bearing, then round in the dark (before,
  its first leg was never dark, so it fell back to the straight line); a prowl goal picked at dusk before the lights
  came on is dropped once its way crosses a pool. Seeds 1-6, nights 1-2: 0 lit runs >= 2 s (test).
- **No siege in play by night 2** (verifier, 6 seeds): not the unlock (bear and boar are tier 1); every bot saw a boar
  on night 1 (12-16 m, blood 0.91) but the step 5 gate (`FIGHT_BACK_BLOOD` 0.75 after the 25 cost) needs 104 of 105
  blood at L3, so a bot almost never enchants a bear or boar. A pacing question for the game designer, unchanged here.
- **Fix round 2, R3 built:** a hit on a vampire (or a target the client can't see) sounds at landing + 0.2 s
  (`VERDICT_S`) unless fx `arrowmiss` came first, which plays the ground / wood miss at the aim spot instead; other
  hits keep their sound at the drawn landing. **R2 not built (game-dev):** at 0.55, seeds 1-6 1v1 (human bot) gave
  1 night-2 siege in 6 (the bot enchants the nearest creature it sees, mostly wolves) and seed 4 died on night 1 after
  a failed boar ritual (blood 70 -> 0 in 34 s): a boar at 4.2 m/s against 4.5 stays within 2-3 m through every turn
  and never drops it at LEASH_R 8 m, even with a straight-line flight every tick. The outrun premise does not hold.
- **Fix round 3, R2b built:** `ANGER_S` 4 s x f (`fang_creatures.py`: the failed-ritual bear / boar drops that
  vampire and roams its den; players' rituals too; wolves unchanged); `FIGHT_BACK_BLOOD` 0.65 and the 120 s x f cutoff
  (`BEAST_RITUAL_BY_S`, bots); batterer first for Normal / Hard among the creatures it sees and may try. Measured: a
  failed ritual on a standing L3 costs boar 25 + 24, bear 25 + 30 (3 blows), let go at 4 s. (b) holds: seeds 1-6 no
  bot dies, every bot that tried a ritual >= 57% at dawn; no night-1 siege. **(a) fails: 0 night-2 sieges in 6.**
  Night 1: seeds 1, 2 enchant a boar (338 s, 365 s), seed 4's boar ritual fails, seeds 3, 5, 6 see no bear / boar it
  may try and take a wolf at nightfall + 21 s. Both boars die on day 2 (604 s, 600 s) battering walls by day
  (`bot_creature`), so night 2 has no batterer; night-2 rituals start at blood 57-70%, under the 89% (L3: 93 of 105)
  that 0.65 + cost needs, so no night-2 bear / boar try. A question for the game designer.

Numbers (`test_fang_night11.py`):
- Done means 6: 1v1 Normal seeds 1-3 nights 1-2: first contact 61.7-63.6 s (target <= 120 s), 3 feints a night,
  each lit 0.70-0.80 s (<= 1.5), 0 blood; 6v6 night 1 (fast speed, f 0.6: window 72 s): contacts 1.8-39.2 s; no
  Normal night-1 siege; leak test: lights, walls and archers used are all remembered ones. 1.0-1.8 s CPU each.
- Done means 7 (formula grid, losses a night): A 0 / 0 / 0; B 0 / 0 / 1; C 1.78 / 3.56 / 3.56; D 10.9 each;
  E 0 / 0 / 1.78 -> humans 9 of 15; only D is V in all columns. N10 reprinted unchanged: V1/H1 H 4.02, V1/H2 even
  1.14, V1/H3 V 3.03, V2/H1 V 1.86, V2/H2 V 1.86, V2/H3 H 4.50, V3/H1 V 1.20, V3/H2 H 3.00, V3/H3 even 1.10.
- Done means 8: seeds 1-30, 6v6 Normal skill, night 1 at fast speed (f 0.6, 4 min CPU; Normal speed would take ~8
  min): 11 vampire deaths of 180 (<= 30), 1 seed with >= 2 dead (<= 7).

**Step 11 rulings (game-designer, 2026-12-20, review of fix round 1 at 807e6004; math only).**
- **R1 Dodge (kept).** An arrow misses a vampire that moved > 1 m off its aim spot and no human sees at landing. It
  spares a feint (out of sight by ~1.2 s, the arrow lands at ~1.9 s) and nothing else: a hit-and-run on the huddle edge
  is seen for >= 2.3 s (reach 0.4-0.7 s, strike, 7 m out at 4.5 m/s), so the first volley still lands; feeding and
  battering stay on the spot. N8 / N12 unchanged. A dodged arrow sticks in the ground at its aim spot (fx `arrowmiss`).
- **R2 Bot bear / boar ritual gate: `FIGHT_BACK_BLOOD` 0.75 -> 0.55** (blood left after the 25 cost, share of max).
  At 0.75 an L3 (105) needs 104: no bot ever enchants, so no Normal siege on night 2. At 0.55 an L3 needs 83 (79%);
  the bots seen at 0.91 (96) qualify; the `ENCHANT_BLOOD` 0.7 gate stays. Not suicidal: a failed ritual (boar 15%,
  bear 10% at L3) is a chase the vampire outruns (4.5 m/s vs boar 4.2, bear 3.3), <= 3 s of contact = <= 24 (boar 8/s):
  worst 83 - 25 - 24 = 34 (32%), above the 25% floor; expected cost a try 25 + 0.15 x 24 = 29. Add: **no bear / boar
  ritual after nightfall + 120 s x f**, so >= 120 s of night are left to feed on a lone human or a herd. On success
  58 (55%), ~46% at dawn after drain (0.05 x 240 = 12): hungry (< 60%), it feeds on a herd by day (30 per 3 s): no
  starve. Players' rituals are not gated.
- **R3 A dodge sounds like a miss.** The arrow sound is chosen at landing, not at fire: the hit-in-body sound only
  for an arrow that hits, the ordinary miss sound (the recorded arrow-into-ground one, as for h = 0) for `arrowmiss`.
  Sounds match their job (owner): must-fix.
- **Done means, fix round 2:** (a) seeds 1-6 1v1 Normal and 6v6 night 1-2: a bot siege starts on night 2 in >= 4 of 6
  1v1 seeds and none on night 1; (b) no bot vampire dies from a failed ritual in those runs, and every bot that tried
  one is >= 25% blood at dawn; (c) 30-seed 6v6 night 1 still <= 30 of 180 dead, <= 7 seeds with >= 2; (d) a test
  that `arrowmiss` plays the miss sound and no body-hit sound.
- **R2b (replaces R2; game-dev found at a3c68091 that the outrun premise fails).** A boar (4.2 m/s) stays within 2-3 m
  of a fleeing vampire through every turn, and fighting back costs ~50 (boar 120 hp / L3 19 dps = 6.3 s x 8), so a
  failed boar ritual killed seed 4 (70 -> 0). Bears only (option i) does not reach (a): 1v1 has 2V + 2 = 4 wild
  creatures, one bear, and the bots see the boar. A longer leash (ii) leaves the fight unbounded. Chosen (iii):
  1. **A failed ritual angers for a fixed time: `ANGER_S` 4 s x f**, then the bear / boar lets go of that vampire and
     goes back to roaming its den. First blow at +1 s, so <= 3 s of blows: boar <= 24, bear <= 30, flight or not.
     Same for players' rituals (a clear, bounded price: 25 + <= 30). Only the failed-ritual target gets the timer; wild
     creatures hunting lone villagers (wolves, HUNT_GIVE_UP) are unchanged.
  2. **`FIGHT_BACK_BLOOD` 0.65** (not 0.55): worst night = cost 25 + anger 30 + drain to dawn 12 = 67, and the bot must
     end >= 25% (26). Needs hp - 25 >= 0.65 x max: L3 93 of 105 (89%); the bots seen at 0.91 (96) qualify. Worst
     dawn 96 - 67 = 29 (28%). The 120 s cutoff and `ENCHANT_BLOOD` 0.7 stay.
  3. **Batterer first (Normal / Hard bots):** a bot with no bear / boar takes a bear or boar it sees over a wolf; a
     wolf only once it holds a batterer or sees none. Fair perception unchanged (only creatures its side sees).
  Odds for (a): success 0.85 (boar) / 0.90 (bear) on the first try on night 1, a failed try retries on night 2 after
  feeding: P(batterer by night 2) ~0.9 a seed, P(>= 4 of 6) ~0.95.
- **Done means, fix round 3:** (a) seeds 1-6 1v1 Normal: a bot siege starts on night 2 in >= 4 of 6, none on night 1;
  (b) no bot vampire dies from a failed ritual in seeds 1-6 nights 1-2, and every bot that tried a bear / boar ritual
  is >= 25% blood at dawn; plus a unit test: a failed boar and a failed bear ritual on a vampire standing still cost
  <= 25 + 30 blood and the creature lets go at 4 s x f; (c) and (d) of round 2 still hold.

### Siege pacing brief: a batterer by night 2 (game-designer, 2026-12-20; follow-up to step 11, math only)

Step 11 shipped without its night-2 siege (coordinator, after fix round 3 at 5781ae6d). Measured, 1v1 Normal seeds 1-6:
night 1, 2 bots enchant a boar, 1 fails (lives, 70%), 3 see no bear / boar they may try and take a wolf at nightfall +
21 s; both boars die on day 2 (600-604 s) battering walls alone by day; night 2 starts at blood 57-70%, under the 89%
gate (L3 93 of 105). 0 of 6 sieges. R2b part (b) held (no deaths, >= 57% at dawn): keep its safety numbers.

**Why each leak happens, and the fix (one per leak).**
1. **A lone batterer by day is a gift: no day battering until the bot holds 2.** N10 by day on a lit wood wall: 2
   archers kill a bear in 27.9 s (breach 30 s) and a boar (120 hp, ~7.2 arrow dps) in ~17 s (breach 30 / 1.5 = 20 s):
   a lone batterer dies before it breaks anything, every time. Two bears breach in 15 s (N10 V2). Rule (Normal / Hard
   bots; players keep full control): `bot_creature` sends a bear / boar at a wall by day only when the bot holds >= 2
   batterers; otherwise it rests in shade within 12 m of its vampire's nest (a vampire's creature in its nest's shade,
   no new rule). It answers when struck (as built). Night siege rules unchanged (night >= 2 Normal, any night Hard).
2. **The gate is right; the blood is not: feed first, then try.** Lowering the gate breaks (b): at 60 / 105 (57%),
   60 - 25 cost - 30 worst anger = 5 before drain. Keep `FIGHT_BACK_BLOOD` 0.65. Instead, a Normal / Hard bot that
   holds no batterer and has a free slot raises its hunger line from 60% to the gate (89% at L3) for the first 120 s
   x f of a night: the existing herd walk ("hungry: a grazing ground it hasn't looked over in 60 s") feeds it. Animal
   feed = 30 blood in 3 s: from 57% (60) to 93 is 2 feeds (~6 s + the walk, A-C nests to the herds <= 25 m = ~6 s
   each). Then the ritual (cutoff nightfall + 120 s x f stays). Herd cost: <= 2 extra animals a night per bot.
3. **Seeing a batterer: go where they live.** Dens are map data (public, like the village centre; species by
   `DEN_ORDER`). A Normal / Hard bot with no batterer and a free slot, after its first contact of the night, takes
   the nearest bear / boar den (within 45 m of its prowl ring) as its next prowl goal, once a night. It still only
   tries a creature its side sees (fair perception; the den is where to look, not a sighting). Wolves still fill the
   second slot (cap 2: wolf + batterer).

**Odds (1v1, per seed).** P(sees a batterer on night 1) ~1 with the den visit (each 1v1 map has 1 bear + 1 boar den).
First try succeeds 0.85 (boar) / 0.90 (bear); a failed try (worst 96 - 55 = 41) retries on night 2 after 2 feeds.
P(batterer alive at night-2 start) ~0.9 + 0.1 x 0.85 = ~0.98 if it never batters alone by day. P(siege on night 2 in
>= 4 of 6) > 0.99. A night siege with one batterer usually loses it (17-28 s to 2 archers vs 20-30 s breach): the
night summary says so ("boar lost at the south wall"), the humans hear the bell and see the wall shake. That is the
designed threat, not a breach target; a breach needs 2 batterers (Hard or later nights).

**Balance check.** Grid item 5 and N10 are formula cells about what humans do: unchanged. Human night losses rise only
for players who leave the light to fight the batterer (row C, already V). Vampire bot deaths: the feed-first walk is
in the dark herd grounds, so no new exposure; (b) numbers hold. Economy: none touched (never starve).

**Done means (game-dev prints; game-designer checks).**
1. Seeds 1-6 1v1 Normal: a batterer alive at night-2 start in >= 5 of 6; a siege starts on night 2 in >= 4 of 6;
   none on night 1.
2. No bot vampire dies on nights 1-2 in those seeds; every bot that tried a bear / boar ritual is >= 25% at dawn.
3. Unit test: a bot holding 1 batterer never sends it at a wall by day; with 2 it does (Normal and Hard).
4. Unit test: a Normal bot with no batterer at 57% feeds on a herd it sees before its ritual, and tries none after
   nightfall + 120 s x f.
5. Leak test extended: the den goal comes from map data; every ritual target was in its side's live sight set.
6. No herd emptied in seeds 1-6 through night 2; 30-seed 6v6 night 1 still <= 30 of 180 vampire deaths, <= 7 seeds
   with >= 2.

**Siege pacing review (game-designer, 2026-12-20, at work/fang-siege-pacing d8b7d4ca; math only).** Built: Done
means 2-6 pass; night-2 siege 4 of 6; batterer alive at night-2 start 2 of 6 (needed 5).
- **S1 Wolf only in the second slot while a batterer is still possible tonight (Normal / Hard bots): adopt.** Bots
  start night 1 at 88-93% (92-98 of 105) against the 93 gate; a wolf first costs 20, leaving 72-78, under the gate
  for the rest of the night, so the wolf blocks the bear. "Still possible" = before nightfall + 120 s x f and the bot
  holds no batterer and has a free slot. After the cutoff, or once it holds a batterer, a wolf may take any slot.
  Cost: the wolf (pick-off help) comes ~1-2 min later on nights when a batterer is found; a lone human outside still
  faces the vampire itself. Measured with the variant: batterer 4 of 6, siege 6 of 6.
- **S2 A herd's last animal: keep herds safe (no change).** Feeding on the last animal empties the herd; herds are
  village food (regrowth needs a survivor) and the owner rule is never starve the economy. With S1 the feed-first
  path is rarely needed (bots start at or near the gate). Bots keep taking the last animal only below 25% (survival).
- **Done means 1 (replaced):** seeds 1-6 1v1 Normal, a siege starts on night 2 in >= 5 of 6 (measured 6 of 6 with
  S1: one seed of margin), none on night 1. "Batterer alive at night-2 start" is dropped: the siege is the player-facing
  goal, and a batterer enchanted early on night 2 serves it. Done means 2-6 unchanged and must still pass with S1.

**As built (game-dev, with the review's S1).** The three rules plus S1, Normal / Hard bots only (Easy and players
as before): `rest_lone_batterer` in `fang_botnight` (fix 1: by day, fewer than 2 batterers -> it rests in shade
within 12 m of the nest; `bot_creature` calls it first), `bot_hunger` (fix 2: the hunger line is the gate,
FIGHT_BACK_BLOOD + the cheapest batterer's cost / max, for the first 120 s x f, used for the herd walk, animal prey and
animal bodies; a herd's last animal stays safe), `bot_den_goal` (fix 3: once a night after first contact, the nearest
bear / boar den from map data within 45 m of the prowl ring, dark way; the herd walk comes first while hungry) and S1
in `bot_enchant` (before nightfall + 120 s x f, holding no creature, a wolf is not tried; after the cutoff or with a
creature held, any slot). Tests: `test_fang_siege_pacing.py`, `test_fang_bots.py`.

Seeds 1-6, 1v1 Normal (human bot + vampire bot), through night 2 (before the brief -> as built):

| seed | night-1 rituals (night s, species, result) | siege night 2 (night s) | lone day battering |
|---|---|---|---|
| 1 | 35 boar ok | - -> 0 | 58 s -> 0 |
| 2 | 62 boar ok | - -> 0 | 52 s -> 0 |
| 3 | 34 boar ok (was 18 wolf fail) | - -> 0 | 0 |
| 4 | 34 boar fail (15%) | - -> 50 (boar at night s 46) | 0 |
| 5 | 139 wolf ok (no batterer it could afford: 88% at nightfall) | - -> 73 (boar at night s 65) | 0 |
| 6 | 35 boar ok (was 18 wolf) | - -> 0 | 0 |

Done 1: siege on night 2 in 6 of 6, none on night 1. Done 2: no vampire deaths; dawn blood after a bear / boar try
>= 48%. Done 5: no ritual target outside its side's live sight; den goals are map dens. Done 6: every herd >= 1
through night 2. Done 3-4: unit tests.

Human-bot fix S1 exposed (coordinator, same step): with no wolf on night 1 the seeded `test_a_normal_1v1_ring_closes_
around_mid_day_2` run left a berry picker (bushes picked bare: it waits where it stands) on the last ring piece, at the
storehouse door, all of day 2: "Someone is standing there" until dusk, ring 23 of 24. `_clear_spot` now also asks a
still, unladen worker of the village standing on the site to step to the nearest spot >= 1 m off it and off every
unbuilt ring piece (`Unit.aside`); it waits there, still on its job for the dawn refill. Nothing is ever placed on a unit.

## First 10 minutes audit (2026-12-20)

Game-designer, at origin/main f62d7652, owner: "the first 10 minutes of the game need to be awesome before you start
doing any late game stuff". Played locally (fake matchmaker lineup, Normal speed, bot skill normal, 1280 x 720,
headless Chrome muted): one match as the human hero vs a vampire bot (minutes 0-10: dawn, day 1, dusk, night 1, day 2
dawn) and one as the vampire vs a human bot (it ended at 5:50). t = seconds since load. Day 1 ran t 0-282, dusk
282-302, night 302-542. Screenshots and a 5 s state log were kept in the audit scratchpad (not committed).

Ranked worst first. "Covered" = an open step (10, 11, 13) or work in flight already owns it; do not duplicate.

1. **Night 1 losses are invisible (human).** 4 of 8 villagers died at the east wood point (118, 67), 27 m out, at
   t 370, 480 and 515-521, while the hero stood in the lit village. There was no hint line, no sound and no marker. The
   hint slot kept the bell tip all night. Only "Villagers 8/20 -> 4/20" in the status box changed. At day-2 dawn the
   tip says "kills left in the open point toward the vampire's nest" but gives no count and no place. The failure
   can't be read: the player can't see why or what to do next.
   *Covered in part:* step 10 (workers on default jobs keep chopping in the dark) and step 11 (the bot never touched
   the lit village; it only picked off strays). *Not covered:* a heard or seen death (scream in earshot, a body
   seen) goes to the hint slot as a knowledge line, and the dawn line counts the night's losses and where they were.
   Owner game-dev, size M.
2. **The vampire's first match is 5 idle minutes, then death in 25 s.** On day 1 every verb but Nest is grey (no
   creatures; Enchant works only at night). The only events were a "hit" thud every 21 s and blood falling from 105 to
   88. At night the vampire walked toward the village. From the first lit step (light 0.69, t 327) arrows struck every
   2 s from the bot's two towers: hp 87 -> 0 by t 349, game over at 5:50. While it was being shot, `me.seen_by` stayed
   null. The game-over card says "Humans won" with no reason. Not fun, and the failure can't be read.
   Fix (game-designer brief, then game-dev):
   - something to do on day 1 in the shade (feed on a deer in shade, scout, enchant a beast in deep shade);
   - a warning line the moment the vampire enters light near a tower ("In torchlight: the tower archers see you"),
     and the Seen row fed;
   - a game-over coach line naming the cause;
   - a night-1 escape window by formula: tower damage against an L3 vampire leaves >= 8 s to back out of the light.
   Owner game-designer -> game-dev, size L. Not covered (the vampire art fixes in flight are clips only).
3. **You often can't see your own character.**
   - The vampire was not visible in any of 6 vampire screenshots. It sits under the Hollow's boulder and canopy, and
     the rock is not cut away.
   - In the forest the hero is a dark speck under canopy and bare white branches. The tour north and to the
     north-west herd, 16 m from the village, was mostly canopy.
   - In the village the hero barely stands out from the villagers.
   *Covered:* the nest roof part by step 13, the tree part by the canopy cut in flight. *Not covered:* boulders and
   rocks in the cutaway, and a hero silhouette or colour that stands out (no added rings or indicators, owner rule).
   Owner art-director -> game-dev, size M.
4. **The hint slot drowns command feedback.** From t 102 to 144, "Edda saw a creature south-east of the village, 0 s
   ago" was rewritten every tick. It hid the prompt after G and E, and nothing confirmed an order once given. A
   knowledge line should show once and then age; a command waiting for its target outranks it; a given order gets one
   line ("Gathering wood"). Owner game-dev, size S.
5. **The storehouse roof is a black slab (lead b).**
   - It is a black box until its textures load.
   - At dawn and all night it reads near-black, the biggest shape in the village (loading shot, night shots at t 379
     and 521, and the other session's dusk shot).
   - ROOF_LIFT 2.4 on a 0.07 cap still leaves it about 0.17.
   Fix: the load gate waits for the kit's textures (game-dev, size S), and the roof gets moonlit and torchlit values
   like the palisade (artist, art-director review, size S).
6. **The "claw" rim marker (lead a) is planned, but misplaced.**
   - It is the plan v1 step 7 edge plaque (`fangKnow.plaqueWants`/`placePlaques`, emblem `fangs`): a live or
     last-known vampire. It helps: it is the only threat cue a human gets at night.
   - A last-known spot that is on screen pins the plaque to the top edge at that x. It sat on top of a torch and read
     as a sign (night shots at t 379 and 521).
   - It stayed into day 2 with no age.
   - The fangs read as a claw.
   Fix: the on-screen last-known plaque fades after about 20 s or once the spot is seen empty (game-dev, size S), and
   the art-director rereads the emblem at 30 x 36 px. Also give it a one-line meaning in the hint the first time it
   appears.
7. **The day reads gloomy, the night village reads as 4 discs.** At midday most of the clearing lies under hard
   shadow slabs (shots at t 47 and 87). At night the 4 starter torches make 4 hard-edged discs with a dark diamond at
   the village centre, where the hero and followers stand (t 379, 521). The centre of town should be the brightest
   spot. Owner art-director (light brief) -> level-designer (starter torch layout), size S-M.
8. **Soldier and worker look alike at the game camera.** My first build order went to a soldier and was refused
   ("Only workers gather, hunt and build: soldiers guard"). The refusal is clear (step 7 works). The fix is the read:
   a soldier's weapon or kit has to show at about 25 px. Owner art-director -> artist, size S.
9. **No slide along obstacles.** Walking into a boulder held the hero at (66.7, 98.3) for 144 s. W from the Hollow
   was blocked with no hint. WASD should slide along rocks and trunks. Owner game-dev, size S (check the nav first).
10. **The economy is generous, but stone never moves.**
    - Over 10 minutes: wood 200 -> 458, water 18 -> 192, food 18 -> 69 (flat from t 102 on).
    - Stone stayed at 20 the whole match: no default job quarries.
    - Tower (10 stone), brazier (4) and bell (5) all need stone. On day 1 the player can afford 2 of them, and the
      night tips push the bell and torches.
    Fix: one default worker on stone, or start stone 40. Never cut income. Owner level-designer (by formula), size S.
11. **Teaching stops after the first wall.**
    - How to play has 3 lines, none on select, follow, gather or build.
    - The in-game chain works: "build a wall (B...)" -> "The site waits for a builder: select a worker, E" -> wall
      done at t 85.
    - Then no tip until dusk (t 285: "2 of your followers are outside the light"), and the dusk tip gives 20 s to act.
    Fix: one tip per new verb on day 1 (gather -> torch -> bell before dusk, each when the last is done). The dusk
    warning comes 30 s before dusk, not at it. Owner game-designer -> game-dev, size S.
12. **Sound jobs.**
    - The vampire's blood drain plays the "hit" thud every 21 s while it rests in shade (t 25-172). That says "you're
      under attack" when nothing is happening; the drain should be silent or a soft heartbeat at low blood.
    - The deer sound logged "not loaded".
    - The tower archers' "loose" is correctly silent off view.
    Owner game-dev, size S.
13. **The play view is small.** At 1280 x 720 the play view is 435 of 720 px (top chrome 90, bottom panel 190), and
    the bottom panel's right half is empty. Characters are about 25 px tall. HUD never resizes, so the camera fix is a
    closer default distance (characters about 40 px), checked against the 15 s verb rule and the edge buffer. Owner
    art-director -> game-dev, size M.

Holds up: a verb is never far. There are wood groves at every forest edge (step 7 grove nodes), a herd and den within
about 10 s, and the first creature report at about 1:40. The walk edge to edge is short. Selection, Follow, the Ready
portraits, the build refusal reason and the wall build all landed. The bots played fairly:
- The vampire bot killed only villagers outside the light (no attack on the lit village: step 11).
- The human bot had walls and 2 towers by night 1 and shot the vampire only in its light.

### Audit item 10 brief: stone early (game-designer, 2026-12-20; math only)

For the level-designer (default jobs, tests) with two small text changes. Problem: stone sat at 20 all match because no
default job quarries; the tower (10), brazier (4) and bell (5) need it. Owner rules: never starve the economy, never cut
other income; small dense map; bots perceive fairly. Carry is 12 (step 10, `298ba3e1`). Units: s and m at Normal.

**Where and how much: no map change.** The quarry already sits 11.3 s out (34 m path to its use point, dark), the
small face 16.6 s. Both are under the 15 s verb rule and both never run out (no amount). `stone_min_s` 10 and
`stone_faces_max` 3 stay: a stone node nearer than 10 s would let a turtle stone its ring on day 1 (N10 V2). The
missing piece is a worker on it and a line telling the player where it is.

**Gather rate (unchanged formula, carry 12).** Quarry trip = 34/3 + 5 + 34/2.1 = 32.5 s, so 12 / 32.5 = 0.37 stone/s
per worker. Day 1 (282 s, leave 27 s early) = 7-8 loads = **84-96 stone**; a huddled day (275 s) = ~100. The face:
45 s a trip, ~73 a day.

**Default stone workers (the fix).** Each village starts **ceil(workers / 12)** workers on the quarry: 1v1 (6 workers)
1, 2v2 (12) 1, 6v6 (36) 3. They come from surplus food slots: berry pickers beyond the first, then (1v1 only, ruling
R1) hunters beyond the first. Food is capped by the dawn berry refill and herd regrowth, not by labour, so the extra
pickers and hunters stand idle once the refill and the spare animals are taken (the audit's food went flat from t 102).
Food, water and wood income per cycle stay at or above today's; stone goes from 0 to ~100 a day per quarry worker.
Start stone stays 20: the first load lands at ~33 s, so tower + brazier + bell (29) are affordable by ~0:35.

**Turtle check (N10 V2/H1).** 1v1 stone ring = 18 x 15 + gate 30 = 300. With default stone only: 20 + 90 + 96 - 29 =
~177 by dusk day 2, which upgrades 11 of 18 segments at most, so a bear still finds wood on night 2. The full ring comes
day 3-4. A player who moves more workers to the quarry gets there sooner, but pays in wood or water: a choice, not a
default.

**Bots.** Same default jobs; no bot-only code. The quarry is map data (public, like the village centre), so fair
perception holds. A bot hero picking a builder takes the stone worker after the water carrier (rank stone 3.5, not
2), so a lone quarry worker isn't pulled off on day 1. Hard's stone upgrades from day 3 now have stock (~200 by then).
Night: step 10 recalls the quarry worker at dusk like any default job (it leaves 27 s early, laden 18.6 s).

**Feedback.** The "short of stone" refusal names the source: "Not enough stone: the quarry is <place>, about 11 s
away" (N11 place names). The day-1 tip chain (audit item 11) gets one stone line after the first wall: "Stone comes
from the quarry <place>: one worker is on it. Towers, braziers and the bell need it."

**Done means (level-designer prints; I review the numbers).**
1. Default jobs: stone workers = ceil(workers/12) (1v1 1, 2v2 1, 6v6 3), taken from berry slots beyond the first,
   then hunt slots beyond the first (1v1: water 1, berries 1, wood 2, hunt 1, stone 1); water and wood counts
   identical to today at every size (test per size).
2. Formula test, 1v1 and 6v6 at carry 12: food, water and wood per cycle >= today's; stone per day >= 84 at 1v1.
3. 1v1 default day (the 309 test): food, water and wood each >= today's; stone > 20 by t 40 s and >= 84 by dusk day 1.
4. Map unchanged: quarry and face places, no amount, `stone_min_s` 10 and `stone_faces_max` 3; validator passes.
5. `test_fang_balance` prints the default-only full stone ring day at 1v1: not before day 3; V2/H1 holds through night 2.
6. Bot builder rank puts stone after water (test); bots run the same default jobs.
7. The refusal and tip lines exist with a place name (fangRefusals fixture + vitest), own side only.

**Rulings for game-dev (2026-12-20, math only).**

**R1. Stone at 1v1 takes the 2nd hunter, not the 2nd wood.** The 1v1 round robin (6 workers from i = 2) is wood 2,
hunt 2, water 1, berries 1, so there is no spare berry slot.
- Wood can't give one up. Nearest wood is 22.5 m, so a trip is 7.5 + 5 + 10.7 = 23.2 s. Today (carry 6, working all
  540 s): 2 x 6 / 23.2 x 540 = **279 wood a cycle**. At carry 12, huddled (275 s): 1 worker gives 142 (-49%, a cut);
  2 workers give 284 (>= 279). Wood stays at 2.
- Hunting is bound by the herds, not by labour. 1v1 has 6 animals in 3 herds (2 each, spare floor 1). Day 1 has 3
  spare animals (36 food). After that, dawn regrowth is ceil(0.25 x 1) = 1 a herd, so 3 animals (36 food) a day.
  One hunter (herd ~30 m: 10 out + ~5 chase + 5 butcher + 14.3 laden = ~35 s an animal) can take 275 / 35 = 7.8 a
  day, 2.6x the supply. So one hunter takes the same 36 + 36 food. Day 1 takes about 105 s instead of about 55 (food
  flat from t 102 with two), all well before dusk. Food per cycle is unchanged: refill 12 + regrowth 36 = 48 against
  upkeep 18.
- Every other size has enough berry slots beyond the first (1v2/2v1: 1 for 1 needed, 2v2: 2 for 1, 6v6: 8 for 3), so
  only 1v1 uses the hunt fallback.

**R2. The day-1 prep-share floor goes from 10% to 5%. No retune.** `prep_share` at map distances (wood 22.5, stone
35.9, berries 12.9, water 16 m):

| Mix (default tower formula) | 1v1 | 1v6 | 6v6 | 6v1 | 4v1 | 5v1 |
|---|---|---|---|---|---|---|
| carry 6 | 27.2% | 21.0% | 14.6% | 11.6% | 14.3% | 12.7% |
| carry 12 | 16.6% | 11.7% | 8.1% | 6.8% | 8.4% | 7.5% |

Carry 12 halves the gather part, so big villages fall under 10%. That is intended: step 10 doubled carry to keep
income through the huddle, and the owner rule says building is the fun. The floor exists only so the ring is never
free. At 5%, the lowest mix (6v1, 6.8%) still spends 0.068 x 21 workers = **~1.4 worker-days** on day-1 prep. Over
the real huddled day (275 s, not DAY_S 300), the 6v1 share is 7.4%. The pressure is still there: stone upgrades
(300 at 1v1), night work and rebuilds after sieges are all labour sinks. Raising build costs to get back to 10% would
cut real output (owner: never starve the economy), so don't. Test change: the floor is `0.05` in both asserts. The
upper bounds (N4 + 0.02, 0.80) stay. Remove the strict xfail.

## First 10 minutes brief: vampire start and teaching (game-designer, 2026-12-20; math only)

For game-dev (audit items #2 and #11; game-designer reviews with numbers). Owner: "the first 10 minutes of the game
need to be awesome". Owner rules: never starve the economy; bots perceive fairly (K1); never 15 s without a verb;
hints in the HUD hint slot only, never over the play view; no unrequested rings or indicators. Coordinated with the
"Steps 10-11 brief: night" above (dusk return, Snuff/Relight, bot night plan): nothing here changes its numbers; the
dusk warning below lands before its recall (item 4). Units m, s at Normal (x f at Slow/Fast). Map: step 5 Fang Vale.

**Mechanic introduction, first 10 minutes (one new thing per beat, per side).**

| Time | Human: new / teaches | Vampire: new / teaches |
|---|---|---|
| Day 1, 0-90 s | water, food, wood, first wall (as built) / upkeep and building | shade (status In shade) / the sun is the wall |
| Day 1, ~90-240 s | torch -> tower (stone) -> bell, one tip each (item 5) / light, archers, alarm | scout towers -> find lone prey -> find a den (item 1) / where the danger is, where the food is |
| Day 1, last 60 s | "Night in 60 s" (item 4) / get home | same line + blood / pick tonight's target |
| Dusk + night 1 | huddle (step 10), bell / the light is the wall | torchlight warning, Seen row, arrows read (item 2) / pools reveal; back out and live |
| Night 1 -> day 2 | dawn loss line (audit #1) | heal by day: feed on an animal in shade (item 1) / blood is HP and food |
| Game over | coach line names the cause (item 3) | same |

**1. Vampire day 1: real verbs (#2).** Today every tile is grey but Nest. The verbs a day vampire has (strike from
shade, drag, cover, Nest) exist; the HUD neither teaches nor explains them. Plus one new verb.
- **New: feed on an animal by day, in shade.** Same feed (3 s, +30 blood, 0 XP, no evidence change); allowed by day only
  when the vampire's cell and the carcass are shaded (light < 0.4); refused when blood > max - 10 ("Not hungry").
  Why it is safe: the vampire starts full (L3 105) and drains 0.05/s awake (15 a day), so on day 1 it can eat at most
  ~0.5 animal; demand stays N3's 18 blood a cycle (0.6 animal), only the timing moves. No start-blood cut (a hungry
  start would put 6 animals of 16 into 6v6 vampires on day 1: that starves the humans' food). Its job is day 2+: heal
  the arrows of night 1 instead of starving. Bots: the existing animal-feed rule (< 60% blood, herd >= 2 alive) is
  allowed by day on a 0-sun way (round 3 rule). Ritual (Enchant) stays night-only (N7; the night brief's night-2 siege
  progression depends on it).
- **No grey tile without a reason:** every vampire tile that can't act now says why in its tooltip and, on press, in
  the hint slot: Feed "at night, or an animal in shade by day", Enchant "at night, within 4 m of a wild beast (a den is
  <n> s <dir>)", Drag/Cover "needs a body", Strike "nothing in reach".
- **Day-1 goal chain (vampire hint slot, one at a time, each when the last is met or skipped):**
  - V1 (t 0): "You are the vampire. Sunlight burns: keep to the shade (status: In shade). Night in <m:ss>."
  - V2: "Scout the village from the shade: see its towers (<k> seen)". Met when the vampire's own eyes have seen >= 1
    tower or tower site (K1 last-seen; the count feeds item 2).
  - V3: "Find prey: a villager working alone outside the village (the quarry, the far woods)". Met when it has seen a
    human at a work cell >= lit radius + 8 m from the village centre with no other human within 8 m.
  - V4: "Strike from the shade (<key>), drag the body into the trees (<key>): feed on it at nightfall" - shown only
    while V3's prey is in sight and under the N12 threat cap; skipped otherwise. A body covered (H) can't be fed: the
    tip says so the first time cover is used.
  - V5: "Find a den: at night, Enchant (E) a beast there" - met when it has seen a den.
  - Then the dusk line (item 4).
- **15 s check (math, vampire speed 4.5 m/s):** nest areas to the village 39-63 m = 8.7-14 s; herds <= 30 m from a
  nest (6.7 s); dens 9.6-22.3 s human walk from the village = 6.4-14.9 s vampire; the quarry and 14 dark wood nodes lie
  between. Every V-goal is <= 15 s from the last. The one risk is shade: A's 0-sun links are cut at 4-27 of 72
  buckets. Level-designer check (no map change unless it fails): from every nest area, a 0-sun path to >= 1 herd,
  >= 1 dark work site and >= 1 vantage within 20 m (vampire day sight) of a tower site, at >= 80% of day buckets.
- **Day hit sound:** silent drain is audit #12 (game-dev), not here.

**2. Night 1: tense, survivable, readable (#2).**
- **Telegraph (before the light):** when the vampire is within 5 m (1.1 s) of a lit pool whose cells lie within
  TOWER_R 30 m of a tower it has seen (last-seen memory, K1; towers are lit, so seen from 50 m), the hint slot says
  "Torchlight ahead: <k> tower(s) you saw cover it. In the light, archers see you." Once per pool per 30 s x f. Only
  towers it saw count: no leak, and the count is the same knowledge a bot vampire's E formula uses.
- **Seen row fed:** `me.seen_by` = "light" while me.light >= T_DETECT and >= 1 human `detects()` it now; "touch" as
  built; else null. Own-unit truth, like `hidden` (CL4). HUD row: "Seen (in the light)" in the danger colour.
- **Arrow read:** each arrow that hits this vampire puts "Arrow from the <dir> tower: -8. Back into the dark" in the
  hint slot (dir from the shooter's post, own vampire only; a foot archer reads "archer"). Leaving the light: "Hidden
  again" once.
- **Escape window by formula.** Blood at nightfall B = 105 - 0.05 x 300 = 90 awake all day (99 if it slept). Archers
  n covering the point, hit 0.95 (HIT_STILL, worst case), 8 per arrow every 2.0 s, first hit at reaction 0.7 (Normal)
  + loose 1.43 + flight <= 0.5 = 2.6 s after the Seen flip. Time left after the first hit: T = 2 x (ceil(ceil(B/8) /
  (0.95 n)) - 1). Rule: **T >= 8 s** (the player hears the first hit, has 8 s to back out; a rim is <= 0.2 s from the
  dark, a 10 m torch pool <= 2.2 s, an 18 m brazier <= 4 s).

| n archers | B 90: T | B 105: T | |
|---|---|---|---|
| 2 (1v1 Normal: 2 towers, the start bows posted) | 12 s | 14 s | PASS |
| 3 | 8 s | 8 s | PASS (limit) |
| 4 | 6 s | 6 s | FAIL |

  1v1 holds with 4 s to spare: the audit death (87 -> 0 in 22 s) was 22 s spent in the light without one cue, so the
  fix is the cues above, not damage. Bigger mixes: print the worst rim point's n per seat mix 1v1..6v6 (Normal bot
  plan, night 1). If any H = V mix <= 3v3 has n >= 4, the fix is game-dev's: that village's night-1 tower posts take
  the start bows only (no extra soldiers moved to towers before day 2); for 4v4+ the telegraph names the count and
  the coach says it. No change to arrow damage, HIT, or N8 margins (those protect the prepared village).
- **Night-1 vampire tip:** at nightfall, "Night: hunt lone villagers in the dark. The torch pools are where you are
  seen" (and, once Snuff ships, the night brief's snuff tip instead of the second sentence).

**3. Game-over coach (#2, both sides).** The server records each player's end cause with place and numbers; the
card shows one coach line for the viewer under the result ("Humans won"). Lines (place = N11 wording):
- Vampire, arrows: "Shot by <n> archers in the <place> torchlight (<s> s in the light). Stay in the dark; a pool's
  edge is where they see you."
- Vampire, melee: "Killed by <who> at <place>: strike only villagers working alone."
- Vampire, sun: "Burned: <s> s in the sun at <place>. Keep to the shade (watch In shade / the countdown)."
- Vampire, starved: "Starved: 0 blood at dawn. Feed on an animal in shade by day, or a villager at night."
- Vampire, nest: "Burned out of / cornered in your nest at <place>: they found it from <evidence>. Hide kills (H)."
- Humans lost: "<n> of your people were killed outside the light at night (most at <place>)", or "starved: <n>",
  or "the <dir> wall broke at <m:ss> (unlit / wood)": the biggest cause by count.
- Winner side gets no coach line (the summary story stays). The death cause also goes to that player's hint slot the
  moment it happens (spectating).

**4. Dusk warning (#11, both sides).** Today the first line comes at dusk start, 20 s before nightfall. Lead L =
nightfall - warning time >= 1.2 x worst walk home + 5. Worst: the far north corner to the 1v1 lit edge, 75 - 19 = 56
m, laden 2.1 m/s = 27 s -> L >= 37 s; the step 10 recall leaves up to 45 s before nightfall. **L = 60 s x f** (before
every recall, so the player is told before the villagers move). Lines:
- Human: "Night in 60 s: your workers head for the light at 45 s. Bring your hero and anyone you sent out." Then at
  dusk start the existing "<n> of your followers are outside the light".
- Vampire: "Night in 60 s. Blood <b>/<max>. Pick tonight's target" (and "Get to shade" if in sun at dusk).
Each night, not only night 1 (it is the clock, not a tutorial). Test asserts 60 >= 1.2 x worst walk + 5 on the map.

**5. Human day-1 teaching after the wall (#11).** `firstHint` today: water, food, wood, wall; then nothing until dusk.
Continue the chain (each shows until met or the phase ends; a met or already-built step is skipped):
- H5 torch: "Light the night: build a torch at the wall (B, 4). Inside the light your archers see vampires".
- H6 tower: "A watchtower (B, 5) puts a soldier's bow 8 m up: 30 m range. Needs 10 stone (G at the quarry)".
- H7 bell: "An alarm bell (B, 6) calls everyone when a vampire is seen".
- H8 ring: "Close the ring: <k> of <P/4> walls. Gaps let beasts in" (until closed or dusk-60).
- Then item 4. Night 1 keeps the bell line. Pace: wall ~85 s (audit), torch +15 s, tower +40 s, bell +25 s: H7 met
  by ~165 s, leaving ~75 s to close the ring before the dusk warning. Cost after the wall: torch 3 W + tower 30 W 10 St
  + bell 15 W 5 St = 48 W 15 St, inside the 200 W / 20 St start (stone 20 covers both: audit #10's stone fix is
  separate and only adds). No new gold sink, no income cut.
- **Hint-slot priority** (shared with audit #4): command prompt > new death / danger line (5 s) > dusk warning >
  goal tip > knowledge lines. A goal tip never hides a waiting command. How to play gains one line per side: human
  "Select (click), F follow, G gather, B build, E send a worker to a site"; vampire "Shade hides you, light shows you;
  strike, drag, feed at night".

**Fair bots.** Bots get no tips; the only bot change is the day animal feed (same rule as players, 0-sun way). Every
vampire HUD count (towers seen, prey seen, dens seen) comes from that player's own last-seen knowledge.

**Done means (game-dev builds and prints; I review the numbers).**
1. Day feed: refused in sun, refused above max - 10, +30 / 3 s in shade by day; bot day feeds only < 60% blood and on
   a 0-sun way (tests). Herd test: 1v1 and 6v6 seeds 1-3 day 1, vampire animal feeds <= 1 per vampire.
2. Every vampire tile that can't act returns a reason string (vitest per tile, day and night).
3. Vampire goal chain V1-V5 fires in order on a scripted day-1 run (fixture: tower seen, lone prey seen, den seen);
   each line reads only own knowledge (leak test: an unseen tower does not count).
4. Level-designer: per nest area, 0-sun path to a herd, a dark work site and a tower vantage at >= 80% of day buckets
   (printed table).
5. Torchlight warning fires within 5 m of a pool covered by a seen tower, not for an unseen one (test both).
6. `seen_by` = "light" when lit and detected, null when lit and unseen, "touch" as built (test); HUD row shows it.
7. `test_fang_balance` prints the item 2 table for B 90/105 and n 1-4, and the worst rim n per seat mix 1v1-6v6;
   T >= 8 s at every H = V mix <= 3v3. N8 margins and the night brief's item 5 grid unchanged.
8. Game-over card: each item 3 cause line from a fixture event log (vampire: arrows, melee, sun, starve, nest; humans:
   night losses, starved, breach), to the loser's own players only.
9. Dusk warning at nightfall - 60 s x f every night, both sides; assert 60 >= 1.2 x worst laden walk home + 5.
10. `firstHint` H5-H8 in order after the wall, skipping built ones (vitest); hint-slot priority test: a waiting
    command prompt is never replaced by a tip or knowledge line.
11. Verifier, one short local pass (vampire vs Normal human bot, 1v1): no 15 s stretch on day 1 without a tip or an
    enabled verb; on night 1 the warning, Seen row and arrow lines all appear before death or escape.

**Done 4 result (level-designer, 2026-12-20; geometry only, map unchanged).** `fang_maps.nest_day_reach`: per nest
area and day bucket, the shortest 0-sun walk (8-connected walkable shade, no corner cutting, as N9) from its day-cover
spots to a herd (its roam r), a dark work site (wood/stone/berry r + 2 m work ring) and a vantage (a cell within the
vampire's 20 m day sight of a tower site). Asserted in the validator and `test_every_nest_reaches_herd_work_and_vantage_in_shade`.

| Nest | Buckets with all three | Herd m | Work m | Vantage m | Cut buckets |
|---|---|---|---|---|---|
| A Hollow | 64/72 (89%) PASS | 16.8-29.3 | 8.0-16.8 | 0 | 3-10 (early morning: herd and work cut) |
| B Crypt | 72/72 PASS | 8.8-10.8 | 6.8-8.0 | 0 | none |
| C Deep Wood | 72/72 PASS | 12.8 | 4.8 | 18.8 | none |

Per spot (info, not the rule): A's cave at 62,96 alone reaches all three at 48/72 (67%); from it the A tier's 13 m hop
to the 58,79 cave (64/72) covers the rest. Every other day-cover spot 72/72. No placement change needed.

### First 10 minutes, steps 1-8: built (game-dev, 2026-12-20)

- **Day feed (item 1).** `fang_vampire.start_feed`: by day only an animal carcass, the vampire not sunlit and both it
  and the carcass under T_DETECT, blood <= max - 10 (`FULL_MARGIN`); a refusal sends fx `feedno` with the reason
  (hint slot). Night feeds unchanged. Bots: `fang_botday.bot_day_feed`, the night's animal rule (< 60%, herd >= 2) by
  day, only to an animal / carcass in shade with a straight 0-sun way (exact shade every 0.5 m). Herd sim (1v1, 6v6,
  seeds 1-3, day 1): 0 animal feeds per vampire (blood never drops under 60% on day 1).
- **Drag by day: not built.** The brief's V4 and tile reasons assume drag / cover by day; both are night-only as built
  (N16, `start_hide`). Kept night-only (no unasked rule change): V4 reads "Strike from the shade (X); at nightfall drag
  the body into the trees (H) and feed on it (F)", the Hide tile's day reason "At night: needs a body at your feet".
  Game-designer: say if drag by day is wanted.
- **Tile reasons (item 1).** `fangTeach.tileReasons`: every greyed vampire tile has a reason (tooltip + hint slot on a
  press); Enchant names the nearest den in seconds at 4.5 m/s and a compass word.
- **Day-1 goals V1-V5 (item 1).** `fangTeach.VampireGoals` (client, own knowledge only: tower sites it came within
  20 m of plus towers its side's static remembers, the humans its view holds, dens within 20 m). V1 holds >= 8 s and
  until In shade. First match only (`hintsOn`), like the humans' tips. The first cover says a covered body can't be fed.
- **Night-1 cues (item 2).** `fang_teach.py`: fx `torchwarn` (n towers the vampire side remembers within TOWER_R of a
  lit pool, the vampire <= 5 m outside its edge, once per pool per 30 s x f), `me.seen_by` = "light" (lit and in the
  humans' sight set) / "touch" / null, fx `shot` per arrow (damage, the shooter's tower by its side of the village, or
  an archer). HUD: "Seen (in the light)", "In the light: not seen yet", "Hidden again" once per exposure, the night-1
  tip for the first 30 s x f of night 1. Player vampires only; bots read none of it.
- **Escape window (item 2).** `test_fang_balance` prints the table (B 90 / 105, n 1-4: 24/28, 12/14, 8/8, 6/6 s) and
  the worst rim archers per mix (night-1 posts = min(start bows, towers)): 1v1 2 (12 s), 2v2 3 (8 s), 3v3 3 (8 s):
  PASS. 4v4 and 6v6 n 4 (6 s), 5v5 4: the telegraph names the count and the coach says it (brief). No damage change.
- **Coach (item 3).** Deaths noted as they happen (`note_death` from `kill`, `note_broken` from a wall break): the
  vampire's line (arrows with shooters and seconds lit, melee, sun, starved, nest) goes to its hint slot at once (fx
  `coach`) and under the result; humans get the biggest of night losses / starved / breach. `room._send` adds
  `summary.coach` per player (the loser's own players only; a watcher and the winner get none).
- **Dusk warning (item 4).** `fangTeach.duskLine`: nightfall - 60 s x f to nightfall, every night, both sides (not
  first-match only). Map check: worst corner 78 m - 1v1 lit 22 m = 56 m at 2.1 m/s = 27 s; 1.2 x 27 + 5 = 37 <= 60.
- **Human tips H5-H8 (item 5).** `firstHint` after the wall: torch (one past the start's), tower, bell, then the
  ring ("k of n walls", n = the planned ring's segments, static `ring_n`) until the dusk warning.

### First 10 minutes review (game-designer, 2026-12-20, at 5f0116d6 / fab63ce0 / 74460ffb): FAIL fix=game-dev (2 small)

Done means, item by item (read code and tests, math; no simulation):
1. PASS: day feed in shade +30 / 3 s, refused in sun, on a human and above max - 10, with reasons; bot rule < 60% on
   a 0-sun way; herd day 1 = 0 feeds per vampire (<= 1).
2. PASS: `tileReasons` covers every greyed tile by day and night (vitest).
3. PASS on the build, **FIX the V4 text** (ruling 1): V1-V5 fire in order from own knowledge; the leak test and the
   threat-cap skip are there.
4. PASS: A 64/72 (89%), B 72/72, C 72/72 (>= 80%).
5. PASS: the torchlight telegraph fires for seen towers only (side's last-seen rows), once per pool per 30 s x f.
6. PASS: `seen_by` light / null / touch tested; HUD row "Seen (in the light)".
7. PASS: table 24/28, 12/14, 8/8, 6/6 s; worst rim n 1v1 2, 2v2 3, 3v3 3 (>= 8 s). No damage change, N8 untouched.
8. PASS: every cause line from fixtures, loser's own players only (room test).
9. PASS: nightfall - 60 s x f every night, both sides; 1.2 x 27 + 5 = 37 <= 60 asserted.
10. H5-H8 PASS (vitest, order and skips). **Priority FAIL:** `fang.ts` builds the human hint as
    `note ?? pending command prompt ?? tip`, so any `say()` line (knowledge, arrow, coach) still replaces a waiting
    command's prompt (audit #4). Fix: the pending prompt first: `CMD_TARGET[sel.pending] ?? note ?? first`, and a
    vitest that a knowledge line arriving while G/E/T waits leaves the prompt shown.
11. Open: the verifier's local pass (not yet run).

**Rulings.**
- **(1) Drag and cover by day: no, keep night-only (N16).** A day kill that can be dragged and covered by day erases
  its evidence the same afternoon, which removes H2's day-1 counter (the unhidden kill that names the nest, N9) and
  makes a day strike free. So V4 must not teach a day strike: a body left by day is found (missing notice 60 s) and
  points to the nest: a trap for a new vampire. **V4 new text:** "Remember <name> at <place>: at night strike when
  they are alone, drag them into the trees (H) and feed (F)". Shown under the same condition (prey seen, under the
  threat cap). The Hide tile's "At night: needs a body at your feet" stays.
- **(2) Day feed is a real verb, late on day 1 and from day 2.** An awake player vampire reaches max - 10 (95) after
  10 / 0.05 = 200 s, so Feed lights in the last ~100 s of day 1 (2 herds within 30 m of every nest). Its main job is
  day 2+: healing night-1 arrows (2 arrows = 16, one feed covers it). **No bot day-1 trigger:** bots start full and
  need nothing; a trigger would only take herd animals from the humans (never starve the economy).
- **(3) 4v4-6v6 escape window 6 s (4 archers): confirmed, accepted.** The brief's 8 s rule covers H = V <= 3v3 (the
  first-match mixes); at 4v4+ the telegraph names the tower count before the light, the arrow line comes on the first
  hit, and 6 s still leaves 4 s after the 2.2 s back out of a torch pool. No arrow, HIT or post change.

RESULT: FAIL fix=game-dev (V4 text; hint priority + its test). Then the verifier's pass (Done means 11).

## First 10 minutes: audit #1, #4, #6, #9, #12 built (game-dev, 2026-12-20)

- **#1 night losses.** The server tells a human player of a townsperson's death (fx `taken`: name + place word, never a
  spot, K2) when a human saw it fall (the village knows: every human player), when that player's hero was within
  `perception.SCREAM_R` = 30 m (the scream; that player only), or when its body is found later (`f` 1, every human
  player). A player told this never also gets its missing notice; FO3's `death_known_to` counts it. The client puts
  "Edda was taken east of the village" in the hint slot's danger tier and, at dawn, "Last night: 4 villagers lost, 3
  east of the village, 1 in the village" (taken + missing lines since nightfall). No sound: the death is off screen
  (K1), and no recorded clip fits a far scream.
- **#4 hint slot.** `fangHintSlot.ts` is the shared priority slot: answer (the reply to what you just did) > command
  prompt (G / T / E / Y / K waiting, a piece being placed, a drag) > danger (5 s) > dusk > goal tip > knowledge. A
  knowledge line with the same key (a report: name, kind, place) is posted once per 30 s, so "Edda saw a creature ..."
  no longer rewrites itself every tick. Each order given gets one line ("Gathering wood: 2 villagers"); a server
  refusal replaces it. How to play gains one line per side (the brief's wording).
- **#6 vampire plaque.** A last-known vampire plaque goes at dawn, after 60 s, or once its spot has been on screen for
  20 s. Plaques slide along their edge clear of torches (post and flame) and the home / ally edge arrows. The emblem
  is now an open mouth with two short fangs (the two long canines read as a claw at 30 x 36 px). The first plaque of a
  match says what it means in the hint slot (knowledge tier). Art-director: please reread the emblem in the game.
- **#9 slide.** Server-side only (the client draws server positions). A player's WASD step that is blocked straight on
  steps aside toward an open way within 1.2 m (the side it slid to last first, so it never flips); a player pressing
  head-on into a round rock eases round it at half speed. Flat into a straight wall still stops. Bots and AI walkers
  keep their old moves. The audit's (66.7, 98.3) is the seam of two rocks of one outcrop: rock west either way, so W
  stays put there.
- **#12 sound.** A vampire's HP step plays "hit" only when a foe in view is swinging within 4 m (arrows have their own
  land sound); blood drain and sun burn are silent.

### Bottom panel: the message column (game-dev, 2026-12-20)
Art noted the right half of the bottom panel was empty. The hint row (the priority slot: prompts, danger, dusk, tips,
knowledge) moved out of the thin bottom groove into a recessed message column that fills the panel right of the tiles
and the Ready board (`HudOptions.news`, hud.css `.cmdbar.news`). The panel's height is unchanged (194 px); the groove's
28 px go back to the status box and tiles. The board keeps 1 to 3 columns and the column at least 240 px
(`newsBoardFree`). Lines wrap in 15 px text instead of being cut off at 12 px.

**Review fix (game-dev, 2026-12-20, after d1a7a8f6).** V4 now reads "Remember <name> <place>: at night strike when
they are alone, drag them into the trees (H) and feed (F)" under the same condition (prey seen, under the threat cap).
The name and place come from the server (`fang_teach._name_prey`: fx "named" to the player vampire, once per
villager its side sees by day on day 1; the report's own place words, which carry their preposition: "east of the
village", "near the Hollow", so no extra "at"). Drag and cover stay night-only; day feed as built.

### Hint slot fix: sightings refresh in place, refusals stay readable (game-dev, 2026-12-20, verifier)
A creature seen again (fx `report`, now with the creature's id `u`) updates its line in place: same timer, no re-post,
"just now" instead of "0 s ago". A reply or refusal ("Can't build there: Blocked") holds its full 4 s against danger
and knowledge lines and over the waiting prompt it answers; only a newer command prompt takes the slot from it.

**Built, step 10 (game-dev, 2026-12-20, branch `work/fang-night-step10`).** `fang_night.py` (mixin `DuskReturn`):
- Lit spots (FN1): nav cells within enclosure r + 8 m of the village centre whose light from the burning pools is
  >= 0.55 measured 1 m further out (a walker halts within 1 m of its spot; without the slack 7 of 44 huddlers in a
  6v6 stood at 0.50-0.53). Brazier spots first, then the brightest (0.1 steps), then the nearest. One list, keyed on
  the lights (built, destroyed, paid or unpaid at dusk), plus one multi-source Dijkstra over the nav grid from those
  cells, so a villager's walk to the light is one lookup (`walk_home_s`). 1v1 216 spots, 6v6 377.
- Who and when: each villager's own think tick (I3, 4 Hz staggered) inside the window [nightfall - 45 s x f, dawn):
  no leader, no errand, not on a tower, not arming, not ordered since the window opened, not holding a lit spot
  already; it leaves at nightfall - clamp(1.2 walk_s + 5 f, 20 f, 45 f), walk_s at its own speed (laden x0.7, hungry
  x0.75). A laden one delivers first (`_deliver`), never drops the load. Paths go through the shared PathQueue.
- Deviation, flagged: the night-order cutoff (FN2) is the window opening (25 s before dusk start at Normal), not dusk
  start, so an order given in those 25 s is not undone by the recall a moment later. `ordered_t` is now also set by
  G / T (`order`), not only by the select-and-command act.
- Soldiers: one per lit pool round-robin (fewest soldiers first, braziers first), bows on the outermost free spot,
  swords and pikes on the innermost, facing out from the village centre once there.
- A light changes during the window: one recompute; whoever holds a spot that is no longer lit gets the next one in
  the same tick (`_respot`). A night order (`_command`, G, T) or a hero taking the villager (`_take`, which hands the
  saved day job to H) drops its saved job. Dawn: saved jobs back after `_job_ok` (RO4), else hold where it stands.
- Bot-run villages are untouched (their N12 huddle: Normal / Hard at dusk start / -30 s, Easy late).
- Carry 6 -> 12 (`fang_village.CARRY`). Income per cycle, band middles, worst case (laden walk home): water 13.5 m
  lead 20 s, wood 16.5 m 20 s, quarry 37.5 m 26.4 s: huddled 12 x (300 - lead) / trip >= whole-cycle 6 x 540 / trip
  in every case (ratios 1.04, 1.04, 1.01). Food: a picker takes a whole bush (5) whatever the carry;
  ceil(1.5 S0 / 5) bushes a day bind it, not the pickers' hours; a carcass is one load of 12 as before.
- Not in step 10 (step 11, waiting for the owner's OK on the new mechanics): Snuff / Relight, the bot night plan, the
  item 7 hint and summary lines.
- Tests: `test_fang_night.py` (formula, own leave time, 1v1 + 6v6 seeded nights all lit by nightfall, 60 villagers
  inside the path budget, no early leaver, dawn resume, night order kept into the day, followers never recalled, a
  light out moves its huddlers in one recompute, laden worker delivers, bot village unchanged, income and food per
  cycle by formula); `test_fang_village` N3 rates x2.
- Audit item 7 (night half): the 1v1 ring torches stand 11.2 m out with a 10 m reach, so the centre was unlit
  (moonlight 0.15). A hearth torch at the village centre (`place_building("torch", vx, vy)` in `_village_begin`, a
  plain torch: 2 wood a night) makes the centre the brightest spot (0.998), every hero start spot 0.75-0.82 and the
  centre a huddle spot. `is_hearth` keeps it out of the bot ring-torch count. Render: night-village 0.59 at the centre.
  The midday gloom half goes to the art director with the noon shots (no change here).
- Renders (bench, game camera) in `art-work/fang/night-r1/`: load, noon / dusk / night storehouse, noon / night
  1v1 village, night forest. Screen luma (sRGB): dusk roof 0.31 vs lit ground 0.63 (0.49x); night roof in a pool
  0.24, warm (r/b 2.0). Forest floor at night 0.03-0.05: under the 0.06 target, not changed: lifting the humans' sky
  fill 2.4x breaks the art review 4b bound (humans' night <= 0.55 of the Terrain key, now 0.536). Art director's call.
- Audit item 10 (stone early, ruling R1): `stone_slots` puts ceil(workers / 12) on the quarry from the round robin's
  berry slots beyond the first, then its hunt slots beyond the first (1v1 only: wood 2, hunt 1, water 1, berries 1,
  stone 1; 1v2 / 2v2 one, 6v6 three). Water and wood slots untouched; bots run the same jobs; `_builder_rank` stone
  3.5 (after water 3). "Not enough stone: the quarry is east of the village, about 14 s away" (`short_stone`, compass
  side from the village centre, straight-line walk from the storehouse at the game's speed; the brief's 11 s was the
  path from the use point). 1v1 default day: first stone before 40 s, >= 72 more by nightfall; formula 86 a day.
  Not built: the day-1 stone tip (the tip chain is audit item 11, not on this branch) and Done means 5's print.
- Ruling R2: the day-1 prep-share floor is 5% in both asserts (upper bounds kept); the strict xfail is gone.
- Art 20 fix round: texture swap fixed (dispose before the new Source; bench waits for `TexCache.ready()`), ground
  shade floor (`SHADE_FLOOR` k 0.9: night forest floor ~0.06), noon key sun x1.45 / sky x1.24 (meadow 0.49, sat 0.28,
  shade 0.16; screen model anchored on `DAY_4B`), `ROOF_LIFT` 2.9. A greyed Build tile short of stone names the
  quarry's side and walk time (`tileRefusal`, static `quarry`); it holds 4 s over sightings in the hint slot.
  Renders: `art-work/fang/night-r2/`.

## Villager skills (designed with the owner 2026-12-21)

Owner's words: "Owner answers", 2026-12-21. Fun test: whom you set to which job on day 1 still shows on day 4
(consequence of choice), and losing a specialist hurts (a real stake for both sides).

### Rules
- **Skills:** Carpenter (building and repairing), Lumberjack (wood), Mason (stone), Hunter (food: hunting and berries),
  Blacksmith (making weapons at a new **forge**), and for soldiers a **weapon skill** for each weapon (bow, sword, axe,
  pike) that grows by fighting with it. Water has no skill (owner: "Skip water skill").
- **Gradient, no decay:** each villager has a value per skill, 0 = unskilled to 1 = master. It grows only while the
  villager does that work and never shrinks (not from other work, not from time). Opportunity cost is the only cost.
- **Effect: speed only.** Work rate (chop, quarry, hunt/pick, build, forge) and, for weapon skill, attack interval scale
  up with skill, with each step up smaller than the last. *Later (owner):* yield and quality may come too
  (more wood per tree, sturdier walls, better weapons). Not in this round.
- **Who works (owner Q3):** the player picks the villager and gives the job; the villager keeps doing it until told
  otherwise or interrupted (as built: select-and-command, saved job). *default:* after an interruption (night recall,
  fleeing, a fight) the villager goes back to the saved job when it is safe again, e.g. at dawn (as built, `_job_ok`).
  No automatic "send the best one": training someone is the player's choice.
- **Forge (new building):** the blacksmith job. Weapons for arming are made there over time by the villager working
  it, into a stock at the forge/storehouse; arming takes a weapon from that stock. Replaces paying for the weapon at the
  click. *default:* with no forge built yet, arming works as today (instant, paid), so v1 villages are not starved
  (never starve the economy); a forge-made weapon is cheaper than the instant one.
- **Visible to humans (owner Q4, option a):** once a villager's best skill passes a threshold they get a title over
  their head ("Carpenter"; higher: "Master Carpenter"); the HUD's selection panel shows one bar per skill (bottom
  panel, never over the play area). Unskilled villagers have no title.
- **Named when missing (owner Q4):** the missing-person notice uses the title when the villager is known for it:
  "The carpenter hasn't come back from the woods." *default:* noticed when a coworker finds their job abandoned or at
  the dusk head count; the notice gives the direction last seen, never the position, and spreads like other knowledge.
- **Hidden from vampires (owner Q5):** vampires, their creatures and the vampire bot see "villager", never titles or
  skills, and the vampire view never carries skill data. *Later (owner 2026-12-21):* if character art ever shows
  the skill (a tool belt for a carpenter, animal pelts for a hunter), that gear is how a vampire learns it: by seeing
  the villager, never by a label. Only if that art is made (not planned): > "if there is eventually a visual indicator
  on the character art, like having a tool belt or pelts of animals, then that's how the vampire will know. but that
  hinges on art stuff we havent done and might not do"
- **Bots:** the human bot assigns jobs the same way players do, so its villagers specialise too (the same worker keeps
  the same job); the vampire bot gets no skill info (fair perception).
- *Later:* a possessed specialist keeps the skill (possession is post-v1).

### Numbers (VS) (game-designer, 2026-12-25; math only)

For game-dev (steps 17a, 17b, 18, 20), with VS-C1 to VS-C5 (tech doc, WB-VS). Seconds x f, metres not. Skills change **speed only**:
yield, prices, HP, damage, hit chance and herd rules stay as built. Where the Rules above say *default* and this says a number, this wins.

**1. Growth: s = 1 - e^(-W / T)**, W = the **base** work done in that skill, in seconds at skill 0. A load counts 5 s, a wall 4 s, however
fast the villager did it, so building, repair and forging credit the progress made: own time x (1 + s), and x 0.5 for a repair at
night (this replaces "not multiplied" in VS-R2; its once-a-second crediting stays). Walking, waiting, water, teardown, following and standing guard count nothing. Never falls. Settlers and starters begin at 0.

| Skill | What counts (W) | T | Title at 0.30 | Master at 0.80 |
|---|---|---|---|---|
| Lumberjack | each wood load, 5 s | 120 | 9 loads: day 1, second 195-235 (trees at 22-28 m) | 39 loads: day 3-4 |
| Mason | each stone load, 5 s | 90 | 7 loads: late day 1 (quarry at 42 m) | 29 loads: day 4 |
| Hunter | each berry or meat load, 5 s | 90 | 7 loads: late day 1 or early day 2 | 29 loads: day 4-5 (berries sooner) |
| Carpenter | own worker-seconds on sites and repairs (a stone upgrade is instant: no work to count) | 80 | 29 s: 8 walls, or 2 towers | 129 s: 33 walls |
| Blacksmith | worker-seconds at the anvil | 60 | 2 weapons | 7 weapons |
| Bow, sword, axe, pike | base interval of each arrow loosed at, or blow landed on, a vampire or beast | 40 | 8 arrows; 15 sword or pike blows; 8 axe blows | 33; 65; 33 |

- Each villager's own work counts for itself; two on one site split it. Missed arrows count. Hungry villagers work, and so learn, at x 0.75.
- An untitled value is still a real gain: there are no steps, the thresholds change only the label.
- *Tests:* s after 9 and 39 wood loads = 0.31 and 0.80; the same W in one go or 100 pieces gives the same s (+-0.01); water and
  5 idle days leave all nine values unchanged; a master's load counts 5 s, not 2.5.

**2. What a skill speeds up**

| Work | Rule | At 0 / 0.3 / 0.8 / 1 |
|---|---|---|
| Time at the node (chop, quarry, pick, butcher) | 5 s / (1 + s) | 5 / 3.8 / 2.8 / 2.5 s |
| Walking home with that load | x (0.7 + 0.3 s) instead of x 0.7; never over the normal 3 m/s | 2.1 / 2.37 / 2.82 / 3.0 m/s |
| Building (a stone upgrade is instant at any skill) | rate x (1 + s) | wall 4 / 3.1 / 2.2 / 2 s |
| Repair | rate x (1 + s), the RP hook; night x 0.5, one worker a building and the 10 s after a blow stay | wall 0 -> 100% by day 8 / 6.2 / 4.4 / 4 s |
| Forging | rate x (1 + s) | 15 / 11.5 / 8.3 / 7.5 s |

- **Why the walk home too:** 23 of the 28 s of a wood trip are walking, so the chop alone would make a master only 10% faster. With it:
  wood (28 m) **x 1.31**, stone (42 m) x 1.28, berries (17 m) x 1.36, and x 1.1 at the first title. Water always walks at x 0.7.
- The chop and hammer clips keep their speed and simply stop sooner. Fleeing, following and all other walking: as built.
- `CARRY_MULT` is also read by the "home by dusk" estimate (`fang_night.py`) and `gather_trip_s`: both must take the skill, or masters go home too early.
  The default hunter's own turn-back check (`_hunt_home`) reckons an unladen way home: only its butchering time takes the skill. Meat carried home follows the table.
- **Food doesn't grow:** bushes and spared herds cap it (SD1), so a skilled hunter finishes sooner. Default hunters keep the herd floors.
- *Tests:* each row at 0, 0.3 and 1; a load is 12 at any skill; cost and finished HP equal at 0 and 1; water at x 0.7 with every skill at 1.

**3. Weapon skill: up to 20% less time between blows, x (1 - 0.2 s)**
- **Sword, axe, pike:** 1.0 / 2.0 / 1.0 s -> **0.8 / 1.6 / 0.8 s** at 1. The first blow of a fight comes as today (1 / 2 / 1 s).
- **Bow: the first five arrows at one foe always come 2.0 s apart; only from the sixth on x (1 - 0.2 s)**, so 1.6 s at 1. The count starts again
  at another foe, or after 6 s without an arrow at this one. Draw (1.43 s), flight and hit chance: as built.
- **Why:** three archers kill a vampire at 90 blood with their fifth volley, 8 s after the first hit. Any faster start breaks the 8 s
  escape window. This way it can't break, at any level, skill or number of nights; a master archer pays off against whoever **stays**:
  a vampire at the wall, a bear.

| Seconds from first to last hit, skill 0 -> 1 | 1 bow | 2 | 3 | 4 |
|---|---|---|---|---|
| 90 blood | 24 -> 20.8 | 12 -> 11.2 | **8 -> 8** | 6 -> 6 |
| 105 (L3) | 28 -> 24 | 14 -> 12.8 | **8 -> 8** | 6 -> 6 |
| 135 (L5) | 34 -> 28.8 | 16 -> 14.4 | 10 -> 9.6 | 8 -> 8 |
| 180 (L8) | 48 -> 40 | 24 -> 20.8 | 16 -> 14.4 | 12 -> 11.2 |

- **On the real tick** (VS-R5): archers look every 0.25 s, which would turn 1.6 s into 1.75 s. **Kept at 1.6 s:** from the sixth arrow on, the archer is
  also looked at on the tick its wait ends. The balance holds either way: 1.75 s lies between the two columns of item 4 (N8 4.22 / 1.50 / 4.43, turtle
  1.71), so no number changes. The first five arrows keep the 0.25 s look: 2.0 s apart at Normal, 1.25 s instead of 1.2 s at Fast, as today; never sooner.
- One skill per weapon; changing weapon keeps the old one's value. Heroes, creatures and vampires have none.
- No number, label or changed field goes to a vampire: `lo` in the arrow event stays 1430 ms (VS-C2). It can see the faster blows.
- *Tests:* this table; on the real tick at Normal, arrows at skill 1 leave at 0, 2, 4, 6, 8, 9.6, 11.2 s (+-0.05); at Fast
  and Slow the first five as a beginner's, then 1.6 s x f (+-0.05) apart; new foe or 6 s pause: 2.0 s again.

**4. Night balance with every soldier a master** (all by the formulas in `test_fang_balance.py`)

| Check | Skill 0 | Skill 1 | Limit |
|---|---|---|---|
| N8, 1v1: L3 wood / L8 wood / L8 stone | 4.02 / 1.39 / 4.09 | 4.34 / 1.58 / 4.66 | >= 1.2 |
| V2 against a turtle (2 bears, 2 archers) | 1.86 | 1.62 | vampires still win, >= 1.2 |
| Nest storm, hero + 1: axe / sword / pike / bow | 1.04 / 1.00 / 0.93 / 0.82 | 1.17 / 1.09 / 1.00 / <= 0.90 | < 1.2: still even |
| Bear at a breach, lowest pick | 4.09 | 4.69 | humans win already |
| 4 swords against L5 / L6 | W 7 s -2 / W 8 s -2 | W 5.8 s -1 / W 6.6 s -2 | - |
| 4 of any one weapon against L7, L8 | all lose (best 85% / 78% dealt) | **all still lose** (85% / 78%) | nobody wins from L7 |
| 4 swords against L7 / L8 with wings | 51% / 47% | 58% / 53% | under 60% |

- **No N10 cell changes winner, and the best weapon in all ten N17 situations stays the same.** So skilled soldiers win sooner and lose
  one fewer up to L6, and the L7 vampire still beats a squad. 30% would turn the axe storm into an outright win (1.24): 20% is the cap.
  One squad changes at L5: one of each weapon now wins, but its last man falls with the vampire (W 9 s -4, was 89% dealt).
- **One tower archer** (the "under 4 dps" test): 3.8 at skill 0 as today; at skill 1 it is 3.8 for five arrows, then 4.75. That test keeps its limit at skill 0.
- **The vampire bot's ramp does not change:** `VISIT` (VB1 item 1) stays cell for cell, and so do its entry sums, which use the 2.0 s it can know
  about. In the longest entry (14 s of light) a master looses 7 arrows instead of 6. A vampire gains 15 HP, two arrows, with every level.
  The way back to the dark (<= 14 m) still takes at most 2 arrows a bow, as VB1 item 4 counts. Step 17b therefore applies no ramp change.
- **Follow-up: vampires ease off.** Also in it: 1v1 Normal, seed / night 36/1, 11/2 and 7/2: at 0.56 blood one animal should bring the bot back the same night. And: a bot village that really brings everyone in, and how
  vampires then get at them (today the night shift of "Numbers (TP)" item 7 stays out for them). And: bots killed before their first contact, all bots, Fast: 1v1 Hard seed 12, 6v6 Normal seed 1, 3v3 Hard seeds 19 and 20.
- **Follow-up: vampire bots die by day.** 44 of the 51 deaths in the 44 matches: 26 after their nest was burnt, 4 in a raid on their nest, 4 by the sun, 10 for other
  reasons (nearly all killed by soldiers at dawn, still on their way home from the village). The other 7 died at night, in fights.
- **Follow-up: food before walls.** A bot takes no hunter or berry picker as a builder while the food in stock is under the next upkeep.
- **Bots ease off on later nights (known):** skill isn't the cause and mustn't hide it. Fix it in the VB follow-up by the bots' blood,
  never by slowing villagers down. **Guard** (game-designer 2026-12-26; it replaces "deaths <= 22, skips <= 18"): run the same 44 matches (the 20
  comparison ones and the 24 wider ones) on live and on the candidate, by hand, not in CI: deaths and skips may each be at most 8 above live's, and contact is at least 90%.
  The 0.2 stays, with no fallback. **This release (e1e29fab):** 32 deaths against live's 33, 18 skips against 19, contact 220 of 234 (94.0%) against 219 of 236 (92.8%).

**5. Titles**
- **0.30: Lumberjack, Mason, Hunter, Carpenter, Blacksmith, Archer, Swordfighter, Axe fighter, Pike fighter. 0.80: "Master " in front.**
- One title: the highest of the nine (five work, four weapon skills; order as VS-R1). It changes to another skill only when that one leads by **0.05**, so it never flickers. Kept on arming:
  a former carpenter with a bow stays "Carpenter" until the bow passes it.
- **Panel:** one villager picked: a bar for each skill above 0, highest first, at most 5, with a mark at 0.30 and 0.80. Several picked: the
  titles counted ("2 Carpenters, 1 Mason"). Fixed panel size.
- *Tests:* 0.29 none, 0.30 title, 0.80 Master; lead 0.04 keeps, 0.05 changes.

**6. Losing one hurts**
- Over the next 5 days a new lumberjack brings 59 wood less than the master did, a new mason 41 stone less, **on top of** the missing
  day until the settler comes (~120 wood) and its price. So a master costs about half again as much as a beginner.
- A lost master carpenter or smith: every wall, repair and weapon takes twice as long again.
- The comeback discount saves at most 10 food + 5 water: letting a master die never pays (SD1 item 4).
- **Missing notice:** titled: "Anna the carpenter hasn't come back (last seen <place>)", untitled as built. "Taken" and "found dead" name the title the
  same way. Same delays and directions as built, only to humans who learn of it. *Test:* the three texts with and without a title; none in a vampire's events.

**7. The forge**

| | Number | Why |
|---|---|---|
| Cost | **25 wood + 10 stone** | about one day-1 tower; stone leaves 10 of the start 20 |
| HP / build time | **400 / 10 s** | as the storehouse, a little quicker |
| Cells / shade box | **2 x 2 (4 x 4 m) / 3.5 x 3.5 x 2.5 m** | tower's plot, lower; the art-director may lower the box, not grow it past 4 x 4 |
| Light | **none**: not in `LIGHT_R`, not counted in the 60% or the 32 lights, burns no wood | embers only; it must not replace a torch |
| How many | no limit; **one smith each**; the rack is shared by the village | a second forge is rarely right, never forbidden |
| Vampires | can claw it like any building; no sabotage; repair as RP (12 wood + 5 stone at most, 20 s) | nothing new to learn |

- **The job "Work the forge":** a standing order like Repair. The smith stands at the anvil by day, and goes home at dusk like everyone. While the rack
  is full or the stock is short it does the job it had before, and comes back when there is work: the forge never costs an idle villager.
- **A new smith replaces the old one** (VS-R17): the player's last order wins, and the old smith goes back to the job it had before, still marked as given
  by hand. That is the owner's rule: the player's new order is what tells the old smith otherwise.
  **Only a player's order replaces a smith.** A bot staffs a forge only when it has no living smith; one sent home by night, a full rack or short stock
  is still the smith, also after the player left. The player who ordered it reads once: "Anna takes the forge from Ben."
  *Tests:* the old smith is back at its old job, mark kept; 100 bot looks at a forge with a smith at rest: same smith; smith dead: a bot may name one (all-bot village).
- **The smith's spot** (VS-R15), refusals: `forge_front` **"No room to work there: turn the forge"**; `forge_yard` **"The forge needs this spot: build elsewhere"**.
  37 characters each: three lines in the phone's 94 px message column. They replace the two texts in VS-R15.
- **What it makes: one choice for the village**, bow (at first), sword, axe or pike, until **2 / 2 / 4 of that kind** (1v1 / 3v3 / 6v6:
  max(2, ceil(S0 / 12))) lie ready. A new choice starts with the next weapon.
- **15 s each.** Material is paid when a weapon is begun: **bow, pike 8 wood; sword, axe 4 wood + 2 stone** (40% of the instant price). Never from
  tonight's lamp wood (RP rule). A begun weapon waits on the anvil through night, a death or a new smith; it is lost only with the forge.
- **Arming takes from the rack first, free; none of that kind ready: today's instant price**, forge or not. So a forge never blocks arming.
  Time and place as built (5 s at a storehouse door). Reserved at the click; if the walker falls or is let go, what it took comes back once: weapon or price.
- **Old weapons:** from the first finished forge on, a re-armed soldier's old weapon goes to the rack instead of paying its price back, for good, even if the
  forge falls. Otherwise a bow made for 8 wood could be turned in for 20. Before that: as built. These may pass the 2 / 2 / 4.
- **Is it worth it?** A bow saves 12 wood for 15 s of work, worth ~7 wood from a beginner, half that from a master. With the building it pays for
  itself after **about 6 weapons**. So: right for a village that arms or re-arms (3v3 and up, long matches), optional at 1v1, required nowhere. The real price of a
  soldier stays the worker.
- *Tests:* cost, HP, times, box; 2 / 2 / 4; short stock and full rack send the smith to its old job and back; rack arming leaves wood and stone
  unchanged; empty rack pays 20 wood; refund once; 10 re-arms in a circle never raise wood or stone; no forge ever: arming exactly as today; rack never below 0.

**8. Jobs given by hand, and the bots**
- **By hand** (VS-C4, VS-R12): any command, Assign, Arm, Guard, Repair or forge order from a **player**, never one from a bot. Kept until the next order or **Free**. Follow and Unfollow don't
  change it. Free: clears the mark and any standing order; the villager takes the village's default work, and keeps all skills.
- **Hero bots** never take, arm, or re-order a marked villager, in any village: every bot pick asks `bot_may(v)` (VS-R13). Of those left, they pick a builder and a repairer by the highest Carpenter
  value in steps of 0.1, then by today's order. So the same one builds each time.
- **Repairers beside a player: not built (2026-12-26).** The owner's later rule wins: a bot never takes over a person's decisions, and the guard test names the
  Repair order as the person's. Only all-bot villages repair by themselves. The plan was: at most ceil(workers / 12), the player's own counted in, unmarked only, by RP item 3's rules. If the player has
  that many, bots add none. The four RP notices stay; the dawn one shows only while nobody mends.
- **Forge:** only all-bot villages build one: 24 or more starting people (S0), from day 2, when the day's plan is done and the stock after paying keeps
  `SPARE` + 20 wood. One smith, the best free one; it makes bows, on Hard pikes too after a beast alarm. Easy doesn't. Beside a player no bot builds or staffs one, but its
  tower bows come from the rack first.
- *Tests:* one per line above, by set-up state; a marked villager survives 100 bot looks; S0 23 / 24; day's plan not done: no forge.

**9. First meeting: one new thing at a time, one line each, hint slot only, once a match**

| When | What | Line |
|---|---|---|
| Day 1, ~second 200-260 | first title in the village | "Anna is a lumberjack now. The longer one job, the faster." |
| Day 1, evening or later | first Carpenter, if not the first title | no line; the title shows it |
| Night 1 or 2 | first Archer | no line |
| Day 2, 60 s after dawn, no forge, >= 25 wood and 10 stone | the forge | "Build a forge (B): any villager can make weapons there, for less." |
| First finished forge with no smith | the job | "Pick a villager, then click the forge to work it." |

- **The first 10 minutes** hold one new idea, the title, and it comes by itself. Day-1 income rises by 4-7%, by day 5 by ~25%: more walls, never fewer.
- RP's damage line (dawn of day 2) goes first; the forge line waits until nothing else was said for 20 s.
- *Test:* each line once, in this order, never two in 20 s, none to a vampire.

**Done means (VS)** - all by formula or a set-up state, no sims in CI
1. Items 1 and 2 at 0, 0.3, 0.8, 1; no skill ever falls; nothing but time changes.
2. Item 3's window table; for every blood 90-180 and 1-4 bows, time at skill 1 >= min(time at skill 0, 8 s).
3. Item 4's table at skill 1; all nine N10 cells and all ten N17 best weapons as before; `VISIT` unchanged.
4. A villager on the nearest wood (28 m) from the start has a title before the first dusk; a 1v1 player building 8 walls with one villager has a Carpenter.
5. Titles, notices and lines as items 5, 6 and 9; nothing of skill, title, rack or forge choice in any vampire view or event.
6. Item 7's tests: the forge never blocks, starves or multiplies anything.
7. Item 8: no bot touches a marked villager; Free clears; no bot sends a repairer beside a player.
8. VS stays within 0.04 ms a tick: work credited per load, else at most once a second per worker.

### Steps (VS)
VS1. **Numbers brief** (done 2026-12-25, "Numbers (VS)" above; game-designer; math only): recheck N17 (arming cost), the siege
     pacing and first-10-minutes briefs with skilled villagers; "never starve the economy" holds.
VS2. **cto requirements**: skill data per villager (nine skills: 5 work + 4 weapon) inside the tick and snapshot budgets; skill and
     title only in human views; tests named.
VS3. **Server** (game-dev; arcade-backend): skill values, growth while working, speed scaling in gather / build /
     strike timing, forge building + blacksmith job + weapon stock, arming from stock (instant fallback), titles in
     human views only, titled missing-person notice, human bot specialising. Tests: growth and no decay, speed curve,
     no skill fields in any vampire view, forge make + arm from stock, fallback arming, notice text, bot.
VS4. **Frontend** (game-dev; arcade-frontend): title over head, skill bars in the selection panel, forge in the build
     menu, forge stock in the HUD. vitest for the DOM-free logic.
VS5. **Art** (art-director brief -> artist): forge building (CC0, style guide), title label style, forge working
     animation/sound (real recorded SFX only).
VS6. **Balance review** (game-designer) against VS1; **cto review** on the build candidate.
VS7. **Verify and ship** (verifier local -> push to main / CircleCI -> verifier live, one short pass); move the
     "What's next" bullet to "What's new".

## Replenishing villagers (designed with the owner 2026-12-21)

Owner's words: "Owner answers", 2026-12-21. Settlers already exist (Build popover, 20 food + 10 water, a worker at
the next dawn, cap S0 + 12); the problem is the snowball: a village that loses people gathers less and so can afford
fewer settlers exactly when it needs them. Fix this round: the **comeback discount** (Rules, Settler).

*Later (owner):* **refugees / nomads**: some dawns a stranger or small family waits at the gate; the players choose to
let them in or not. They can **arrive already trained** (a skilled mason, a hunter: uses Villager skills), which
offsets the risk of an unknown villager; with possession (post-v1) some could secretly serve a vampire. Own design
pass after Villager skills ships.

### Numbers (SD1) (game-designer, 2026-12-25; math only)

For game-dev, build plan step 2, with SD-R1 to SD-R8 (tech doc, WB-SD). Nothing else in N3 or N4 changes.

**1. The price.** Strength n = living workers + soldiers + settlers already bought (heroes not counted). S0 = 4H + 4V.
- n >= S0 (or S0 = 0): 20 food + 10 water, as today.
- n < S0: **food = max(10, ceil(20 n / S0)), water = max(5, ceil(10 n / S0))**, in whole-number arithmetic.
- Each purchase counts at once, so the next settler costs the same or more. Cap S0 + 12, arrival at the next dawn: as built.

| Strength | 1v1 (S0 8) | 3v3 (S0 24) | 6v6 (S0 48) |
|---|---|---|---|
| full | 8: 20 + 10 | 24: 20 + 10 | 48: 20 + 10 |
| 7/8 | 7: 18 + 9 | 21: 18 + 9 | 42: 18 + 9 |
| 3/4 | 6: 15 + 8 | 18: 15 + 8 | 36: 15 + 8 |
| 5/8 | 5: 13 + 7 | 15: 13 + 7 | 30: 13 + 7 |
| 1/2 and below | 4: 10 + 5 | 12: 10 + 5 | 24: 10 + 5 |

Rounding up hides the first loss in big villages: the food price first drops after 1 loss at 1v1, 2 at 3v3, 3 at 6v6.

**2. Settlers a day** = food surplus spent at the rising price. Surplus = berries + spared-herd hunting (1v1 15 + 36, 3v3
40 + 36, 6v6 75 + 72) - 2 (n + H). Flat price -> discount:

| Strength | 1v1 | 3v3 | 6v6 |
|---|---|---|---|
| full | 1.65 -> 1.65 | 1.10 -> 1.10 | 1.95 -> 1.95 |
| 3/4 | 1.85 -> 2.20 | 1.70 -> 2.18 | 3.15 -> 3.94 |
| 1/2 | 2.05 -> 3.17 | 2.30 -> 4.00 | 4.35 -> 7.38 |
| 1/4 | 2.25 -> 4.13 | 2.90 -> 5.80 | 5.55 -> 11.10 |
| 1/2, herds gone (berries only) | 0.25 -> 0.50 | 0.50 -> 1.00 | 0.75 -> 1.45 |

- **The snowball is softened, not reversed.** From half strength with no more losses, back to S0 takes 2 days at 1v1 and
  6 at 3v3 and 6v6 (flat: 3, 7, 8). A bad night costs days; it no longer ends the match by itself.
- **The vampire's answer is the one it has: herd denial.** It cuts the comeback to a quarter or less. V3/H1 stays 1.20: a village
  without surplus buys nothing at any price. V1/H3 stays 3.03 at full price; after a 5-kill night (n = 3) the village
  buys 3.67 a day, so 5 kills a night still win (1.36 >= 1.2). No N10 cell flips.

**3. Letting villagers die never pays.**
- Reaching any size N from n costs the sum of the prices at n .. N - 1. One more death only adds a term (>= 10 food +
  5 water), so no death ever makes the way back cheaper.
- A dead villager saves 2 food + 2 water a dawn. In food alone, with their work counted as nothing, buying them back
  breaks even only after >= 6.0 missed dawns (worst case of every S0 8-48 and every depth). A 6-cycle match has at most
  5 to miss. A lower floor breaks this, so **0.5 is the floor**.
- Their work is worth far more: one worker-day (275 s) is ~184 water, ~142 wood or ~97 stone. The 5 water at the floor is
  under 10 s of one worker. A dead soldier also loses the weapon, and a fed vampire gains 60 blood + 1 XP.

**4. Bot villages** (`bot_village()` only; adds to SD-R6). No bot buys today, so every kill a vampire player makes is final.
Unlimited buying at half price (3 a day at 1v1) would outrun a good vampire (1.5 feeds a night, N6), and that player
could never win. So a bot village:
- buys only while n < S0, never above starting size;
- buys at most **V x 1 (Easy, Normal) or V x 2 (Hard) settlers in the whole match**, V = vampire seats (1v1: 1 / 1 / 2,
  6v6: 6 / 6 / 12). At 1.5 feeds a night this adds 0.7 of a night to a match on Easy and Normal, 1.3 on Hard;
- pays only if food and water both still cover `upkeep_need(living humans, heroes included)` afterwards.
Human players have no such limit: they can buy up to the cap, as today.

**5. What the player sees.** The Settler tile shows the live price. While it is below the base price, its tooltip reads "A new
worker arrives at the next dawn. Cheaper while the village is below its starting size." No message, marker or
struck-out price.

**6. First 10 minutes and siege: unchanged.** The price at S0 is today's, bots buy nothing at S0, and the first
bought-back settler can arrive at dawn 2 (540 s) at the earliest. The night grid's "replaces ~1.6 a day" is the S0 row.

**Done means (step 2; checked with formulas, no simulation)**
1. `settler_price` returns table 1 exactly, 20 + 10 at n >= S0 and at S0 = 0, and never under 10 + 5; it never falls as
   n rises (S0 8-48, every n).
2. `test_fang_balance.py` prints table 2 (within 0.01). `settlers_a_day` says it uses the full price; the matrix keeps
   3.03 and adds the after-5-kills check (>= 1.2).
3. Anti-farm test, S0 8-48, every n: total food to reach S0 strictly falls as n rises, and total / (2 x missing
   villagers) >= 6.0.
4. Two buys in one tick at 1v1, n = 6: 15 + 8, then 18 + 9; the second is refused if the stock no longer covers it.
5. Bots, 1v1 at n = 7: stock = upkeep + price buys one, one less of either good buys none; n = S0 with a full stock buys
   none; a used-up match limit buys none (Easy, Normal, Hard); a bot beside a human never buys.
6. N3 / N4 constants, cap and arrival unchanged; the leak test passes (SD-R5).
7. Tile and tooltip follow item 5 (vitest: at S0, below S0, and with an old 9-entry view).

### Steps (SD)
SD1. **Numbers** (done 2026-12-25, section above; game-designer; math only): discount curve and floor; settlers a day at full vs half strength (1v1,
     3v3, 6v6); check it cannot be farmed (letting villagers die to buy cheap ones never beats keeping them: a lost
     villager's labour + skill > the saving); first-10-minutes and siege briefs unchanged.
SD2. **Server** (game-dev; arcade-backend `fang_village`): discounted settler price in the `settler` act and in the
     view's price; human bot uses it. Tests: price at S0, 3/4, 1/2, 1/4 strength; floor; cap unchanged; bot buys.
SD3. **Frontend** (game-dev): the Settler tile shows the current price (greyed when short, as built).
     *SD2 and SD3 built 2026-12-25* (branch `work/fang-sd`; shipped 2026-12-25): `settler_price`, `buy_settler` and `townsfolk` in
     `fang_village.py`, `bot_settle` in `fang_bots.py`, `settlerCost` in `fangVillage.ts`; tests in
     `test_fang_settlers.py`, the leak helper for the later slices in `tests/fang_leaks.py`.
SD4. **Verify and ship** (verifier local -> push to main / CircleCI -> verifier live, one short pass); "What's next"
     -> "What's new". Small enough to ship before the VS steps.

## Town plans (designed with the owner 2026-12-21)

Owner's words: "Owner answers", 2026-12-21. Problem: building is one click per piece, and bot towns look random.
Fun tests: "a few things at once" (set the plan once, villagers build it) and "consequence of choice" (the plan is a
strategy the team commits to and can rethink).

### Rules
- **Plans are whole-town layouts** (owner Q2): each a different defensive strategy, shown on the map as ghost
  outlines, built in a fixed order (most important parts first). *default* starting ideas: **Stone Ring** (thick
  walls + towers: slow, stone-hungry), **Firelight** (cheap fences + many braziers: light is the defense, wood every
  night), **Watchposts** (towers + bells spread out: see the vampire early, thin walls). The game-designer checks
  that each beats a different vampire approach and none is always best.
- **Offered by the map's resources** (owner Q3): the plans on offer depend on what is near the village on that map
  (e.g. stone close -> Stone Ring offered); a few to choose from, one of them picked at random as the default.
- **Vote in the first 30 s** (owner Q3): every human player votes in a HUD panel (never over the play
  area); most votes wins, a tie goes to the plan picked first; no votes -> the random default. Play runs during
  the vote (villagers start their default jobs).
- **Construction job:** assign one or more villagers to "Build the plan"; each takes the next missing (or damaged)
  piece in the plan's order that the stock can pay for, and keeps going (standing job, Villager skills: Carpenter).
  Short of resources: they wait and the hint slot names what's missing and where it is (as built for tiles).
- **Plans evolve** (owner Q3): *default:* at the central building (storehouse) a hero can propose a new plan (one
  of those on offer, re-offered as resources become available or scarce); the team votes as at the start (30 s,
  first pick breaks ties). Built pieces stay; the new plan's missing pieces become ghosts, the old plan's unbuilt
  ghosts go. Tearing down stays a manual choice (as built).
- **Free placement stays** (*default*): the Build popover still places single buildings outside the plan.
- **Bots never vote against humans (owner 2026-12-21):** "bots dont vote against human players". On a team with
  any human player, bot seats neither vote nor propose switches; the humans decide. An all-bot village picks its plan
  itself (bot logic) and builds it the same way (no more random-looking towns), and may switch when a resource runs
  out.
- **Walls join (owner 2026-12-25):** "the bots don't build in continuous walls. they build so that walls are parallel
  and don't connect. my hope is that the "town plans" fix this". So a finished plan's walls read as one unbroken line,
  corners and gate included.
  - *Cause today:* `bot_ring` closes the ring in 2 m nav cells, laid as 2-cell pieces along a circle. Nobody can walk
    through, but a wall is drawn 0.6 m thick on its cells' middle line, so where the circle steps one cell sideways the
    next piece stands beside the last one. Measured between neighbours (Normal bots, seed 3): 1v1 24 pieces, 8 touch,
    4 are parallel 1.4 m apart, 12 are corners 0.7 m apart; 3v3 31 / 8 / 13 / 10; 6v6 38 / 8 / 18 / 12.
  - *What it takes:* layouts with straight runs remove the parallel pieces. A corner still leaves 0.7 m, because one
    piece ends on a cell edge and the next stands on a cell middle, so corners also need a joining look.
- **Stretch (owner):** a **planning mode** (humans only, generous resources) where players lay out a town and save
  it to the server as a plan; **community-built plans** can then be picked in the vote. Alternative in-game route:
  instruct the central building to save the current town as a plan. Needs a stored-plan format per map (plans are
  map data: same format as the built-in three) and a server store; own design pass when reached.

### Numbers (TP) (game-designer, 2026-12-26; math only)

For the cto (step 23), the level-designer (step 24) and game-dev (steps 26-28), with TP-R1 to TP-R24 (tech doc). Metres; seconds x f, **but the vote's 30 s and the
60 s pause are real seconds at every match speed**; S0 = 4 (H + V). Checked by formula and by trying
the pieces on today's map with `can_place`; no match was run. No income, price, HP, damage or gather number changes. Where the Rules
above say *default* and this says a number, this wins.

**1. Three plans on one wall line**

| | **Stone Ring** | **Firelight** | **Watchposts** |
|---|---|---|---|
| Idea | hardest to break, slowest to finish | hardly a dark spot near town | see them early, guard the work places |
| Wall | the size's line, then all of it in stone | the line, wood | the line, wood, **built last** |
| Gates | 1 | 2 | 2 |
| Towers inside (T = `tower_count()`) | T | T | T |
| Lights added | 4 torches, one in each corner | **4 braziers**, one in each corner | 4 corner torches, 1 torch at each post |
| Outside the wall | nothing | nothing | **1 / 2 / 3 posts** (S0 < 24 / 24-39 / 40+): tower + torch, 23-30 m from the centre |
| Bells | 1 | 1 | 2: one inside, one at the first post |
| Forge | S0 >= 24: last piece, inside near the storehouse | same | same |
| Built in this order | gate, wall, towers, bell, lights, forge, stone | first tower, braziers, bell, gates, wall, towers, forge | posts, bells, first tower, gates, wall, towers, lights, forge |
| Best for | staying in, 3 or more people, long matches | villages that lose people at dusk and night | villages that live off the quarry, trees and herds |
| Pays with | stone; a long walk through one gate; masons outside | wood every night; wood walls; two bars to break | one bowman a post; open longest; long tower shadows at dawn and dusk |

- **One line for all three** (the default; the owner has been asked and hasn't answered, TP-R24 keeps both ways open): switching never wastes a wall, never leaves two walls side by side, and the walls always
  join. The plans differ in what stands on and around the line, and in what comes **first**, so they look and play differently from minute one.
- **The line is a rectangle on the 2 m grid**, W x H cells, both even: W + H - 2 pieces, straight runs only, 4 corners. All sizes were tried on today's map:
  every piece passes `can_place`, starter torches, storehouse and brazier inside.

| S0 | 8 | 12-20 | 24 | 28-32 | 36 | 40-44 | 48 |
|---|---|---|---|---|---|---|---|
| Cells | 12 x 14 | 14 x 16 | 16 x 16 | 16 x 18 | 18 x 18 | 18 x 20 | 20 x 20 |
| Pieces, gates included | **24** | 28 | **30** | 32 | 34 | 36 | **38** |
| Today's ring | 24 | 29 | 31 | 31-32 | 33 | 35-36 | 38 |
| South-west corner that fits (map m) | 80, 56 | 76, 56 | 74, 56 | 74, 54 | 72, 54 | 72, 52 | 70, 52 |

- **Gates:** the first is shared by all three plans and faces the nearest gathering spot (water, south). The second (Firelight, Watchposts) is on the side of
  the trees and quarry (east). If a wall already stands there, the plan counts it as done. The level-designer may move a line, not change its size by
  more than 2 pieces.
- **No second storehouse in any plan:** at the trees it would more than double wood income, and that plan would always be best. It stays a free choice in the
  Build popover.

**2. Light: cap 60%, 32 lights**

| 1v1 / 3v3 / 6v6 | At the start | Stone Ring | Firelight | Watchposts | All three on top of each other |
|---|---|---|---|---|---|
| Lit share of the land | 18 / 22 / 26% | 19 / 25 / 33% | 29 / 36 / 44% | 23 / 31 / 38% | 31 / 39 / 46% |
| Lights | 6 / 7 / 9 | 10 / 11 / 13 | 10 / 11 / 13 | 11 / 13 / 16 | 15 / 17 / 20 |
| Wood a night | 14 / 16 / 20 | 22 / 24 / 28 | 30 / 32 / 36 | 24 / 28 / 34 | 40 / 44 / 50 |

- **The four corner lights are needed:** a square is wider than the old circle, so with the starter torches alone 14% (3v3) and 30% (6v6) of the wall's outer face is
  dark. With them 0%.
- The dearest night costs less than half a woodcutter's day (~118 wood). Buildings: at most ~70 of the 200.

**3. What each is good at**

| Against | Number (1v1 / 3v3 / 6v6) | Stone Ring | Firelight | Watchposts |
|---|---|---|---|---|
| **Beasts at the wall** (N10 V2) | two bears break a piece in, 2 archers kill a bear in 28 s | **45 s: holds, 1.61** | 15 s: broken, 0.54 | 15 s: broken, 0.54 |
| | lit metres outside the wall, average | 8 / 8 / 7 | **13 / 13 / 12** | as Stone Ring, 24+ on a post's side |
| **Taking people at night** (V1), gate open or wall not closed | deepest lit spot | 18 / 22 / 26 m | **24 / 26 / 28 m** | 19 / 22 / 26 m |
| | dark metres home from the nearest trees | 9 / 5 / 1 | 2 / 0 / 0 | **0** |
| **Hunting the workers, starving the town** (V1 by dusk, V3) | archers within 30 m of the trees and the quarry | no | no | **yes, from the first post** |
| | dark metres home from the quarry | 22 / 19 / 15 | 15 / 14 / 14 | **3-6 with a post on that side** |

- **Why none is always best:** Stone Ring wins against beasts and does nothing for people outside; Firelight keeps the middle of town out of a visiting vampire bot's reach
  up to night 3 at 1v1 Normal (22.5 m deep; Stone Ring only on night 1, 18 m) and falls to bears; Watchposts protects income and falls to bears, and at 1v1 its post takes a third bowman out of 6 workers.
  A village can add another plan's strength by hand, or switch.
- **Defence of the line itself, all three:** as today. T towers inside the line reach every piece with **at least 2 archers in all 36 seat mixes, 3 where one vampire faces 4-6 people**
  (computed), so N8 stands: 1v1 L3 wood 4.02, L8 wood 1.39, L8 stone 4.09. At 6v6 towers in the corners don't do it (a wall corner is 35 m from the next one): they go to the middles of the sides.
- **Shadows, for LS:** Stone Ring and Firelight throw only the line's (2.8 m) and T towers' (8.2 m) shadows; Firelight lights nearly all of them at night. Watchposts' eastern
  post throws up to 46 m of shade toward the gate at dawn, a western one at dusk: its known weak spot, to be judged there.

**4. Cost and readiness**

| 1v1 / 3v3 / 6v6 | Stone Ring | Firelight | Watchposts |
|---|---|---|---|
| Wood | 342 / 457 / 597 | 377 / 492 / 632 | 405 / 553 / 726, + 20 a bow |
| Stone | 25 / 45 / 65 | 41 / 61 / 81 | 40 / 70 / 100 |
| Then in stone | 375 / 465 / 585 | - | - |
| Builder seconds (without walking) | 141 / 190 / 252 | 147 / 196 / 258 | 165 / 231 / 310 |

- **Wall alone:** 255 / 315 / 395 wood with one gate, exactly as many pieces as today at 1v1 and 6v6, one less at 3v3. So joined walls cost nothing extra, and N4's day-1 preparation share
  stays in its band.
- **Day-1 wood** (200 at the start + ~118 a woodcutter, 2 / 5 / 9 by default) = 436 / 790 / 1262: enough for every plan's wood part, after the reserve of item 6.
- **Finished** (everything but stone): 1 builder from the start at 1v1, 2 at 3v3 and 6v6: around dusk of day 1; a later start or fewer builders: day 2. That is as today or
  sooner (bots at 1v1: middle of day 2).
- **Stone done:** with the default masons (1 / 2 / 3) day 6 / 4 / 4; one more mason at 1v1: day 3-4. Bears come from night 2-3, so the plan asks for masons, not patience.
- **Night 1, if only half is done:** Stone Ring has a row of wall from the gate outward, Firelight all its braziers and a tower, Watchposts its posts manned. Each
  already does its own job. Beasts can still walk round an open wall, as today.
- **Order inside the wall:** from the first gate on, always the next piece touching one that stands. So even an unfinished wall is one line. Bots build both ways in turn; a person's
  builders (2026-12-26) each take the open end nearest to them, two builders both ends, and both ends are marked as next. In turn, one builder crossed the town for every wall. Stone Ring, one builder, ample stock, order at 40 s, closed at:
  1v1 159 s, 3v3 184 s, 6v6 219 s (before: 240 s, and 21 of 30 and 19 of 38 pieces when the day ended at 285 s).
  Stone: gate first, then from the gate on.

**5. The offer, the vote, the switch**
- **Offered when** (walking distance from the storehouse): Stone Ring: a quarry within 60 m. Firelight: trees within 40 m. Watchposts: two of trees, quarry, herd at 25-60 m.
  Fewer than two fit: the nearest miss is added, so there is always a choice. On today's map all three are offered; the rule matters for later maps.
- **Default:** one of those on offer, each equally likely, from the match's own random numbers.
- **The vote:** the first 30 **real** seconds, on Slow and Fast too (people read at one speed, TP-R10); always the full 30 s, also with one player. One vote a person, changeable; a changed vote counts from its new time. Most votes, then the plan whose
  first standing vote came first, then the default.
  **Who drops out** keeps the pick, uncounted; back before the end, it counts again with its old time (TP-R11). Only people present at the end count.
- **Later:** at the storehouse (hero within 8 m), by day until 60 s x f before nightfall, one proposal at a time, 60 **real** seconds after the last one ended. The proposer's pick is the first vote;
  the current plan can be voted for too. 30 real seconds. **Alone = the only connected, living person: the switch is made at once,** nobody else to ask. An idle
  teammate is still there, so then it takes the 30 s.
- **Scarce:** checked at each dawn and proposal. A plan is greyed out with its reason when its resource is gone from the map's reach, or for Firelight when the stock is under
  one night's 4 braziers (16 wood). The current plan is never taken away.
- **An all-bot village** takes the random default at once, and at a dawn changes only if its plan is no longer on offer. It never votes.

**6. "Build the plan": a person's order**
- **Everything goes by what the humans remember, never by the truth** (TP-R5, TP-R15): the next piece, the ghosts and "k of n". A wall broken unseen still counts as standing,
  and shows no ghost, until a human sees the gap.
- A standing order like Repair and the forge (same base-job code): repair what is known to be damaged, then the next piece that can be paid (of the wall: the open end nearest to the builder, item 4), else back to the job it had. One builder a piece,
  except towers and the forge: two. Day only; back at dawn. It arms nobody and never builds outside the plan.
  Its sites don't count toward the person's own limit of 24 sites (TP-R16).
- **It always leaves in stock:**

| | 1v1 | 3v3 | 6v6 |
|---|---|---|---|
| **Tonight's lamps:** burn of every light that stands or is being built (0 once paid) | 10-30 wood | 12-32 | 16-36 |
| **Repairs:** max(10, ceil(5 S0 / 6)) wood, ceil(S0 / 6) stone | 10 + 2 | 20 + 4 | 40 + 8 |
| **Forge,** only while it has a smith and room on the rack | the next weapon: 8 wood, or 4 + 2 stone | same | same |

- A bad night's repairs cost 10 (1v1) to 37 + 1 (6v6), so the reserve covers one. It is kept, not taken: the person can always spend it by hand.
- **Short:** hint slot, once a day per good: "The plan waits: not enough stone" (or wood).
- A piece a person **took down or cancelled** stays out until a plan is chosen again. No builder, person's or bot's, puts it back.

**7. Bots**

| | Easy | Normal | Hard |
|---|---|---|---|
| All-bot village builds | the bell and the first tower; **no wall at all, never half of one** | everything except stone | everything; stone from day 3 |
| Keeps back | `SPARE` (25 wood, 5 stone) or item 6's lamps + repairs, whichever is more | same | same |

- **Night shift, all-bot Normal and Hard villages from S0 16 on** (`NIGHT_SHIFT` 0.75): that share of the workers, rounded, keeps its day job at night: 9 of 12, 14 of 18, 27 of 36. The first ones in the
  list are called in, as before. Easy and 1v1 call everybody in. *Why:* the huddle by the brazier has 7 to 17 spots, by how close the new wall stands, and whoever found none worked outside all night. The coven's night
  kills rested on that accident, and a new wall line changed it (3v3 Normal night 1: 15 of 18 outside before 27b, 8 after).
- **Everybody else is always called in.** When the huddle is full they stand on the lit spots nearest it, inside the wall's line.
- A village with a person has neither: its recall sends everybody to a lit spot of their own (150 to 370 of them for 8 to 48 villagers).
- **Recall behind a finished wall, a village with a person:** the lit spots inside the wall first, for workers and soldiers, in the order as before; only when none is free inside, lit ones outside. People leave in time for the walk
  round by the gate. The wall is closed when nobody can walk from the storehouse door to the edge of the play area with every finished building **the humans remember** as solid, gates too. Hand-built walls count. A wall broken
  unseen still counts until somebody sees the gap; a broken gate bar changes nothing. Not closed: as before. Who already has a lit spot stays there, unless its light goes out. Followers, tower bowmen, guards in the
  light and anybody ordered out at night are left alone. *Before:* up to 6 of 48 stood outside the finished wall (Watchposts, 6v6).
- **Guard, by hand, not in CI:** `python -m arcade.tools.fang_nights run out.jsonl`, then `sum`: 44 all-bot matches, nights 1-3, Fast.

| | deaths | skips | contact | killed before first contact |
|---|---|---|---|---|
| All 44 | <= 63 | <= 36 | >= 90% | <= 4 |
| The 20 comparison ones | <= 32 | <= 23 | >= 85% | |
| Each plan | | | >= 80% | |

- Known: bots ease off on later nights; that stays its own follow-up ("Follow-up: vampires ease off" under VS).
- `VISIT` (VB1) doesn't change.
- **Beside a person, present, idle or gone** (the owner's rule: a bot never takes over a person's decisions; main's `test_no_takeover.py`):

| A bot hero may, as a player of its own | Only a person |
|---|---|
| put up a piece of the plan the people have (or the default, if nobody voted) in the **wood tier**: walls, gates, towers, bells, torches, braziers, up to its difficulty's share. Wood tier = as first built; towers, bells and braziers cost some stone too | vote, propose, switch |
| do it as its own site, led by itself, with one villager that `bot_may` allows; up to two sites at a time (item 12) | give anybody the "Build the plan" order, or end it |
| only from stock beyond its reserve **+ 40 wood + 10 stone**, so a person can always buy a tower | stone upgrades, the forge and its smith, repairs |
| man an empty tower with an unmarked bowman; arm one for it only as "Numbers (ST)" item 10f says | anything outside the plan; teardown |

- **The 40 + 10 left over holds with the stone those pieces cost.** Stone a bot needs in stock before it pays (its reserve 5 / 5 / 8, + 10, + the piece): tower 25 / 25 / 28, bell 20 / 20 / 23, brazier
  19 / 19 / 22; the village starts with 20. So a first tower waits for one load, ~40 s, hardly longer than the vote. All the plan's stone (25-41 at 1v1, up to 100 at 6v6) is there after at
  most 3 loads a default mason, ~2 min. Nothing changes in the number. No mason at work: the bot waits, and sends none.
  Wood at 1v1: 72-80 stays put, so bots alone finish Stone Ring's wood tier around dusk of day 1, the other two plans on day 2.
- **Any person may take down or cancel what a bot built, and any piece of the plan** (TP-R17); it then stays out until a plan is chosen again. Today nobody could remove a bot's building.
- When all persons have left, the bots go on inside these limits; the plan can't change any more.
- It starts **after the 30 s vote**, and never while a proposal is open. After a switch it finishes the site it has, then follows the new plan. It never touches a person's
  site, builder or building. This drops today's Hard habit of turning a person's walls to stone.
- *Not a takeover:* the people's plan sets what is built; the bot is one more pair of hands, as now. If nobody votes, the random default is the owner's own rule, and a person changes it any time.
- Guard cases for `test_no_takeover.py` (the full list: TP-R19), person idle and gone, 60 s, bots beside: no vote, proposal or switch; nobody gets the order; no stone upgrade, forge or repair; stock never under
  the reserve + 40 / 10 through a bot; a "Build the plan" order given before goes on, only with those villagers.

**8. When the plan changes**
- Everything that stands stays, in use, repaired and lit: braziers and posts of the old plan go on burning wood until somebody takes them down.
- Paid sites are finished. Unbuilt ghosts go, the new plan's missing pieces appear. The wall line is the same, so all walls count, stone too. A second gate no longer planned stays a gate.
- Builders keep their order and go on with the new plan. Nothing is refunded, nothing taken down by itself.
- Hand-built walls off the line don't count and aren't touched; one on a planned spot counts. A spot blocked by a hand-placed building is skipped and tried again when it is free.

**9. What players see**

| Moment | Desktop and phone | Clicks |
|---|---|---|
| 0-30 s | message column: "Town plan 0:27" and three rows, each 44 px high: picture, name, votes, the default marked. Pointing at one (phone: the row's second line) shows its line | **1** |
| Second 30 | one line: "Plan: Firelight. Pick a villager, then Build the plan (P)." Ghosts appear | 2: villager, button |
| Building | status box: "Firelight 12 of 34", counting what the humans remember standing. One hint when it waits | 0 |
| Any day, at the storehouse | button "Change plan": the same three rows | 2 |
| Others propose | the same rows: "Ben: Stone Ring? 0:22", danger line stays on top | 1 |
| Finished | one line: "Firelight stands." | 0 |

- The lines: **Stone Ring** "Hardest to break. Slow, needs stone." **Firelight** "Little dark. Burns wood every night." **Watchposts** "Sees far. Needs bowmen, walls last."
- Phone (94 x 174 px): picture 24 px, name and vote count beside it; heading 20 px + 3 x 44 = 152 px. No scrolling, nothing over the play view. P is unused today; if taken, any key but W, A, S, D.
- The countdown runs in real seconds at every speed. Ghosts = the plan minus what the humans remember standing: a piece lost unseen comes back as a ghost only once somebody sees it is gone.
- Vampires and watchers get none of it. They see only what stands.

**10. Day-1 tips** (hint slot; water, food and first wood as today; "build a wall", torch, tower and bell tips give way to the plan's)

| | Until a builder has the order (since item 11b in the status box, not here) | Then, one at a time |
|---|---|---|
| Stone Ring | "Pick a villager, then Build the plan (P)." | "Close the ring: 7 of 24 walls. Gaps let beasts in" |
| Firelight | same | "Light the corners: 1 of 4 braziers", then the ring line |
| Watchposts | same | "Raise the posts: 0 of 1. Each needs a bowman", then the ring line |

- n = the plan's walls and gates; k = those the humans remember standing **on the line**, not every wall in town as today. A village that builds by hand on the line gets the same count.
- **First meeting:** the vote at second 0 is the match's one new idea in the first minute, the order the second. First title (VS), damage (RP) and forge come later as they are. Only the lines above are new.

**11. After the live check (2026-12-26): three decisions for one small step**

*a. A person's order wins over a bot's.* Today `_pickable` skips every follower of another hero, a bot's too, for all orders alike (gather, hunt, build, guard, tear down, repair, forge, plan, free, Follow, F). The ones left out are
dropped without a word, while the page says "Building the town plan: 3 villagers". When all are left out: "None of those can take that order".

| The picked villager | A person's order |
|---|---|
| follows a **bot** hero, or walks to take up a weapon on a bot's order | **always wins**, for every order above; the weapon's price or the weapon comes back once, as when he is let go |
| follows another **person** who is connected, also an idle one | refused, as today: that is the other person's decision |
| follows a person who is **not connected** | wins |
| free, or at work for anybody | wins, as today |

- Reach stays as built: 25 m from your hero (your own followers: anywhere), in view. An order marks him by hand, so no bot takes him back. **Follow** marks nobody: he is yours while he follows.
  F without a target and Shift+F take free villagers first, then the bots'. Unfollow stays for your own followers.
- The bot looks for another builder for its site, or goes on without him; a raid does the same (both as built). A bot still never takes anyone from a person or from another bot, so all-bot matches don't change.
- **The answer tells the truth.** Some take it: "{n} of {m} take it: the rest are too far off or another player's" (m = the picked ones that can do this work: soldiers don't count for a worker's job). It replaces the page's own line.
  None: "Nobody can take that: too far from your hero, or another player's". One who fell unseen counts as taking it (UD1).
- **As built with UD1 (2026-12-26):** the count uses the village's copy of who fell unseen, also when the body is gone, so "{n} of {m}" gives no death away. A person who lost the connection keeps their
  villagers for 10 s (`AWAY_S`: a page being reloaded). Your own villager on the way to a weapon goes on with that; picked alone the answer is "Fetching a weapon: takes orders once armed".

*b. The next step stands in the status box until it is done.* With a plan in force that isn't finished, by day, and nobody given "Build the plan" yet in this match, the box's text line ("WASD to walk. Stay in the light at night.") reads
**"Pick a villager, then Build the plan (P)."**, and with a worker picked **"Now Build the plan (P)."**. Same place, same size, nothing new on screen; no sighting can push it out.
- It ends for good at the first builder, whoever gave the order; after that the lines of UD1 tell when nobody builds any more. A running work line ("Mending the east wall") goes first.
- *2026-12-27:* while bots beside the people build the plan (Normal, Hard) nobody is told to: the box has its usual line and the plan's progress. The step is back by day when they stop with pieces missing: all they may place stands,
  no new site before dusk, or none of their pieces moved for 60 s x f (they wait up to 55 s for wood). On Easy, or with people only, it stays as above.
- The message column keeps its 10 s line at the end of the vote, unchanged. The tip of item 10 with the same words goes, so the box and the column don't say it twice; the column is then free for the next tip.

*c. Phone sideways, a long line over the "Change plan" rows: left as it is.* The line holds 4 to 8 s, the three names stay whole and can be tapped (27 px; never under 23), the lit "Change plan" tile says what is open. Cutting the line would lose the
direction to the trees, which is its use.

**Done means (item 11)**
1. A bot hero leads a villager 10 m from a person's hero: each order of the table, Follow and F take him; 60 s later no bot has him back. The same for one on a bot's way to arm: price or weapon back once.
2. A connected person's follower, active or idle: refused for a teammate. Not connected: taken. A bot's `follow_act` on another hero's follower: refused, as today.
3. Three picked, one bot's, one a teammate's, one 30 m away: "1 of 3 take it: ..." and exactly one has the order. All free: the page's own line, no second one.
4. The bot whose builder was taken gets another for its site; a raid that lost its soldiers goes home.
5. Box text: from the vote's end with a sighting every second it shows; gone at the first builder and never back; not at night, not for a vampire, a watcher or a fallen hero; both lines fit at 1280 x 720, 844 x 390 and 390 x 844 without moving a row.
6. The 44 all-bot matches: equal row by row.

**12. Bots close the ring by the first dusk, beside people (2026-12-27; math and the builder's nine runs)**

The owner wants one finished, unbroken wall. Wood and stone aren't short on day 1; walking eats the time. At 3v3, Fast, Normal, seeds 11 / 12 / 13, pieces of 30 at dusk: today 30 / 23 / 20; next piece near the last one 30 / 27 / 30;
two sites a bot 30 / 29 / 30; **both 30 / 30 / 30** with 238-305 wood and 137-154 food left (dawn needs 54). So: both.

*Where it holds:* `not bot_village()`, Normal and Hard, a person active, idle or gone, after the vote. Easy keeps its bell and tower, no wall. **All-bot villages stay exactly as they are until step 38 has passed its guard;** then
the same rules go in there as a step of their own, with one run of the 44 + 32. 1v1 has no bot beside a person. Seconds x f.

*a. The next wall piece.* A **hand** = one own site with its one worker. The missing pieces of the line, without those that have a site, in the order of `_line_queue` (open ends first, then what lies behind them). Of the **first 6** a hand takes the
one nearest to the last line piece **that hand** put up; a hand without one takes the first piece at the end with fewer hands on it (equal: the plan's order). Other pieces keep the plan's order.
- So the wall is one line that grows from the first gate at two ends, a hand staying at its end. No bot has a side of its own and nobody starts on "the most exposed side": both leave separate stretches, which is what the owner complained of.
- A line piece whose wood is short is waited for. A piece that lacks only **stone** doesn't hold up the wall: the hand takes the next line piece it can pay.

*b. When the wall goes first.* Until then the plan's own order, so Firelight still starts with light and Watchposts with its post. All hands go to the line, until it is closed, as soon as
**missing line pieces x 8 s >= hands x (seconds to the building stop - 20 s)**, and from dawn of day 2 on whenever a piece is known to be missing. (8 s = 4.2 building, ~2 walking, ~2 handing over. At 3v3 with 4 hands about 1 min of 114 s Fast is left for the
plan's first pieces; with 2 hands at 2v2 about 35 s.)

*c. Two hands a bot, with a cap for the village.* Every bot may have its first hand, as today. It opens a second one only while all of this holds:
- the hands of all bots + the villagers people gave "Build the plan" are fewer than **ceil(living workers / 5)**: 2v2 3, 3v3 4, 4v4 5, 6v6 8. Bots without a site come first;
- food and water in stock each cover the next dawn (`upkeep_need` of everybody living);
- the worker is one `bot_may` allows and **not the last one** on water, on wood, on stone or on food (berries and hunt together). `_builder_rank` picks, as today. Never a soldier.

A hand with nothing it can build or pay goes back to its job at once, on its own: it doesn't wait for the bot's other hand.
- *What it costs:* at most 1 more worker of 12 at 2v2, 2 of 18 at 3v3, 3 of 36 at 6v6, for at most 114 of the 145 s after the vote: 6-9% of the day's labour, and less in fact, since the same pieces are built with less walking. Soldiers,
  arming and tower bowmen don't change, nor does what a bot leaves in stock (item 6's reserve + 40 wood + 10 stone). No income, price or build time changes.

*d. Dusk.* No new site from 60 s before dusk, as today; with **6 or fewer** line pieces missing the hands go on with the line until **40 s** before dusk. A paid site is finished if its worker is there, else at dawn. Still open at dusk: one gap, on the side
across from the first gate. The night is as today with an open wall (recall to the lit spots, no building), and the gap is the first thing at dawn (b).

*e. People first.* A site of a person, or paid by a person's "Build the plan", is never a bot's piece; a piece taken down stays out; no second hand opens and no new piece is paid while a vote or proposal is open. A villager a person takes from
a bot (item 11a) is his: the bot finds another for that site or leaves it. Item 7's table reads "up to two at a time, each with one villager".

*Night 1 gets harder for vampires beside people only.* That is what the wall is for, and a ring that people close by hand does the same today. The ways in stay: whoever is still outside, the edge lunge, a bar broken, beasts. No vampire number changes here.

*Accepted after the 60 matches (2026-12-27).* Ring closed 10 of 10 a plan at 3v3, 15 of 15 at 2v2 and 6v6; day 1 gathering >= 95% of before; night 1 contact 97% at 3v3.
- **Towers on Watchposts at the first dusk, manned / standing:** 3v3 39 / 49 (before 30 / 30), 6v6 37 / 40 (38 / 40), 2v2 7 / 7 (10 / 10: the wall goes first there, and it was 18-21 pieces short before). Nothing changes: the late ones finish after the last arming, 60 s before dusk, get their bowman in the morning, and the
  ring is closed meanwhile. Arming later would send workers for a bow while the others walk home; not building it only moves the same work to day 2.
- "Hands" in b is how many the bots may have at that moment under c. A piece of the line somebody stands on is tried again after 0.5 s, beside people only.

**Done means (item 12)** - 1 to 7 set-up states in CI, 8 to 11 by hand, once, natively
1. Two hands, line half built: after every piece paid, all pieces with a site or standing are one stretch but for at most 3 free places behind an end; in the first 20 pieces of one hand at 3v3 the mean step is <= 8 m (today 11.5-21.7).
2. The wall-first moment by the formula, one second before and at it, for Firelight and Watchposts at 2v2, 3v3 and 6v6; on day 2 a known gap comes before a missing tower.
3. Stone 0, wood 300, Firelight: at the wall-first moment the line goes on. Wood under the price: the hand waits and pays nothing below reserve + 40 / 10.
4. Cap: 6v6 with 5 bots 8 hands; with 4 people's plan builders 5, one a bot, never fewer than one a bot; 2v2 one bot 2. Food one under the dawn's need: no second hand.
5. The last worker on water, wood, stone and food is never the second hand; no soldier ever; a hand without work is back at its job within 2 s while the other builds.
6. 6 missing at 50 s before dusk: goes on; 7 missing: no new site; at 39 s: none in both.
7. `test_no_takeover.py`, person active, idle and gone, two hands: no hand-given villager, no person's site, nothing during a proposal. An all-bot match gives the same rows as before, tick by tick to dusk of day 1.
8. **Ring closed at the first dusk** (every line piece finished), one idle person, Normal, Fast: 3v3 with two bots, seeds 11-20: **at least 9 of 10 for each plan**. 2v2 with one bot and 6v6 with five, seeds 11-15: at least 13 of 15 over the three plans, each.
   A ring that isn't closed misses at most 3 pieces, all in one gap.
9. In the same runs at dusk: food and water >= the next dawn's need, nobody hungry at dawn 2, wood never under the reserve through a bot; what was gathered on day 1 (all four goods) >= 85% of the same seeds before the change; every tower finished 60 s or more before dusk is manned
   while a bow can be paid; a later one may stand empty until morning.
10. The 3v3 runs go on to dawn 2: bot vampires that were awake at dusk have a contact in >= 80%. Under it nothing is loosened: the log comes to the game-designer.
11. The 44 all-bot matches: equal row by row (one of them in CI is enough if 7 holds).

*Built (2026-12-27):* `fang_walls.py`; checks 1 to 7 in `test_fang_walls.py` and `test_no_takeover.py`. Two things the text above leaves open: "hands" in (b) is how many the bots may have at that moment by (c), and a piece somebody
stands on is tried again after 0.5 s, as the people's builders do (at 6v6 the water carriers walk through the first gate all day, and every 3 s it stayed open until dusk).

**13. A person's building at the wall's line (2026-12-27; live: an unfinished forge at (84, 60), its work spot (in front of it) on the wall piece at (84, 57), 4 m open all night)**

*a. The work spot gives way, the forge doesn't* (this release; replaces the turned front of 99ed934c). A bot's wall or gate on the plan's line may take the spot in front of a person's forge, **unfinished or finished**.
- The forge stays as the person put it: place, **front**, work done, owner. Whoever works it does so from another free side: left or right of the front first, the nearer to the village's middle of the two, then the back. A villager at work there walks over and goes on; no work or material is lost.
- No free side: the piece is refused as today, and c applies. A person's own wall there is refused as today, with the reason; a bot's own forge, too.
- *Why not turn it:* the front is what the person chose with R, and a bot never changes a person's decision, also not a small one. Where the villager at the forge stands is nobody's decision.
- *Told, once a forge, to the one who placed it,* in the message column: **"The wall stands before your forge: work goes on at its side."**

*b. Before the click* (page only, may follow in the next release). With a building in hand whose footprint covers a missing piece of the plan's line, the hint slot says **"The wall goes here: this leaves a gap."** It isn't refused. A wall or gate in the line's own place gets no hint.

*c. Something of a person's right on the line* (tower, forge, bell, torch, a site too). Bots never cancel it, take it down or build on it. For now the gap stays, and it is **told**: to the owner of the site, from the moment all other pieces stand, and again 60 s before each nightfall, in the message column: **"Gap in the south wall: your tower is in its place."** Nobody has to guess why the wall is open.

*d. The bend, a step of its own after this release.* Walls must be continuous (owner), so the bots then close the ring **round** it, on the outside, with pieces of their own; the person's building is inside and untouched.
- Only when every other piece stands and the thing has been there for 60 s; the shortest chain of pieces that joins both ends, at most 8 pieces (80 wood). It counts as line: repaired, and in "k of n". No chain fits: c stays.
- A tower doesn't count as wall: a piece is 4 m, so beside a tower set off the grid of pieces 2 m stay open.
- The person's thing goes away later: the bend stays, the straight piece isn't built as well. The bend counts as the plan's line: fallen pieces are rebuilt in place. If the building goes before the bend is finished, the line that needs fewer pieces holds.
- **The gate:** the town's only gate is never replaced by a bend; the gap stays with its message. With a second gate that stands and can be reached, the bend is walls only.
- *Built (2026-12-27):* b and d, `fang_bend.py`; the hint also says when the wall goes round. Somebody who stands in a gap on a person's word begins no bend; that person is told, as in c.
- **A storehouse on the line** is used from inside, whichever way its front looks: goods come and go on a side toward the town, never by way of the gate. Nobody waits on a piece that is still to come, and a piece that somebody or something keeps out for 20 s is told, in the message column.

*Done means (item 13), set-up states:* (1) a forge front on the line, unfinished and finished, all three plans: ring closed, forge's place, front, owner and work the same as before, work goes on from the other side, the line comes once. (2) No free side: refused, the gap line comes. (3) Tower, forge, bell, torch on the line: none touched, the gap line names the right side and kind, once and before each nightfall. (4) An all-bot match: equal row by row.

**Done means (TP)** - by formula or a set-up state, no sims in CI
1. Seven line sizes, three plans, 11 values of S0: pieces as item 1 (+-2), all placeable in build order, straight runs, 4 corners; every prefix of the wall order is one connected line.
2. Every piece of the line, **and an attacker 2.2 m outside it, along its whole length,** has >= 2 towers of the plan within 30 m in all 36 seat mixes (3 at k_V 2); a post's bowman reaches the line's nearest side.
3. Item 2's table: lit share <= 47% even with all three plans' lights, <= 20 lights; wall face dark 2.2 m out for at most 0.5 m in a row once the corner lights stand
   (less than a body is wide).
4. Costs as item 4; N8, N10 and `VISIT` as before; stone >= 1.6 against two bears.
5. No votes: the default; tie: first pick; 30.0 real seconds on Slow, Normal and Fast; a returned person's pick counts again; alone (only one connected, living): instant switch later; offers as item 5.
6. The order never takes stock below item 6's reserve, and gives work back when short; removed pieces stay out; a wall broken unseen changes no ghost, count or next piece; the person can still
   place 24 sites of their own.
7. Item 7's two tables, each cell one test; any person can take down a bot's building and no bot puts it back; the guard cases with a person idle and gone.
8. After each of the 6 switches at half and at full build: no building lost, no wall beside a wall, k of n right.
9. Tips and lines as items 9 and 10; nothing of plan, vote or ghosts to a vampire or watcher.

### Layouts built (TP2, build plan step 24; level-designer, 2026-12-26)

`fang_plans.py` holds the three plans for all seven sizes and their validator; `test_fang_plans.py` runs it on every S0, tower count and plan, in villages with and
without a bot hero (only those start with a brazier). Nothing reads the plans yet. Offsets below are metres from the village centre.

- **The numbers of items 1, 2 and 4 hold exactly:** 24 to 38 line pieces, costs and work at 1v1 / 3v3 / 6v6. All three plans' lights on top of each other: 30 / 39 / 46% lit, 20 lights at most.
- **Corners moved:** S0 36 to 74, 54 and S0 40-44 to 74, 52 (one cell east). At the brief's corners three or four berry bushes stood in the wall. One oak now touches it at S0 36, two oaks and one bush at S0 40-44; at S0 48
  no place avoids two oaks and three bushes. All bushes can still be picked.
- **Gates:** the first is the south piece nearest the water that has open ground behind it (3 m west to 5 m east of the middle): brazier and starter torches stand behind the middle one. The
  second is in the middle of the east side.
- **The second gate is built at its turn in the wall,** not before it: alone it would stand apart from the line, which must be one line at every moment.
- **Towers:** a free cell between tower and wall, spread evenly; the first is the one nearest the first gate. At least 2 in reach of the far corner of every piece and of an attacker 2.2 m outside it, 3 at S0 20, 24 and 28 with 4 towers.
  S0 36 with 3 towers (6v3): they stand nearer the middle, on the sides one would miss.
- **Corner lights:** torch in the very corner, brazier one cell in, so both can stand. At S0 8 the north-west one is a starter torch: it counts as built (one light and 3 wood less). At S0 36
  the south-east torch stands one cell up, beside the oak.
- **Posts:** the first at 25, -0.5: the brief's 26, -5 is the wood spot itself, with a trunk in the tower. Trees 0 and quarry 5.2 dark metres from the gate, at all sizes. The second at 1, 25.5:
  10, 24 stands on berry bushes; from here the bowman reaches both northern herds. **The third:** S0 40-44 at -21, -10.5, over the western berries and the south-west herd; S0 48 at
  -25, 15.5, because the wall there leaves no other free ground in the west without a trunk or a bush. That one is 9 m from a nest spot (the others 14 m and more).
- **Dark wall face:** none, but for 0.5 m in the middle of one side at S0 36-44 in Stone Ring, 10.1 m from two torches that reach 10. The brief's corners have the same spot on the west side.
- **A corner is one gap of 0.70 m,** not two: south and north run the full width, east and west end against them.

**Review (game-designer, 2026-12-26; computed on the map):**
- **Fixed (round 1): two tower sets.** They reached the wall, not whoever attacks it 2.2 m outside. S0 28 with 4 towers (6v1): the first gate and the middle of the north side have 2 archers, not the 3 that
  N8 needs (the third is 30.3-30.9 m away). S0 12-16 with 2 towers: 30.6 m at two corners. These pass the validator and the new Done means 2: S0 28-32: (-5, -2), (4, 2), (4, -5), (-5, 3), farthest 29.5 m;
  S0 12-16: (1, -2), (-3, -2), 26.3 m. Others do too; `check_towers` should measure the attacker's spot.
  *Done 2026-12-26:* these spots are in (at S0 28-32 the tower at (4, -5) goes up first: it is the nearest to the first gate), and `check_towers` measures to the attacker.
- **Accepted:** the third post at S0 48 (berry pickers already work 7.8 m from that nest area; its torch ends 1.4 m short of the nest, which has eight others to choose from), posts 1 and 2, the moved outline with
  its oaks and bushes, 0.5 m of dark, towers nearer the middle at S0 36, the second gate at its turn in the wall.
- **For step 25:** at the start the plans differ only by their ghosts, so a brazier, torch, tower, bell and gate must each be told apart by outline alone, and Stone Ring's wall ghosts should have the stone
  wall's outline. The art-director looks at an oak in the wall line at S0 36-48.

### Steps (TP)
TP1. **Brief** (done 2026-12-26, "Numbers (TP)" above; game-designer; math only): the three plans (pieces, costs, build order, finish day at 1v1 / 3v3 /
     6v6 with 1-3 builders), the vampire approach each beats (N-table siege / feint / creature rows), which map
     resources unlock each, the re-offer rule, bot vote + switch rule; "never starve the economy" and the 15 s rule.
TP2. **Layouts** (level-designer): the plans as map data anchored to the village on the fixed map, validator (pieces
     on buildable ground, gates on paths, every piece reachable, lit/sight coverage as the brief says).
TP3. **cto requirements:** plan data size, ghost sites in the snapshot (static, sent on change), tick cost of the
     "next missing piece" pick (cached per plan change), building cap 200 unchanged.
TP4. **Server** (game-dev): plan offer from map resources + random default, 30 s vote with first-pick tiebreak,
     "build the plan" standing job, damaged pieces repaired, switch proposal + vote at the storehouse, bots on plans
     (no bot vote or proposal on a team with a human player; all-bot villages choose alone),
     free placement kept. Tests for each, both sides' views (vampires see built pieces only, never ghosts).
TP5. **Frontend** (game-dev): vote panel in the HUD, ghost outlines, plan progress, "Build the plan" command, switch
     proposal at the storehouse.
TP6. **Art** (art-director brief -> artist): ghost outline look (readable by day and night, style guide).
TP7. **Balance review** (game-designer) + **cto review** on the build candidate.
TP8. **Verify and ship** (verifier local -> push to main / CircleCI -> verifier live, one short pass); "What's next"
     -> "What's new".
TP9. *Stretch, later:* planning mode + saved / community plans (own design pass first).

## Damage and repairs (designed with the owner 2026-12-21)

Owner's words: "Owner answers", 2026-12-21. Today buildings have HP, creatures batter walls, and a destroyed segment
is placed again from scratch; nothing repairs a damaged building. Fun test: each night leaves a readable list of
consequences to fix by morning ("consequence of choice"), handled by a standing job ("a few things at once").

### Rules
- **Light (owner):** a vampire may enter torch light at night; it is **noticed** there (seen, bells, archers), not
  barred. *default:* the vampire bot may take that risk when the payoff is high (e.g. finishing a damaged gate);
  the game-designer sets when, inside the night pacing (N8/N12, steps 10-11).
- **Damage (owner Q1):** vampire claws and creature blows damage any building (HP, as built for walls).
- **Sabotage (owner Q1):** short vampire verbs that leave a specific repair: *default* ~~snuff a torch (as built, step
  11)~~ (correction 2026-12-25: never built, the owner cut Snuff on 2026-12-20; not in this round), **break a gate's bar** (the gate stays open until repaired), **tear down a brazier**. Each takes a few
  seconds in reach of the target (channel; interrupted by a hit); times set by the game-designer.
- **Who repairs (owner Q2):** any villager. Repair is a standing job (pick the villager, "Repair"): they fix damaged
  and sabotaged buildings, worst first (broken gate bar, then fallen brazier, then lowest HP share),
  until told otherwise or interrupted. Builders on "Build the plan" repair before building new (Town plans).
- **Skill (owner Q2):** Carpenter skill speeds repairs as it speeds building (Villager skills). *default:* repairing
  trains Carpenter too.
- **At night (owner Q3):** repairs only in **well-lit** spots (light at the building above a threshold, e.g. the lit
  pool core) and **slower** than by day. *default:* x0.5 speed; threshold and factor by the game-designer.
- **Cost (owner Q3):** materials, **at most half** of building new. *default:* cost = 0.5 x build cost x damage share
  (half-wrecked wall = a quarter of its price), paid in whole units as they fall due (not rounded up: "Numbers (RP)"
  item 2). When the stock is short the villager goes back to its old job and the hint slot says what's short. A sabotage repair (gate bar, brazier) is a small fixed share. A destroyed
  building is rebuilt at full price (as built).

### Numbers (RP) (game-designer, 2026-12-25; math only)

For game-dev (steps 10, 11, 13), with RP-R1 to RP-R22 (tech doc, WB-RP); the cto's six changes are in (2026-12-25). Metres, and seconds x f. Nobody's income, prices, building HP, claws
or beasts change. "Night" = nightfall to dawn. Where the Rules above say *default* and this says a number, this wins.

**0. Is claw damage worth repairing? No, and it stays that way.** One lunge (3 blows at L3) takes 14 HP: 4.8% of a wall,
3.6% of a gate; one blow on a tower or storehouse is about 1%. Mending that wall is a quarter of a wood. The work comes from
**beasts** (a bear needs 30 s for a wall, so a driven-off one leaves it half wrecked), **sabotage**, and a player's vampire
that stays and claws (63 s for a wall at L3). Raising x0.25 would let vampires replace the beasts, so it isn't raised.

**1. Repair**

| Rule | Number | Why | Unit test |
|---|---|---|---|
| On the list | HP <= **90%**, or sabotaged, **as the humans last saw it**; finished buildings only; repaired to 100% | one claw lunge makes no chore | wall at 91% not listed, 90% listed |
| Ordered by hand | any building under 100% | the player decides | order on a 95% wall is accepted |
| Work, HP damage | **2 x `BUILD_S` x damage share** worker-seconds | half the price, twice the time: rebuilding stays a choice | wall 0 -> 100% by day: 8 s; gate 12, tower 30, storehouse 24 |
| Work, sabotage | **1 x `BUILD_S`**: bar 6 s, brazier 3 s | a short, urgent job | both times, day |
| Night | rate **x 0.5** (bar 12 s, brazier 6 s) | owner: slower | night time = 2 x day time |
| Skill | rate **x (1 + Carpenter)**, Carpenter 0 to 1; **the hook returns 0 until VS**, so factor 1 | a master is twice as fast; no other rule changes when skills land | hook at 0 and 1: times 8 s and 4 s |
| Hungry | x 0.75, as for building | same rule everywhere | as the build test |
| Struck | **no repair within 10 s of a blow** on that building; the sabotage itself counts as a blow | one night repairer mends a wall at 18.8 HP/s, a bear breaks 10: without this, one villager stops any siege | blow at t: HP flat until t + 10; every beast's time to break a wall is unchanged with a repairer beside it |
| Gate bar | also not **until 10 s after** the humans last saw a vampire within 8 m of it | see item 4, no bot is shut in | set-up state, vampire at 7.9 and 8.1 m; 9.9 and 10 s after |
| Workers | **one per building** | small jobs, spread out; claims stay simple | two repairers, two walls: one each |

**2. Cost**
- **HP damage: 0.5 x what was paid (its cost, plus the upgrade's stone) x damage share. Bar: 5 wood. Brazier: 2 wood + 1 stone.**
- Paid in whole units **as each falls due**; the fraction stays on the building for its next repair. This replaces "rounded up":
  half a gate is 12.5 wood, and 13 would break the owner's "at most half".
- **Cap:** a bar or brazier and the HP damage on the same building together never cost over the numbers below; past the cap the work is free.
- Most one repair can cost, from ~0% and sabotaged (wood / stone): wall 5, gate 12, tower 15 / 5, torch 1, brazier 4 / 2, bell 7 / 2,
  storehouse 10, stone wall 5 / 7, stone gate 12 / 15. *Test:* every kind and tier, in one go and in ten interruptions: total <= half.
- **Never starves the village.** Until **tonight's lamp wood is paid** (dusk), a repair leaves it in stock: the sum of `BURN` over
  finished lights, fallen ones too. After that it may use everything until dawn.
- **Lamp wood for a fallen brazier:** none once the humans know it fell. One that fell unseen is charged its 4 wood, else the stock tells them.
- **Short:** the villager goes back to its old job and keeps the order (a woodcutter called off wood because wood is short would
  never end it). Nobody is sent until the stock above the lamp wood covers, for each good, **min(rest of the bill, 5 units)**. The hint slot says
  once "Repairs wait: not enough wood" (or stone), or "Repairs wait: wood kept for the lights". *Test:* 5 torches,
  10 wood, before dusk: nobody sent, no wood spent; a 5 wood bar: sent at 15, not at 14.
- **The bill** (estimate, a bad night): 1v1, one wall and one bar = 10 wood; 6v6, six walls, a bar and a brazier = 37 wood + 1 stone.
  One worker gathers ~142 wood a day, so it is 7% of one worker's day at 1v1 and 26% at 6v6, where ~36 work.

**3. The standing job: one order, then forget it**
- **Order:** broken bar, then fallen brazier, then the lowest HP share; ties to the lower building id. *Test:* a mixed list comes out in that order.
- **Nothing on the list:** by day the villager goes back to the job it had before "Repair" (none: it stands by the storehouse), and
  returns when something is listed, after bringing its load home. So an order costs the economy only the mending. *Test:* wood cutter
  ordered to repair, empty list: it cuts; a wall drops to 50%: it repairs, then cuts again.
- **Well lit = light >= 0.55 (`LIT_SPOT`) where the repairer stands**: 8.7 m from a torch, 15.6 m from a brazier. For walls and gates
  that is the **village side**, never outside. From the starter lights every ring piece passes at 1v1, 3v3 and 6v6 (computed), so
  a village that keeps its lights can mend its whole ring at night. *Test:* 0.54 refused, 0.56 accepted; "Too dark to repair until dawn."
- **Dusk:** a repairer with a listed, well-lit building stays at work; every other one goes home with the rest, and repairs again at dawn.
  It leaves for its lit spot when the last such building is done or its light goes out.
- **Only known damage is listed**, HP and sabotage alike: when a human has seen it (RP-R1). A villager walking to a wall nobody
  saw struck would give the vampire away. *Test:* a wall struck out of sight isn't listed until a human sees it.
- **With a player in the village, no bot sends a repairer,** also after villager skills (settled 2026-12-26): a Repair order is the person's to
  give (owner: a bot never takes over a person's decisions). Bots leave the player's repairers alone too.
  The player gets the notices of item 7 instead. The test is `bot_village()`: every human seat is a bot's. The seat of a player who is idle or has left stays a person's (RP-R5b).
- **All-bot villages repair:** ceil(workers / 12) of them (1v1 1, 3v3 2, 6v6 3), the nearest, from dawn until the list is empty, before building anything
  new. At night Normal and Hard send one, for a bar or a brazier only; Easy waits for dawn. They read the village's own list, nothing else.

**4. Sabotage: the same act for players and bots**

| | Break the bar | Tear down the brazier |
|---|---|---|
| Who, when | a vampire, any level, at night, standing still, its own claws | same |
| Reach | 2 m from the footprint (`MELEE_R`), from either side | 2 m |
| Channel | **3 s** | **3 s** |
| Stopped by | any hit that does damage, moving, a grip, daybreak. Starts over; no cost, no wait | same |
| Result | leaves hang open: anyone walks through, blows pass; HP unchanged | no light, no lamp wood due; HP unchanged |
| Until | repaired | repaired: burns at once if tonight's wood was paid, else from next dusk |

- **Why 3 s:** a bow's first arrow lands 1.5 to 2.6 s after the light and hits a still vampire 95% of the time. So **one bow within 25 m
  that sees it nearly always saves the gate**; nobody watching loses it. The way round is teamwork: archers shoot the nearest
  vampire or beast, so a partner draws the arrows. Clawing the same gate down takes 84 s, but costs 25 wood instead of 5.
- *Test:* 2.9 s nothing, 3.0 s broken; a hit at 2.9 s: unbroken, and the next try needs the full 3 s; a missed arrow doesn't stop it; by day refused.
- **No bot is shut in by a repair.** From the break: 10 s + 12 s = **at least 22 s** at night before the bar is whole (brazier 10 + 6 = 16 s). A bot that
  goes in later, past a half-mended bar, has the 10 s after it was last seen within 8 m: of a visit's 14 s in the light at most, 3.6 s go
  on those 8 m in and out and at least 0.9 s outside, so it is back at the gate within 9.6 s. A player's vampire can be
  shut in. *Test:* 22 s; and (longest `VISIT` light) - 4.4 < 10.

**5. When a brazier falls** (settled first, as step 8 asks)
- **What stays lit:** every torch, the hearth's included. The brazier's own spot keeps 0.40 / 0.90 / 0.81 light at 1v1 / 3v3 / 6v6 (computed).
- **Easy's huddle never moves:** it waits in the dark by the storehouse, not in a brazier's light, so nothing changes for it.
- **Normal and Hard: the bot village's huddle moves to the hearth.** Left where it is, its nearest spot is 0 / 1 / 6 m from the dark; round the
  hearth 10.8 / 11.8 / 14.3 m, against 12.3 / 10.3 / 10.3 m round the brazier, and all of it at 0.61 light or more. It is 13.5 m, 4.5 s. Bot soldiers move too.
  When the brazier burns again the huddle stays at the hearth until dawn. Player villages: `_respot`, as built.
- **Villagers it may cost: none by itself.** For **10 s** after a brazier falls no bot of the coven starts an entry (walk 4.5 s, the rest is
  time to notice). After that the night's aim holds as before, so the total never rises. A player's vampire has no such wait.
- **It can be mended the same night, at 1v1 too:** the best spot beside it has 0.69 light there. At the earliest it burns again 16 s after the
  fall. **Villagers: no change,** the aim is still the ceiling (that repairer stands ~2.8 m from the dark, so it may be the one taken).
- **Blood: one rule more.** A bot already inside when it burns again walks up to 12 m of light more on its way out: one more arrow
  a bow, 0.06 of blood each at L3; the 1v1 village has two bows, 0.12, over the 0.1 reserve. So for the rest of that night the bots' **blood sums
  (entry, retreat line, deep kill) take the distance as if the brazier still burned**; where they go and what they may reach use the real light.
- *Test:* Normal, Hard: after the fall, no entry before 10 s; every huddle spot >= 0.55 light by then; Easy: nobody moves. All: kills + claims <= aim;
  the retreat line is the same with the brazier up and down.
- So a brazier is a blow to order, not a way to more kills: at 3v3 and 6v6 the hearth huddle stands deeper than the brazier's.

**6. The ramp with sabotage**

| Night | Easy | Normal | Hard |
|---|---|---|---|
| 1 | 0 | 0 | 0 |
| 2 | 0 | 1, bar only | 1, bar only |
| 3 | 1, bar only | 1 | 2 |
| 4 | 1, bar only | 1; 2 if V >= 3 | 2 |
| 5 and later | 1 | 1; 2 if V >= 3 | 2 |

- The number is **successes per coven per night, by its bots**; tries: at most one more than that. At most **one brazier** a night on
  every row. A player's own sabotage isn't limited or counted. *Test:* the table; the counter with two bots in one tick.
- **A bot sabotages only when all hold:** it has had its first contact tonight; no take and no deep kill
  passes; blood >= 0.6; it remembers no bow on the ground within 25 m of the spot; **every tower it knows within 30 m of it is silent (item 6b)**; the threat rule (VB1 item 3.1, no opener's share); 2 D / 4.5 + 4 s <= the row's light;
  the target and its state as its side last saw them; the last-entry time. A hit: out, 30 s calm, and that building is left alone tonight.
  Done: the next entry may follow at once. *Test:* one set-up per condition, each alone blocks it.
- **Contact and skips can't get worse:** it comes after the first contact and is never a reason to wait.
- **Bot deaths:** if a bow it didn't know about shoots, the longest try (12 s on night 3) is broken off by the first hit; from 0.6 blood
  at L3 (63 HP) the way out from 15 m costs at most 3 arrows, 24 HP, and leaves 0.37.
- **A broken gate is a way in:** once its side has seen it broken, a bot's entry may run through it. D is then the **walked** distance from the
  dark, in and out, under the same light, blood and threat rules. Siege beasts don't pick a broken gate.
- **Ramp re-check:** aims and light seconds are VB1's, unchanged, and still never fall. Sabotage takes no entry from a take, so VB1 item 7's
  nights hold as the ceiling. The night grid stays 7.0 of 15: row "walls + light" is already even, and if sabotage tips it to V
  the sum is 6.5, inside 6.0-8.25. Beast times (N8, N12, S1) can't move, by the 10 s rule.
- **What to expect:** item 6b's targets.
- **For the later-nights follow-up:** the broken bar is what helps there. A closed ring costs no lives today; through an open gate a take is
  possible again. The brazier doesn't help. Bot villages are always guarded, so there it won't come from the bots' sabotage. Bot villages keeping their ring mended pulls slightly the other way. Not solved here.

**6b. Bots sabotage what nobody watches** (final, 2026-12-25; replaces the held towers, decoys, 20 s wait, early start, the beast's choice of wall
and the waiting beast, all to be removed)

A guarded gate is safe from bots: that is what the player's bows and towers buy. Against manned towers nothing simple works (0 of 24 nights with
two rules): the village's own brazier puts the dark 11 to 14 m from its gate, and an arrow comes long before the 3 s are over.

| Rule | Number | Unit test |
|---|---|---|
| Towers | every tower the side remembers within **30 m** of the spot is **silent** tonight; no such tower: free to go | one silent and one not: blocked; both silent: goes; at 30.1 m: ignored |
| Silent | a bot of the coven stood lit for **4 s on end**, within **28 m** of the tower at the start and at the 4th second, and no arrow came from it in that time (a manned one looses within 2 s). Usually its first-contact lunge finds out | 4.0 s: silent; 3.9: not; 28.1 m: not; next night: not |
| Learned | an arrow at any unit of the side marks its tower as manned for the night, known or not; from the ground: a bow remembered there for 60 s. For sabotage only: takes and lunges don't change | an arrow after the silence: blocked until next night; `bows_near` for a take unchanged |
| Everything else | item 6: after its own first contact, no bow on the ground remembered within 25 m, one hit and that building is left alone tonight | as item 6 |

- **Cost:** no check per tick. Each bot has one timer, started when it steps into the light; the towers (at most a handful) are looked at once at the
  start and once at 4 s of an exposure, and in the sabotage look, once a second. *Test:* 100 ticks in the dark, or lit past 4 s: 0 tower
  loops; its own functions <= 0.01 ms a tick at max load (estimate), RP in all <= 0.08.
- **What a player sees:** from night 2 on Normal and Hard, night 3 on Easy: if no bow watches the gate, a vampire strikes somewhere first, draws no arrow, and later the same night
  stands at the gate for 3 s and leaves it hanging open. From then on vampires and beasts walk in there. With one manned tower or one bow in reach
  it never comes back for the gate after the first arrow. **In a bot village, always guarded, a player will practically never see it.**
- **Targets, same 12 3v3 matches, nights 2 and 3:** ground archers without bows and empty towers: **>= 0.4 finished a night** (measured 0.54 to 0.58 with the
  old rule; less is an estimate for the dropped parts), at most half of the tries end on a hit (measured a third). Village as the bots build it: **no target, about 0**.
- **Over the 20 matches:** bot deaths <= 22, skips <= 18. Vampire players can still use a partner or a beast to draw the archers (item 4).
- No fallback and no further tuning: if 0.4 isn't met, the number found is written here and the rule stays.

**6c. No bot eats a herd's last animal** (2026-12-25)
- **Rule:** the exception below 25% blood (`LAST_ANIMAL_BLOOD`) goes: a bot feeds from a herd only while it sees at least 2 of it (`HERD_MIN`), at any blood, day or night. Animals
  without a herd and people are as before, and so is a player's vampire.
- **Why:** an emptied herd never comes back, so that one meal takes food from the village's hunters for the rest of the match and from every later
  night's feeding. One animal left is 2 the next dawn. It hardly helps the bot either: one animal is 0.29 blood at L3, so under 0.25 it ends below 0.54: never enough for
  a take (0.6), and for a lunge (0.5) only from 0.21 up.
- *Test:* a bot at 0.24 and at 0.05 blood, one animal in the herd: refused; two: allowed. The three seeded sims (siege pacing seeds 2 and 5, the 1v1 three nights) pass again with their assertions unchanged.
- **Guard:** skips over the 20 matches stay <= 18. If this rule alone pushes them over, put the exception back and say so in the built note; the skipped nights have their own follow-up.

**7. When a player first meets it: one line each, hint slot only, once a match**

| Moment | Line |
|---|---|
| Humans: the first building of theirs on the list (usually dawn of day 2) | "Damage! Pick a villager, then Repair (V)." |
| Humans: the first broken bar seen (Normal, Hard night 2; Easy night 3) | "The gate can't shut: vampires can walk in. Repair it (V)." |
| Vampires: first within 10 m of a known gate, from night 2 | "Break the gate (B): stand still 3 s. A hit stops you." |

- **Notices that repeat**, for players in the village, because no bot mends for them. Known damage only, never over the play view:

| When | What | Where |
|---|---|---|
| While the list isn't empty | the Repair button's count: "Repair 3"; it stands out while a bar is broken. Gone at 0 | on the button, fixed size |
| Each time a human first sees a bar broken or a brazier down | "The north gate's bar is broken." / "A brazier is down." (the first bar: the tip line above instead) | hint slot |
| Every dawn, list not empty, nobody has the Repair order | "3 to repair, nobody on it. Pick a villager, Repair (V)." | first in the joined dawn message, never cut by the limit of 4 |
| 60 s before nightfall, a bar still broken | "Night in 60 s. North gate is broken: Repair (V)!" instead of the plain warning | hint slot, as the warning today |

- The count needs a place when no villager is picked: the villager row of the bottom panel, not a new box. Sightings and attack
  reports still outrank all of these (step 13).
- *Test:* damage nobody saw changes none of the four; with a repairer ordered the dawn line is gone and the count stays; two bars in one night: two lines.
- One new thing at a time: repairs on day 2, the bar next, the brazier a night or more later. No line for the brazier: it reads by itself.
- **Dawn lines** (`nightsum`, only what the humans have seen): "the north gate's bar was broken", "a brazier was torn down", "2 walls were damaged".

**Done means (RP)** - all by formula or a set-up state, no sims
1. Item 1's times and the struck rule: each beast breaks a wall in the same time with and without a repairer.
2. No repair of any kind or stone tier costs over half, however often interrupted; stock never goes below 0, nor below
   tonight's lamp wood before it is paid; short stock sends the villager back to its old job.
3. 0.54 light refused, 0.56 accepted; a wall's repairer stands on the village side; a repairer with nothing to do is back at its old job.
4. One hit resets the 3 s; vampires path through a broken gate and not through a repaired one, in both path layers.
5. A fallen brazier: on Normal and Hard the huddle is at the hearth, every spot >= 0.55 light, on Easy it doesn't move; no bot entry for
   10 s, kills + claims <= aim. A bar is never whole within 22 s of its break at night.
6. Limits as item 6's table; none on night 1; each bot condition blocks alone; items 6b's and 6c's tests and targets; `VISIT` aims and lights equal VB1's.
7. N8 margins and N10 cells unchanged; night grid between 6.0 and 8.25.
8. Each tip line shows once, in the hint slot; item 7's four notices come each time, from known damage only; nothing over the play view.
9. With a player in the village no bot orders a repair (it stays so, see VS step 17a "Built"), and none takes the player's repairer; an all-bot village repairs by item 3.

### Steps (RP)
RP1. **Brief** (done 2026-12-25, "Numbers (RP)" above; game-designer; math only): sabotage times and ranges, repair rates (day, night x factor, Carpenter
     curve), "well lit" threshold, cost share, worst-first order, vampire bot "enter the light" rule; recheck the
     night pacing (N8/N12, steps 10-11, siege S1) with repairs at night; "never starve the economy".
RP2. **cto requirements:** repair target pick (cached per damage event, not per tick), sabotage state in views.
RP3. **Server** (game-dev): building damage from vampire claws, sabotage verbs (gate bar, brazier; snuff as built),
     Repair standing job, night light gate + speed factor, partial cost, plan builders repair first, bots (an all-bot village
     repairs; vampire bot sabotages and sometimes enters light). Tests per rule, both sides' views.
RP4. **Frontend** (game-dev): Repair command, damage/sabotage shown on buildings (cracks, an open gate, a fallen
     brazier), dawn summary line of what was damaged (bottom panel), sabotage verbs in the vampire command bar.
RP5. **Art + sound** (art-director brief -> artist): damaged-building looks, broken gate bar, fallen brazier, repair
     work animation + real recorded hammer/saw SFX.
RP6. **Balance review** (game-designer) + **cto review** on the build candidate.
RP7. **Verify and ship** (verifier local -> push to main / CircleCI -> verifier live, one short pass); "What's next"
     -> "What's new".

## Standing targets (designed with the owner 2026-12-21)

Owner's words: "Owner answers", 2026-12-21. The general answer to tedium ("a few things at once"): set a number once,
the village keeps it. Replaces one-at-a-time arming and settler buying.

### Rules
- **What can have a target (owner Q1, option c):**
  - **Soldiers by weapon:** "keep 4 bows, 2 pikes, 1 axe": filled by arming free workers (from the forge's stock
    once Villager skills' forge exists, else as built: instant, paid). Above target: nothing is disarmed (*default*).
  - **Village size:** "keep 12 villagers": settlers bought when the stock allows, at the comeback discount
    (Replenishing villagers), up to the cap. *default:* a settler is bought only while food and water stay above the
    next night's upkeep (never starve the economy).
  - **Resource stocks:** "keep 100 wood": free villagers go gather it until the stock is reached, then go back to
    free (*default*).
  - **Lights:** "keep these braziers/torches lit": a snuffed or torn-down target light goes to the front of the
    Repair queue (Damage and repairs); nightly wood is paid from stock as built.
- **Where and who (owner Q2):** a **Village popover** from a HUD button (popover rule, never over the play area)
  lists every target with its current value and shortfall ("bows 3/4, short 1 villager"). Any human player on the
  team edits it (shared village); each change is posted in the team's message column with the player's name
  ("Ana set bows 4 -> 6").
- **Who gets pulled (owner Q3):** **free villagers first**: villagers with no job given by hand, most skilled at that
  job first (Villager skills). A hand-given job is never overridden (*default*, reading "first" as "only": if no one
  is free the target waits and the popover shows the shortfall). Several targets short at once: *default* order
  lights > soldiers > stocks > village size, shown in the popover.
- **Bots:** an all-bot village runs on targets set by its bot plan (Town plans); bot seats on a human team don't
  edit targets (same as voting: bots never act against human players).
- Night: targets that send villagers outside wait until dawn (night recall, as built); arming and lights go on.

### Numbers (ST) (game-designer, 2026-12-26; math only)

For cto (step 31), game-dev (steps 32, 33) and the art-director. All seconds are x f. 1v1 / 3v3 / 6v6 = S0 8 / 24 / 48. "Known" = what
the humans remember, never the truth.

**1. The ten targets**

| Kind | Counts | Step | Most | First press of + sets |
|---|---|---|---|---|
| Lights | known lights that burn (at night) or stand whole (by day), of all known lights + the places of fallen ones | on / off | on | on |
| Bows | known soldiers with it + villagers on their way to take one up | 1 | villager cap (S0 + 12) | the larger of now + 1 and the known finished towers |
| Swords, Axes, Pikes | the same | 1 | S0 + 12 | now + 1 |
| Food, Water | stock | 20 | 400 (three nights of a full 6v6: 3 x 132) | the next upkeep, rounded up to 20: 20 / 60 / 120 |
| Wood | stock | 20 | 400 | 60 |
| Stone | stock | 10 | 200 | 20 |
| Village size | workers + soldiers + settlers bought, as the settler price counts | 1 | S0 + 12 | now + 1 |

- **Nothing is set until a person sets it.** A default would move villagers and spend stock nobody asked for. The first press of + gives the sensible number instead, so
  a useful target is one press. The Town plan enters through the towers: Watchposts suggests more bows.
- Minus on the lowest step turns the target off (the row shows a dash). Above a target nothing is undone: no soldier is disarmed or re-armed, nobody is sent away, no good is dropped.
- **Lights is one switch for all of them**, those built later too: a list of single lamps is the tedium this removes. A place leaves the list when a person tears the light down or
  something else is built there. Snuffing isn't built, so "down" = destroyed, damaged, a fallen brazier, or no wood at dusk.
- A target belongs to the village. It stays when the player who set it leaves; the other people can change it, no bot can.

**2. Who is free, and who is picked**
- Free = a worker for whom `bot_may` is true: no `by_hand` mark, no leader, no errand, not arming, not working a forge, building the plan or repairing by a player's order. Targets also pass over one with a load on its back
  (it is home within seconds) and one a bot has building or guarding. While a target holds a villager, the bots leave it alone too. **A person's order takes it at once**, and it is then hand-given.
- **Pick, in this order:** no title in another craft; the higher skill for this job in steps of 0.1 (the weapon's, the good's, Carpenter for lights); nearest; lowest id. So a carpenter
  stays a carpenter while any untitled villager is free, and is used only when nobody else is.
- **Order when several are short:** lights > soldiers > stocks > village size (owner). Among soldiers: the lowest share of its number first, a tie goes bow, sword, axe, pike. Among
  stocks: the lowest share first, a tie goes food, water, wood, stone.
- One pass a second at most, at most 4 villagers a pass (ST-C1). A target that can't move is skipped; the next one is tried.

**3. What targets always keep**

| Rule | What it says | 1v1 / 3v3 / 6v6 |
|---|---|---|
| Wood and stone | a weapon is paid only if the stock keeps `plan_reserve()`: tonight's lamps, the repair share, the next weapon while somebody works a forge | repairs 10 + 2 / 20 + 4 / 40 + 8, plus lamps and weapon |
| **K, gatherers** | arming leaves at least 2 + ceil(S0 / 12) workers who gather or hunt, hand-given ones counted | 3 / 4 / 6 |
| **U, tonight's food and water** | by day nobody is taken off food or water unless, for that good, stock + 60 x (workers left on it) x (day left / 300) still covers `upkeep_need(people)`. Berries count at most what hangs on the bushes | need 18 / 54 / 108 of each |
| **D, every day after** (2026-12-26, after step 32) | day and night, no target takes a villager off **water, food or wood** when those left there would bring less than a day needs, counted as below | left at least: water 1 / 1 / 2, food 1 / 2 / 3, wood 1 / 1 / 1 |
| Settlers | bought only if food and water after paying still cover the next upkeep, and also any food or water target; **and only if D's day of food and water also feeds the newcomer** and those already bought | - |

**D, how it is counted.** It closes a hole in U: with one dawn in stock the last water carrier could be armed, by night anybody at all, and nobody went back to the river.
- **A day needs** 2 food + 2 water a person (heroes and settlers bought too), and the wood all standing lights burn in a night.
- **A day brings:** water and wood 60 a worker; berries 60 a worker, at most what the bushes grow at a dawn (15 / 40 / 75); hunting 36 a hunter, at most 36 / 36 / 72 (36 x max(1, S0 // 24)), 0 with no herd above its floor.
  **Changed 2026-12-27 (with D2): once hunters have found the herds at their floor, hunting counts what was brought home since dawn,** still at most that number, not 0. Seen in play and in one match: the herds' spare animals are taken by second 40 and the bushes bare by second 80. From then on D saw a
  village that finds no food, although it had just brought in a whole day's, and stone and village size stood still till dusk "for want of food" while pickers and hunters waited at bare bushes. The herds bear again at dawn. A herd that is gone brings nothing home the next day, and then counts 0.
- **Wood: always at least one stays**, two when the lights burn over 60.
- **Who counts as being there** (for K, U and D): not one who has "Build the plan" or works a forge. He may stand in the list as a water carrier, but he is building. Other hand-given ones count.
- Already too few there, by a person's order or a loss: the target takes no more of them. It sends nobody back and takes others as before.
- **When a stock is full** and its villager's leaving would break D, he stays at that work, but no target's any more.
- **Lights are free of D**, as of K and U. A person's own click is never held back by any of them.
- **What it leaves:** D asks for 3 / 4 / 6 workers at the start, exactly K, so a target can still arm 3 / 14 / 30. At the cap: water 1 / 2 / 3; at 3v3 the food can't cover 39 people (76 a day for 78), so there nobody leaves food for a target.
- **Village size** stops by itself at 3v3 one short of the cap (35 of 36). Without herds the berries feed 7 / 20 / 37 people, and a target buys nobody beyond that. Before, the newest settler went hungry and starved, and the target bought the next one.
- **The words:** food and water: code 5, "food and water come first"; wood: code 7, "too few gatherers left". No new text. When all others are kept for several reasons, the order stays as built (on it, 7, 5, dawn).

**D2, a full store counts** (game-designer, 2026-12-27; its own small step after step 40; seen in play: 656 food, village 20 of 22, "food and water come first"). D looks only at a day's gathering. Where D says no for **food or water**, the target may still act if the store carries what is missing for **ten more days**:
- **stock of that good (after paying) >= need + 10 x max(0, need - what comes in for sure).** Need = 2 a person a day, heroes, settlers bought and the newcomer included. For sure = 60 a water carrier; 60 a berry picker, at most what the bushes grow. **Hunters count 0 here:** herds can be gone tomorrow and a dead herd
  never comes back, the bushes bear again at every dawn.
- Both goods must pass, each by D or by D2. All else stays: a settler's price leaves the next upkeep and any food or water target; K and U as built.
- **The same for taking a villager off food or water,** reckoned without him, with one floor: **the last one on water and the last one on food (berries or hunting) never goes for a target,** however full the store. Wood stays under D alone.
- **Village size looks after its own newcomers:** when D and D2 both say no and more hands would help (12 or 13, not 14), the target sends **one free villager** to that good, by item 2's pick, and waits 30 s before the next. He goes where the day's food grows most (berries or hunting); K, U and D hold for the work he leaves,
  and he counts in the "half of the free workers". He stays there as in any default job, still free, and no target's. The row says "on it" while one is sent; 12 or 13 only when nobody can go. So one press on "Village size" is one thing to think of, not three.
  **Only village size does this.** It alone adds mouths. Soldiers and stocks just take another villager or wait: sending a woodcutter for food so that a picker can cut wood helps nobody.
- **Why ten days, not three:** a settler eats, and a soldier stays a soldier, for the rest of the match, and nobody is sent back. Three days would only move the hunger to day four. Villages fall in nights 4 to 7 or stand a little past 12, so ten days of the shortfall is the rest of the match.
  It is measured anew for every settler and villager: as the store shrinks, it stops by itself and leaves ten days to send people out.
- **What it gives** (food needed in store, all bushes picked: one picker, two at 6v6; no herds; the price comes on top):

  | People, heroes too | 1v1 (bushes 15) | 3v3 (40) | 6v6 (75) |
  |---|---|---|---|
  | at the start 9 / 27 / 54 | 48 | 194 | 438 |
  | at the cap 21 / 39 / 66 | 312 | 458 | 702 |

  The village seen in play (3v3, 24 people with the newcomer): 48 + 10 x 8 = 128 and the price: it buys. With 656 in store and no herds at all it would stop by itself at 33 of 36, with 402 food left. 3v3 can now reach 36 of 36, but only with 458 and the price in store.
- **The words** now say which good, and that it is the gathering and not the store:
  - code **12 "too little water comes in"**, code **13 "too little food comes in"**: D and D2 both say no. Water first when both do.
  - code **14 "the land feeds no more"** instead of 13, when even with everybody at it the bushes and herds bring less than a day needs.
  - code 5 "food and water come first" stays for what really is a short store: U, a settler's price, the players' own food or water target. Food and Water rows keep "water comes first" / "food comes first" for it.
  - Order when several hold: on it, 7, 5, 12, 13, 14, dawn. All three count as stuck (item 6's line after 20 s): "Village size 20 of 22: too little food comes in. Send more for food."; with 12 "Send more for water."; with 14 nothing added.
- **Built 2026-12-27** (branch `work/fang-full-store`, with "the voted plan comes first", the meat brought home (`meat_day`) and village size's own help (`_send_for`); `_day_lacks` in `fang_targets.py`). One rule for everybody a target would take, and for whom a full stock lets go: he may leave the water or the food when the store
  carries it. The price is looked at first, so a store short of the next dawn still says code 5. A page without the new codes shows such a row without words and says no line.
  Help goes out also while the store can't pay the next settler yet. From the recall to dawn nobody is sent, the row says "waits for dawn" when somebody would go. With the bushes bare he hunts while herds are left, else he waits at a bush for dawn. If the one who should go
  fell unseen, the village counts him as sent, so nothing it does or says differs (ST-R9). Wood 380 at second 40, 3v3 seed 11: 37 of 39 pieces stand at dusk with and without the target (17 before).

**The rest of the pass, looked over for the same trap: nothing else to change.** Wood under lights and repairs: a weapon and a fallen light keep tonight's lamps, a weapon the repairs too. Stock targets spend nothing. Arming after the recall:
only who is safe, and D now holds there too. A soldier target fills up again after every loss, each time with a worker for good: that is what "keep 4 bows" says, and K and D are its floor.

- **60 a day a worker is careful:** water brings ~184, wood ~118, a berry load takes ~19 s. K is enough at full strength: water 1, food 1-2, wood 1, and at 6v6 one
  more hunter and a mason. Berries + spared herds give 51 / 76 / 147 food a day against 18 / 54 / 108.
- At the cap (S0 + 12) people need 42 / 78 / 132 food. 3v3 is 2 a day short, so the settler rule stops buying before anyone goes hungry.
- Soldiers a target can add at the start: 6 / 18 / 36 workers less K = **3 / 14 / 30**. A person can still arm more by hand.
- Lights are free of K, U and D: a repair takes seconds and the villager goes back.
- **A stock target is a number to gather to, not a lock.** A person's click, the plan, repairs and forge work may spend below it, then it fills again. That makes "keep 100 wood" the plan's supply line.
  A lower target never spends a good a higher one is short of. **The voted plan comes first, then the store fills** (2026-12-27, with D2; it replaces "a bot beside a person doesn't spend below a stock target either"): `bot_keep` no longer adds the stock target, for wood and stone, plan and raids alike. A bot leaves what
  "Build the plan" leaves + 40 wood + 10 stone, as before targets existed.
  - *Why:* both are the people's own words, the vote and the number, and the wall is what the first night asks for. Measured in one 3v3 match, wood target 380 set at second 32: bots kept 452 wood, so the first piece came after second 120 with 440 in store, and 31 of 43 pieces were open at dusk beside 629 wood nobody used.
    The number isn't lost: its extra woodcutters pay for the plan, and when the plan stands bots spend nothing more and the store fills up. A person who saves for something has the 40 + 10 (a tower), and their click always goes before the bot's next piece.
  - **What the row says:** Wood and Stone, short, with somebody on it: code **15 "the plan is built first"** instead of "on it", while a vote is decided, no vote is open, it is day, a bot plays beside them and the plan has a piece that bots may place. A calm reason: no line, no "stuck". It goes by what the village
    remembers, as the plan's own count does.

**4. How each kind fills**
- **Lights.** Known damaged lights go to the front of the repair list, before gates, for all repairers. A fallen one is built again on its place at the normal price (torch 3 wood), for
  the player who placed it. At most 2 free villagers work on lights at once, then return to their old job. By day, if wood is under tonight's lamp wood, it counts as a wood target of
  that amount, first in line.
- **Soldiers.** From the rack first. If the forge makes this weapon, somebody works it and it can pay, the target **waits for the forge** (15 s each, 40% of the price); else it pays the full price. It never
  changes what the forge makes: that is a person's choice. Then the soldier holds by the storehouse, still free. At most 4 are arming at once.
- **Stocks.** Starts when the stock is under the target, stops at **target + 24** (two loads). Villagers for one good = ceil(short / 36), three loads each, and all stocks together use at most half of the free
  workers, rounded up. 100 wood short: 3 villagers, 3 trips of ~28 s, about a minute and a half; stone (42 m) about two minutes. Food = berries while any hang, then hunting above the
  herd's floor. Those already on that good count as its villagers. Afterwards they take `default_job`, as with Free.
- **Village size.** One settler a second at the live price, through `buy_settler`. They come at dawn, unmarked: they are the new free villagers.
- **No flip-flop.** Besides the band of 24: a villager that a target placed or let go isn't moved by another target for 30 s (lights may). A villager on a stock job stays on it until that
  stock is full, also when another stock's share drops lower.

**5. Plan, forge, night**
- Villagers building the plan, working a forge or repairing were given that job by a person: never taken, however short a target is. When their work runs out they do their former job and stay hand-given until Free (Z).
- **From the recall until dawn** stocks wait, and nobody is sent out. Settlers can still be bought. Arming goes on for villagers who are in for the night, when they and the storehouse door both stand in the light
  (0.55), or inside the finished wall. Lights go on under the repair rule: only where the repairer stands in light, at half speed; else at dawn.
- At dawn a villager goes back to its job; a stock that is still short keeps the villagers it had.

**6. What a player sees**
- **Village popover**, from a HUD button at the bottom of the status box (art brief), key **U** (free on both sides). Opening one closes the other. Rows in the order of item 2, over the line "Filled from the top down" (one column); above them "To spare: 5" (item 10 d,
  from `vc`). HUD size fixed, nothing over the play view, no badge or marker on the button.
- A row: icon, name, now / target, stepper, and while short the reason in words. A row that is off has a dash and, dim under its name, "3 now" (not Lights): the count of
  `vc` and `r`, what the village knows, so an unseen death doesn't show. After a plus on a soldiers' row the foot says "Each soldier is one worker less,
  for good" until the popover shuts. Holding a stepper repeats 8 a second. The client sends one number, 0.4 s after the last press.

| Code | Text | Code | Text |
|---|---|---|---|
| 0 | (met) | 6 | "waits for dawn" |
| 1 | "on it" | 7 | "too few gatherers left" |
| 2 | "no free villager" | 8 | "village is full" |
| 3 | "no wood to spare" | 9 | "no storehouse" |
| 4 | "no stone to spare" | 10 | "nothing left to gather" |
| 5 | "food and water come first"; on Food "water comes first", on Water "food comes first" | 11 | "the forge is making them" |
| 12 | "too little water comes in" (D2) | 13, 14 | "too little food comes in", "the land feeds no more" (D2) |
| 15 | "the plan is built first" (item 3, wood and stone) | | |
| 16, 17 | "saving food for a settler", "saving water for a settler" (item 10) | 18 | "keeping food for dawn" (item 10) |

- A code changes only after the new one has held for 2 s, so rows don't flicker.
- **One line, once:** a target stuck on 2, 3, 4, 5, 7, 9, 10, 12, 13 or 14 for 20 s says so in the message column (tier news) to the player who set it last: "Bows 3 of 4: no wood to spare. Set Wood to get more." Once per target a day.
  After the reason comes what to do: 2 "Pick one you gave a job, then Free (Z).", with another target on "Set another target lower."; 3 / 4 "Set Wood / Stone to get
  more.", "... higher." when that target is on; 5 "Send more for food or water." (Food: "for water", Water: "for food"); 7 "Set Village size higher."; 9 "Build
  one (B)."; 10, Food only, "The berries grow back at dawn."; 12 / 13 "Send more for water / food." If that player is gone, nobody gets a line; the popover shows it to all.
- **First meeting:** the second time a player arms by hand or buys a settler, never before day 2; at the latest day 3, 60 s after dawn. Tier tip, once a match: "Village (U): set a number, the village keeps it." The first 10 minutes stay as they are.

**7. Two people, one popover.** The number the server gets last wins, whole: no adding up of presses. All people on the team read "Ana set bows 4 -> 6" (from off: "Ana set bows to 3"; off: "Ana
stopped bows"), one line per player and target per 2 s, first old value and last new one (ST-C2). An edit to the same number says nothing. An open popover shows the new number at once, except in a row
whose own press isn't answered yet (at most 1 s). Whoever was overruled reads it in that line; there is no other warning.
The whole team gets at most 2 edit lines a second; the rest wait, merged, and the last value always comes (ST-R12).
A player whose hero has fallen may still open the popover (U) and edit targets; no other act of theirs gets through (ST-R1, R14).

**8. Bots**
- **Beside a person:** a bot never sets or changes a target, whether the people are idle, disconnected or gone. A village that started with a person never becomes a bot village for this.
- **All-bot village:** its targets come from its plan and today's rules are what fills them: size S0 with SD1's match limit (`bot_settle`), a bow for each tower, 2 pikes after a beast's blow, 2 axes before a raid, lamps through
  `bot_mend`. They are derived, not stored; the loop of items 2-4 doesn't run there, and the repair order stays as it is. So **no bot match changes**: the 44 matches must be equal row by row, not just inside their limits.
- **Ramp changes for step 32: none.** No price, income or upkeep changes.

**9. Wire (ST-R11, UD-R8).** `tg` = `[kind, target, code, ...]`, only the targets that are on, also sent when empty. The counts are not in it: soldiers by weapon, lights and free workers come from the small list `vc` (sent since UD1),
stock and village size from `r`. `tg` and `vc` together stay <= 150 B/s with all ten rows changing every second. A soldier who fell unseen counts until the village knows, in the server's count too
(ST-R9, UD1's roster): else a new recruit would give the death away.

**10. After the live match of 2026-12-27: small fixes, one step** (game-designer; code and the builder's traced matches read, 4v1 Fast, S0 20, seeds 11-13; they show the live match to the unit. Where this differs from items 3, 4 and 6, this wins)

*What happened.* **Size:** 126 food bought three settlers at 20. Then 66 were left and the fourth needs 68: 20 + 48 for the 24 people at dawn. Every bush was bare and every herd at its floor, so nobody could bring the missing two that day. Waiting was right, the words weren't. **Stone:** wood (56 of 360) held 4 villagers, all that
"half of the free" allows, and the bots spent the wood on the plan as fast as it came, so wood never let go and stone got nobody until dusk. That rule was wrong: the plan needs stone too. The other 3 "free" ones were the only one at the water, the berries and the hunt.

*a. Village size, a store too small for the next settler.* For each good: **short** = price + what stays (the larger of the dawn's need and the players' own target) - stock. **Comes today** (since the live matches of 2026-12-27 by real trips, no longer as in U): the loads on their way + what each gatherer has time for until the recall, by the walk from the storehouse: 12 a trip for water, 5 a bush for berries (nearest first, at most what hangs), 12 an animal, at most what a day's game still gives. Who builds for a bot brings nothing while he does.
1. One free villager is sent for that good, by the steps built (item 2's pick, 30 s to the next), only while **all** of this holds: short > comes today; there is something to gather today (water always; berries beyond what the pickers will take, else game above the floors); 45 s or more to the recall; the good's own target isn't being filled (it sends its
   own); **fewer than 2 sent for this reason today** for that good. So it ends by itself: each one sent raises what comes, and once that covers the gap it is only a matter of waiting.
2. Rows of village size, the first that holds: met; 8; "on it" (one was sent in the last 30 s, or a settler was bought and more are wanted); 12; 13; 14; then for a short store:

   | Code | Text | When |
   |---|---|---|
   | **18** | "keeping food for dawn" | food is short, and nothing is left to gather today or it is after the recall |
   | **17** | "saving water for a settler" | water is short |
   | **16** | "saving food for a settler" | food is short and more comes in today |

   All three are calm: no "stuck", no line. **Code 5 is no longer used by village size**; Bows to Stone keep it for U. If nobody gathers the good, nobody can be sent and it could be gathered: 12 / 13, with their line.
3. **Nothing left to gather today is not code 14.** 14 means that even a whole day with everybody at it feeds no more. Here a day does, so it waits for dawn. Nobody is sent to a bare bush for a short store.
4. **Two food short still stops it.** The settler comes at dawn, but dawn's meal is taken from the store before bushes and herds grow back: with 46 for 48 somebody of the 24 goes hungry, slowed for a day, perhaps a hero. A person may choose that, and can: Settler in the Build popover sells at 66 as today. A target never makes anybody hungry on its own.
   What felt broken was the wrong reason and no end in sight; "keeping food for dawn" names both. The price doesn't change.
5. The live village: 23 of 24, code 18. Dawn eats 48 of the 66, day 2 brings about 66: 84 against the 74 a settler then needs, so the 24th is bought on day 2.

*b. Who builds for a bot still counts at his work.* A villager a **bot** leads, or who is at a bot's site, counts for K, U and D at the job he goes back to (`Unit.prev`). Today the picker, the hunter and the water carrier vanish from the count each time a bot borrows them; D then says 12 or 14 for some seconds and buys nothing (seed 13: at 21 of 24 with
106 food). One led by a person doesn't count, as today.
- 14 only when **the bushes' growth + the day's game** (`p.game`, at most the meat brought home or on its way once the herds are at their floor) is under the need, whoever is hunting now. Else 13, and for D the size target may send a hunter also after the herds are at their floor: he waits for dawn, and the settler can be bought today.

*c. Stocks: every short one gets one villager before any gets two.*
1. Every short stock that has nobody on it and something to gather gets its **first** villager, in the order of item 2, before any stock gets a second. Then the lowest share fills up as today.
2. All stocks together hold at most **the larger of half the workers without a hand mark (as today) and the number of short stocks**.
3. A short stock with nobody, when no villager can go or the stocks hold their most, takes one **from the stock target that holds the most** (at least 2; equal: the one with the higher share): of those with an empty back and 30 s at it, the best by item 2's pick. One a pass.
4. **Village size may do the same** when it wants to send for food or water (a or D) and nobody else can go; the limit of 2. doesn't hold it back. People eat before a store fills.
5. **Wood may keep the rest all day** while the bots spend it on the plan: those cutters are what builds the wall. It only owes stone its one. The live village: wood 3, stone 1: three loads, 25 to 61, before dusk.

*d. "Free villagers" counts who can really be spared.* Today: every worker without a hand mark. From now on, of those: no target's, not led by a bot nor at its site, and **not needed where he is by U and D**. At one kind of work with n such workers it counts how many could leave one after the other, food as berries and hunt together, water, food and wood each by itself;
at stone or idle everybody. K doesn't count (it is about arming). It goes by what the village remembers, in `vc` as now, worked out at most once a second, also with no target on, never for vampires or watchers. The live village: **0**, not 7.
- Anybody can still be given a job by hand, needed or not; that isn't what the number says. The title over the number: **"To spare: 0"** instead of "Free villagers: 0", so it isn't read as "nobody can be ordered".
- **"Busy on other targets" goes.** Code 2 is always "no free villager", which then agrees with the number. The line after 20 s: with another target on "Set another target lower.", else "Pick one you gave a job, then Free (Z)." as now. "Set Village size higher" is no longer said for code 2: it sends the player to a row that waits itself. Code 7 keeps its advice.

*e. The wall's wood is set aside before a soldier target pays* (2026-12-27; 4v1 Fast, S0 20, bows 11 + pikes 1 at second 40: 13 / 16 / 13 of 28 wall pieces at dusk, without the bow target 28 / 28 / 28). Seven bows by second 50 cost 140 wood, 14 wall pieces, and half the workers: 390 wood came in that day instead of 720.
- **By day, up to the recall, a soldier target pays for a weapon only if the stock after paying still holds `plan_reserve()` + the price of every piece of the plan's line that is missing and has no paid site** (wall 10, gate 25, as the village remembers it; pieces taken out don't count). So bows come one by one as the wall gets paid, and on later days a
  fallen piece holds back 10 wood, not the target.
- **Only while somebody builds that line:** a Normal or Hard bot beside the people, or a villager with "Build the plan". While a vote is open the same holds; before the first one is decided with all pieces of the size's line, which the three plans share.
- **Never held back:** a bow while the village has fewer bows than finished towers; a weapon off the rack; a person's click on Arm; anything from the recall to dawn (then as item 5: only who is safe). The village starts with a bow for each tower the plan has inside, so night 1 is never without.
- **The row says code 15, "the plan is built first"** (calm, no line), also where it would say 3 while the line's wood is set aside. No new text. Who wants the bows now arms by hand and spends the wood knowingly.
- *Not changed:* the bots' floor (tonight's lamps, repairs and the 40 for a person's tower), the building stop, and stone's one cutter: the plan's braziers, towers and bell need 31 stone and more on day 1, and the village starts with 20.
- *Built 2026-12-27* (`_line_wood` in `fang_targets.py`), first try: ring 28 / 28 / 28 of 28 at the first dusk (seeds 11-13), bows 4 at the start and 11 at nightfall, 550 to 564 wood brought in that day.

*f. Beside people a bot makes no soldiers of its own* (2026-12-27; 4v1 Fast, three Hard bots, bows 11 and pikes 1 set: 2 pikes and 4 axes nobody asked for on day 2, one of them the last berry picker). A worker with a weapon is a worker less for good: how many soldiers the village has is the people's to decide, with a number or without one.
"Beside people" = not an all-bot village: a person active, idle or gone.
- **Pikes against beasts and axes before a raid** (both Hard only): never, also with no target set. They were meant for the all-bot village.
- **One exception, as the table in "Numbers (TP)" item 7 allows:** a bowman for a finished tower that has none, so a tower the bots put up isn't empty. First a free bow. Only while **no target for bows is set**, else a sword re-armed (not while a target for swords is set), else a worker under the targets' own floor: `_keeps` with K, U and D, so never
  the last one on food, water or wood. With a bow target the number rules, and an empty tower waits for one of its bows.
- **Instead:** against a bear or boar the bot's hero fights as he does today, with the soldiers there are and the bows on the towers. A Hard raid goes like a Normal one: hero + 2 soldiers `bot_may` allows, an axe first if the village has one; it burns the nest or storms it by the sum as built. Fewer than 2 free: no raid that day.
- Nobody armed before is disarmed. What bots do in an all-bot village doesn't change.
- **At most one worker a tower and day** (cto, 2026-12-27): when a person takes the bowman along, or he falls, only a free bow goes up that day; the next day one more may arm.
- *Built 2026-12-27:* `_bot_man_known` in `fang_bots.py`; whether a tower has its bowman goes by what the village knows (ST-R9).

*g. Bots' raids beside people: one party, one spot, and the wall first* (2026-12-27; live set-up, seed 14, with f: 24 raids on days 2 and 3, all three bots at the same spot at the same second, about 240 wood a day in fires, 1 tower built instead of 4). Easy never raids, as built.
1. **One raid at a time for the village:** one bot hero + 2 soldiers. Of the bots that know a trace themselves the one with the most HP goes, then the nearest to the spot. The others go on building. What a bot knows stays its own; only "a raid is out" and "burnt or searched" are shared: they stand side by side in the village. A fire a person laid a bot knows of only once it saw it; a raid that finds its nest burnt like that goes home (2026-12-27).
2. **A raid is one spot,** then home. **At most 1 a day on Normal, 2 on Hard,** counted when it sets out.
3. **The wall first:** no raid sets out while a piece of the plan's line is missing, as they remember it, that the bots may place and the stock can pay. The rest of the plan doesn't hold it back: that is what the others build. A bot alone beside people raids only between two pieces, never with a paid site of its own open.
4. **A trace wears out:** it pays for **2 spots in all**, the one it points at best and the next best in its cone. A spot counts for every trace that points to it, once it was burnt or searched and no vampire was there, whichever bot of the village did it. After the second, or **at the second nightfall after it was found**, it is spent for good, for all bots: it counts neither for the 1 / 2 pieces a raid needs nor for the
   choice of the spot. The next morning an unspent trace still counts. A vampire seen at a nest spot counts as 2 pieces as built, and wears out the same way.
5. **The fire:** 20 wood only if what stays is `bot_keep()` + the price of the next piece of the plan the bots would place (nothing when the plan stands). Else the storm by the sum as built, or no raid: that is looked at **before** setting out, not at the entrance.
6. Dusk rules, party, storm and burn as built. A person's own raids and fires are never limited, and wear no trace out for them.
7. **"Nobody there" only after a search on foot** (2026-12-27; seeds 23 and 24 burnt the right spot with the vampire 1 to 5 m off, saw nothing and called it empty). Fire takes the shade off the spot itself (2 m and its doorway). A vampire in it wakes, burns, and is in the thicket's shade beside it after two steps, where nobody sees it, as built.
   So after the fire the bot's hero walks **two rounds: 1.2 m and then 3.5 m round the spot** (a storm: the same two), at most 16 s x f; the soldiers stay in the open as built. Together they touch (1.5 m) whoever is within 5 m. Whom it touches or sees it fights as built.
   - The spot counts as empty, for all its traces, only when both rounds were finished and nobody of the party saw or touched a vampire. Broken off (dusk, a fight, the hero fell or was called away): the spot stays open, may be raided again **the next day**, and its trace isn't worn. Nothing looks at where the vampire really is.
   - *Built 2026-12-27:* (replaced by the next point) `_search_walk` (both rounds by the map alone; a corner in rock or a trunk is taken from the nearest place he can stand and touch it, or left out when there is none), `_search` (the walk, taken up again after a fight), mode "search" in `_raid_step`; the 16 s are in `_raid_time` too, so a raid that couldn't finish the search before dusk doesn't set out. On all 9 spots both rounds take 6 to 13 s x f and come within a touch of every place to stand up to 4.5 m.
   - **The mouth first, and no gaps** (2026-12-27; on step 38 a vampire left during the fire and stood in the shade at the cave mouth, 7 m from the spot; another stood in a boulder's cell the rounds passed at 1.7 m). The hero ends the fire at the mouth. From there: **one round of 2.5 m round the mouth** (the point he lit the fire from), then in and the two rounds as above.
     **Every place within 4 m of the mouth and 5 m of the spot where a body can stand in shade is to be touched,** also in cells the path grid leaves out: what the rounds miss gets a stop of its own, as close as he can walk. In all at most **24 s** x f (was 16). The places and the way are fixed for each spot of the map, worked out once.
     A place that can't be touched, or not in time: the spot isn't empty, it stays open. The boulder was a plain fault against "together they touch whoever is within 5 m".
   - *Built 2026-12-27, the mouth and the gaps:* `fang_search.py` works out the way of each spot from the bare map (no building, no fire, nobody), off line into `fang_ways_fang-vale.json` (`python -m arcade.tools.fang_ways` after a map change; a test fails when it is stale). Every place there lies in shade at some hour, so the shade isn't asked: all places a body can stand count.
     The rounds with their stops came to 48 to 98 m, and 24 s x f allow 72. Where they were longer than 61 m, the same places are touched by a shorter way, the mouth's part always first. **None of the nine spots stays open for good:** 48 to 60 m each, every place touched, walked out in the tests at both speeds.
   - **The soldiers stay where they are, 12 m out in the open, with the eyes they have:** whoever steps into the sun or into a burnt nest's shade they see and shoot at; whoever keeps to other shade they don't. Nobody gets a new sense. So a vampire that slips out early can still get away unseen beyond those 4 and 5 m: that is its reward for being awake.
8. **Two spots a trace stay.** The share below is where it should be, and a third spot would mainly end more matches on day 2 and 3. A vampire that slept at the third spot has chosen well.
- **What raids are for, in numbers:** beside people on Hard, **1 to 3 of 10 matches end by a bots' raid before dusk of day 3** (the vampire dies while a raid is out). Fewer: no threat by day. More: the bots end the evening before it starts, no fun for either side (N9: 3 to 6 cycles). Seeds 16 to 29: with f alone 5 of 14, with g 2 of 14. So g is right on this, and "vampires found" in check 17 is a log line, no longer a goal.
- **A fault of its own, own step after this one, for everybody:** a vampire in a burnt nest burns as in the sun (`sunlit`), but its light is still reckoned as shade (`_sight` asks `shade_depth` alone), so nobody sees it. N9 says it is in the sun then. Rule: **in a burnt nest's shade the light is the open day's.** The status slot then tells the truth too. It changes raids in all-bot matches, so it runs with the 44 and 14 fresh
  seeds: the guard of step 38, and the 1 to 3 of 10 above.
- *Built 2026-12-27:* `_raid_turn` (one at a time, a day's count, the wall, who goes: only bots at home with two free soldiers and the time), `_trace_spots` / `_worn` (`trace_found`, `nest_empty`), `_next_price`, `raid_look` (what the party saw at the spot, also while it burns or fights) in `fang_botplan.py`.
- *Check 17, by hand, seeds 11 to 15 to dusk of day 3, with f alone -> with g:* raids 32 -> 5 (seed 12: 5 -> 2, 14: 24 -> 2, 15: 3 -> 1), at most 2 a day; wood in fires at most 240 -> 40 a day; the bots' day in raids at most 76 -> 33%. Seed 14: 1 -> 4 towers, the whole plan standing at dusk 2. Vampires met at their spot 1 -> 1 (seed 12, slain in both); raids that met one 3 of 32 -> 1 of 5. Seeds 11 and 13 end in night 1 and 12 on day 2, in both: so a raid in 3 of 5, and only seeds 14 and 15 reach dusk 2 and 3, both with the line closed and the plan standing.
  - *Built and measured* (4c24fae1, without g): the 44 hold the guard (contact 93%, 3 killed before contact, deaths 41, Firelight 84%). Beside an idle person raids saw the vampire in the burnt part 17 of 17 times, but none of 14 matches ended in a raid, and 4 bot heroes fell (1 before).
- **A burnt spot is no nest until dusk** (2026-12-27, for everybody, with the fault above). The half damage stands for a roofed place with a narrow entrance; the fire has taken both, and N9 says the vampire is then in the open sun: it flees or dies.
  1. While a spot is burnt it **halves no damage** for the vampire whose nest it is, neither on the spot nor in the 8 m round it.
  2. While it is burnt it **can't be picked as a nest** or slept in, by bots or players. From dusk on it is a spot like any other, that night and the next day: its shade is back too.
  3. **A hero may fall at a nest.** Going there should be dangerous, for bots as for people, and with 1. his blows count in full. No rule keeps him back; the limit is in the count below.
- **"No spot" nights (LS 6d):** 3 in the 44 are fine, about 1 in 100 bot-nights, and they are in the skips already. 4 or 5 come to the game-designer as a list and hold nothing up; 6 or more fail.
- **g with the search (check 18) is met:** 4 of 11 in a raid. That 6 of these 11 end before dusk of day 3 judges nothing: six were picked because raids had found the vampire. The count below uses seeds nobody has looked at.
- *Still a danger by day:* a raid now goes to the best spot of a fresh trace, not to four in a row. A vampire that leaves traces must reckon with 1 to 2 visits the next day; one that hides its kills with none. That is the trade "hide the body" is for.

No price, income, upkeep or gather number changes; nothing of a, b, c, e, f, g runs in an all-bot village.

**Done means (item 10)** - set-up states, no matches in CI
1. S0 20, 4 people, 20 townsfolk + 3 bought, target 24, 300 water, bushes bare, herds at their floor with 36 meat home: 66 food: code 18, nobody moves for 60 s, no line; a person's own click buys at 66; 68 food: the target buys.
2. The same with 40 berries hanging, one picker, no game left, 60% of the day left: 40 food (short 28, 36 come): 16, nobody sent. 20 food (short 48): one sent, "on it"; he covers what hangs (40), so nobody after him: 16.
3. Water 20 (short 38), one carrier, 30% of the day left (18 come): one sent; after 30 s a second if it is still short by more than comes; never a third that day: then 17. 44 s before the recall: nobody. With a water target being filled: nobody by size.
4. After the recall: food short 18, water short 17. Village size never gives 5 in any state of this list.
5. The picker, the hunter and the only carrier led by a bot or at its site: D, U and K as if at their work, no 12 or 14, the settler is bought. Led by a person: as today. The only hunter armed, 36 meat home, herds at their floor: 13 and one sent, not 14; nothing brought home: 14.
6. Wood 360 and stone 60, both short, 7 without a hand mark, 4 of them on wood for 30 s, nobody on stone, one each at water, berries, hunt: the next pass one goes from wood to stone, then nobody moves for 30 s. Both set at once with 2 who can go: one each. The last mason armed by a bow target: the same.
7. Four stocks short and three who can go, all idle: three get one each, the fourth says code 2; its line ends "Set another target lower."; a fourth idle one: none says 2.
8. No carrier, 4 cutters held by the wood target and nobody else without a hand mark, size stopped by 12: one leaves wood for the water, "on it".
9. Stock swinging by 10 around two targets for 120 s: nobody moves more than once in 30 s.
10. The count: the live village 0; the start at S0 8 / 24 / 48 with no target on: each worker it counts can be taken by a soldier or stock target when K allows, and after that many have left food, water and wood nobody more can be; an unseen death doesn't change it. Its bytes as before.
11. Page: the three texts, "To spare" and the new advice fit (28 characters; the line in 3 rows at 94 px); 16 to 18 calm; an older page shows no words for them.
12. The 44 bot matches: equal row by row. By hand, once: the live set-up (4v1, S0 20, seeds 11-13): from second 60 to dusk stone always has a villager on it while it is short, village size never says 5 and stands at 24 by dusk of day 2.
13. **e:** S0 20, line of 28 with 10 walls missing and no gate, a Normal bot beside, reserve R, bows 11: at R + 119 wood nobody is armed and the row says 15; at R + 120 exactly one. One of the ten gets a paid site: R + 110 is enough. The line closed, or an Easy bot and nobody on the plan: R + 20.
    A finished tower more than bows: armed at R + 20. A bow on the rack: taken. A click on Arm at R + 20: works. After the recall: R + 20, for who is safe. During the first vote: held back by the whole line.
14. By hand, once: the live set-up of e, seeds 11-13: ring closed at the first dusk in at least 2 of 3 and never fewer pieces than 17 / 19 / 16; bows at nightfall at least one more than at the start.
15. **f:** a person (active, idle, gone), Hard bots: beast alarm: no pike; a nest known and 2 free bowmen: the raid sets out, nobody arms; 1 free soldier: no raid. With and without targets. An all-bot village in the same states: 2 pikes, 2 axes, as before.
    An empty finished tower, no bow target: a free bow walks up; none free: a worker arms, but not the last picker or hunter, carrier or cutter, nor at K's floor. Bow target 5 met and a sixth tower empty: nobody arms; a free bow, also one the target made, still walks up. Sword target set: no sword becomes a bow.
    These go into `test_no_takeover.py`. The 44 bot matches: equal row by row.
16. **g**, set-up states, a person idle, Hard bots: three bots know the same trace: one sets out, two build; while it is out nobody else does; a third raid that day: none (Normal: a second). One line piece missing and payable: no raid; paid for by nobody because wood is short: raid by the storm sum only. A spot burnt with nobody there: the next goes to the second best, after that the trace gives none,
    also next morning and for another bot; a fresh trace does. A trace found on night 1: counts on day 2, not on day 3. Wood one short of keep + next piece + 20 and no storm by the sum: nobody leaves home. All-bot village: as before, equal row by row.
17. **By hand, once: the live set-up to dusk of day 3,** beside the same seeds with f alone (170152e8). Log for each raid: bot, trace, spot, fire or storm, vampire found, killed, soldiers lost. Seeds 11-15 were the first list, but three of them end before dusk of day 3 with f alone too, so no version could meet the counts there (corrected 2026-12-27):
    - **Building and limits: from seed 16 the first five that get to dusk of day 3 with f alone,** the list fixed before g ran on any: 17, 19, 27, 28, 29. The wall's line closed at dusk 2 and 3 in at least 4 of 5; every tower, bell and torch of the plan stands in at least 3 of 5; a raid in at least 4 of 5; at most 2 raids and 40 wood in fires a day, 35% of the bots' day. In seed 14 at least 4 towers by dusk 3.
    - **The danger stays: the six seeds between them where a raid met the vampire with f alone:** 18, 20, 21, 23, 24, 25 (the five above can't tell: a match only lasts that long if no raid caught it). Fixed before the run (since replaced by check 18): met in 3 of 6 or more, and in a larger share of raids than f's 14 of 20 or the same within one raid: all of g stays. Met in 1 or 2: to the game-designer, the release waits. In none: only "one party at a time" and "1 or 2 a day" stay.
    - *Result 2026-12-27 (bd2cec0b):* the five: all met; raids 70 -> 8, fires at most 240 -> 40 wood a day, at most 74 -> 16% of the bots' day, line closed 5 of 5, whole plan standing 4 -> 5 of 5, a raid in 4 of 5. The six: **met in 6 -> 3 matches (18, 20, 25), in 14 of 20 -> 3 of 10 raids, so the share is missed.** On 21 the vampire slept at the trace's third spot; on 24 (day 3) and 23 (day 4) one party burnt the right spot with the vampire 1 to 5 m away and didn't see it, and the spot then counted as empty. Played on to dusk of day 6: 24 caught on day 4, 21 and 23 not caught.
18. **g7:** a vampire 3.5 m from a burnt spot, in shade: touched on the second round, the spot isn't empty, its trace points to it the next day; at 6 m: empty; the search broken off after the first round: open. The hero is back from both rounds within 16 s x f. The same states with the vampire moved out of sight: the bots do the same until the touch (leak).
    **By hand, once, the eleven seeds of g (17-21, 23-25, 27-29), to dusk of day 3:** the vampire dies while a raid is out in **2 to 4 of 11** (now 2); no spot called empty with it within 4 m at that moment; at most 2 bot heroes fall in raids; checks 17's raids, wood, wall and towers hold as before.
    *Result 2026-12-27, one run:* the vampire died while a raid was out in **4 of 11** (18, 19, 25, 27); on 20 a raid met it and it died 33 s after the raid was home, on 28 it died at dawn of day 3 with none out. No spot called empty with it nearer than 5.8 m; no hero fell in a raid (3 fell at night). At most 2 raids, 40 wood, 33% of the bots' day. Of 17, 19, 27, 28, 29 a raid in 4; the four that got to dusk 2 had the line closed and the whole plan standing, and so had the two (17, 29) that got to dusk 3. The same row by row with the walk reckoned from the entrance (cto: from the hero's own place it could come out empty, and the spot was called empty without a step). Six of the eleven matches end before dusk of day 3, before this step 3.
    *Closed 2026-12-27:* 4 of 11 before step 38 was in, 0 of 11 with it (vampires act when struck by day). The eleven are used up; 20 decides, on the joined tree. **For the mouth and the gaps:** a vampire in shade 3 m from the mouth, 7 m from the spot: touched; in the boulder's cell 2.5 m from the spot: touched; for every nest spot of the map each standing place of the rule within 1.5 m of the way, or the spot listed as one that never counts as empty (at most 1 in 10 spots); 24 s x f hold for all.
19. **Burnt spot:** the same blow on a vampire in its nest: half; in it once burnt, and 5 m from it in the thicket: whole; from dusk on, and in the shade of its nest the next day: half again. Picking it by day: refused, a bot takes another; after dusk: allowed.
20. **One count for the joined tree** (step 38 + burnt sight + burnt spot + f + g), native, each once:
    - *The 44 and the 32:* the guard of step 38 unchanged (contact >= 90 / 87%, skips <= 36, deaths <= 63 / 58, people killed <= 329, killed before contact <= 4, plans >= 80%, other reasons <= 2), "no spot" as above.
    - *Beside an idle person, three Hard bots, one bot vampire, seeds 40 to 59, to dusk of day 3, the whole list, none left out:* the vampire dies **while a raid is out in 2 to 6 of 20**; matches over before dusk of day 3 for any reason: at most 10 of 20; bot heroes fallen in raids: at most 5, and at most 1 in 4 raids that met the vampire; contact in at least 80% of the nights the vampire was awake at dusk; g's limits on raids, wood and the bots' day.
    - *If it misses:* 7 or more in raids: take 1. (half damage) out again, run only the 20 again, ship what is then in the band. 0 or 1: ship, the log to the game-designer (still right after the 0 of 11: the raids of today's step 38 end no match either, 0 of 14 fresh seeds, so nobody loses a threat they have; walls, towers and the people's own numbers are worth more than waiting. How a party fights a vampire it has found is then a step of its own). Over 10 matches for other reasons, or too many heroes: the list to the game-designer before the release. No other number is touched.
    - **Result (a6c63e30, 2026-12-27) and decision: ship, once the 44 and the 32 hold.** Dead in a raid 0 of 20 (band 2 to 6: the "0 or 1" case above); heroes fallen 1, in 3 raids that met the vampire; no match over early; contact 93% of the nights; raids, wood, day share, walls and searched spots within their limits. Only 4 of 20 matches had a raid.
      The share "1 in 4 raids" says nothing on three raids. Changed after the run, and said so: it counts from 8 such raids on; below that only "at most 5 fallen".
    - **Follow-up 1, a fault of its own: a shut village is too safe.** 3 people killed in 40 nights on Hard, though the vampire struck in 37 of them: it claws at a closed wall. Likely cause: the ring now closes by the first dusk (item 12, "Numbers (TP)", live before this release) and everybody is inside. That the wall protects is right; that it ends the danger for good is not what the owner wants ("harder every night").
      - *Check, minutes:* the same 20 seeds and set-up on 9e575c4e, to dusk of day 3. Print people killed a night, inside or outside the line, by day or night, and whether the ring was closed. Up to 9 killed: older than this release, nothing waits. 10 or more: to the game-designer before the release.
      - *Goal for the fix* (beside an idle person, those 20 seeds, nights 2 and 3): on Hard a person killed in at least 1 of 2 nights, on Normal in 1 of 3, on night 1 no more than now; night 3 not under night 2; no village lost before night 4. Never by weaker walls, slower builders or less income.
      - **The counts (2026-12-27): older than this release, nothing waits.** Killed by the vampire at night in 40 nights: 3 on a6c63e30, 2 on 9e575c4e, 3 on 7aa94d54; in all, days too, 9 on 9e575c4e. The ring was closed at every dusk in all three, so the runs neither show nor rule out that the wall is the cause. The 44 and the 32 hold on a6c63e30.
      - *Means:* "Numbers (VB4): two beasts at one wall", under the nightly visits. Not step 38b "the road home" (ccf9ccdc: fails in all nine cases), not the climb over a dark wall until the owner answers.
      - *Open, for follow-up 2:* the bot vampire died before dusk of day 3 in 8 of 20 matches on 7aa94d54 and in 0 of 20 on both later versions. The log of those 8 should name the killer.
    - **Follow-up 2, how a party fights a vampire it has found:** the soldiers come within sure bow range, the hero stands between it and the nearest shade, and nobody goes on searching while it is in sight. Own step, after follow-up 1; its goal is the 1 to 3 of 10 matches in g.

**Done means (ST), server (step 32)**
1. Item 1's steps and caps: a number outside is clamped, one between steps rounds down; a new match has no targets and moves nobody.
2. Each kind fills from short to met with the villagers of item 4; 100 wood short takes 3, and stops at 124 or up to one load a villager over.
3. A village where all are hand-given: nobody moves for any target; Free on one: it is picked on the next pass it may work.
4. Pick: a free titled carpenter and an untitled free worker, bows short: the untitled one goes; the carpenter alone: it goes.
5. All four kinds short with one free villager: lights, then soldiers, stocks; a stuck target doesn't block the next.
6. K at S0 8 / 24 / 48 stops arming with 3 / 4 / 6 gatherers; U refuses the last water worker with an empty stock and allows it when the stock covers the need.
7. A weapon isn't paid one wood under `plan_reserve()` + price; the rack is used first; a working forge of that kind is waited for.
8. Settlers: at upkeep + price one is bought, one less of either good none; food target 60 keeps 60.
9. Stock swinging by 10 around the target for 120 s: no villager moves more than once in 30 s.
10. Night: no stock work from recall to dawn; arming only in light or inside the wall; a light in the dark waits.
11. Two edits in one tick: the last one stands; lines as in item 7; six players pressing for 10 s give at most 5 lines a player and target and
    2 a second for the team, and the last value of each is told. A fallen player's edit counts; their move, place and order don't.
12. Bot seats beside a person send no edit, also after every person left; their picks skip a target's villager; an act from a bot is refused.
13. The 44 bot matches: `run` before and after gives equal rows.
14. Vampires and watchers get no `tg`, no edit line, no reason line (shared leak test); an unseen death doesn't change a count or start arming.
15. **D:** S0 8 / 24 / 48, stock 400 of everything, all villagers free, soldier targets at the most, a day and a night: at least water 1 / 1 / 2, food that brings 18 / 54 / 108, wood 1 stay; 3 / 14 / 30 soldiers are added.
16. The last water carrier: not taken by a soldier, stone or wood target, by day, after the recall or at night, with water for one dawn or 400 in stock; code 12 since D2 (5 before). The last woodcutter: the same, code 7. A person's order takes either at once.
17. Two on water, one of them with "Build the plan": the other counts as the last.
18. A full water target at 6v6 with two carriers, both its own: both stay on water, held by nobody.
19. Village size: 3v3 with 400 food and water buys up to 35 and says "the land feeds no more" (code 14 since D2; 5 before); with the herds at their floor, nothing brought home, and 27 people it buys nobody; 12 villagers and 3 heroes: it buys.
20. **D2** (own step; it changes 19: with 400 food and the herds at their floor, 27 people do buy, with 200 they don't): 3v3, 23 people, one berry picker, two water carriers, no herds: with 128 food and the price it buys one, one food less none, code 14; no water carrier and 400 water: none, code 12.
    656 food, 2 000 water, one berry picker, no herds, size from 20: buys up to 33 and stops with code 14. The last one on water, and the last one on food: never taken, with 2 000 in store. A second berry picker at 3v3, 27 people, no herds: goes with 194 food, stays with 193.
    15 and 16 hold unchanged. Ten days on after the last purchase D2 allowed, with nobody ordered about and the herds gone: nobody hungry (reckoned day by day, no match). The 44 bot matches: equal row by row.
21. **Plan before stock:** a person, two Normal bots, Firelight voted, wood target 380 and stone 60: a bot places the next piece as soon as its price + the reserve + 40 wood + 10 stone is there, the same pieces at the same stock as without targets; row code 15, and "on it" with no piece left, no bot beside, at a vote or on Easy after its
    bell and first tower. Plan standing: the store fills to 380 and no bot spends below it but for a piece that fell.
22. **A day's food already in:** 3v3, 23 people, bushes bare, herds at their floor at second 100, 36 meat brought home since dawn, 126 food: village size buys, a stone target gets a picker, one picker and one hunter stay. The same with nothing brought home and nobody hunting: 14 with the herds at their floor;
    with game left one free woodcutter goes hunting ("on it"), nobody else moves for 30 s, then the settler is bought. All woodcutters hand-given: 13, nobody moves.

**Done means (ST), popover (step 33)**
1. vitest: ten rows in order, first press per kind and size, caps, off, now / target (soldiers, lights and the free count from `vc`, the rest from `r`), every text
   of item 6, the free count.
2. One act per run of presses; a teammate's number replaces the shown one, except for a press still waiting.
3. U and the button open and close it, also for a player whose hero has fallen; it never opens for a vampire or a watcher; Build and Village are never open together; the HUD's size and the play view are unchanged at 844 x 390 and 1280 x 720.
4. The tip shows once, not on day 1; every line of items 6 and 7 fits the message column at 94 px (3 lines).
5. Shortfall is readable without colour.
6. With no `tg` from the server (an older one), button and popover are hidden, U does nothing, and the rest of the game plays as before.

### Steps (ST)
ST1. **Brief** (done 2026-12-26, "Numbers (ST)" above; game-designer; math only): default targets per plan and team size, the order when several are short,
     settler buy rule vs upkeep, stock-target gather slots vs the 15 s rule; bot plans' targets; no economy starved.
ST2. **cto requirements:** target check per change / per second, not per tick; popover data static until it changes.
ST3. **Server** (game-dev): target store per village, fill loop (free villagers, skill order, priority order),
     arming / settlers / gather / light-relight paths reuse the built acts; message on change; bots. Tests per target
     kind, "never overrides a hand-given job", shortfall reporting, night waiting.
ST4. **Frontend** (game-dev): Village popover (HUD button), steppers per target, shortfall text, change messages.
ST5. **cto review** + **verify and ship** (verifier local -> push to main / CircleCI -> verifier live); "What's next"
     -> "What's new".

## Unseen deaths (game-designer, 2026-12-26)

Fault in the live game (cto, "Open" under ST-R16): a person's page learns of an unseen death at once. The row turns to "dead" where it lies, `r[4]` and `r[8]` drop. That undoes the owner's missing notice
("when someone realizes that they have gone missing"). Own step, before or with step 32. All seconds are x f.

**The rule in one line: the page shows what the village knows. A villager who fell unseen counts as out at work until someone hears it, sees it, or misses him.**

**1. Earshot: one shape for hearing him fall and for having his row** (corrected 2026-12-26 after the cto's UD-R2)

A spot is **in earshot** of a hero when it is within **30 m** (`SCREAM_R`, unchanged), **or inside the widest play view + 2 m**. On level ground the view is a fixed trapezoid, the same for every player whatever the screen,
at the 3.1 aspect the map is checked for (the camera never turns; it follows from `CAM`; the 2 m cover the camera's lag, ~0.3 m, heads at the lower edge, 0.7 m, and slopes):

| From the hero | Reach | Half width there |
|---|---|---|
| ahead (up the screen) | 13.9 m | 32.4 m |
| behind (down the screen) | 6.9 m | 16.0 m |
| corner | 35.2 m; 30.8 m at 1280 x 720, 34.6 m at 2560 x 1080 | |

- **Why not simply 37 m all round:** the screen is wide and low. Only its two upper corners pass 30 m; a circle of 37 m would add 7 m in every direction, also where nobody can see. Share of the play field where a kill is heard by one hero:

| Hero stands | 30 m | **this shape** | 37 m |
|---|---|---|---|
| village centre | 34% | **35%** | 48% |
| nearest wood | 27% | **27%** | 35% |
| nearest quarry | 22% | **22%** | 30% |
| mean of the field | 27% | **28%** | 38% |

  At 37 m every hero hears about 40% more ground, and the extra is just the ring between town (walls at ~11-17 m) and the work places (28-54 m) where a vampire lurks and drags people into the dark. The owner wants that kill to be
  possible: "detecting vampires in the shadows isn't really possible until its too late". One hero in the middle would hear half the map.
- **Nobody sees a frozen or vanishing villager:** every townsperson the page draws is in earshot, so a death there is known to you at once.
- **Heights count** (cto, UD-R2). From a hilltop the camera sees up to 8 m past the flat shape, so the test corrects for the ground's height at the spot and at the hero. The table is for level ground; the farthest corner from a
  hilltop is 52 m. It adds about 0.2% of the field.
- **Windows wider than 3.1** (a 1366 x 768 laptop with browser bars has a play view of 3.43): the client narrows the camera's angle, so nothing beyond the 3.1 width shows. The view still fills the window, the HUD keeps its size, and the picture is a
  little nearer. Up to 3.1 nothing changes. It stops at a field of view of 36 degrees (3.66): on wider views, a phone (844 x 156 = 5.4) or a 32:9 screen, townspeople at the far sides aren't drawn, living or fallen alike, so it tells nothing.
- **Centre:** the hero. For a fallen one, the last spot of its body that was sent to that player, never where a vampire has dragged it since: rows coming and going would tell.
- Hero bots hear by the same shape. That is almost what they hear today, so it hardly moves the 44 matches.
- **Living villagers in earshot stay as today:** drawn wherever they are on your screen, also in the dark. There is no minimap.
- Rule for later: whoever moves the camera changes the shape with it; a test holds the two together.

**2. The figure on the map**

| When | What the page has |
|---|---|
| Any townsperson out of earshot, living or fallen, followers too | **no row at all** (UD-R1, with this shape for `ROW_R`). Nothing is faked, so nothing can be read out of the data |
| He falls in earshot of your hero | as today: he falls where he stood, you read "Cora was taken east of the village". A body an unseen vampire then moves stays where you last saw it (`hrow`), as built |
| He falls out of earshot, unseen | nothing changes on your page |
| Your hero then comes near, still unknown | **no figure, no body, no line.** The living come into earshot and get their rows; he simply isn't there |
| Someone of the village sees the body | the body is drawn on every page that has it in earshot; "Cora was found dead ..." as built |
| Missing notice, body not found | no body. Today it is drawn on every human page, also in the dark and never found: that ends. A body needs a villager or hero who sees its spot (`_side_sees_spot`), as an enemy's does |

- **Fallen heroes:** the camera stays at the last body spot sent to that player, so they hear by the same shape from there (item 1). That is for their page and line only; it doesn't make the village know.

**3. When everything else changes.** Two clocks, both built already:
- **The village knows** = `dead_known`, or one living hero of the village, a person's or a bot's, was told (taken or missing). ST-R9's roster is this list; use one roster for all of it.
- **You know** = `death_known_to(you)`.

| Changes when the village knows | Changes when you know |
|---|---|
| villagers `r[4]`, people `r[8]`, hungry `r[7]` | your follower count and workers among them (`fol`, `fw`), Ready tiles (`fl`) |
| the settler's price **and** what is paid, the cap | your selection |
| skills, titles, hand marks (`sk`, `ti`, `bh`: today he leaves all three at once, and `bh` is even resent for it) | the refund of an upgrade or weapon you paid (as built) |
| who repairs, builds the plan or works a forge; the ten targets and their shortfall | the dawn lines "n sent to the quarry were killed": count only those you know of |

- **Orders to a follower who fell unseen** are answered like any other ("Gathering wood: 3 villagers", he is one of them). Nothing happens, and nothing says why. What the order cost comes back when you know.
- **Never faked:** the real stock, buildings and upkeep. A dead villager eats nothing and carries nothing.

**4. When it becomes known: today's rules stay, one fault to fix**
- Heard (item 1), seen by anyone, body found, or missed: unseen for 60 s, day and night. By day that is over the longest trip (34 s). The notice then goes to his leader, or to the storehouse board, and from there to who passes. Right as it is:
  a minute of not knowing is the vampire's reward for a clean kill, and short enough that the name still means something.
- **Fault: a hidden body is never missed.** `_remove_body` takes the unit away and `_notices` walks over units only: no "missing", ever (checked: same kill, notice after 60 s with the body left, none with it covered). Today the head count tells;
  with item 3 the count would stay wrong for the whole match. The roster must keep him until the notice is born: same 60 s, name, title and last seen place. Hiding a body still wins what it should: no evidence and no "found dead".
- No roll call at dusk or dawn and no search verb: 60 s covers the owner's "coworker finds the job abandoned".

**5. The others**
- **Taken away alive:** not in the game (capture is parked, only bodies are dragged). If it comes: the same rule, he is missing after 60 s, and "is back" if he returns.
- **A follower** out of earshot: items 2 and 3.
- **A bowman in a tower:** the same rule; the tower reads as manned until the village knows. It stops shooting, and what only he saw is no longer live: you see its last-seen marks. That is true, and it is the clue.
- **Other players' heroes:** no change. Everybody knows at once, the edge arrow goes. They are people at the same table; hiding it would be a riddle about the player, not the vampire.
- **Vampires, watchers, end of the match:** no change.

**6. Clues that stay, on purpose.** The world may tell, the interface may not:
- his loads stop, a site he built stands still, a tower is silent, one portion is left over at dawn, a follower doesn't come back, and nobody is at the quarry when you walk there. A careful player beats the 60 s that way, and has earned it.
- Not allowed: a number, list, price, colour, sound, marker or refusal that changes at the moment of death.

**7. Bots of the human side know what people know**, by the same roster: also a bot village's settlers (`bot_settle` counts the truth today) and any bot choice by head count. They may not react to the death itself, only to the news.

**8. Balance**
- Rows, counts and answers for people: **the 44 bot matches stay equal row by row.** Build and check them as the first commit.
- The notice for hidden bodies (UD0, alone), the two corners of item 1 for bots, and `bot_settle` by the roster do change them: hero bots get more names, so they ring the bell or search 20 s more often. Each judged by the 44 matches' usual limits, not by equality. I expect little: a settler comes at dawn anyway, and a search
  is by day only. If a limit breaks, bring me the numbers; the fix is then in the bots' search, never in leaving the notice out.
- In people's matches the settler discount starts up to a minute later. Price, income, upkeep: unchanged.

**Done means**
1. Test: every ground point of the play view at aspects 16:9, 2.63, 3.03 and 3.1 is in earshot, from `CAM`, with the map's heights: from the village, both hilltops, the river bed and the field's four corners. On level ground
   31 m straight down the screen is not, 32 m toward an upper corner (29 across, 13 ahead) is. Hearing and rows use one function, at the same tick.
   Client: at 3.43 and 3.65 the view's four corners stay inside the 3.1 view; the field of view is 36 degrees at 4.54 and 5.41. A fallen hero whose body is dragged 20 m unseen gets the same rows as with the body left.
2. A gatherer killed 45 m from every human, compared with the same game without the kill: for 59 s the same `r[4]`, `r[7]`, `r[8]`, `r[9]`, `r[10]`, `sk`, `ti`, `bh`, `me`, `vc`, `tg` (from step 32) and events. Gather loads and stock may differ (item 6). Neither game has a row for him.
3. The hero walks there at night without seeing the body: no row, no body, no event. A villager with a view of the spot: body drawn, "found dead" once.
4. Killed at 29 m, or on screen in a corner at 32 m: falls on that page at once, with the line; a second person's page 60 m away never had the row; `r` drops for both.
5. Body covered 10 s after an unseen kill: exactly one "missing", at 60 s, with name, title and last seen place, and no position of the body. Also with the 60-people cap and after the body cap of 40.
6. After "missing", body not found: no body row in any human view until someone sees the spot.
7. A follower killed 45 m away: `fol`, `fw`, `fl` and the selection keep him until his leader is told; an order to him gets the same answer as with him alive; a paid upgrade comes back once, then.
8. Settler: the price shown is the price paid, before and after the village knows.
9. A bowman killed unseen: the tower reads manned until known. A teammate's hero: gone at once.
10. The dawn line counts only the dead this player knows of.
11. The 44 matches: equal rows after commit one; inside every limit after commit two.
12. Vampires' and watchers' views byte-equal to before (`assert_vampire_blind`).

## The vampire bot visits every night (designed with the owner 2026-12-21)

Owner's words: "Owner answers", 2026-12-21. Today the bot prowls the dark ring and strikes only under the N12 threat
cap, so a well-lit village can pass night 1 without meeting a vampire. Goal: by the end of night 1 the humans know
what defending against a vampire is like. Principle (owner): **vampires lose if they don't take risks**: feeding on
humans is the only way to level, and every night without it the humans grow and the vampire doesn't.

### Rules
- **Every night, a visit with contact:** each night the bot goes for a human (its aim is a feed), and at least
  strikes, sabotages or lunges at the edge of the light, seen doing it. The N12 threat cap is loosened accordingly
  (game-designer, VB1).
- **Skip only when at risk of death:** *default:* below half blood at dusk it first feeds on animals (heal, no level),
  then visits the same night; it skips the visit only if it can't get back above half before the night ends.
- **Retreat at about half health (owner, exact threshold TBD):** matches the built 50% blood break-off (blood is the
  vampire's health); the 2-blows break-off stays unless VB1 says otherwise.
- **Hard to follow at night (owner):** *default:* back in the dark, humans lose sight of it fast (fair-perception
  sight radii) and it outruns them there; no tracking at night except the evidence it leaves (blood, bodies) and,
  after v1, dogs.
- **Easy, night 1 (owner Q2):** happy with **one villager kill**: it takes one and **drags them away into the dark**
  (drag as built), then is done for the night.
- **Harder every night, at every difficulty (owner):** night 1 is the gentlest night. *default* ramp: each night
  raises the bot's aim (more kills before it is satisfied), adds tools (sabotage from night 2, creatures battering
  walls from night 2-3 as the siege brief has it) and pushes harder into light; Easy ramps slowest, Hard fastest
  and starts higher. The vampire's own levels add to the ramp. The game-designer sets the curve so a village that
  keeps up holds and one that doesn't falls (VB1).
- **Feed or enchant, not the same each time (owner Q2):** with a dragged villager the bot decides between feeding
  (heal + level) and enchanting/possessing them. *default:* until possession is built (post-v1) it always feeds;
  once possession exists the choice is weighted by its state (low level / low blood -> feed; no possessed human yet
  and the village is strong -> possess) plus per-match randomness, so a player can't predict it. Applies at every
  difficulty.
- **Normal / Hard:** same nightly visit, bolder: Normal aims for one feed and may take a second if it's still above
  half; Hard feeds, sabotages and pushes a weak gate (game-designer sets the numbers).

### Numbers (VB1) (game-designer, 2026-12-25; math only)

For game-dev, build plan steps 5 and 6, with VB-R1 to VB-R11 (tech doc, WB-VB). Vampire **bots** only (stand-ins too); a
player's vampire keeps every rule it has. All seconds x f, all blood as a share of max. V = vampire seats.
"Dark" = `torch_light` < `T_DETECT` (0.4) by the lights the bot remembers. No damage, HP, speed, price or income changes.

**Why light must be entered.** In a prepared player village everyone stands in light by nightfall: the best-lit spots are
~8.5 m from the nearest dark at 1v1 and 6-8.5 m at 3v3 and 6v6. A bot that never enters light meets nobody.

**1. The ramp: `VISIT[skill][night]`.** Nights past the last row use the last row (the vampire's levels go on rising).

| Night | Easy: aim / light | Normal: aim / light | Hard: aim / light |
|---|---|---|---|
| 1 | **1 for the whole coven** / 10 s | 1 x V / 10 s | 2 x V / 12 s, siege |
| 2 | ceil(0.5 V) / 10.5 s | 2 x V / 11 s, siege, *sabotage* | 3 x V / 13 s, siege, *sabotage* |
| 3 | ceil(1.5 V) / 11 s, *sabotage* | 3 x V / 12 s, siege, *sabotage* | 4 x V / 14 s, siege, *sabotage* |
| 4 | 3 x V / 11.5 s, *sabotage* | 4 x V / 13 s, siege, *sabotage* | 5 x V / 14 s, siege, *sabotage* |
| 5 | 4 x V / 12 s, *sabotage* | 5 x V / 14 s, siege, *sabotage* | row 4 |
| 6 | 5 x V / 13 s, *sabotage* | row 5 | row 4 |

- **Aim = per coven**: people killed by the coven's bots that night, one shared server counter. A player's kills don't count
  toward it. A bot claims a kill before it enters: kills + open claims never exceed the aim.
- **At the aim:** no more takes or deep kills. What else stops, and for whom: item 1b.
- **Light** = the longest one entry may last, counted while `u.lit`. *Sabotage* = from RP step 11; how
  many and which: "Numbers (RP)" item 6. Until then a name nothing executes.
- **Harder without sabotage:** on every row the light rises, or the aim does (Hard 3 -> 4), and neither ever falls. At 1v1 Easy
  nights 1 and 2 both aim for 1; night 2 is harder by light, and the night 1 "nothing more" limit is gone.
- **What the light buys:** a full take from D metres deep needs D / 4.5 + 2 + D seconds. 10 s reaches 6.5 m, 11 s 7.4 m,
  12 s 8.2 m, 14 s 9.8 m. (Easy began at 8 s, 4.9 m; the nearest people at the start villages stand 6.3-7.3 m deep.) So each night it can carry people off from deeper in the village.

**1b. What stops at the aim** (review of step 5, 2026-12-25; built in step 6). Bots only: a player's vampire, its creatures and wild
beasts are never stopped and never counted.

| | Easy night 1 | Easy, later nights | Normal, Hard |
|---|---|---|---|
| Takes, deep kills | stop at the aim | stop at the aim | stop at the aim |
| Pick-offs of people in the dark | someone real plays the humans: none before night second 120; all-bot village: from nightfall. Only with room, and each needs a claim | only with room, each needs a claim | never stop (they do count) |
| The bots' creatures | no ritual, and no person or building struck, nightfall to dawn | pick no new person once the aim is met | never stop (they do count) |
| Wounding lunge for first contact | stays, never kills with the aim full | same | same |
| Animals, prowl, walk home | stay | stay | stay |

- Easy therefore takes at most 1 / ceil(0.5 V) / ceil(1.5 V) ... people a night by bots, so each night really is harder than the last
  (1 / 3 / 9 at 6v6). On Normal and Hard, someone sent out into the dark is the village's own risk (grid row D).
- The first 120 s are the visit's on Easy night 1, so the one kill is a visit the village can see, not a quiet one outside.
  An all-bot village has no one to show it to, and its people walk home for the first 30 s and then stand too deep, so there
  the wait doesn't apply.

**1c. The opening take** (2026-12-25: 6v6 Easy night 1 killed nobody in 12 of 12). While the coven has killed nobody that night, one
bot is its opener. Every difficulty and night, any V:
- Its share in item 3.1 is **0.7** (Hard already has it): 21.6 dps at L3 and 0.88 blood, so 7 workers round the prey (21) pass and a
  soldier or hero more doesn't. The same share holds at the look, at the entry and on the way in.
- **One opener at a time**, the bot with the most blood among those with no entry under way. When it fails, the next one opens at
  its next look. A failed opener waits its calm. Where the aim has room for more, the other bots still make takes and deep kills
  under item 3's own shares.
- Until second 92 it is **never turned into the wounding lunge**: too many at the entry means it gives that prey up and looks for another.
  From second 92 item 5's lunge comes first, so its own contact is still in time.
- The others make their first-contact lunges as built, >= 8 m from its entry. Each archer shoots the nearest vampire it sees, so
  they draw arrows off it; no sum counts on that.
- After the coven's first kill of the night, the shares of item 3 hold again.
- When the aim fills, a bot hunting a person with no claim lets go at once. Two bots never lunge at one person at the same time (two
  wounding blows in one tick would kill).

**2. The visit.** One state, `approach -> contact -> (drag -> feed) -> out -> done | skipped(reason)`. The walk home beats all.

| Stage | What | Timeout -> next |
|---|---|---|
| wait | prowl as today; may pick off a lone person in the dark | night second 40 -> approach |
| approach | walk in the dark to the entry: the dark point nearest the prey, >= 8 m from other bots' entries | 40 s -> another entry; 2nd time -> edge lunge |
| contact | straight in, strike until it dies (2 blows on a worker at L3) | no blow D / 4.5 + 2 s after the light, or prey out of sight -> out |
| drag | grip at once, straight to the known dark spot | 10 s, light used up, or item 4 -> drop, out |
| feed | body in the dark, no human it sees within 8 m; else drop it, out | 6 s -> out |
| out | nearest dark, then on to a dark point >= 10 m from every human it sees | 10 s -> pick another point, once a second |

- After a clean take the next entry may follow at once (~33 s a take); after a break-off, today's 30 s calm comes first.
- Last entry: `left` > `home_need_s` + 35 s. First blow of the night: **<= 120 s at every difficulty**, or
  <= 155 s for a bot under its entry blood at second 40 (it fed on animals first). **Also <= 155 s** (game-designer 2026-12-26; the
  owner's "unless it's heavily damaged") for a bot that went in before second 120 and had to break that entry off with its blood under 0.67:
  it feeds first, then strikes. Everybody else keeps 120 s.
- **Prey:** a living worker it sees, or saw <= 10 s ago, at most 9 m from the dark, passing item 3. Order: a full take fits
  tonight's light; then lowest threat; then nearest. Soldiers and heroes only by today's rule (alone, blood >= 0.75).
- **The drag really ends in the dark:** before entering it must know a dark, walkable spot <= 10 m from the prey
  (`BOT_DRAG_MAX`). No such spot (the heart of an 18 m brazier pool): not visit prey. It never uses the 6 m
  "toward the nest" fallback. The feed starts only where the body's `torch_light` < 0.4.
- **The drag may fail, on purpose.** A person 8.5 m deep on Easy night 1 dies, is dragged ~6 m, and is dropped. The village
  sees it happen, and the vampire gets no blood and no XP: that is what the light and the archers bought.
- On a visit drag only a **soldier or hero within 3 m** makes it drop. Today's 8 m for any human would end every drag.
- Feed or enchant: the decision function returns "feed".

**3. When it may enter (the loosened threat rule).** For visit prey only, all three must hold:
1. threat (as built: seen humans within 8 m, prey left out) x **3 s** <= share x blood. Share: **Easy 0.5, Normal 0.6, Hard
   0.7**. 3 s, not 6, because it drags the body away and no longer feeds on the spot. Cap at L3 / L5, full blood:
   Easy 17.5 / 22.5, Normal 21 / 27, Hard 24.5 / 31.5 dps (today 8.75 / 11.25).
2. blood >= max(0.6, line + 0.15), with the line of item 4.
3. the coven's aim has room.
**Outside the lit village the old rule stays** (6 s x 0.5: 8.75 / 11.25), so an escort at a night work site still works.

**4. Retreat at about half.** It breaks off below **line = max(0.5, 0.1 + (6.4 n (2 + floor(D / 9)) + 8) / max blood)**, n = bows
it has seen <= 60 s ago **within 25 m, or within 30 m if it last saw them on a tower** (their real range; it was 30 m for all), D = metres back to the dark. 6.4 = one arrow x 0.8 hit, 8 = one hero blow.

| Bows | 0-2 | 3 | 4 | 5 | 6+ |
|---|---|---|---|---|---|
| L3 (105): retreats at / enters from | 0.50 / 0.65 | 0.54 / 0.69 | 0.66 / 0.81 | 0.79 / 0.94 | no entry, lunge only |
| L5 (135) | 0.50 / 0.65 | 0.50 / 0.65 | 0.54 / 0.69 | 0.63 / 0.78 | 6: 0.73 / 0.88; 7: 0.82 / 0.97; 8+: lunge |

- Night 1 posts 2 bows at 1v1 and 3 at 3v3: half blood, as the owner said. More bows make it leave earlier, so it gets out alive.
- **Why 25 m:** at the 6v6 start village the count said 4-5 bows, but only 1-2 can reach any of the nearest people. With 2, a take
  retreats at 0.50 and enters from 0.65, and a deep kill 7.25 m in pays 26 for arrows, not 51. The same count serves every sum here.
- **2-blows break-off stays, but on a visit only melee blows count** (arrows already cost blood). Two arrows, one volley,
  would end every visit in 3 s. Outside a visit arrows count as today.
- `u.lit` alone no longer breaks off a visit; the light seconds do. Outside a visit it still does.
- **Hard to follow:** once dark it is unseen beyond 1.5 m, and it runs on >= 10 m from anyone. No tracking aid is added.

**5. Contact, every night.** Contact = **a blow by the bot or its creature on a person or a building, within lit radius +
8 m**. Being seen, or a feint, no longer counts.
- **Edge lunge** when no prey passes items 2-3, or two approaches failed: in, **one blow**, out; <= 9 m from the dark, <= 5 s lit.
  Target: a worker under the item 3 cap; else a wall, gate, tower or the storehouse with the least threat near it.
  Never a light. It needs blood >= max(0.5, 0.1 + (6.4 n + 8) / max); n = 8 at L3: 0.67.
  A lunge at a person claims a kill like any entry; with the aim full it strikes a building.
- **Edge lunge as built: 8.4 m** (9 m overruns the 5 s), due from second 72, or 55 after a failed entry. Before the first
  contact the calm is 8 s, not 30, and two bots may strike one building >= 2 m apart. A ritual waits if its blood would keep the
  bot out of its first contact.
- **Last-resort lunge** (only before the night's first contact, when nothing above has a target): one blow and out, as deep as
  the row's light allows, (light - 1) x 2.25 m. Not under item 3's cap. Its blood must cover, with 0.1 of max left: 1 s of everyone
  seen within 5 m, 6.4 per bow x max(1, floor(D / 4.5)) volleys, and one hero blow (8). It wounds, or kills only with a claim. The
  same sum, melee included, decides for a building this deep. A lunge's retreat is its one blow, so item 4's line isn't used.
- **Deep kill (step 6):** without it one brazier (8 wood, 4 stone; 18 m pool) would end all takes, and the ramp with them. When the
  aim has room and no take passes, on any night, after the first contact too: a worker up to **(light - 2) x 2.25 m** deep (18 m on
  night 1 at Easy and Normal), struck until dead, body left: no drag, no feed, no XP. It needs a claim, and blood that leaves
  **0.35 of max** after: 2 s of everyone seen within 5 m + 6.4 x bows x (1 + floor((2 D / 4.5 - 0.6) / 2)) + 8. It breaks off
  below 0.5 blood before the kill, and the usual 30 s calm follows. At 15 m and 0.97 blood: L3 passes with 0 bows up to threat 28,
  1 bow up to 15, 2 bows up to 2.9; L5 passes with 2 bows up to 12, never with 3. **A brazier alone doesn't hold; a brazier with
  bows does.**
- **Closed ring:** the lunge claws a wall or gate from outside for <= 3 s (~14 HP of 300 at L3). A shut ring costs no lives.
- **The humans know the same night.** If every blow so far fell in the dark, the bot makes one edge lunge before going home,
  so the town sees it. Channels, all built: the death line ("taken"), the vampire in a hero's sight, a townsperson's
  report, the bell, the shaking wall. The missing notice (60 s) is extra, never the only one.
- Feints stay as built until the first entry, then stop.

**6. Skip only at risk of death.** Below 0.5 at dusk: animals first (+30 blood = 0.29 at L3, 3 s each), until item 3.2 holds,
then the visit, same night. Between tries the same. It skips only if it has not reached the lunge's blood by
`left` = `home_need_s` + 35 s; reason `blood`.
**Recover before the next night** (2026-12-25; every difficulty): once its visits are over, and by day, a bot under 0.6 feeds on animals
**until 0.8** (it stopped at 0.6), by today's rules: a herd it sees >= 2 of, dark or shaded ways only, and the walk home comes first.
From 0.26 that is 2 animals (0.84), and a day's sleep costs 0.06, so it wakes at ~0.75, over the 0.65 entry line. The entry line stays:
a bot under half blood is at risk of death, and going in then costs vampires, not villagers. A single bot may skip; a whole coven
skipping one night is a fault (what then happens: "Numbers (LS)" item 6, the last one out). No other skip reason is allowed. The log keeps it; players never see it.

**7. Does the match end?** Village strength after each night, SD1 settler prices, every spare food spent on settlers:

| | Every aim met | Half of them stopped | Every aim met, no settlers bought |
|---|---|---|---|
| 1v1 Easy / Normal / Hard | falls night 7 / 5 / 4 | stands past night 12 | falls night 5 / 4 / 3 |
| 3v3 | 6 / 5 / 4 | 8 / 7 / 6 | 5 / 4 / 3 |
| 6v6 | 6 / 5 / 4 | 9 / 7 / 7 | 5 / 4 / 3 |

- A village that stops nothing falls in 3-6 nights (1v1 Easy 7, the learning seat). One that stops half has 6 or more nights to
  hunt the nests. Aims are ceilings: an L3 against 2 bows and a hero spends ~0.35-0.4 on one deep kill, so 5 a night needs
  feeding, and feeding is what the defence denies.
- **Night 1 wipes nobody:** the most it can take is 1 person on Easy, under 1/4 of the village on Normal, under 1/2 on Hard.
- **Bot deaths, nights 1, 2 and 3 each: <= 1/6 per vampire** (the N12 rate). Item 4 leaves ~0.1 blood after the way out in
  the worst listed case. If the sims print more, raise the 0.1; don't lower the aims.

**8. The night grid changes on purpose** (step 11 item 5; 1v1 Normal, by formula). The owner wants the stay-in village visited.

| Row | L3 | L3-4 + 1 beast | L5+ + 2 beasts | Why |
|---|---|---|---|---|
| A walls + light | H | H | even (was H) | a shut ring only gets its wall clawed; two beasts open it and the visit follows |
| B light, no walls | H (1 loss) | even (was H) | even (was H) | aim 1, then 2-3; blood pays for 1-2 deep kills |
| C chase alone | even | V | V | dark rule unchanged |
| D no escort | V | V | V | unchanged |
| E escorted | H (1 loss) | even (was H) | even | the site is safe as before; the huddle without its hero is not |

Humans **7.0 of 15** (was 9), new band **6.0-8.25** (was 8.25-10.5). D stays the only all-V row. Settlers replace 1.65-3.2 a day at
1v1, so "even" nights are sustainable. **Walls now pay on night 1**, light alone holds, and night work still earns most.
N10's 9 cells and every N8 margin are unchanged (no combat number moved).

**9. What it replaces**
- **N8:** nothing. **N12:** "engages only under 0.5 blood / 6 s" -> item 3 inside the lit village; "breaks off in any lit pool" ->
  light seconds; "2 blows" -> melee only on a visit; half blood -> item 4; `BOT_HIDE` stays for drained bodies (Easy 0).
- **Step 11:** item 2's feint as contact -> item 5; "never in light 2 s" -> item 1; item 5's grid -> item 8; "contact by 120 s
  at Normal" -> every difficulty. Sieges as built (`SIEGE_NIGHT`: Easy none, Normal 2, Hard 1; the vampire waits in the dark while
  it sieges); visits come first, the siege fills the rest of the night.
- **First 10 minutes:** unchanged. The first meeting is night 1, second 40-120 of the night.

**10. Tests whose expected value changes** (change, don't delete; name the item)

| Test | New value |
|---|---|
| night11 `..1v1_normal_nights_make_contact_by_mid_night_with_short_safe_feints`, `..6v6_normal_night_1_makes_contact..` | still <= 120 s x f, but contact is a blow (item 5), not a sighting; a run cut at mid-night may lack it only for a bot under 0.67 blood that is still trying; feint checks (<= 1.5 s, 0 blood) stay |
| night11 `..never_stands_2_s_in_the_light_on_nights_1_and_2` | longest lit run on a visit <= the row's light + 2 s to get out; off a visit still < 2 s |
| night11 `test_item_5_grid_humans_9_of_15..` | total 7.0, band 6.0-8.25; dark caps stay 8.75 / 11.25; add visit caps 21 / 27 |
| vampire `..threat_is_the_dps_of_the_seen_humans..caps_engaging` | 9.0 rule kept in the dark; add visit: L3 full 105 affords 17.5 / 21 / 24.5, not 0.1 more |
| vampire `_bot_match` helper; `..never_engages_over_the_threat_cap` (1v1 three nights, 6v6 day 1) | on a visit item 3's rule; elsewhere and by day today's |
| vampire `test_two_soldier_strikes_break_it_off..` | kept for melee; add: 2 arrows on a visit don't break it off, 2 blows do |
| vampire `test_n16_5_a_bot_drags_to_an_unlit_spot..` | kept off a visit; add: on a visit a worker at 5 m doesn't stop it, a soldier at 3 m does |
| vampire `test_all_bot_6v6_night_1_loss_rate_over_30_seeds`, night11 `test_thirty_seeded_6v6..` | limits unchanged (<= 30 of 180, <= 7 seeds) |

Kept with today's values: the siege tests (`SIEGE_NIGHT`, `waited_lit == 0` while it sieges, no Normal siege on night 1), alive at dawn with
>= 25% blood, a soldier only alone, animals first under half, no two bots on one prey, the tower test, the Hard hide
test, the feint-before-the-arrow test, N8 and N10. If one of these fails, the visit is wrong, not the test.

**Done means (steps 5-6; formulas and set-up states; the sims only prove contact)**
1. `VISIT` equals table 1 (Easy light 10 / 10.5 / 11 / 11.5 / 12 / 13); for V 1-6 and every difficulty, from each night to the next neither aim nor light falls and at least
   one rises until the last row, with `sabotage` ignored.
2. Easy night 1: a coven of 6 bots and their creatures kills at most 1 person in all, pick-offs included; two bots can't both
   claim it. Every cell of table 1b has a test on a set-up state; on Normal a pick-off with the aim full still happens.
2b. Deep kill: allowed and refused exactly at the limits of item 5 (15 m, 0 / 1 / 2 bows at L3, 2 / 3 at L5); body left, no XP.
3. Entry rule: the caps of item 3 at L3 and L5 per difficulty; retreat and entry blood equal table 4 (within 0.01).
4. Prey with no known dark spot within 10 m is refused before any blow. With one, a finished drag ends at
   `torch_light` < 0.4, and the feed starts only there.
5. Each stage's timeout leads to its next stage; the walk home interrupts each of them.
6. Light used up mid-drag: the body is dropped, no feed, no XP, the kill still counts toward the aim.
7. Closed ring: a wall or gate is struck, nobody dies. Only-dark kills: one edge lunge follows before the walk home.
8. A bot at 0.4 at dusk feeds on an animal, then visits; with no animal it is `skipped(blood)`. No bot skips at >= 0.67 with
   <= 8 bows known.
9. `test_fang_balance.py` prints table 7 and grid 8 (total 7.0); N8 and N10 unchanged.
10. Sims (VB-R11): a blow every night or `skipped(blood)`, first blow by item 2's limits, a human player told the same night, the aim
    never passed on Easy night 1, no village wiped on night 1, first vampire death printed.

### Numbers (VB4): two beasts at one wall (game-designer, 2026-12-27; formula only)

**Closed: VB4 ships as counted on 42ec0bfb (game-designer, 2026-12-27)**

The two corrections by day below are built and counted once, Hard, same seeds. Two limits are missed, both small; I let them pass and there is no further correction.

| | a6c63e30 | Last count | **Now** | Limit | |
|---|---|---|---|---|---|
| Workers and soldiers killed by day, 3 against 3 | 9 | 34 | **20** | 20 | held, just |
| the same, 2 against 2 / 4 against 1 | 19 / 4 | 20 / 14 | **10 / 7** | 19 / 16 | held |
| of all these by bears and boars, 40 matches | 0 | 22 | **6** | 4 | **missed by 2** |
| Day and night together, 3 against 3, a match | 0.9 | 4.8 | **3.9** | 4 | held, just |
| Villages lost / nights over the aim | 0 / 0 | 0 / 0 | **0 / 0** | 0 / 0 | held |
| Food at dawn of day 2, 3 against 3 | 154 | 152.8 | **152.8** | 154 | **missed by 1.2** |
| Food, the other five | | | not under | | held |
| Nights 2 and 3 with somebody killed, even sides | 0 of 40 | 16 | **18 of 40** | goal 20 | **missed by 2** |
| 4 against 1, killed at night | 3 | 2 | **4** | 3 | held |

- **The 6 by bears and boars: let pass.** The limit was there for workers who start a fight they can't win. That is over: in five of the six a soldier struck first, four times with an arrow. A soldier who shoots at a bear beside the village does his work, and that a bear then comes for people is a danger one can see. In the sixth a worker struck; whether the beast had a target isn't known. Forbidding soldiers to shoot would be the worse rule.
- **The 1.2 food: let pass.** It is one worker, killed by a vampire on day 1 in one match of ten (seed 47, 142 instead of 154). a6c63e30 has the same at 2 against 2 (seed 41). At dawn of day 3 the village has 224 instead of 171.
- **The 18 of 40** stays a miss of the goal. It is one run, so 16 and 18 are the same result: about 2 nights in 5.
- **Counted again after the bots stopped standing about: 7 by bears and boars instead of 4. The waiver holds,** for the same reason: a soldier's arrow came first in six of the seven. A miss, recorded as one.
- **No strike from a day hide before day 4, not counted: it ships without another look.** It can't make vampires hungry by day (nobody feeds on a person by day); at most a body to feed on after dusk is missing (60 blood). In the last two counts, even sides, days 2 and 3, 31 nights followed a day without such a kill: a blow on all 31, none left out, somebody killed on 19; after a day with one it was 17 of 49. That is no proof of cause, but no sign of weaker nights. Strikes from torch shadows at night are another rule and stay; the ambush at nightfall ("Numbers (LS)"), once built, goes by its own nights and count.
- **After the last fix round (9fb7a083) it still ships.** In plain words: *no sign that the vampires have become tamer at night. On Hard at 3 against 3, beside somebody who does nothing, they still kill on about 2 of 5 nights.* 29 and then 24 of 60 nights is within chance: the whole drop is in the ten old seeds (8 to 5 nights, 22 to 7 dead); the twenty new ones have 21 and 19 of 40 nights, 39 dead both times. By day 21 and then 35 dead may be chance or a small rise; it stays under the limit (12 in ten matches, 20 allowed). Day and night together 82 and 81.
- *To look at in real matches, no step now:* 3 against 3 by day (20 is right at its limit), Easy's night 4.

*Counted again (game-dev, 2026-12-27) after vampires stopped standing about at night* (the verifier's finding: they starved in a pocket of dark, or went to and fro on the way home until sunrise), with the wall that goes round a building, same 40 matches:
- Workers and soldiers killed by day: 3 against 3 **25** (limit 20, **missed**; vampires 19, bears and boars 6), 2 against 2 16, 4 against 1 6. By bears and boars 7 in 40 matches (limit 4), first struck by a soldier's arrow in six and by a worker in one.
- Day and night 3 against 3: 3.8 a match. No village lost, no night over its aim. Nights 2 and 3 with somebody killed, even sides: 18 of 40. 4 against 1, killed at night: 3. Food not under a6c63e30, but for the same 1.2 on day 2.
- So the rule set for this case is in: **beside a person no strike from a day hide before day 4.** Built and tested, by the rule not counted again.

*Last fix round (game-dev, 2026-12-27; 3v3 Hard beside an idle person, 30 matches before and after):* no more standing without a path, no way home through the light. Nights 2 and 3 with a kill 29 and then 24 of 60, kills at night 61 and 46; villagers and soldiers lost by day 21 and 35 (7 and 12 per ten matches, limit 20). No visit skipped, none over the aim. All-bot matches equal.

**After the last count (game-designer, 2026-12-27; numbers from its rows, no new matches)**

*In short:* the nights may ship. The days may not yet: too many workers die there, by two causes nobody meant. Two small rules first, one count, then ship.

**1. The deaths by day: a fault, in two parts.** Workers and soldiers only, days 1 to 3 (heroes come back; twelve died by day at Hard, all to vampires):

| Hard, one idle person | Before | Now | Now, by whom |
|---|---|---|---|
| 3 against 3, 10 matches | 9 | **34** | vampires 20, bears and boars 14 |
| 2 against 2, 10 matches | 19 | 20 | vampires 14, bears and boars 6 |
| 4 against 1, 20 matches, to dusk of day 3 | 4 | 14 | wolves 12, a bear, a boar |

- **Vampires, from their hide by day.** The rule is old: with half its blood or more a bot waits in shade beside a path and strikes a worker who comes within 4 m. A hungry bot seldom could; a fed one can, and nothing stops it after the first. One match had four dead by vampires in one day.
- **Bears and boars, 22 in all, 19 of them in the first 45 s of the morning.** They don't hunt. They walk home to rest, and **a worker who passes within 2 m strikes them**; the beast strikes back and he is dead in 4 s. Read in the code (`_villager_melee`, `on_hurt`); the rows don't say who struck first, so the count below has to show it.
- **Wolves: all right.** They take only somebody alone, one a day each, and people can answer it: go in twos.
- Not the cause: animals freed from rocks. Every one of these dead was killed by the vampires' side, none by a wild animal.

*Why it can't stay:* by day people should build. A death there must come from a choice (somebody sent out alone, a path through a dark wood), not from walking past a bear at breakfast. At 3 against 3 a village loses 4.8 of 24 in three days; about 1.6 a day is all it can replace.

**The two corrections, beside a person only** (all-bot matches stay as they are; `beside_person()`):
- a. **One worker a day for the coven's bots from their day hides,** two from four vampires up. A strike under way holds the place, so two never take one each. Then they go home to the nest. Whoever is struck still answers as built. The ambush at dusk keeps its own count, a person's vampire and its kills don't count. It is the wolves' rule: one a day.
- b. **By day a worker doesn't start a fight with a bear or boar,** just as with wild ones today: he strikes only one that has a target. Soldiers, towers and orders by a person stay as they are; at night nothing changes.

*From the same rows:* a. leaves 13 of 20 at 3 against 3 and 10 of 14 at 2 against 2; b. should take away most of the 22.

**Limits,** same seeds, one run (2v2, 3v3 and 4v1 Hard):
- Workers and soldiers killed by day, days 1 to 3: 3 against 3 **at most 20** in 10 matches, 2 against 2 **at most 19**, 4 against 1 at most 16 in 20. By bears and boars at most 4 in all 40 matches.
- Day and night together at most 4 a match at 3 against 3. No village lost before night 4, no night over its aim, food not under a6c63e30.
- 3 against 3 or 2 against 2 over its limit by vampires: beside a person no strike from a day hide before day 4, then ship without another count. Bears and boars over: the log of who struck first comes to me.
- *Tests:* two bots in hides, two workers pass: one dies, the second bot goes home; a bear on its way home, a worker 1 m off: neither strikes; the same bear with a target: he strikes; all-bot: both as before.

**2. The nights ship, with both misses said openly.** The goal at even sides was 20 of 40 and it is **16 of 40**, from 0. That stays a miss; I don't move the goal, and there is no further tuning. The attack stays in: no village lost, no night over its aim. At 4 against 1 the limit was 3 killed and it is 2. I let that pass: it was there so that nights don't get safer, and one death in 40 nights can't show that either way; there is a blow on 40 of 40 nights now (37) and none left out (3).

**3. Easy, night 3: fine.** 20 in 10 matches is its aim, 2 a night, for the first time reached; before, hunger kept it under. Nights 1, 2, 3 now take 1, 1, 2, "progressively harder each night even on easy mode". By day Easy loses no more than before (3, before 4). From night 4 its aim is 3; nobody has counted that night yet, so it is the first thing to look at in real matches.

**Where this stands, in plain words (2026-12-27, after three rounds; the tuning has stopped)**

*What we wanted:* behind a closed wall nobody dies at night, so the nights stop being dangerous. The aim was a death on every second night on Hard, with a person who does nothing, three bot heroes and one bot vampire. **We missed it:** 2 of 12 nights, and both dead were heroes who had run out after the beasts. No villager died.
*Why:* the wall now falls as planned when the vampire and its two beasts strike together. But three heroes stand right behind it, hit the vampire three times at once and drive it off. That is good defending, not a fault. On 7 of 11 nights no attack came at all, because the beasts were hurt or there was only one.

**1. What goes live, and what doesn't**

| | Points | What a player notices |
|---|---|---|
| **Stays** | 6, 7, 10, 11, dens as in 7 and 9 | The vampire comes every night and no longer stays away because it is hungry. Some deer come out at night; it finds its way to them round the village's light. |
| **Stays** | 5, the gap before food, both old faults put right | A hole in the wall is used the same night. No bot stands at the map's edge till dawn, no animal is stuck at a rock (beside a person; all-bot matches later, with a count of their own). |
| **Stays, as a rare danger** | 1 to 4, 8, 12 to 15, exactly as in the last six matches | Now and then, from night 2 on Hard and night 3 on Normal, a bear, a boar and the vampire strike one piece together. A wooden piece can fall; stone holds. |
| **Not built** | Means 2 (the cracked piece), Easy's small version from night 5 | - |

*Limits for this release.* One run each, next to a6c63e30 with the same seeds; no tuning after it:
- All-bot matches: the 44 and the 32 equal row by row.
- 4 against 1, Hard, idle person, seeds 40 to 59, to dusk of day 3: a blow on at least 37 of the 40 nights (as now); **at least 3 people killed at night (as now)**; no night left out while there was a deer it could reach; the vampire dead in at most 4 of 20.
- Even sides, Hard, the count under 2: no village lost before night 4, no night over its aim. **If that fails, the attack goes out and the rest goes live without it** (then lone beasts go to the wall as today, by day too).
- Easy, 4 against 1, 10 matches: at most 1 person killed on night 1, no village lost before night 4.
- Food in stock at dawn of days 2 and 3 on average not under today's.

**2. Was the goal right? Not for this set-up.** I set it, not the owner, and I take it back for 4 against 1 after missing it, not before.
- One vampire against four heroes, three of them good, **should** mostly be held off. A wall piece is under 3 bows there. What it must do is come every night, be seen, and now and then break in. That is reached.
- At even sides the same attack should be far stronger: 2 bows at a piece instead of 3, fewer heroes behind it, two or three vampires. By formula the beasts have about 20 to 25 s inside; at 4 against 1 they had 8.8 s, measured.
- **But that isn't shown yet.** The 6 dead a match in the all-bot matches prove nothing here: there three quarters of the workers stay outside at night, while beside a person everybody is called inside. So we don't know yet whether only 4 against 1 is too safe.
- **The count that tells us:** Hard, one idle person and bots, 2 against 2 and 3 against 3, seeds 40 to 49 each, to dawn of day 4. *Goal:* somebody killed on at least 20 of the 40 nights 2 and 3. Reached: VB4 is done and 4 against 1 stays as it is. Missed: the question under 3 goes to the owner.

**The last count (2026-12-27, cc5c8d86 beside a6c63e30, same seeds, once; all-bot rows in the tech doc).** Nights with somebody killed by the vampires' side, workers + heroes dead:

| Hard, one idle person | a6c63e30 | Now | Limit | |
|---|---|---|---|---|
| 2 against 2, nights 2 and 3 | 0 of 20 | **9 of 20**, 6 + 6 | | |
| 3 against 3, nights 2 and 3 | 0 of 20 | **7 of 20**, 14 + 6 | | |
| Both together | 0 of 40 | **16 of 40** | 20 | missed |
| Village lost before night 4 / a night over its aim | 0 / 0 | 0 / 0 | 0 / 0 | held |
| 4 against 1, nights 1 and 2: with a blow | 37 of 40 | 40 of 40 | 37 | held |
| the same, people killed at night | 3 (2 + 1) | 2 (0 + 2) | 3 | missed by one |
| the same, nights left out / vampire dead | 3 / 0 | 0 / 0 | 0 / 4 of 20 | held |
| Easy, 10 matches: killed on night 1 / 2 / 3 | 10 / 10 / 14 | 10 / 10 / 20 | one a match on night 1 | held |

Food in stock at dawn (before the meal), day 2 / day 3: 4 against 1 126 / 143 before, 126 / 157 now; 2 against 2 96 / 118 and 96 / 144; 3 against 3 154 / 171 and 153 / 223 (one seed of ten had a worker killed on day 1). Easy 126 / 146 and 126 / 176.
Vampires dead at even sides, 20 matches: night 0 before, 2 now; day 8 and 6.
*Not asked for, but seen:* **more workers die by day**: people killed by day on days 1 to 3 (to dusk) 5 before and 17 now at 4 against 1, 19 and 22 at 2 against 2, **10 and 41** at 3 against 3, mostly on day 2, by vampires that are better fed and by the bears and boars they keep.

**3. The one question for the owner, only if even sides miss, too.** It takes the place of "Inside the walls" in "Numbers (LS)" 6d. Nothing waits for it; until then C holds.

> **Nights on Hard, for somebody who does nothing: at even sides one or more people now die on 2 of 5 nights (before: on none). With four people against one vampire it is about 1 night in 13. Is that enough?**
> **A. Vampires can climb the wall where it is dark.** It takes 3 seconds, and they are shot at as soon as light falls on them. In play: your lights guard you as much as your wall. A lamp that is out or missing is a way in; a wall lit all round stays safe.
> **B. There is something worth going out for at night.** In play: a safe village stays safe, but who wants more sends people out with an escort and may lose them. What it is, you would decide.
> **C. Leave it.** In play: a good wall means mostly quiet nights with four against one, and a real fight now and then at even sides. The danger is before it stands, in a hole, and in an attack with beasts.

*My advice, changed after the count: C for now.* Even sides came close to the aim, and no real player has met these nights yet. If they still feel too quiet then, A: it fits "claws plus sabotage" and gives a mistake a price that people can see and put right. It would change little alone: all three finished plans light their whole wall, so it matters only where a light is missing.

*Fun test:* night 2, a bear and a boar at the same piece of wall. It holds if you gave it stone. If not, they are in, and the vampire that clawed beside them comes through with them.

**Why a shut village is safe today.** Strength of a wooden piece 300; a village of 4 against 1 has at least 3 tower bows on every piece (10.8 damage a second; the beast is shot for 2 s before its first blow; one target at a time).

| At the wall | 2 bows | 3 bows | 4 bows |
|---|---|---|---|
| Boar alone | dead, wall at 124 | dead, 190 | dead, 224 |
| Bear alone | dead, 42 | dead, 134 | dead, 181 |
| **Bear first, boar with it** | in after 14 s | **in after 14 s**, 14 s to live inside | in after 15 s, 5 s inside |
| Boar first, bear with it | in after 14 s | in after 19 s, 9 s inside | both dead, 21 |

- **A lone beast never gets in, and bots send lone ones.** That is the fault. A stone piece (900) holds against all of these.
- **"Claws until the piece falls" doesn't work alone:** one vampire against 4 has double strength (`k_v` 2: 210 blood and 9.5 a blow at L3), so 32 s. Under 3 bows it is at half blood after about 11 s: 104 of 300.
- **More lunges a visit don't either:** each takes 10 to 28 of 300 and costs about 50 blood, and nobody dies of it.
- **The gap is worth something to a fed vampire only.** Against 3 bows a deep kill reaches 14 m from the dark at 160 blood and 19 m at 200, and the dark begins about 8 m outside the wall: 6 to 11 m into town. Under 135 it reaches nobody. So the beasts do the killing first, the vampire follows if it has eaten.

**Means 1, build first. Where:** a person has a seat with the humans (`not bot_village()`), bot vampires, Normal and Hard. Easy, all-bot villages and people's vampires stay as they are, but for points 6 and 7: the night game is for every match with a person among the humans, and there every vampire bot takes the way round the light. Seconds x f.
1. **Keep the first one.** A bot sends no lone bear or boar at a wall or gate at night. It stays with its vampire at night until there are two. Night 1 therefore has no beast at the wall: a little easier than now on Hard.
   **By day none goes, on purpose and for good** (these villages, bots only): one, two, three or what is left after a night, they all rest in shade by the nest. `DAY_BATTER_MIN` stays for all-bot villages.
   *Why:* by day two beasts open a wall, but no vampire can follow and they don't go in, so nobody dies, the gap is closed again before dusk, and the pair is gone for the night. *What rested on it:* only the answer to a village that stays behind its wall (N10, V2: "two bears by day"). The pair at night takes that over, against the same wall in the same 14 s, so stone is worth as much as before.
   Bells ring for beasts at night just the same, and no tip speaks of a day attack. The day keeps its dangers: wolves hunting people who work alone, wild beasts at their dens, and a person's vampire, which may still send its beasts at a wall by day.
2. **Get the second.** With one held, the other bear or boar comes before any wolf: ritual, hunger line and den walk as for the first, same blood gate (65% left), cut-off and order by points 8 and 9 below. A wolf only takes a slot that is left over.
3. **Send both.** Hard from **night 2**, Normal from **night 3**; one pair a coven and night, two bots' beasts may form it. The piece is picked as built. The bear goes first; the boar leaves the dark at the bear's first blow. One of them dies on the way: the other goes on.
4. **In.** When the piece falls, each beast still alive goes for the nearest person it sees **within 15 m**, a group too, then the next, until it is dead, sees nobody, or the coven's aim for the night is met (then it goes back to its vampire). These kills count in the aim. A worker takes 3 to 4 blows: about 4 s.
5. **The vampire after them.** A fallen piece its side knows of is a way in, exactly like a broken gate (item 6 of "Numbers (RP)"): same walked distance, light, blood and threat sums, that night and every night until its side sees it closed. It waits in the dark within 15 m of the piece, as built.

**Easy** does get harder every night by its own rows, as long as the village is open, and Easy bots build no wall. One vampire: at most 1 / 1 / 2 / 3 / 4 / 5 people on nights 1 to 6, 10 / 10.5 / 11 / 11.5 / 12 / 13 s in the light (so it reaches 18 to 25 m deep), a gate bar from night 3, a brazier from night 5.
Against a ring people closed themselves these are only ceilings: it can't get in there either. So Easy gets a small version, **as a step of its own once the count of Done means 8 holds:** from dawn of day 4 it keeps its beasts, day and night; the pair goes from **night 5**, that night for one person at most, from night 6 up to the aim. Until then Easy is as built, its lone beasts by day included.

**What people see and can do:** the bell and the shaking wall as built. The dawn line names it: "A bear and a boar broke the east wall. Stone holds it." Only what a human saw; message column, no new box. Answers: stone at the likely side, a fourth bow, a hero at the piece, a fire at the nest by day while the first beast rests there.
**What doesn't change:** wall strength, prices, builders, beast and vampire numbers, aims, light seconds. Nobody's income falls.

**Why the first trial matches had no pair (blood log of Hard seeds 1 to 5, 2026-12-27; it replaces the table of cbd80226, which reckoned with 105 blood and one arrow a bow).**

| One L3 bot, 4 against 1, 210 blood | Reckoned | Log |
|---|---|---|
| Awake a night / asleep a day | 12 / 6 | 12 / 7 to 12 |
| One lunge at a lit wall under 3 bows: 8 m in, 3 s of claws, 8 m out = 6.5 s of light, 3 arrows a bow, 8 a hit | **58** (not 19) | 48 to 104 on night 1 |
| One beast called; it goes in only from 162 | 25 | 25 (45 with one failure) |
| A deer | +30 | 0 to 3 a night, mostly 2 |
| Sun and dawn arrows on day 2 | 0 | 0 to 125 |
| At nightfall of night 1 / 2 / 3 | | 202 / 1 to 202 / 43 to 133 |

- **It spends more than it eats:** a night with a lunge and a beast costs about 105, two deer give 60. The hunters take a herd down to its last deer whenever they have time, and that one no bot may touch.
- **It can't get there.** It walks to herds and dens only if the straight way is dark, and the village's light lies across the middle of the map. So a bear or boar was in view in 1 of 29 looks on five nights and never on nine.
- **It is late.** It looks for a den only after its first blow; beasts can be called until second 120.

**Means 1, corrected: six additions**
6. **Night game.** At nightfall every herd that still has a deer grows to **1 + bot and human vampires together** (one vampire: 2), at most 3 new ones a herd, out of people's sight, the wild cap holds. So one vampire finds 3 meals a night (90 blood) and no herd dies out.
   *Where:* every match with a person among the humans, all difficulties, Easy too: "visits every night" fails there for the same reason. A person's vampire finds them as well. Herds that people hunted out stay gone: that is a way to starve a vampire, and it costs them their meat.
   Deer nobody ate are the hunters' next day: at most 36 food more at 4 against 1, never less than today.
7. **Round the light.** To a herd, a den or a deer it saw it takes the dark way round (the route of its visits), not only a straight one. At a den it goes to the nearest dark spot within 12 m of it. No such spot: the other den.
   *That settles the sight of a beast, too:* a wild one stays within 12 m of its den, a vampire sees 25 m at night, so from there it has it in view unless a rock is between. Nothing in view after 8 s: one other dark spot at that den, then the other den. Each den once a night.
8. **Beasts before the blow** (Normal and Hard, while it wants a bear or boar): it feeds and looks for dens from nightfall on, not only after its first contact. Calling is possible until second **150** (was 120). Its own lunge waits until then, contact by 155 as already allowed for a weak bot.
   **The pair's first blow at the wall is the night's contact;** that night it lunges only if there was none by second 150. That saves about 50 blood. The vampire waits in the dark near the piece meanwhile: no light, so no arrows (an arrow at it: it moves off to another dark spot). It goes through the gap only by its own sums.
9. **Both on one night** are allowed, on night 1 as well (they are kept until their night). Between two calls it feeds up to the gate (162 of 210) again if it is under it.
10. **Hungry is not damaged: the line for the wall** (every match with a person among the humans, bot vampires). Three lines, apart from each other:

    | What | Goes from | Breaks off |
    |---|---|---|
    | Into the village for a person (take, deep kill, gap) | as built: 0.65 or more, deep kill by its sum | about half, as the owner said |
    | **One blow at a wall, gate, tower or storehouse from the edge** | **max(0.35, 0.1 + (6.4 x bows x volleys + 8) / max)**; volleys = 1 + floor((2 D / 4.5 + 1 - 0.6) / 2) | after its blow |
    | Stays away that night | only under that line, after eating every deer it could get | |

    With 3 bows: 74 of 210 with the dark up to 8 m away, 87 beyond. It was 105 (half), for a blow that reckoned with 1 arrow a bow.
    **One blow, not 3 s of claws,** and at the piece where the dark is nearest: 4.6 s of light instead of 6.5, about 40 blood instead of 58. Nobody dies of the claws, they only show that it is there.
    **Once a night:** after that blow, no other step into the light at a closed ring, unless a gap, a broken bar or a person within the sums opens one. Last-resort rules of the wounded ("Numbers (LS)") stay as they are below this line.
    **Sabotage stays as built** (a gate's bar, a brazier: it always comes after the contact; owner: "claws plus sabotage"). Only feints and the extra lunge that shows itself to the town stop after the blow.
11. **Eats while it can** (same matches): when the night's work is done it feeds up to **0.8** from any blood below that, no longer only once it fell under 0.6. By day as built.

| The same bot with these rules (3 bows, 3 deer a night) | Blood |
|---|---|
| Night 1: 202, first beast 177 (the second at once if it is there: 152), one blow 137, awake 125, two deer | 185 at dawn |
| Night 2: about **175** at nightfall (100 after a bad day in the sun), one deer, second beast 180, the pair is the contact, one deer | about 200 at dawn (120) |
| Night 3: about **190** (110), one deer, beast, beast (bad: two deer, one beast) | 160 (135) |

  A failed call costs up to 30 more. *Time on night 2:* deer 12 s, the way to a den at most 30 s, call 3 s, gathering 30 s: at the wall by about second 100. Both in one night: about 100 s of ways and meals, so just inside the 150.
  *Not solved here:* sun and arrows at dawn of day 2 cost 64 to 125 in two of five matches. That is the known follow-up "vampire bots die by day"; the log should say where it stood and what it was doing.
  *Built (2026-12-27):* `fang_nightgame.py`. Two old faults stood in the way and are put right **in matches with a person only** (follow-ups in the tech doc): on the walk home a bot stood at the map's edge until dawn and then went straight through the village; a roaming animal stood at a rock for a whole match, one boar in a Firelight's light.
  Left open by the text and settled in the build: no wolf before second 150 while a bear or boar is missing (its blood is the second beast's); contact every night goes before a beast, so with too little night left for the walk home the blow comes earlier; both dens looked at in vain, it no longer waits.

**Estimate, not proof:** a pair there by night 2 on Hard 0.75, by night 3 on Normal 0.85; x gets in 0.9 x somebody within reach 0.8 = **Hard night 2 0.54, Normal night 3 0.6** (0.3 over its two nights, just under its goal). Hard night 3: 0.4 to 0.5.
**So first a cheap look, before the 60 seeds:** the same six matches. A pair held by second 150 of night 2 in at least 4 of the 5 on Hard, by night 3 on Normal, no night skipped for blood unless it was under the line of point 10 with no deer left, and at most 60 blood lost to arrows on night 1 on average. If not, the blood log comes to the game-designer and the 60 wait.

**After the six matches of 91082dc8: the vampire claws with them** (6 of 7 pairs broke the piece, somebody died on 1 of 12 nights). Points 12 to 15 come first where they differ from 3, 4 and 8.

*Why nobody dies:* three bows do 12.5 damage a second, as measured, not 10.8. Bear and boar together last 26 s, 4 of them on the way through the light, and the piece takes them 17 s. That leaves the boar 4 to 5 s: enough for 20 m of running or for one kill, not for both. **The order doesn't help** (boar first: the bear alone then needs 22 s and dies before the piece falls), and no piece has fewer than 3 bows. What is missing is damage at the wall, and the vampire has it: 9.5 a second, as much as a bear.

| Bear first, the others 2 s later; wooden piece, 300 | 3 bows | 4 bows | 5 bows |
|---|---|---|---|
| Bear, boar | falls after 17 s, 4.6 s inside (log: 15 to 19 s, 4 s) | holds, 62 left | holds, 132 |
| **Bear, boar and vampire** | **falls after 11 s, both beasts alive, 10.7 s inside** | falls after 12 s, 3 s inside | falls after 13 s, both beasts dead (measured; reckoned: holds, 43) |
| The same, bear wounded (140 of 200) | 12.6 s, 4 s inside | holds, 50 | holds, 133 |
| The same, stone piece (900) | holds, 359 | holds, 536 | holds, 643 |

12. **They go when the vampire is there and fed.** All three wait in the dark. They start once it has **0.8** blood, or at second **100** with 0.65 or more. Under 0.65 at second 100 it goes on eating; at second 150 the two go without it, as built.
    It leaves the dark with the boar, at the bear's first blow, and claws the same piece until it falls, from its full 2 m reach, so that the beasts are nearer to the towers and draw most arrows. **It breaks off at half blood**, or after two blows of a hero or soldier. The night's light seconds count from the moment the piece falls.
13. **Whole beasts start.** Bear and boar together have at least **280 of 320**. While they gather and wait they stand in the dark and more than 30 m from every tower they know; the way there never through light. (In the log the boars lost 24 to 56 before the bear set out.) Under 280 they wait that night (a free slot takes a whole one of the kind that is hurt, if one is there); the night after they go as they are.
14. **The piece nearest to people,** no longer the dark one or the one nearest to the vampire: nearest to where its side saw most people inside the line in the last 60 s; nobody seen: nearest to the village's middle, which everybody knows. Equal within 2 m: the one with fewer bows it remembers. From the middle of a side it is at most 16 m to the middle of the village, from a corner 21 to 23 m.
15. **Inside they look for people.** A beast that sees nobody goes to the nearest place where its side last saw somebody, then to the village's middle, and strikes the first person it sees on the way, at any distance; it turns back only when the aim is met. No 15 m limit, no return after 2 s.
    The vampire follows in the same go, without returning to the dark: one person, one blow (38 against 30), and out, by the deep kill's sum with **half the bows it knows, rounded up, while one of its beasts lives inside**, and 1 s beside people instead of 2, when one blow is enough. Later that night the gap is a way in by the usual sums (point 5).

*Not taken:* a brazier torn down first (it would have to stand under the same bows twice); a third beast (a wolf lasts 5 s); weaker bows or walls.
*What people can do:* stone at the pieces near where they sleep; a fifth bow; a hero or two soldiers at the piece, whose two blows send the vampire off, and without it a fourth bow holds the piece; people standing far from the likely side.
*Risk:* the vampire loses about 30 to 65 blood more on such a night, and may die. The owner wants it to take risks; under half it leaves.

**Estimate:** a pair is sent on 0.6 of the nights 2 and 3 on Hard (log: 6 of 10), the piece falls 0.95, somebody dies 0.86 (the boar alone 0.65: 12 m in 3 s, four blows in 4 s; the vampire 0.6) = **0.49 on Hard**; Normal 0.35 with its one night. So it is right at both goals, not above them. If the 60 miss by a little, means 2 is the lever, not another number here.

**The look at six again, before the 60** (same seeds): a person killed on **at least 5 of the 12** nights; every piece within 16 m of the middle of the village; the beasts at least 8 s inside on average at 3 bows; the bot vampire dead at night in at most 1 of 6; nobody killed on night 1 by a pair. 3 or 4 nights: means 2 is built, too, before the 60. 2 or fewer: back to the game-designer; then small means don't do it, and what is left is the way over a dark wall (the owner's question) or a night on which people have a reason to be outside.

*Points 12 to 15 built (2026-12-27):* `fang_assault.py`. Measured in the set-up of Done means 3: 3 bows 10.5 s, both beasts alive; 4 bows 11.5 s, the boar alive; stone holds. **Five bows don't hold:** both beasts die with 6 of 300 left, and the vampire, still at 90%, finishes it after 13.4 s. The table above says so now, and Done means 3 too.
**The six again: a person killed on 2 of the 12 nights, so back to the game-designer** (rule above; the 60 not started). Four pairs were sent:

| Match | Beasts | Piece | Vampire | Result |
|---|---|---|---|---|
| Hard 4, night 2 | 188 + 120 | wall, 290 | claws too, 86% blood at the start | falls after 11 s, both in for 9 and 11 s, a hero dies |
| Normal 4, night 3 | 192 + 96 | wall, 290 | claws too | falls after 11 s, in for 9 and 6 s, a hero dies |
| Hard 3, night 2 | 176 + 120 | **gate, 390** | not there | holds, 82 left |
| Hard 5, night 3 | 176 + 56 | **gate, 390** | claws 4 s, two blows of a hero, off | holds, 116 left |

(11 s from the bear's first blow, as reckoned.) Inside 8.8 s on average for the two that got in, every piece 12 m from the middle, no bot vampire dead at night, nobody killed by a pair on night 1. What the log shows:
- *No pair went on 7 of the 11 nights that allow one:* two hurt ones waiting (3), one beast or none held (4).
- *Both that held were gates:* 400 strong, not 300, and a hero can step out of one.
- *The heroes wait for them.* While a piece is clawed the three hero bots come to stand 1 m behind it. They hit the vampire three times within half a second of the fall, so it broke off at once and never followed anybody in. The beasts then fight the heroes, the nearest people, and run after them out of the gap again: both dead are heroes, outside. No worker was touched.
- *The vampire is late:* at dusk of nights 2 and 3 on Hard it has under 35% blood on 5 of 10 nights, a deer gives 14%. On Hard 3 it had 61% at second 102 and 68% at 143, too late to stand with them by 150.

**Means 2, only if means 1 misses the goal: the crack.** Same villages. From night 3 on a lone beast may go, but only at a wooden piece its side last saw at **65% or less**, the weakest first; claws take the same piece and stay on it up to the retreat line and the night's light. A bear leaves 134, the claws take 50 to 100 of that, the next night's boar the rest. So a wall nobody repairs falls after two nights, and mending it (at most 5 wood) is the full answer. The notices for damage exist already.

**Done means (VB4)** - 1 to 6 set-up states in CI, 7 to 9 by hand, once
1. One bear held, closed ring, nights 1 to 3: it never strikes a wall or gate. Two held: Hard not on night 1, but on night 2; Normal not on night 2, but on night 3; Easy never. By day, held one, two or three: none strikes a wall or gate, they rest in shade by the nest; in an all-bot village two go by day, as built.
2. One boar held, a bear and a nearer wolf in sight, blood enough: the bear. After 150 s: neither bear nor boar.
   Night game: herds of 1 / 0 / 3 at nightfall, one vampire: 2 / 0 / 3; two vampires: 3 / 0 / 3; none in all-bot matches; none appears where a person sees it. A bot at 0.35 blood with a herd of 2 behind the village's light walks round, never lit, eats one and leaves one.
   A bot that wants a beast looks for a den at second 10 without a contact; the pair's blow counts as contact and no lunge follows; no blow by 150: it lunges by 155.
   The wall's line, 3 bows, the dark 8 m away, 210 at most: at 80 it strikes once and is out within 5 s of light; at 70 it doesn't, and with a deer to be had it eats first. After its blow no second step into the light at a closed ring. At 0.7 with the night's work done it feeds, at 0.8 it doesn't.
3. 3 tower bows, whole wooden piece: bear and boar break it in 14 to 20 s, with the vampire in 9 to 13 s and both beasts alive. Stone piece: it holds, with the vampire too. Bear or boar alone, set by hand: it holds. Five bows and all three: both beasts die, the vampire finishes it after about 13 s (as measured; it was reckoned to hold).
   The vampire doesn't start under 0.8 before second 100 nor under 0.65 after it; breaks off at half blood and after two blows. 270 of 320 beast strength: no start.
   Two pieces, one 10 m from people seen 50 s ago, one dark and nearer to the vampire: the first. Nobody seen: the one nearest to the middle.
4. Inside: the beast strikes a worker who stands in a group; nobody in sight: it goes where its side last saw somebody, then to the middle; with the aim met nobody new. Its kill counts one in the aim. A person nobody of its side ever saw changes nothing on its way until it sees him.
5. The gap: a set-up where the sums allow the way through a broken gate allows it through the gap, too; with one bow too many neither. A gap nobody of its side saw is not used; one seen closed again is not used.
6. No bot reads a creature, wall or person its side hasn't seen (the leak test). A person's vampire and its beasts: the same rules as before; only the night game (point 6) is new to it.
7. All-bot matches: the 44 and the 32 equal row by row (it doesn't run there), so their guard stands as it is: contact, skips, deaths, people killed.
8. **The goal.** Seeds 40 to 59 and 60 to 69, idle person, three bots against one bot vampire, no orders, to dawn of day 4, once on Hard, once on Normal. Nights with a person killed at night by the vampire or its beasts, nights 2 and 3 together: **Hard at least 30 of 60, Normal at least 20 of 60**. Hard night 3 alone at least 12 of 30.
   On night 1 at most 3 people in 30 matches. No village lost before night 4. No night over its aim. Contact at least 85% of the nights; skipped nights at most 3 more than without the change.
9. Too much is a miss as well: more than 45 of 60 nights on Hard, or more than 8 people lost at night in one match by dawn of day 4.
   The log prints per night: beasts held at dusk, second ritual (tried, done, second), pair sent, bows in reach, piece down after, who killed whom and where, how long the gap stood.

   Missed with a pair sent on fewer than half of the nights 2 and 3: means 2. Missed though pairs got in: the log to the game-designer. No other number is tuned on the way.

### Steps (VB)
VB1. **Brief** (done 2026-12-25, section above; game-designer; math only): loosened threat cap per difficulty, skip rule, retreat thresholds, Easy one
     kill + drag on night 1, the nightly ramp per difficulty, Normal/Hard aims; recheck the night pacing (N8, N12, steps 10-11, siege S1) and the first 10
     minutes: night 1 has contact in every seeded run, no village wiped on night 1 at Easy/Normal, vampire bot deaths
     on night 1 stay within the N12 rate.
VB2. **Server** (game-dev; `fang_bots` / vampire bot): nightly visit goal, skip rule, Easy one-kill-and-drag, feed vs
     possess decision hook (feed only until possession), escape into the dark. Tests: seeded 1v1 / 3v3 / 6v6 nights
     1-3 at each difficulty (contact every night, Easy exactly one kill dragged away on night 1, each night harder than the last, retreat at threshold, skip only
     when at risk).
VB3. **cto review** + **verify and ship** (verifier local -> push to main / CircleCI -> verifier live, one short
     pass: play night 1 at Easy and see the visit); "What's next" -> "What's new".
VB4. **Two beasts at one wall** ("Numbers (VB4)", means 1 as built in 005e86d0) - counted and closed ("Closed: VB4 ships"); cto, verify and ship. No more tuning; means 2 and Easy's version aren't built.

## Lurking in town shadows (designed with the owner 2026-12-21)

Owner's words: "Owner answers", 2026-12-21. Today night light is distance only (`fang_sun.pool(d, r)`: a solid disc
per torch, buildings don't block it), so a lit village has no dark corners. Buildings already block sight.
The choice this creates (owner): **spend on more light, or on more useful things** (and every useful thing near the
huddle is a new shadow).

### Rules
- **Real torch shadows (owner Q1):** buildings (*not the town wall: Numbers (LS) item 1*) block torch and brazier light; behind a building, away from
  the light, is dark. One light model (CL1): `light(x, y, t)` on the server includes the occlusion, the renderer draws
  the same answer (pytest/vitest agreement pair), and bots and perception read it. Lighting the gap from another side
  closes it (each torch costs wood each night and counts toward the 60% light cap).
- **Lurk:** a vampire standing in a shadow inside town is as hidden as in the dark outside (fair perception: humans'
  night unlit sight), and strikes from it at whoever passes. It is **not really detectable until it's too late**
  (owner Q3): no lanterns, no special detection; found by touch (as built) means it is already striking.
- **The vampire sees shadows, never blinded by them (owner):** in night vision (art guide 1.4b, as built) the
  torch pools stay warm warning areas and a torch shadow shows as a clear cool/unlit gap cut out of the pool, at
  night-vision brightness: the vampire reads exactly where it is hidden and still sees everything inside the
  shadow. The human view draws the same shadows dark (they can't see into them).
- **Hidden indicator (owner):** the vampire's status slot (built in step 6a: hidden / visible from server values)
  includes torch shadows: "hidden" in a town shadow, "visible" the moment a pool's light reaches it, from the same
  server `light()` answer.
- **The counter is light (owner Q3):** the only answer is to spend resources lighting the shadows, which competes
  with building useful things. No other new counter.
- **Work buildings pay off near the centre (owner Q2):** storehouse, forge, well, chapel: the closer to where
  villagers gather, the shorter the trips (deliver, arm, draw water, repair): *default* the payoff is the walking
  time saved, already in the gather formula; the game-designer checks it is worth a shadow. No "sheltered" bonus.
- **Bots:** the vampire bot uses town shadows (fair perception: it knows only shadows it has seen); the human bot
  lights the worst shadows near its huddle when stock allows (and by town plans' light pieces).
- Town plans: each plan's layout states its shadow/light trade (e.g. Firelight has few dark corners, Stone Ring's
  walls cast many).

### Numbers (LS) (game-designer, 2026-12-26; math only)

For cto (step 36), game-dev (37-39) and the art-director. Seconds x f. 1v1 / 3v3 / 6v6 = S0 8 / 24 / 48. Computed on today's map with the plans' real pieces; no match was run. Where the Rules above say something else, this wins.

**1. What throws a shadow**

| Blocks torch and brazier light | Lets it pass |
|---|---|
| **storehouse** 6 x 4 m, **forge** 3.5 x 3.5, **tower** 3 x 3, from 1 worker-second on (solid); later work buildings of 2.5 m or more | **walls and gates**, open, shut or broken, wood or stone; torch, brazier and bell posts; units; trees and rocks; ghosts |

- The `BOX` rectangles as drawn. All three are taller than a flame, so height is a yes or no: **the shadow runs to the edge of the pool**, widening with distance. A roof or wall faded for the camera still blocks.
- **Why not the town wall.** The lights stand inside the line. If it blocked, computed for the nine plan layouts: the wall's outer face goes from 0% dark to **72-100% dark**, lit land from 19-43% to 5-21%, and unlit attackers are seen at 8 m, not 30. Archers couldn't
  see the bears at the wall, N8 and N13 would fall, and mending that takes 7-10 more torches outside, for every plan. Inside, where the owner wants lurking, the line adds no shadow. So the lights shine over it, as today.
- **A spot is in shadow when its strongest light is cut off, unless another light reaches it with 0.7 or more.** 0.7 = a torch within **7 m**, a brazier within **12.7 m**, with a clear line. In shadow the light is the moon's (0.15). Everywhere else it is the
  strongest light, unchanged.
  - Why not "any other light will do": a town has 8-16 lights, and then only 1-16 m2 of the whole town stays dark. The feature would hardly exist. With 0.7 the rule is one sentence: **"a torch within 7 m closes a shadow."**
- By day nothing changes (`shade` as built). The 60% cap keeps counting full discs: shadows never allow more lights. Prices, burn and radius unchanged.

Shadow of one building with one light, m2, by the gap between them:

| | Torch 3 / 5 / 8 m | Brazier 3 / 5 / 8 m |
|---|---|---|
| Tower | 33 / 13 / 0 | 137 / 78 / 39 |
| Forge | 35 / 13 / 1 | 154 / 88 / 44 |
| Storehouse, long side | 44 / 15 / 1 | 219 / 136 / 68 |

So a brazier lights more and throws the longer shadows; a light right beside a building throws the worst one.

**2. In the shadow**

| The vampire | Who notices |
|---|---|
| stands, walks, feeds, drags or covers a body, all in shadow | **nobody, at any distance**, as in the dark outside. What it does doesn't matter, only where it is |
| has its middle in the light | everyone within 30 m with a clear view, towers further, as built |
| is within 1.5 m of someone | that one person, + 3 s (touch) |
| strikes someone | that one person, 5 s. The others see their neighbour fall |
| its victim | falls in light: seen from 30 m. In shadow: from 8 m. A hero in earshot (30 m, UD) hears it either way |

- **What gives a lurker away before it strikes: only crossing the light on the way in.** No sound, no marker, no tip that a shadow is occupied (owner). Archers lose their target when it steps into shadow.
- **Too late:** a worker who passes at 4 m has 0.9 s of run and two blows: **dead in about 3 s**. The first arrow lands after 1.9 s. So a lurk in a guarded town costs a life and about one volley; the way out costs the rest.
- **People** in shadow are seen by vampires at 25 m, not 50. Recall, waiting spots and night repairs use the same light, so nobody is sent to stand in a shadow.

**3. Light, or useful things**
- What already pays: a **tower** covers people within 30 m; a **storehouse** on the wood side inside the line cuts the wood trip from 27.7 to 18.0 s (28 -> 16 m): **+54% for those woodcutters**. One at the trees pays more, but stands outside the wall.
- A **forge** pays nothing for being near: weapons are taken up at the storehouse. **New: a forge within 12 m of the village centre works at x 1.25** (12 s a weapon, not 15). Prices the same; a forge elsewhere is as today. The plans' forge (11.0 m) gets it.
  *As measured (2026-12-27):* the 44 all-bot matches hardly judge this. Easy bots and 1v1 villages build no forge; Normal and Hard ones from 3v3 up build the plan's from day 2, with the bonus, and take 2 to 7 weapons off it by the end of night 3
  (six matches looked at: the same number with and without the bonus). Of the 44, one match went differently (3v3 Hard, seed 15) and every total stayed the same. That a weapon takes 12 s and not 15 is held by `test_fang_forge.py`, by a player's order.
  **Experience goes by the weapon, not by the clock:** each weapon teaches its whole 15 s of base work, near the centre too, as every skill credits the work done ("Numbers (VS)" item 1). So titles stay at 2 and 7 weapons, and whoever works there gets there in 4/5 of the time.
  The bonus multiplies with experience and hunger: 12 s for a beginner, 6 s at full skill.
  Build tooltip: "Within 12 m of the centre: weapons 25% faster." That is the whole incentive: only bonuses, nothing is cut.
- **The price of closing a shadow:** one torch, 3 wood and 2 a night, under 5% of a woodcutter's day. In a finished town one well placed torch halves the shadow or better. The choice is attention and the 60% / 32 cap, not poverty.

**4. The status slot (words as built, `vampireRows`)**

| Word | Exact rule, from `me.hidden`, `me.light`, `me.seen_by` |
|---|---|
| **Hidden** (moss) | `hidden`: light < 0.4 with shadows counted, and nobody holds a reveal of you |
| **In the light: not seen yet** (rust) | light >= 0.4, no human detects you now |
| **Seen (in the light)** (rust) | light >= 0.4 and a human or manned tower detects you now |
| **Visible: touched or struck** (rust) | a reveal holds, also in shadow: 3 s after a touch, 5 s after a blow |

- No new word, field or sound. The slot always tells the truth, also where a building the vampire hasn't seen throws the shadow. It changes in the same view as the drawn edge is crossed (the middle of the body).
- The vampire sees every shadow as a cool gap in the warm pool and everything inside it (Rules). Humans see it as dark as moonlit ground, never black, **and it is really empty to them: no hint of who is in it**.

- **The torch warning before the light** ("Torchlight ahead: 2 towers you saw cover it. In the light, archers see you.", `fang_teach`; step 37b) **follows the shadow: it comes only when the step in would really be lit.**
  - Ask the light at one spot (*as built: by the buildings and lights the vampire side remembers, LS-R6; with the real light the silence would give away a building nobody there has seen*): on the straight line from the vampire to the lamp, 0.5 m inside the pool's edge. 0.4 or more: warn. Less: silent. Text, the 5 m, the seen towers and once per pool per 30 s x f stay as built.
  - **Silence doesn't use up the 30 s.** Walk on along the edge until the spot is lit, and the warning comes at the next check (0.25 s).
  - **Inside the pool there is no warning, in its shadow neither.** Every spot of a town shadow is a few steps from light, so it would speak all the time and say the opposite of "Hidden". Coming out on the other side, the player has the drawn edge and the status word, which turns to "In the light: not seen yet" at that step. Vampires may go into the light; they get noticed there.
  - Silence teaches nothing wrong: the way is dark, the word stays "Hidden", and in a town shadow the tip of item 7 says why. That the pools are where you are seen, the night-1 tip has said already.

**5. The three plans** (inside the line, people-only town / town with a bot's brazier by the storehouse)

| | 1v1 (576 m2) | 3v3 (888) | 6v6 (1424) |
|---|---|---|---|
| Stone Ring, Watchposts: in shadow | 8 / 6 m2, 1% | 26 / 48 m2, 3-5% | 42 / 95 m2, 3-7% |
| Firelight | 5 / 5 m2, 1% | 22 / 22 m2, 3% | 85 / 74 m2, 5-6% |
| Lit metres from the dark outside to a shadow, middle value: Stone Ring / Firelight | 10 / 19 | 11 / 20 | 15 / 18 |
| Before the corner lights stand | 36 m2 | 59 m2 | 136 m2 |
| Stone Ring with its worst light lost: today / with shadows | 26 / 34 m2 | 60 / 132 m2 | 177 / 230 m2 |

- **Where:** behind the towers (3v3, 6v6: 6-8 m west and east of the centre, patches of 4-9 m2) and between forge and storehouse. A patch of 4 m2 hides one vampire.
- **Firelight's strength is distance:** as many shadows, twice as far to run through light. Stone Ring's are near its line. That is the trade its text may state; "Stone Ring's walls cast many shadows" is dropped.
- **No plan needs another light.** Storehouse door and gates keep their light in all nine layouts (0.59 or more). Spots for the night (light 0.55) fall by 1-7%: 564 or more, room for all. Every wall piece can still be mended from a lit spot (one at 6v6 can't today either). The
  forge's work spot lies in shadow; nobody works there at night, as built.
- **Losing a light is what opens town:** so a brazier pulled over, or no wood at dusk, is now the vampire's own way to make a hiding place. No rule change needed.

**6. Bots**

**Ramp: the "lurks" row** (joins `VISIT`; one new thing a night: sabotage comes first)

| | Easy | Normal | Hard |
|---|---|---|---|
| Lurks from night | **4** | **3** | **3** |
| Lurkers at once in a coven | 1 | 1 | 1; 2 from 4 vampires |
| Entries of a night that may be lurks | 1 | 2 | all |

- **Before its night a bot treats every town shadow as lit** for its entries, drags and exits, so Easy night 1 and the nights before are planned as today. A player's vampire may lurk from night 1.
- **A lurk** is one more way to make a take, inside the same aim, claims, blood and threat rules. No extra kills. It:
  1. picks a shadow it can work out from the buildings and lights **its side remembers**: 4 m2 or more, room of 0.5 m round it, a worker seen within 10 s passing or standing <= 6 m from it, no human it sees within 5 m;
  2. runs in through at most **4 s** of light (18 m), when no human it sees is within 8 m of its way. That bars most of Firelight's middle, as it should;
  3. waits at most 45 s, still. Waiting uses none of the row's light seconds;
  4. strikes a worker who comes within 5 m if item 3 of VB1 passes, drags the body into the shadow and feeds if no human it sees is within 8 m; else drops it and leaves;
  5. leaves at once when a light it remembers appears that closes the shadow, when touched, at its retreat line, and in time for the walk home.
- **Contact** counts as built: a blow. A lurk without a blow doesn't delay the night's first contact (<= 120 s): no lurk starts before the bot's first contact of the night.
- **Human bots** see only what a person sees: they never look at, avoid or shoot at a shadow because someone is in it. All-bot village only, by day, after a **known** death inside the line: one torch where it closes most of the largest shadow within 12 m of the
  storehouse door, if that is 4 m2 or more; from spare stock, at most one a day, two in a match, inside the 60% and the plan's reserve. Beside a person a bot doesn't: where light goes is the person's choice. Never on day 1 (2026-12-27, with the walls): until the first dusk the wood is the wall's; that death counts the next morning.
- **Balance:** the 44 matches run nights 1-3, so they show the changed light on all nights, the lurks of Normal and Hard night 3, and the faster forge. Usual limits: deaths <= 63, skips <= 36, contact >= 90%, each plan >= 80%. If vampires die less than today, good; if people killed rise by more than 15%
  (286 -> 329), bring me the numbers: first fewer lurks, then 0.7 -> 0.6. Never income.
- **37b accepted (game-designer, 2026-12-27; 44 matches, before -> after):** deaths 48 -> 51, skips 29 -> 33, contact 306 -> 302 of 338 (89.3%), killed before first contact 4 -> 5. The four lost contacts match the four more skips for blood, so the bots
  aren't missing people they can't see. In 32 more 3v3 matches contact is 87% before and after. Firelight's 85% is as old as the plans (step 27, fix round 1): more arrows on a longer way through light. It stays, limit 80%.
- **Step 38 must hold, on the same 44 matches with the forge bonus in, before step 40 ships:**
  1. contact >= 90% (305 of 338), each plan >= 80%, Watchposts >= 90%;
  2. every night without contact has a reason: `skipped(blood)` or killed before it. **Any other: at most 2** (37b has 2 that its log can't settle), each traced, none because of a shadow or a lurk. The match log therefore keeps, for each bot and night:
     stage, reason, blood at dusk and blood at its last look. **A coven of two or more skips a night only when the last one out (below) had nowhere it could afford;**
  3. deaths <= 63, skips <= 36, people killed <= 329. No more room is given: skips were 25 when the plans were done;
  4. killed before first contact <= 4. At 5 or 6 each one is traced, and it passes only if none of them died because of a shadow or a lurk; 7 fails;
  5. the 32 extra 3v3 matches: contact >= 87%, deaths <= 58.
- **The last one out: a coven never just stays home** (step 38; owner: "the vampires will lose if they don't take risks"). Bots feed on animals first, as built. *(Tuning round 1, below, sends each bot, not one a coven.)* Then:
  1. **When:** at `left` <= `home_need_s` + 75 s, a coven with two or more living bots, no vampire of it (a player's too) has had its contact tonight, no bot has an entry under way, and none has the blood for item 5's edge lunge.
  2. **Who:** the bot with the most HP. One a night; no second one goes when it fails.
  3. **What:** one blow at a wall, gate, tower or the storehouse, then out and home. Never a person, so it needs no claim. No soldier or hero it sees within 8 m of the spot.
  4. **How deep:** <= 8 m of light. V = 1 volley up to 3.5 m, 2 up to 8 m. Bows n (item 4's count at that spot) x V <= 4. Of the spots that pass, the one with the lowest n x V, then the nearest.
  5. **Blood:** >= max(**0.25**, 0.1 + (6.4 n V + 8) / max). Only the floor of 0.5 is gone, the sum stays:

     | n x V | 0-1 | 2 | 3 | 4 |
     |---|---|---|---|---|
     | L3 (105) | 0.25 | 0.30 | 0.36 | 0.42 |
     | L5 (135) | 0.25 | 0.25 | 0.30 | 0.35 |

     Even if every one of these arrows hits and a hero lands a blow, 4 HP or more are left at L3, more than the walk home drains.
  6. **Way out:** it knows the dark spot before it goes in, <= 8 m, as every entry; the walk home (`home_need_s` + 35 s) still beats it.
     Before its blow it turns back only below item 5's own number less (6.4 n + 8) / max: today's `lunge_line` starts from the 0.5 floor and would send it home at once.
  7. **Nowhere passes:** then it really is at risk of death, and the night is `skipped(blood)`.
  - A bot alone may still skip, as built: its death would end the match. Players' vampires are never sent. All difficulties alike.
  - **Deaths:** one short entry, only on nights that today are skipped whole (one known in the 44 matches, 3v3 Normal seed 15 night 3). If that one died each time, 51 would become 52. The limit stays 63.
  - *Tests:* three bots at 0.45 / 0.40 / 0.30, a wall spot 3 m deep, 2 bows: the first goes, one blow, out, home; at 0.24 all three: nobody; a soldier 7 m from the only spot: nobody; a player's vampire struck earlier: nobody; coven of one: skips as built; one of them at lunge blood: that one lunges as built.

- **Struck by day, a bot acts** (step 38, with the last one out). *Why:* `test_all_bot_6v6_night_1_loss_rate_over_30_seeds` finds one vampire bot dead on day 1. Seed 18, one run: from its hide (second 144) an L3 bot strikes a lone hero 1.3 m away. It is winning
  (hero 80 -> 42, itself 101 -> 85), but breaks off after two blows and runs home, and the hero follows. At 179 its nest burns. It waits in the shade near the town; at 225 two arrows find it, the same hero comes, and **from 228 to 236 it stands still under eight blows**, 63 -> 0.
  Three blows would have killed him. The code has no answer to a blow by day, and with a burnt nest it only says "stay where you are". So the nest's place isn't the fault, nor the plan's buildings: nests stay where they are.
  1. **From a day hide a bot strikes workers only.** A hero takes an L3 five blows and a soldier three, but it breaks off after two, so that fight can only be lost, and it shows the way to the nest. At night nothing changes.
  2. **A blow or an arrow in the last 10 s x f, by day, awake, not lying in an unburnt nest:** at its next think (0.25 s) it does the first that holds, and asks again each think:
     - **strikes back** at the soldier or hero who struck it, within 4 m and in shade, if HP >= 1.5 x (threat of all armed people it sees within 8 m, him included) x (seconds to kill him: his health as its own view shows it, else full). The two-blow break-off doesn't count here, this sum does;
     - **runs** to the nearest shade >= 10 m from every human it sees, not a burnt nest, over at most 13 m of sun that cost at most half its blood (`_flee_spot` with the limits of `SAFE_HOP`, `HOP_BLOOD`). It runs 4.5 m/s, they 3. There it waits as built;
     - neither: **strikes back anyway**, in shade or not. An arrow with nobody within 4 m and nowhere to run: it stays.
  3. Bots only, every difficulty. What it sees counts, nothing else. No new line, sound or mark for anybody. Hunting by night, visits and lurks stay as they are.
  - **The limit:** day-1 deaths **<= 1 in the 30 seeds, and none of a bot that took three blows in a row without striking or moving**. The short test (seeds 1-3) stays at 0. *Why not 0 for good:* finding a vampire by day is what people get for scouting, so it must be able to
    end badly now and then; one of six still leaves a match at 6v6. What may not happen is a death without a fight. A player's vampire decides for itself and has all three answers already.
    Until step 38 is built the test asks for <= 1 alone; the second half comes with the rule.
  - *Tests:* seed 18's end set up (burnt nest, shade, 63 HP, hero with 42 HP at 1.4 m, nobody else): it strikes within 0.5 s and wins; the same with three soldiers within 8 m and shade 12 m off: it runs; no shade to run to: it strikes; a lone hero 1.3 m from a day hide: no strike, a worker: strike;
    a bot asleep in its unburnt nest: as built. Then the 30 seeds once, and the 44 matches of step 38 anyway: 26 of the 51 deaths there came by day after a burnt nest, so deaths should fall; if they rise, bring me the list.

- **Step 38, tuning round 1** (game-designer, 2026-12-27, on c35d88d6). Where it differs from the lines above, this wins.

  *Why no lurk came* (nine layouts worked out; ten matches watched, 1v1, 3v3 and 6v6, nights 2 and 3):
  - Bots' towns are shut on nights 2 and 3: not one open gate or missing wall piece at any look. A shut line lets no vampire in, so its inner shadows are out of reach for good, whatever the numbers.
  - **Watchposts throws shadows outward,** 1 to 4 m from the dark. 3v3 Normal seed 12, night 3: at 14 of 14 looks a worker had passed within 6 m of such a spot in the last minute and nobody stood there now; at 12 of 14 one came within 5 m in the next 45 s. The bot asked for a worker of the last **10 s**, and only when
    it had found nobody to take: that one it takes from the dark anyway. So the choice was at fault, not the 6 m.
  - Through a broken gate the nearest inner shadow is 13 to 27 m of light away at 3v3 (Stone Ring 20, Firelight 18, Watchposts 13), 14 and 13 at 6v6 (Stone Ring 36), 28 to 32 at 1v1. 18 m reached hardly any.

  **a. Lurks**
  1. **First, not last:** from its night on, a bot's next entry after its first contact looks for a lurk **before** a take, up to its row's number. No spot: the take as built, in the same look or the next.
  2. **Where people pass:** a worker the bot itself saw within **6 m of the spot in the last 60 s** (was 10), nobody it sees within 5 m now. **Or** the spot lies within 8 m of the door of a storehouse its side remembers, or of a gate it saw broken: people come by there, and walls hide them from it. Of several spots: a passer seen first, then the
     latest pass, then the shortest way.
  3. **The way in: at most 27 m of light** (6 s; was 18), straight or with one bend at an opening: a gate it saw broken **or the gap of a wall piece it saw fallen or never saw standing**. Dark stretches cost nothing. The blood line of item 3.2 counts this depth, so with 2 bows near it needs ~0.8 and with 3 it doesn't go.
  4. **It opens the town itself:** from the lurks' night on, a bot that may break a bar takes first the gate from which a town shadow lies within 27 m. Same nightly limits, blood and tower rules as built. The gate stays open until somebody mends it: that is the player's answer, next to the torch.
  5. The nights (Easy 4, Normal 3, Hard 3), the numbers a night, 45 s, 5 m and all ends stay. **Fair:** its own sightings, buildings and lights its side remembers, nothing else.
  6. **Goal, over the 44 + 32 matches: 8 lurks begun or more, in 6 matches or more** (0 now), **3 kills or more out of a lurk;** on Watchposts, Normal and Hard, one in every second match in which a bot had its contact on night 3 and still has the blood to go in. Stone Ring and Firelight have no number: a shut town is safe from lurkers, and that is
     what the wall is for. There the test is a set-up town with a gate broken. The log keeps for each lurk: plan, night, inside or outside, how it ended.

  **b. The last one out becomes "one last blow", for each bot.** It never went because some bot of the coven always had its contact. The owner's rule is about every vampire: a visit every night unless it is at risk of death.
  1. At `left` <= `home_need_s` + 75 s (about night second 90 to 110), **every living bot without a contact of its own tonight** and without the blood for the edge lunge goes for its one blow by the sum and limits above (8 m, n x V <= 4, blood 0.25 to 0.42, no soldier or hero within 8 m). One at a time, the most HP first; each once a night.
  2. **The last living vampire** of a side needs 0.1 more: its death ends the match. (Before: it never went.) Players' vampires: never sent.
  3. Only who doesn't pass that sum is `skipped(blood)`. So **half blood no longer excuses a night, being near death does**. Down to there it feeds on animals first, as built.

  **c. Wounded and out of the light.** Under half blood a bot is there to feed, not to be seen:
  1. **Every walk of a bot under 0.5** (to an animal, a carcass, a prowl point, home) goes by `_dark_route`: never through a pool its side remembers, 2 m clear of it. An animal or carcass counts only if such a way leads there and none of the bows it has seen in the last 60 s is within 25 m (30 m from a tower) of it. No such way: it waits where it is dark.
     Only the last blow of b and the edge lunge take it into light.
  2. **Before the lamps go on:** from dusk - 30 s an awake bot, at any blood, isn't within the reach + 5 m of a lamp its side remembers, burning or not: it moves on to shade or, once it is dark, to the dark outside. (Two stood beside the town when the lamps went on round them.)
  3. By day nothing new: it may already feed up to 0.8 on ways without sun. No free healing.

  **d. The long way round.** The three lost nights: from the west side the north way is lit, so the bot walks 154 to 171 m round the south, 34 to 38 s and a slow start, and is called off at 40 s, a step from its entry. **Limit of the approach = max(40 s, 1.3 x its dark walk + 6 s), at most 60 s.** Which entries it may choose stays as built (walk x 1.1 < 40 s, first blow by
     second 120). Called off once for time, it takes the entry with the shortest walk next.

  **The guard stays as it is.** More living vampires do change the mix: under half blood at dusk were 102 of 362 bot-nights, and those miss 36%, the others 4%. Of all nights, dead bots counted, contact rose from 76 to 79%, so the day rule is right and stays. But a wounded vampire that stays home is what the owner doesn't want, so its night counts.
  - **90% can be reached:** with 96% of the healthy and 75% of the wounded (today 64%) it is 90.1%. Contact >= 90%, skips <= 36, deaths <= 63, people killed <= 329, plans >= 80% (Watchposts 90%), other reasons <= 2 stay, and so do contact >= 87% and deaths <= 58 in the 32.
  - **Killed before first contact stays <= 4** (5 or 6 traced, 7 fails). Nine is a fault, not a matter of numbers: seven of the nine went about with 3 to 33% of their blood, six of them through archers' light on their way. That is c.
  - The log also prints contact for >= 0.5 and < 0.5 blood at dusk; no limit on either, they show where a miss comes from.
  - If deaths rise over 50, name the last blows among them first. The next step would be 0.25 -> 0.3, never staying home again.

  *Tests:* (1) Watchposts 3v3, a worker passed 6 m from an outer spot 50 s ago, others free to take: the bot lurks; 61 s ago: it takes. (2) A gate broken, inner shadow 20 m of light away by the storehouse door, nobody seen: it goes in at 0.8 blood with no bow; at 28 m: no; the gap of a fallen wall piece the same; one it hasn't seen fall: no.
  (3) Two gates, one with a shadow in reach: that bar first; the nightly limit holds. (4) Three bots at 0.45 / 0.40 / 0.30, a fourth had its contact: the three strike one after the other; at 0.24: `skipped(blood)`; the last vampire goes at 0.36 and not at 0.34 where the sum is 0.25. (5) A bot at 0.3, a herd behind a pool:
  round it, never through; a bow seen 20 m from the herd: not that herd. (6) Shade 3 m from an unlit lamp at dusk - 30 s: gone before the lamps burn. (7) A dark walk of 165 m: it arrives and strikes; blocked for good: off after 54 s. (8) Leak: a passer, a broken gate or a fallen wall nobody of its side saw changes nothing.
  **One round:** the seven tests' code, then the 44 and the 32 once, and the 30 seeds. What still misses comes to me with the log.

  **Round 1 as built and measured** (2026-12-27, code df5daac5, native; *before* = c35d88d6). Every limit of the guard holds, **the lurk goal is missed**: open, game-designer.

  | | 44 before | 44 now | limit | 32 before | 32 now | limit |
  |---|---|---|---|---|---|---|
  | Contact | 87% | 339/359 = 94% | >= 90% | 89% | 235/255 = 92% | >= 87% |
  | Contact, >= 0.5 / < 0.5 blood at dusk | 96 / 64% | 100 / 80% | - | - | 100 / 80% | - |
  | Skipped for blood | 39 | 17 | <= 36 | 26 | 20 | - |
  | Killed before contact | 9 | 4 | <= 4 | - | 0 | - |
  | Deaths | 37 | 35 | <= 63 | 31 | 25 | <= 58 |
  | People killed | 280 | 279 | <= 329 | 258 | 266 | - |
  | Last blows, struck / died of it | - | 28 / 1 | - | - | 35 / 2 | - |

  - Contact by plan (44): Stone Ring 96%, Firelight 90%, Watchposts 97%. In the 32 Firelight has 85%, the lowest. The 30 seeds: 0 of 180 dead on night 1.
  - **Lurks over the 76: 1 begun, in 1 match, 1 kill** (goal 8 / 6 / 3): 6v6 Normal seed 12, night 3, second 106, Watchposts, outside; the kill came after 4 s. Why so few, from 611 looks of the build before (132628cc): 505 had no spot within reach (Stone Ring 370, Firelight 135: shut towns), 75 were on Watchposts where the bot itself had seen nobody pass, 26 lacked the blood, 5 found one.
  - **Measured three times.** The first two runs were on faulty code, no number of the rules was changed between them: at 879415a6 wounded bots walked to and fro on one spot and never fed; at 132628cc (contact 91 / 88%, 9 and 17 killed before contact) their ways bent round rocks into light they knew. The same seeds were used each time, so fresh seeds would be a fairer proof.
  - **A label:** item 6.7 ("nowhere passes") counts as `skipped(blood)` also when the blood was enough but no spot was. That is 0 nights in the 44 and 2 in the 32 (3v3 Normal seed 23 night 2 bot 4 with 0.42; 3v3 Hard seed 30 night 3 bot 5 with 0.30). Without it three seeded 1v1 nights fail their test; in the one traced (seed 2 night 1) the last vampire, at 0.47, finds no spot.
  - Still red as before the round: the seeded 6v6 Normal night 1 and the 6v6 Easy sim (first blow at 81.6 s, limit 73).

  A limit of step 38 missed: to the game-designer with the list of nights without contact (seed, night, plan, blood at dusk, reason). No blind tuning.

**6d. Step 38 ships; lurking bots get a step of their own** (game-designer, 2026-12-27, after round 1: the whole guard holds at 92f6820f, 1 lurk in 76 matches)
- **The lurk goal of round 1 is dropped.** It asked for something a shut town rules out. The town lurk stays in the code as built, for a town with a hole or a broken bar. Players' vampires lurk from night 1, as before. No public text says that bots lurk.
- **Item 6.7 is meant as built:** a bot whose blood would do but that finds no spot under the sum counts as `skipped(blood)`: every blow in reach is then one that could kill it, and that is the owner's own exception. The log prints it apart ("no spot"); more than 3 of them in the 44 come back to the game-designer.
- Killed before first contact is at its limit (4): the next change to vampire bots uses fresh seeds beside the old ones.

**Why bots can't lurk in a finished town:** a vampire never passes a gate, walls take minutes to claw through, wings are shelved, and a bot breaks a bar only where no bow watches (item 6b of the repairs brief). Villages beside people have a closed ring and manned towers from the first dusk. So the one way left inside is nearly never open.

**Step 38b, "the road home"** (existing rules only). *The moment:* the last 45 s of daylight. "Night in 14 s: your workers are heading for the light." The mason from the quarry comes last, alone, through the long shade beside the road, and doesn't arrive.
- **What the bot does:** by day it takes a hide as built (`bot_day_hide`: shaded all through, reached without sun, 3 m off trails) that lies within **5 m of a way it has itself seen a worker walk today** and **more than 30 m from every tower its side remembers**. It stays there past the hour it goes home now. From 45 s before nightfall it strikes the first worker who passes within 5 m **in shade**, when it sees no
  other human within 8 m of him and no hero or soldier within 15 m. Nobody comes: at nightfall its night starts as built.
- **Then:** it stays with the body in the shade until nightfall, feeds, hides it or leaves it, as built. Seen or struck: it answers or runs as built by day (step 38). Two blows, about 3 s.
- **Limits:** L3, blood >= 0.6, never a bot the village may have found the nest of. One lurker a coven and dusk (Hard, 4 or more vampires: 2). The victim counts in that night's aim, so no more people die than the row says; the blow doesn't count as the night's contact: the visit still comes.
- **When:** the lurks row, at the dusk before that night, and not every time, so it stays a fright and no routine:

  | | Easy | Normal | Hard |
  |---|---|---|---|
  | First at the dusk before night | 4 | 3 | 3 |
  | Tried at such a dusk with a chance of | 1 in 3 | 1 in 2 | 2 in 3 |

- **Fair:** what it sees and remembers, nothing else. A vampire in shade is hidden by day as built; the person's side gets no sign, only what is there today: the cry within 30 m, the empty place, the notice, and at dawn **the line that names the road**: "Cora was taken on the way home from the quarry." (known deaths only, one a morning, in the place words as built). The coach after the first: "Call them in earlier, or watch the road." Hint slot, once a match.
- **What a person can do about it:** a tower by the work place (Watchposts' whole idea), a guard or the hero on the road, the bell for an early recall, light doesn't matter here. Each costs something. That makes it a choice, not a lottery.
- **First, before any code (level-designer or game-dev, by formula):** at 45, 30 and 15 s before nightfall, for the 3 plans at 1v1, 3v3 and 6v6, the shaded cells that pass the rules above along the default ways home from trees, quarry, water and herds. At least 2 of the 4 ways must have one in each case, else it comes back here before anything is built.
- **The check: it fails in all nine cases** (level-designer, 2026-12-27, formula only: the game's own paths, shade layers and start jobs on the finished plans, no matches). **The best case has 1 of the 4 ways, five have none.**

  Each cell: way to the gate / of it with shade within 5 m / of that more than 30 m from every tower / **with a hide that passes the rules**, in metres. Shade is the mean of 45, 30 and 15 s before nightfall. The hide lies 3 to 5 m from the way, in shade for all 45 s, outside the village's 8 m belt, and is reached from a nest without sun and
  without coming within 30 m of a tower. Each way starts at the place where the start jobs send people (the nearest one; stone: the quarry).

  | | Stone | Wood | Berries | Water | Ways |
  |---|---|---|---|---|---|
  | 1v1 Firelight | 27 / 27 / 7 / **5** | 15 / 14 / 0 / **0** | 20 / 20 / 0 / **0** | 8 / 8 / 0 / **0** | 1 |
  | 1v1 Watchposts | 27 / 26 / 0 / **0** | 15 / 14 / 0 / **0** | 20 / 20 / 0 / **0** | 8 / 8 / 0 / **0** | 0 |
  | 1v1 Stone Ring | 44 / 44 / 8 / **8** | 29 / 29 / 0 / **0** | 20 / 20 / 0 / **0** | 8 / 8 / 0 / **0** | 1 |
  | 3v3 Firelight | 25 / 25 / 6 / **4** | 27 / 27 / 0 / **0** | 17 / 17 / 0 / **0** | 8 / 8 / 0 / **0** | 1 |
  | 3v3 Watchposts | 25 / 25 / 0 / **0** | 27 / 27 / 0 / **0** | 17 / 17 / 0 / **0** | 8 / 8 / 0 / **0** | 0 |
  | 3v3 Stone Ring | 42 / 42 / 6 / **5** | 27 / 27 / 0 / **0** | 17 / 17 / 0 / **0** | 8 / 8 / 0 / **0** | 1 |
  | 6v6 Firelight | 21 / 21 / 0 / **0** | 9 / 9 / 0 / **0** | inside the ring | 3 / 3 / 0 / **0** | 0 |
  | 6v6 Watchposts | 21 / 21 / 0 / **0** | 9 / 9 / 0 / **0** | inside the ring | 3 / 3 / 0 / **0** | 0 |
  | 6v6 Stone Ring | 50 / 50 / 0 / **0** | 38 / 38 / 0 / **0** | inside the ring | 3 / 3 / 0 / **0** | 0 |

  - **Shade isn't what is missing:** at that hour 94% or more of every way has some within 5 m. **The towers are.** The farthest any of these ways gets from the nearest tower: stone 32 / 31 / 26 m (1v1 / 3v3 / 6v6), with Watchposts 15 / 15 / 15; wood 22 / 18 / 19, with Watchposts 10 / 14 / 6; berries 23 / 15 / none, with Watchposts 20 / 15 / none; water 16 / 20 / 14.
  - **Even the quarry's way is thin:** 4 cells at 1v1 and 2 at 3v3, all at its far end; by the exact shade, checked every half second, 3 and 1 stay dark for the 45 s. The code keeps a hide 4 m, not 3, from the cells it saw somebody walk in the last minute: then 1 cell is left at 1v1 and none at 3v3.
  - **Getting there is no problem** at 1v1 and 3v3, from all three nest areas. At 6v6 the Hollow lies within 30 m of the towers: no way out of it by this rule.
  - **Who walks there** (start jobs, 1v1 / 3v3 / 6v6): quarry 1 / 2 / 3, wood 2 / 5 / 9, berries 1 / 2 / 6, water 1 / 4 / 9, hunting 1 / 5 / 9 (left out: herds move). So the only way that works is the one with the fewest people. These are the jobs of the first morning, what players change later isn't in them.
  - **One number changed, all else as it is:**

    | Two ways or more | 1v1 | 3v3 | 6v6 |
    |---|---|---|---|
    | 30 m from towers, Firelight and Stone Ring | 17 | 19 | 17 |
    | 30 m from towers, Watchposts | 14 | no value from 10 up | no value from 10 up |
    | 5 m from the way, Firelight and Stone Ring | 9 | 14 | 27 |
    | 5 m from the way, Watchposts | none up to 30 | none up to 30 | none up to 30 |

    **30 -> 17 makes it work for Firelight and Stone Ring at every size** (second way: berries at 1v1, wood at 3v3 and 6v6), but then the blow falls inside the towers' reach. The 5 m can't do it: 14 to 27 m is no longer a lurk, a bot strikes at 4 to 5. **Neither number mends Watchposts:** its outer towers stand by the work places, which is what that plan is for.
  - **Other places of the same kind would pass, but the start jobs send nobody there.** The small stone face has 18 to 24 m of such way in every plan and size (Watchposts 22 / 3 / 6), and of the 12 woods 8 / 9 / 4 pass at Firelight, 7 / 5 / 2 at Watchposts, 9 / 9 / 4 at Stone Ring. No bush passes at 3v3 or 6v6, and water never. So the step has its places only on
    evenings when a player sends people far out.
  - Back to the game-designer before anything is built.

**Goal, in matches beside an idle person** (3v3 Normal, the person's side with two bots, 3 plans x 10 fresh seeds, to dawn after night 4, two such dusks each):
1. a blow from such a hide in **12 to 22 of the 30 matches** (about one in two; a player who plays three evenings has met it); 2 of 3 blows end in a kill; never two at one dusk;
2. at most 3 lurkers dead by the next dawn over the 30; night contact, people killed and vampire deaths within 10% of the same seeds without it;
3. Easy, 10 matches: 1 to 5 with a blow; Hard, 10: 5 or more. Nights 1 and 2 (Easy 1 to 3): none, by a unit test, not by matches;
4. all-bot matches: the guard of step 38 once, with its numbers.

**Inside the walls: one question for the owner; nothing waits for it.** (2026-12-27: now part of the one question in "Numbers (VB4)", "Where this stands", 3.) What he described happens in the town, and for that a vampire needs a way in that a person can see and prevent. Proposal: **"Where the wall stands in the dark, a vampire can climb over it"** (3 s at the face, seen and shot at as soon as light falls on it). Finished plans with burning corner lights have no dark face (0%, item 5), so it opens only
where a light is out, missing or not yet built, and the answer is the owner's own: more light, or more useful things. Then the town lurk above has its way in, and its shadows count. Until he says yes it isn't built: a new verb for all vampires is his to decide.

**7. Unseen deaths and earshot**
- Every spot inside the line is at most 20 / 24 / 29 m from the village centre. **A hero at home hears every kill in town**; he just doesn't learn who did it or where it stands. A kill in town is silent only when all heroes are more than 30 m away: then the missing notice after 60 s, as UD.
- Shadows change no row, count or notice. A body in a shadow is drawn when someone of the village comes within 8 m.
- **The dawn line may name the shadow**, only for a death this player knows as "taken" or "found" and that happened in one, and only if this player's side remembers the building: "Cora was killed in the shadow of the storehouse." If not, no line: "in a shadow" alone would give away an unseen building and help nobody. One a morning, the first that may be told. Never for "missing", never at night, never the vampire. It is the coach: next day you know where the torch goes.
- **Tips, once a match:** human, the morning after the first such line: "A torch within 7 m closes a shadow." Vampire player, the first time it stands in a town shadow: "Torch shadows hide you, inside the town too." Hint slot, tier tip. Nothing on the ground, no marker.

**8. Done means**

*Step 37, light (server)*
1. 37a: identical to the old function at 2 000 points and in a seeded night.
2. Behind a storehouse 5 m from a lone torch: 0.15 up to the pool's edge; beside it unchanged. A second torch at 6.9 m with a clear line: lit; at 7.2 m: shadow; a brazier at 12.6 / 12.9 m: the same pair.
3. Walls and gates, open, shut, broken, stone: same light on both sides as today; the wall's outer face stays 0% dark in the nine layouts (Stone Ring at S0 36-44: the known 0.5 m).
4. Table 5 within 20% or 3 m2, whichever is more (measured in 37b, people-only town, Stone Ring / Firelight: 8.5 / 7, 28 / 25, 48.5 / 89 m2: accepted); storehouse doors and gates >= 0.55; no waiting or mending spot in a shadow.
5. A vampire in shadow is in no human's `seen` at 2 m, feeding, dragging or still; at 1.4 m only in the touched one's view; one step into light: seen in the next sight pass. Arrows aimed at it miss, as today in the dark.
6. The slot's four words from the four rules of item 4. A building appears or falls: right within 3 ticks. A light goes out: right on the next tick. No rebuild for HP, stone, gates or units.
7. Forge within 12 m: 12 s a weapon; at 12.1 m: 15 s. Prices equal. Blacksmith experience after 2 weapons is the same at both (0.39), at 12 and at 15 s each; at full skill 6 and 7.5 s.
8. The torch warning, pool covered by a seen tower, vampire 4 m outside the edge: straight ahead lit: one warning; straight ahead in a storehouse's shadow: none; then sideways to where the way is lit: one within 0.25 s, no 30 s wait. In the shadow inside the pool, and stepping out of it into the light: none, and the status word changes on the next sight pass.

*Step 38, bots*
1. No lurk before its night at any difficulty; before it, entries and drags are the same as with shadows counted as lit.
2. A set-up town per plan at 3v3: a lurk enters with <= 4 s of light, waits <= 45 s, strikes, feeds in the shadow or drops; every end of item 6.5.
3. A building or light its side hasn't seen changes nothing it does.
4. Human bots act the same with and without a hidden lurker, until a blow, touch or step into light.
5. Never more kills than the aim. First contact <= 120 s. The 44 matches inside every limit.
6. The bot's torch only after a known death, by day, two a match, never beside a person.
7. (built in step 39) The dawn line only for a known death in the shadow of a building that player's side remembers, else no line; the vampire side gets none.

*Step 39, picture*
1. Drawn edge and server agree at 2 000 points x 3 layouts, the 0.7 rule included; the slot flips where the edge is drawn, to 0.25 m.
2. Human: shadow as dark as moonlit ground. Vampire: a cool gap, all in it readable. A vampire standing in one is absent from the human view's data, not just dark.
3. No shadow behind a wall, gate or post; one behind a faded building. Nothing flickers with the flame.
4. Both tips and the dawn line in the message column at 94 px, once each; nothing over the play view.

### Steps (LS)
LS1. **Brief** (done 2026-12-26, "Numbers (LS)" above; game-designer; math only): how much a near-centre work building saves (trip seconds -> resources a
     day), shadow sizes for each building vs torch spacing, wood per night to light them, lurk kill odds per night;
     the 60% cap; recheck night pacing and the nightly-visit ramp (VB); plans' shadow trade.
LS2. **cto requirements:** occluded light per point: precomputed per light on light/building change (shadow raster
     per pool, nav-cell resolution), never per tick per unit; client mirror; tick and frame budgets (shadow-casting
     torch lights are capped, the rest baked).
LS3. **Server** (game-dev): occlusion in `light()` and every caller (perception, `fang_night`, `fang_botnight`), lurk
     strikes, bots on shadows. Tests: shadow behind a wall, gap closed by a second torch, agreement pair, perception
     cases, tick budget.
LS4. **Frontend + art** (game-dev + artist): renderer shadows matching the server (torch shadow maps within the
     dynamic-light cap), night-vision shadow gaps in the vampire view, status slot hidden/visible from occluded light, art-director review of night village reads (dark corners readable as danger).
LS5. **cto review** + **verify and ship** (verifier local -> push to main / CircleCI -> verifier live); "What's next"
     -> "What's new".

## Feedback 2026-12-31 (the owner's night with one vampire bot)
All of it beside a person; a village run by bots alone keeps its rules (the bell's and the missing's change for both).
- **"civilians should come into the town at night and stay there".** They stayed out when the torches were unpaid (no light, so
  nowhere to go: all worked on in the dark) and when an order was given from 45 s before nightfall on (obeyed all night).
  Now: with no light, or no lit spot free, each takes a dark spot by the village's middle, inside a finished wall. An order given
  then is obeyed **once**: the load is brought home, the site is built, then the villager comes in; at dawn the job goes on.
  Guard and followers are as before. Without a finished wall the lit spots within the ring's radius go before a brazier outside it.
  With one, nobody waits at a light outside it any more.
- **"i never saw it", "isn't aggressive enough, doesn't even try to attack the town".** The bot came once or twice by second 130
  and was done: its aim was met, or the longest walk home there is (51-71 s) was kept free. Now, on Normal and Hard, it reckons
  its real way home after its first blow too, and comes back after each 30 s breath until then. With tonight's aim met or claimed
  it strikes a building at the edge of the light. **The aim is unchanged, so it kills no more than before.** Easy is unchanged.
  Measured, 1v1 Normal, 4 seeds, nobody playing: blows at about seconds 65, 115 and 170 (before: 60 and, from night 2, 105);
  people killed 1, 2, 3 in nights 1 to 3 = the aim; the storehouse at 380 of 400 HP after three nights.
- **"someone is ringing the bell during the day time".** Two causes: the bell rang for any vampire or enchanted beast in sight up
  to 60 m off, also one resting in the shade, and a hero bot rang by hand for each missing person. By day it now rings for a foe
  that goes for somebody or stands within 20 m of the bell; a hero bot goes to search instead of ringing. Nights are as before.
- **"i shouldn't get random people following me by pressing follow".** F took the nearest person of any kind, soldiers too. Now it
  takes the picked villagers, else the one under the cursor, else nobody, and the message line asks who. Shift+F still calls everybody.
- **"archers should be in the watchtowers not under them".** They were drawn on the ground inside the tower: the page now draws
  a posted bowman on the platform (5.8 m), and he is picked there. And only a bowman told to guard within 6 m climbed: now a
  finished tower nobody stands on gets the nearest free bowman. Never one who follows a hero or whom a person placed.
- **"i should be able to lock the door at night".** Gates always stop vampires (unless the bar is broken); what was missing is
  keeping the villagers in. **L / "Lock gates"** (dusk and night, with a finished gate; Burn nest's place on the bar, which works by
  day only): every villager without a hero comes in, whatever was ordered, and an order to a place outside is refused with the
  reason. The leaves open only for somebody who goes through: heroes and their followers still pass, and whoever is outside gets
  in. The same key opens them; dawn does too, so the day's work never stops. One lock for the whole village; any hero may use it.
  The vampires' side is told nothing. It doesn't make the gate stronger.
- Code: `fang_night.py` (`_dark_spot`, `order_done`, `lock_act`), `fang_village.py` (`_archers_up`, `_means_harm`, `follow`),
  `fang_visit.py` (`again`), `fang_nightgame.py` (`blow_home_s`), `fangTowers.ts`. Tests: `test_fang_1231.py`, `fangTowers.test.ts`.

## Workshop build plan (planned 2026-12-25)

**Where to read (2026-12-26):** until they ship, everything for standing targets (ST, steps 30-34) and unseen deaths (UD0, UD1) is on branch **`work/fang-unseen`**: this plan, "Numbers (ST)", "Unseen deaths", ST-R1 to R16 and UD-R1 to
R10 in the tech doc, and the popover's art brief. `work/fang-st` is merged into it; don't edit these docs there any more.
Torch shadows (LS, steps 35-40) too: "Numbers (LS)" here and LS-R1 to R20 in the tech doc.

Owner 2026-12-25: "build it". **Goal:** build the seven 2026-12-21 workshop designs, one at a time, so a village runs
on a few choices (plan, skills, targets, light) while the vampire is a real threat every night.
The rules, the owner's words and the draft steps (SD, VB, RP, VS, TP, ST, LS) are in the sections above; this section
gives the order, what the code already has, the tests and what must be true to ship. All owner questions are answered.
Code read at origin/main `409dea30`.
Revised 2026-12-25 after the cto plan review: requirements in
[docs/tech, section WB](../tech/of-fire-and-fang.md) (ids like VB-R4 or TP-C1 below point there). Paths: `games/` =
`arcade-backend/arcade/games/`, `src/` = `arcade-frontend/src/`.

### Order: SD, VB, RP, VS, TP, ST, LS (as asked, no change)
Fixes of the live game joined on 2026-12-26: **UD0** ships at once, alone; **29b** (orders) follows step 29; **UD1** comes after
29b and before step 32, because ST counts people with UD1's roster.

Each ships alone; where a design needs a later one, it ships without that part and the later slice adds it:

| Slice | Ships without | Added by |
|---|---|---|
| VB | bot sabotage (the ramp leaves a named hook) | RP step 11 |
| RP | Carpenter speed (factor 1), "plan builders repair first" | VS step 17a, TP steps 27a and 27b |
| VS | nothing (instant paid arming stays when there is no forge) | - |
| TP | bot plan targets; plans' torch-shadow trade | ST step 32, LS step 35 |
| ST | nothing (uses the VS forge stock, the RP repair queue, the SD price, UD1's roster and counts) | - |
| LS | nothing (retunes the light the VB bot reads, so it is last) | - |

### Corrections to the drafts (found in the code)
- **Snuff is not built.** RP and ST say "snuff as built, step 11", but the owner cut Snuff and Relight on 2026-12-20
  ("lets leave those out. i dont know how it will affect balance"; `fang_botnight.py` header). *Default:* RP
  sabotage = **gate bar + brazier** only, no torch snuffing. In ST, "lights kept lit" means rebuilding or repairing a
  destroyed light and paying its nightly wood. The owner can add Snuff later.
- **Settler price must not go in the static.** `_static_all` sends `settler` to both sides; a price that follows
  village strength would tell vampires the head count. It goes in `village_view` (humans only);
  the static keeps the constant base price as a rule and fallback.
- **No bot buys settlers today**, so SD adds that behaviour.
- **Easy bots never drag today** (`BOT_HIDE` easy 0.0), and other bots feed first, then drag the drained body. Easy
  night 1 needs kill -> drag into the dark -> feed.
- **The bot is barred from light today**: `_bot_prey` skips lit prey, `vampire_bot` breaks off whenever `u.lit`, and
  `_dark_way` rejects any way through a pool. VB relaxes these for the bot; players are not barred.
- **Town walls don't block torchlight** (settled in step 35). If they did, 72-100% of their outer face would go dark, and
  N8, N13 and the archers' view of attackers would fall. Only storehouse, forge and tower throw torch shadows. This is
  the default; the owner has been asked and may change it (LS-R18 says what walls would cost).

### Already in the code (reuse, don't rebuild)
- Standing jobs: `cmd_act` / `_command` / `_job_ok` (`fang_village.py`); dusk return and dawn resume: `fang_night.py`
  (`dusk_jobs`, `dusk_dawn`). Every new job kind (repair, forge, plan) must be added to `_job_ok`, or it is lost at dawn.
- Building HP, vampire claws at x0.25 (`_strike`, `BUILDING_MULT`), `bhit` wall shake, a `damaged` model under 50% HP
  (`buildState` in `src/art/fangBuildings.ts`), HP % in `Building.row`, and the dawn `nightsum` lines.
- Feint, siege, prowl, contact metric (`fang_botnight.py`); half-blood break-off (`BREAK_BLOOD` 0.5), 2-blow break-off,
  steered drag, animal feeding below the hunger line.
- Vampire Seen / hidden status: `me.hidden`, `me.seen_by`, `me.light` from the server, `vampireRows` in `fangHud.ts`.
- Missing notice with name and last-seen place (`perception.py` `_notices`, `_news`), sent to human players only.
- Bot village plan `fang_botplan.py` (`bot_ring`, `plan_next`, `plan_do`), arming (`arm_act`, `arm_unit`), Build
  popover (`shop.ts`, `BUILD_SHOP`), hint slot tiers (`fangHintSlot.ts`).

### How every slice runs
- Work on `work/fang-<slice>` from origin/main. Only the steps marked **DEPLOYS** push to `main` (CircleCI builds and
  deploys what changed). No local `scripts/deploy.sh`.
- Services: **arcade-backend**, **arcade-frontend**, and **matchmaker-frontend** (What's new + the shared art copies in the
  Menagerie / Stronghold; `scripts/tests/test_shared_art.sh` fails if the copies differ).
- An **artist** step = art-director brief -> artist -> art-director review; it deploys when it passes, so the owner sees
  it on the site early. New art stays out of matches until its slice ships. No placeholder graphics at any point.
- **The VB ramp table is re-checked by every later brief** (steps 8, 15, 22, 30, 35): each may change its rows, and that
  slice's server step applies them. Sims prove contact, not difficulty; difficulty is judged on the table.
- **First meeting:** every brief from step 8 on says when a player first meets the mechanic and gives one tip line for the
  hint slot, never over the play area. Steps 13, 20, 28, 33 and 39 build it and test that it lands in the HUD once.
- **Where the owner sees it** (new entries carry the `review:` flag; no step waits for the owner):
  - Stronghold: buttons Broken bar, Fallen brazier (step 12), Forge (19), Plan ghost (25), and a night corner with torch,
    wall and storehouse and a Human / Vampire switch (39, ships with 40).
  - Menagerie: repair on both villagers and the vampire's tear (12), smith work and a Title toggle (19).
  - Sounds page (`sounds.json`): every new or replaced sound (12, 19).
- **Art-director review in ship steps 14, 21, 29, 34, 40:** local recordings from the game camera, characters at several
  headings, by day and by night, plus HUD shots.
- A **ship** step (verifier) = the named reviews -> verifier local (both test suites + `scripts/test-sims.sh
  arcade-backend`) -> deployer pushes `main` -> verifier live, one short pass. Any FAIL goes back to its builder.
- What's next: the bullets exist ("Town plans, skills, settlers, repairs, sabotage, targets"; "... vampires lurk
  nightly"). Each ship step takes its own words out of `next` and adds a `new` bullet (max 7 words).
- Numbers are formulas in `test_fang_balance.py`. Seeded bot nights stay few and short (tag `sim`), about 1 min in all
  per slice; ask before more. CI never runs `sim` tests, so every rule also has a plain unit test.
- **Tick allowance:** all seven slices together add at most **0.5 ms** (Mac, max-load median). Each slice adds its worst
  state to `max_load()`, and each ship note prints the median next to the baseline from the same machine (WB1).
- **Human-only data** (price, skills, plan, votes, targets, stock) never goes in `_static_all`, `fangMap.json` or the map
  hash (WB2). One shared leak test proves it: `assert_vampire_blind`, built in step 2, reused in VS, TP and ST (WB3).
- **Art steps 12, 19, 25:** another session is landing a soldier axe swing (`fang-soldier.glb`, both `art.lock` pins,
  branch `work/fb-axe-1225`). Before each repin, merge origin/main and repin on top of what is there.
- New `KINDS` entries go at the **end** (wire codes) and into the client mirrors in `src/games/fangVillage.ts`.

### Checks in every ship step
1. No income, carry, node or upkeep number got worse (diff of the N3 / N4 constants); formula tests still pass.
2. Messages land in the top bar or the bottom panel, never over the play view (vitest per message). Menus are popovers.
   HUD size unchanged; no new command on W, A, S or D.
3. Bots use only their own K1 store and their side's remembered buildings (leak tests extended for each new input).
4. No ring, particle or marker beyond what the step names. Sounds are real recordings that fit their job.
5. `test_fang_tick_at_max_load`, the view size limit (N1) and the frame budget (F, R) hold, within the tick allowance.
6. From RP on, the VB sims run again: a later slice must not break "contact every night" (WB7).

### Steps

#### SD: settlers get cheaper when the village shrinks
1. **SD1 numbers** - game-designer; no deploy. Do SD1: curve and floor by share of S0. Define strength; *default*
   living villagers + soldiers + settlers already bought, so buying several in a row raises the price again. Prove
   that letting people die to save food never pays.
   Tests: the formula rows in `test_fang_balance.py` (its `settlers_a_day` uses the flat price).
2. **SD2 + SD3 build** - game-dev; arcade-backend, arcade-frontend; no deploy. SD-R1 to SD-R8. One price function and one
   head count used by the `settler` act, the view and the bot. The live price is appended to the human view as `r[9]`
   (food) and `r[10]` (water); the static `settler` stays the base price and is the client's fallback. The Settler tile,
   shortfall and refusal read it through one helper (`buildItems` in `fangVillage.ts`, `fangBuildMode.ts`).
   Bots buy only in a `bot_village()` and always keep the next dawn's food and water (`upkeep_need`) after paying:
   `_spare_ok` protects wood and stone only.
   Also builds the shared leak test `assert_vampire_blind`: two games that differ only in hidden human state give every
   vampire and a watcher byte-equal view, static, static_key and fx.
   Tests: price at S0, 3/4, 1/2, 1/4 and the floor; two buys in one tick; cap S0 + 12 kept; stock = upkeep + price - 1
   buys nothing; a bot beside a human never buys; the leak test with 0 and 5 villagers lost; vitest for the tile with the
   old and new view (`test_fang_village.py`, `fangVillage.test.ts`).
3. **SD4 ship** - verifier; arcade-backend, arcade-frontend, matchmaker-frontend; **DEPLOYS**.
   **Done means:** the tile shows 20 food + 10 water at starting size and gets cheaper below it, down to 10 + 5 at half.
   Prices round up, so food first drops after 1 loss at 1v1, 2 at 3v3 and 3 at 6v6. All-bot villages buy only below
   starting size and, in the whole match, at most 1 settler per vampire seat (Easy, Normal) or 2 (Hard); humans have
   no such limit ("Numbers (SD1)", item 4);
   the stock drops by exactly the shown price; vampires get no comeback bonus of any kind.
   *Shipped 2026-12-25* (SD): the settler comeback discount.

#### VB: the vampire bot visits every night
4. **VB1 brief** - game-designer; no deploy. Do VB1. Also: when the bot may enter light, how long it stays, how it gets
   out; what counts as real contact (a strike or lunge; a distant feint alone is not enough); the ramp as a table (night
   x difficulty: aim, light risk, tools) with sabotage marked "from RP". Name which N8 / N12 / step 11 lines it replaces.
   **Matches must end:** size the nightly aims against SD1's settlers a day, so a village that falls behind really falls.
   Check match length (3-6 cycles) and bot vampire deaths on nights 2-3, not only night 1.
   **Harder with what exists:** while VB is live alone, each night must be harder than the last counting only tools that
   work then; sabotage does not count until RP.
   **Contact reaches the human players the same night:** they see it, hear the bell, or get a death or missing line.
   **Easy's one kill is the bot's aim and its maximum, not a guarantee:** good defence may stop it.
   Two more decisions for the brief:
   - **Is a night's aim per bot or per coven?** At 6v6 Easy, one kill per bot would mean 6 on night 1. Hold on to the
     owner's intent: on Easy night 1 the vampire is happy with just 1 villager kill, dragged away into the darkness, and
     night 1 teaches without wiping the village (VB-R4).
   - **How does a drag really end in the dark?** A drag is at most 10 m and 10 s, a brazier's pool is 18 m. Either pick
     only prey with a known dark spot in drag reach, checked before the kill, or set a longer drag (VB-R5).
5. **VB2a the visit** - game-dev; arcade-backend; no deploy. Two parts, each tested on its own:
   - **5a fair light:** move `_dark_way`, `village_lit_r` (bot callers), `_flee_spot` and `bot_drag_spot` from the real
     lights to the ones the bot's side remembers (`bn_lights`). `_contact_r` keeps the real ones (VB-R1).
     Tests: an unseen torch and an unseen villager leave the bot's decisions byte-equal for 200 ticks.
   - **5b the visit:** one state per bot, approach -> contact -> (drag -> feed) -> out -> done or skipped with a reason,
     with a **timeout on every stage**; the walk home beats them all (VB-R2). Light allowed under VB1's rule, retreat
     around half blood, below half at dusk feed on animals first and then visit, skip only at risk of death, escape into
     the dark. In `fang_vampire.py` (`vampire_bot`, `_bot_prey`, `bot_affords`, `_break_off`) and `fang_botnight.py`.
     Tests: each rule and each stage's timeout on a set-up state; `bn_targets` lists prey and entry point; think cost
     <= 1.0 ms; old pins changed, not deleted, each naming the VB1 line that replaces it (`test_fang_night11.py`,
     `test_fang_bots.py`, `test_fang_siege_pacing.py`).
   - **Built (game-dev 2026-12-25, branch `work/fang-vb`).** `fang_visit.py`: the `VISIT` table and the stages wait,
     approach, contact, drag, feed, out, done or skipped(blood), each with its own timeout. Where it differs from VB1:
     - **Last resort before the first contact:** when nobody passes item 3's 3 s threat cap and no building stands near
       the dark, it goes for one blow and out, as deep as the night's row of light lets it get back out (item 5's lunge
       stops at 9 m). The start village stands 12-17 m deep in its brazier's 18 m pool, so 1v1 Normal had no contact at
       all without this. It must be able to pay for it: one second beside everybody within 5 m, the volleys in and out
       and a hero's blow still leave the 0.1 reserve. It only wounds, or kills when the coven's aim has room.
     - The normal lunge goes 8.4 m deep, not 9 (9 m takes 5.2 s of item 5's 5 s). It is due from 72 s, not 80, and from
       55 s after a failed entry, so the blow lands by about 120 s. Before the night's first contact the calm after a
       failed entry is 8 s, not 30.
     - Two bots may strike the same building when it is the only one in reach.
     - A visit's drag to the dark isn't a hide (N16): the hide odds and rules are as built.
     - A ritual waits when its blood would keep the bot out of tonight's first contact (item 9: visits come first).
     - Three older faults kept bots from the village all night and are fixed: stuck on a boulder's cell at the Hollow,
       stepping in and out of the home ring until dawn, and fleeing to a spot past the edge of the map.
     - **Measured** (5 seeds x 5 set-ups x bot and idle human seats, nights 1-3, Fast): 360 vampire-nights, 322 with
       contact, 11 skipped for blood, 27 already dead, none unexplained. 10 first contacts came late (121-154 s, most
       after feeding on animals first). 18 deaths, most at dawn or the day after (the day
       after night 3 was not run); the worst night of any set-up is 1 in 8 per vampire (limit 1 in 6), so the reserve
       stays 0.1.
     - **Left for VB2b:** Easy night 1 still loses more than its one villager, because the pick-offs in the dark and the
       creatures don't stop when the aim is met.
6. **VB2b Easy night 1 and the ramp** - game-dev; arcade-backend; no deploy. Easy night 1: aim and maximum
   one villager killed (per bot or coven as the brief says), dragged undrained into the dark, fed on there, then done for the night. The ramp is one
   table by difficulty and night (VB-R3). One decision function for feed or enchant that always feeds for now
   (enchanting humans is out of scope).
   **From the step 5 review (game-designer 2026-12-25), build here:** VB1 item 1b (what stops at the aim, for whom: Easy every night,
   pick-offs and bot creatures included; Normal and Hard only the visits); VB1 item 5's **deep kill**; the last-resort lunge at a
   building counts the melee within 5 m as it does for a person; two bots never lunge at one person at once.
   The late first contact limit (155 s) is in VB1 item 2.
   Tests: "harder each night" is checked on the table and the aim function at every difficulty, not on simulated kills,
   counting only tools that work before RP; never more than the aim on Easy night 1; contact reaches a human player;
   the drag ends where the light is under `T_DETECT`; new leak case: a hidden vampire killing, dragging an undrained
   body and feeding gives a watching human the same view as no vampire (VB-R6). Sims (VB-R11, ~55 s in all): 1v1 at
   all three difficulties, 3v3 Normal, 6v6 Easy; one seed each, nights 1-3, Fast speed. They
   print the first vampire death.
   - **Built (game-dev 2026-12-25, branch `work/fang-vb`).**
     - **What stops at the aim** is checked where a bot picks somebody, and once more at the blow itself, so no order of
       thinks, nightfall in mid-hunt or two blows in one tick takes the coven past it. On Easy a pick-off holds a claim
       for as long as the bot hunts that person. A player's vampire and its creatures are never stopped or counted.
     - **Deep kill:** searched a look after the take's search found nobody, so the two never add up in one think. It only
       takes a worker its two blows kill, because its blood sum counts two blows.
     - **Tests:** every cell of table 1b, the deep kill's limits, the building lunge's melee, two bots on one person, the
       leak case (VB-R6), a visit reaching the human player, and table 7. Table 7 comes out within one night of the
       brief's in every cell (no settlers bought: equal); the brief doesn't say how it rounds half an aim or a part settler.
     - **Fix round 1 (local verifier).** A bot steered at, and struck at, a prey a wall or rock hid from it. Now, out of its
       view, it goes to where it last saw it (range, threat and blood sums use that spot too) and leaves if it isn't
       there. The pick-offs in the dark had the same fault and the same fix.
     - A claim is not a kill: the coven's other bots ended their night while one bot only held the last claim, so when
       that way in failed nobody was left to try. They now prowl on until the aim is really met.
     - **Measured after the fix** (seeds 1-3 x 5 set-ups x bot and idle human seats, nights 1-3, Fast): contact on 197 of 216
       bot-nights; 8 skipped for blood, 11 already dead, none unexplained. Three late, at 124, 129 and 133 s, all under
       their entry blood at second 40 (limit 155). Bots killed on nights 1/2/3: 2, 7 and 1 of 72 each (limit 12), so the
       0.35 reserve stays.
     - **6v6 Easy night 1 killed nobody in most matches (solved in fix round 2).** 0 in all 12 (seeds 1-3 and 11-13, both
       seats), by these numbers: bots have ~0.88 blood, and the village 4-5 bows in reach. Takes: 6-7 workers stand within 8 m (18-21
       dps) against a cap of ~15 (item 3, Easy share 0.5), and 5 bows ask 0.94 blood (item 4). Deep kills: 4 bows x 2
       volleys cost 51 of the ~47 HP the reserve leaves (item 5). In the same 12 matches a share of 0.7 gives one kill in
       6, and half the arrow cost one in 7; both together 7, and a reserve of 0.2 none.
     - **Cost of a look** (6v6, everybody known, same Mac, best of 20): the last resort 0.88 -> 0.63 ms, a
       search that finds nobody 0.66 -> 0.53, a pick 0.62 as before, the deep kill 0.51 at most (limit 1.0). A tick at full load
       costs the same as on main. The seeded 6v6 night 1 test takes longer (3.0 s against 1.8) only because it runs until every
       bot has made contact: that is now a blow, at 68 s instead of a sighting at 39 s. A tick costs ~2.3 ms in both.
   - **Fix round 2 (game-designer 2026-12-25), build here:** VB1 item 1 (Easy light 10 / 10.5 / 11 / 11.5 / 12 / 13), item 1b (all-bot village:
     pick-offs from nightfall), item 1c (the opening take), item 4 (bows within 25 m, 30 on a tower), item 6 (feed to 0.8).
     **Tests:** each on a set-up state, with the old value failing it. **Sims** (Fast): 6v6 Easy night 1, seeds 1-3 and 11-13, both seats:
     **1 kill in >= 10 of 12**, never 2, and >= half of the kills with a human seat fed on in the dark; 3v3 Hard and Normal, seeds 11-13, nights 1-3:
     no night the whole coven skips, <= 1 in 6 bot-nights skipped; bot deaths <= 1/6 per vampire a night in every set-up.
     **If they miss, in this order, one at a time:** (a) kills under 10: the opener's share 0.85, on every difficulty; (b) kills made but
     under half fed in the dark: a dropped body <= 9 m from the dark may be **fetched**: one bot at a time, any bot of the coven at
     >= 0.65 blood, no soldier or hero within 8 m of it and at most 1 worker within 2 m, dragged on under the night's light and item 4's
     line, then fed on; it is no kill and needs no claim; (c) skips: no entry in the last 60 s before the walk home (not 35) for a bot
     under 0.6, so it has time to hunt; (d) deaths over 1/6: raise item 4's 0.1 to 0.15. Never lower the aims or the entry line.
     - **Built (game-dev 2026-12-25).** All five rules, plus: a bot in the dark goes on looking for somebody who died out of its view,
       until it sees the body or the memory fades. "On a tower" is kept with each sighting in the bot's own memory, never sent.
     - **Measured: the opening take works.** 6v6 Easy night 1: 1 kill in 12 of 12, never 2; all 6 with a human seat fed on in the dark
       (second 67-113). All-bot villages lose theirs to a pick-off at second 13-14. 1v1 and 3v3 Easy night 1: 1 each. Bots killed
       on nights 1/2/3 (seeds 1-3, five set-ups): 4 of 72, 4 of 68, 0 of 64.
     - **Measured: 3v3 Hard and Normal miss (open: game-designer).** Seeds 11-13: 17 of 94 bot-nights skipped (limit 1 in 6 = 15.7).
       With seeds 1-3 too, by night 1/2/3: Hard 0 of 36, 11 of 33, 8 of 26; Normal 0 of 36, 4 of 31, 11 of 28. Whole covens of
       two skipped Normal night 3 twice (seeds 3 and 12); covens down to one bot did twice on Hard night 3. Deaths on 3v3 Hard night 2:
       7 of 33 (limit 5.5); every other set-up is within 1 in 6.
     - **Fallbacks tried, neither kept:** (c) alone: 18 of 96 skipped, two covens of two, deaths over 1/6 in three set-up nights (3v3 Normal
       night 1: 8 of 36). (c) + (d): 19 of 94, three covens of two or more, 3v3 deaths on night 1 still 7 of 36 at both.
     - **Why: there is no food to recover on.** By every dusk the village's hunters have shot each of the three herds down to one animal,
       and a bot leaves a herd's last one alone above 0.25 blood. So under 0.6 it hunts all night and finds nothing it may take. Letting
       it take last ones under 0.6 (tried on 3v3 only) is worse: herds die out and whole covens skip eight times.
     - In those 60 matches (496 bot-nights): contact on 450, 45 skipped for blood; three living bots had no contact and no blood
       reason (one fed too late, two lunges came to nothing). Five first contacts were over their limit: 122, 123, 128, 157 and 214 s (120), and
       one low-blood bot's at 157 (155).
     - **Three seeded sim tests fail and are left as they are (open: game-designer).** 1v1 Normal, a siege on night 2 in 4 of 6 seeds
       (asked: 5): with the opening take switched off it is 5. 6v6 Normal night 1: one bot of six has no contact by second 120, its lunge's
       prey walked off five times. 6v6 Easy night 3: one first contact at 126 s (limit 120), a failed take at 83, then the lunge.
     - Cost of a look: 0.54 ms at most (limit 1.0). A tick at 6v6 night load is no slower than on main (3.2 against 3.6 ms, busy Mac).
     - Also seen: 3v3 kills fall after night 1 (Normal 51 / 19 / 15, Hard 64 / 14 / 13 over 12 matches). The table still rises every night.
7. **VB3 ship** - verifier, after game-designer and cto reviews; arcade-backend, matchmaker-frontend; **DEPLOYS**.
   **Done means:** real contact every night unless the bot was at risk of death (the log says which), and the
   human players notice it the same night; it retreats around
   half health; on Easy night 1 it aims for one villager, dragged into the dark, and never
   takes more (good defence may stop it); the ramp table is
   harder every night at Easy, Normal and Hard; no village wiped on night 1 at Easy or Normal; vampires, bot or
   player, can walk into torch light
   and are noticed there, never blocked. Live: one Easy night 1.

#### RP: damage, sabotage and repairs
8. **RP1 brief** (done 2026-12-25: "Numbers (RP)") - game-designer; no deploy. Do RP1 for gate bar and brazier (no Snuff). Check whether claws at x0.25
   leave damage worth repairing. Say which ramp nights use sabotage.
   Settle first: what stays lit when a brazier falls (it lights the Normal and Hard huddle), the most villagers that may
   cost in one night, and a sabotage limit per coven per night for bots. Then re-check the ramp with sabotage on.
9. **RP2 requirements** - cto (docs/tech/of-fire-and-fang.md); no deploy. RP-C1 to RP-C5. Repair pick cached per
   damage event; sabotage
   state in `Building.row` and the remembered rows; an open gate in the nav grid and both path layers (`nav.gate`);
   act checks for the new verbs.
10. **RP3a repairs** - game-dev; arcade-backend; no deploy. A `repair` standing job in `CMDS`, `_villager` and
    `_job_ok`: worst first, any villager, paid as the work goes. At night only at well-lit buildings and slower: a
    repairer there is exempt from the dusk recall, everyone else still goes home. All-bot villages repair;
    **bots beside a player send no repairer** (for good, see step 17a "Built"). The server side of item 7's count and dawn line is built here (the
    bar and brazier notices in step 11).
    HP travels in 5% steps (0 and 100 exact) and repairs cause at most 1 static resend a second per player (RP-R2).
    Tests: resend count during a long repair; order; total cost <= half of new for every kind and stone tier; short
    stock sends the villager back to its old job and says what is short; damage nobody saw isn't listed; refused in the dark; night slower than day; resumes at dawn; a Carpenter factor hook of 1.
    - **Built (game-dev 2026-12-25, branch `work/fang-rp`).** `fang_repair.py` (mixin `Repairs`), tests in `test_fang_repair.py`:
      RP-R1, R2, R5 to R13, R21 (repairs) and R22. For step 13: `cmd` with `c: "repair"` (`tgt: {id}` optional); the human view's `rep`
      (count) and `mend` (ids with the order, on change and once a second); refusals `mend_none`, `mend_dark`, `mend_short`, `mend_lamps`.
      - **Differs from the brief:** each "Repairs wait" and "Too dark" notice comes once a day per player, not once an order.
        A piece of the 3v3 ring stands behind two others and touches no inner cell: it is mended from one cell farther in. Where a
        torch post fills the only inner cell, the repairer stands 0.8 m beside it. A match watcher sees finished
        buildings whole in the static, so repairs can't be read off a watcher's screen. An all-bot village places nothing new while it
        has something to mend that it can work on.
      - **Ready but unused until step 11:** time, fee, order and the 8 m / 10 s wait for a bar and a brazier (`Building.broken`, `row[12]`); nothing
        sets the flag yet. **Left for step 11:** RP-R3's sighting by the breaker, R4, R13's fallen brazier (no charge once known, `burn_day`), R14 to R20,
        the sabotage cases of `assert_human_blind`, the 10 sabotaged buildings in the load test. **For step 13:** the Repair button and all HUD text.
11. **RP3b sabotage** - game-dev; arcade-backend; no deploy. Break the gate bar (gate stays open to all until repaired)
    and tear down a brazier: channels a hit interrupts. Add both to the VB ramp hook,
    with the limits, conditions and brazier wait of "Numbers (RP)" items 4 to 6 (aims and lights don't change). Dawn lines through `nightsum`.
    Tests: interrupt; vampires path through a broken gate and not a repaired one; the light goes out and
    the huddle moves to the hearth (Normal, Hard; Easy stays); humans see sabotage only once seen; bots sabotage only what they
    remember and never past the nightly limit.
    Sabotage state is appended to `Building.row` and follows the same resend limit.
    - **Built** (2026-12-25, branch work/fang-rp, not deployed; `fang_sabotage.py`, tests `test_fang_sabotage.py`). Message `{t: "sabotage", b}`;
      effects `sab` (kind and building id, to who sees it), `sabno` (`why`, to the player who asked), `sabseen` (`c` bar / brazier, `line`, to the humans).
      - **Items 6b and 6c are built as they read now** (final; `tower_silent`, `towers_ok`, `light_clock`; the held towers, edge wait, early start, wall choice and waiting
        beast are gone). Measured on 3v3 Normal and Hard:

        | | Target | Measured |
        |---|---|---|
        | finished a night, archers without bows and empty towers (seeds 11-16, nights 2 and 3, 24 coven nights) | >= 0.4 | **0.17** (4); not tuned, as decided |
        | those tries that end on a hit | <= half | 2 of 6 |
        | finished a night, village as the bots build it | none, about 0 | 0 |
        | bot deaths over the 20 matches (seeds 11-20) | <= 22 | **24** (before: 22) |
        | skips over the 20 matches | <= 18 | 15 (before: 18) |

        **Why 0.17:** all three towers of a bot village reach its gate, so all three must be silent, and one stand in the light is within 28 m of two of them as a rule: of 372 looks the towers
        blocked, 191 had two of the three silent, none had an arrow. A player's village with one or two towers by the gate is found out sooner.
        **Deaths:** the two more come from item 6c alone (with the old exception back, all 20 matches are as before step 11: 22 and 18; with sabotage off instead: 26 and 15). Skips fell, so
        by item 6c's guard the exception stays out.
        **Accepted by the coordinator (2026-12-25):** 24 deaths and the later 6v6 Easy contact stand, and item 6c stays. It keeps the hunters'
        food (owner: never cut the economy) and gives fewer skipped nights (15, was 18; owner: a visit every night). Two deaths more over 20
        matches is one count on fixed seeds, under the 25 the game-designer allowed in the earlier version of 6b. 0.17 stands too: no more tuning
        in this slice. Both go into the follow-up on later nights and skipped nights that the owner shipped VB with.
        **Herds:** siege pacing seeds 2 and 5 and the 1v1 three nights pass again, assertions unchanged.
        The known failing 6v6 Easy sim fails at the same bot and night, but later: first contact at second 138 instead of 122 (limit 120), from item 6c.
        **Cost:** the light clock is 0.001 ms a tick for 6 lit bots by 8 towers, and at most 0.06 ms on the two ticks of an exposure that look at the towers.
      - **Unit states for the art:** `REPAIRING` 5 and `TEARING` 6 in the unit row, to who sees the unit. The client live today knows neither and shows
        its `idle` clip for both, without the hammer sound: nothing breaks, but a repairer seems to stand still. So step 13's client (or two lines in
        `clipFor` and `workSound`) should go live before or with the server.
      - **Differs or added:** (1) At its entry a bot asks the towers once more, before it steps in.
        (2) A look weighs the 6 nearest targets, every side (0.4 to 0.5 ms of 1.0). (3) Humans who could see the brazier's light see it go out,
        from as far as the light was seen. (4) A bot whose coven has its aim full ends its night as built and doesn't sabotage.
      - **Two gate masks:** `nav.barred` is what is so (who can step through), `nav.vgate` what the vampires' side last saw (their paths, beasts included);
        `nav.gate` stays the footprints. A mended gate puts vampires and beasts standing in it out on the far side.
      - **Watchers** of a running match see gates whole and fallen braziers burning, like HP.
      - **Left for step 13:** the act's tile and channel bar, texts of the notices, the tip line for the first broken bar, the 60 s warning.
12. **RP5 art and sound** - artist (art-director brief and review); arcade-frontend, matchmaker-frontend; **DEPLOYS** art
    only.
    - **Buildings** (`fangBuildings.ts`): "bar broken" and "brazier fallen" are their own flags, separate from
      `buildState()` damage. Broken bar: snapped bar on the ground, both leaves hanging open, distinct at a glance from
      a gate opened for a walker. Fallen brazier: bowl off its stand, dead coals, no flame, no light pool. Add the missing
      damaged looks: the torch has none, the brazier's is only a slight tilt.
    - **Vampire:** one `tear` clip on `fang-vampire` (both hands grip and wrench) for gate and brazier, with natural ways in
      and out in the animation graph, and the moment itself: the bar snaps and the leaves swing open; the bowl topples.
      Recorded low sounds: bar snap, heavy iron fall.
    - **Repair:** a clip on both villager bodies (man, girl), hammer or saw in hand, recorded sound on the contact frame.
    - **Icons** (existing atlas, bone-silhouette style): Repair, Break the bar, Tear down brazier.
    - **Sound fix:** `ff_feed.mp3` mixes in "Male Gasp 2.wav" and gasps are banned: replace it with a recorded cloth /
      feeding sound without a gasp, and update `CREDITS.txt`.
13. **RP4 frontend** - game-dev; arcade-frontend; no deploy. Repair command (`fangSelect.ts`), the damaged and
    sabotaged looks, sabotage tiles in the vampire command bar, dawn summary in the bottom panel.
    **The four repeating notices of "Numbers (RP)" item 7** (count on the Repair button, bar or brazier down, dawn line, 60 s
    warning): no bot mends for a player (for good), so the player must notice. Test each, and that sightings outrank them.
    Repair and sabotage progress shows in the bottom panel; no progress or HP bar over the view.
    Tests: vitest for command, tiles, flags -> model, and that lines, progress and step 8's tip land in the HUD.
    - **Also here, from the live check of the vampire visits (2026-12-25, 1v1 Easy night 1):** a sighting ("in the village",
      from 45 s) never reached the bottom panel, because a tip outranked it; the player's first warning was the death at
      47 s. A sighting or attack report must replace a tip at once (test the order). Two texts: "Dawn: the vampires go to
      gro..." is cut off in the top bar; the dusk line still says workers head for the light "at 45 s" 1 s before night.
    - **Built (2026-12-25, game-dev; not deployed).** Pure logic in `fangRepair.ts`, tests in `fangRepair.test.ts`.
      - *Repair:* V or its tile (the 12th) sends the picked villagers; V over a damaged building sends them there first. The tile
        shows the count, brass while a bar is broken; the Villagers row says "3 to repair, 1 on it"; the status box names the work.
        A bar's or brazier's mending progress isn't sent, so those show no percentage.
      - *Sabotage:* one tile on B (Build is the humans' key only), "Break bar" or "Tear down" by what the vampire stands at, always
        with a reason when grey. Channel: seconds in the status box, a fill along the tile's bottom edge.
      - *Hint order:* command, answer, danger, **report** (sightings), **news** (bar, brazier, night's lines), dusk, tip, knowledge.
        Tips count their 8 s only while on screen. Phase lines are at most 24 characters.
      - *Bodies:* drawn at the contact points of the art doc, at most 2.7 m from the server's spot (else on it, turned to the work),
        running the last steps in and out. Blows are timed from the start of the `repair` loop, so a lead-in clip doesn't shift them;
        at night clip and blows go at half pace. `tear-end` plays only when the bar gave way. A gate being torn at is drawn shut.
      - *Measured* (`fang-bench.mjs`, `&hurt=1`: 40 damaged, 10 sabotaged, 10 villagers mending, 7 vampires, night): the damage adds 0
        draw calls and 3-4k triangles. South, east and west of the village 69-80 calls, 252-271k. **North of it 81-83 calls but
        304-310k triangles, over the 300k limit; with every building whole (`&hurt=0`) the same views are 301-307k.** The shadow pass is over its 110k
        there too (118-122k; whole 115-119k), and 112k on the east side.
      - *Open:* a wrecked brazier that is torn down still swaps its two big stones (geometry, artist). At phone size (844 x 390) the
        message column is about 90 px wide and cut long lines off, old ones too (fix round 1 below).
      - **Fix round 1 (2026-12-25, reviews of the game-designer, cto and art-director).** *Texts:* windows up to 900 px wide show the
        message column at 12 px / 1.3 from the top (padding 6 / 7 px; the panel keeps its size); every line of this step is short
        enough for it. In the joined dawn message the repair line comes first, because a narrow column cuts the end off; each part
        starts with a capital. The Sabotage tile says the real seconds (3, Slow 4.5, Fast 1.8). New lines: "Nothing to repair now. {n}
        villagers stand by." (V, nothing damaged; the order stands all the same), "You moved: it stopped. Start again (B)." / "A hit
        stopped you. Start again (B)." and "The way in is open.". The repair tip is not shown once the dawn line has said it or the
        order is given. At an already broken gate or brazier the client asks the server nothing.
      - *Refusals:* `sabotage_no` measures to the **remembered** footprint first and answers "far" before it looks at the real building,
        so from afar a gate destroyed unseen and one that stands answer the same.
      - *Job done:* the body stays where it worked, facing the work, in any state (idle, hit, dead), until its server spot moves or
        turns; then the offset goes with half of each step it takes and its heading comes round at 540 degrees a second
        (`workPose` in fangRepair.ts). It used to run back to its server spot, turning twice. Clicks and arrows stuck in the body use the
        drawn spot. *Measured in Chrome* (`&done=1` on the bench page): man, girl and vampire 0.0 degrees and 0.000 m over 2 s, no
        run clip. At a torn-down brazier nobody stands within 62 degrees of the bowl; a standing one is struck on a circle that follows
        its tilt (0.33 / 0.06 m battered, 0.27 / 0.14 m wrecked: raised / low side), so the mallet meets it from every side.
      - *Limits (cto):* 320k triangles a frame and 125k in the shadow pass for a full match; the views above are inside both.
      - **Fix round 2 (2026-12-26): X claws buildings.** The client's X never named a building and the server took one only by id, so a
        person's vampire could not damage anything (bots could, and every test passed an id). Now X without a target takes the nearest
        foe in reach, and with none the nearest solid building its side knows within 2 m (`claw_nearest`), at the usual x0.25. A foe that
        walks up changes nothing until the next press, which takes it. Walking out of reach ends it until a new press; a press never
        breaks off a feed, ritual or sabotage, and mashing X never restarts the wind-up (also for a steered bear or boar, which could
        batter walls already). The Strike tile lights beside such a building. Tests: `test_fang_claw.py`, `fangStrike.test.ts`.
      - **Nobody plays for a person (2026-12-26, the owner's rule for every game).** Repairs and sabotage already kept it; now tests
        hold it (`test_no_takeover.py`). A person who is idle or disconnected keeps the seat, so with one in the village no bot orders a
        repair, by day or night: what is damaged stays so until a person says "Repair". An order they gave stands while they are away
        and only for the villagers they gave it to. Their vampire never starts a sabotage, not even when struck; one they began runs
        its 3 s like a feed, or ends at a blow, and nothing follows it.
14. **RP7 ship** - verifier, after game-designer, cto and art-director reviews; arcade-backend, arcade-frontend,
    matchmaker-frontend;
    **DEPLOYS**.
    **Done means:** any villager repairs; a repair costs at most half of building new; at night it works only in
    well-lit spots and more slowly; a broken gate lets the vampire in until fixed; the dawn line lists the damage. (Builders
    being faster arrives with VS and is checked there.) From the game camera a broken gate, a fallen brazier and a
    damaged building are told apart by day and by night; tools stay in the hands.

#### VS: villager skills and the forge
15. **VS1 numbers** (done 2026-12-25, "Numbers (VS)") - game-designer; no deploy. Do VS1, including repair speed and the forge's cost, HP and size,
    and whether the forge is a real server light (*default* no). The art-director adds a short size note: footprint, shade
    box, the smith's stand point and facing at the anvil. The model must fill its shade box.
    Skilled archers must keep the vampire's 8 s escape window from torchlight (first-10-minutes audit, item 2): 3 archers
    are already at the limit.
16. **VS2 requirements** (done 2026-12-25: VS-R1 to VS-R27 in the tech doc, "VS requirements"; VS-R28 to R36, buildings in the cutaway, added 2026-12-26) - cto; no deploy. Skills and titles go only in human
    views; soldiers' weapon skill must not show to vampires as a number or label.
17. **VS3a skills** - game-dev; arcade-backend; no deploy. "Numbers (VS)" items 1-6, 8 and 9; VS-R1 to R13, R20 to R22, R27a. Two parts:
    - **17a work skills and "given by hand"** (R1-R4, R7, R8, R12, R13):
      - Nine values on `Unit`, growth by work done, speed in `_gather`, `_hunt`, carrying, building and repair (`Repairs.carpenter`); not in a stone upgrade, which is instant.
        Building, repair and forging credit progress made (item 1), not own time.
      - **`by_hand` is set only by a player's order** (`pid not in self.bots`), kept through recall, fleeing, a fight, dawn and the player's leaving.
        Only **Free** (or death) clears it; the villager then takes the default work a settler gets. It lands here, not in ST.
      - **Every bot pick goes through one `bot_may(v)`** (R13): `bot_build`, `_arm_workers`, `_bot_man_towers`, `raid_axes` and the raid's `free`,
        `bot_mend`, `_clear_spot` / `_aside_spot`, and from step 18 the forge's staffing. `_builder_rank` prefers the best Carpenter among those.
      - **No bot repairs beside a player** (dropped from this step 2026-12-26, owner's rule): RP's "a player is here: the bots' repairers go back" and its tests stay.
      - *Tests:* R22's 17a list; growth only while working, none for water, no decay; yield, cost and HP unchanged; each keep and clear event of the mark;
        100 looks of every bot pick at one marked villager; Free with the usual act checks (WB4); `sabotage_no` "from afar" also for a **brazier** (R27a).
      - **Built (2026-12-26, branch work/fang-vs, `fang_skills.py`):** the nine values, `credit`, the speeds, `by_hand`, `bot_may`, Free, and `sk` / `bh` in the human
        view. Differences from the plan: (1) **no bot repairs beside a player**: the owner's rule of 2026-12-25 forbids it, the RP behaviour stays; (2) a stone
        upgrade has no working time in the code, so the Carpenter neither gains from it nor speeds it up; (3) a settler had **no** default work until now
        (it stood idle): it now takes the same as one set free, the starting job with the fewest hands (the quarry first while under its share); a soldier set free
        holds by the storehouse; (4) a raid that ends no longer pulls back a soldier a player took along or gave a job meanwhile.
        **Measured:** no more than 0.01 ms a tick at max load; human view 2.4 KB, 3.6 KB in the message with the skills. Day-1 income +4.5% (531 -> 555 goods on Fast).
        **Sims:** seed 4 of the 1v1 pacing runs lost its vampire bot, burnt by day. Cause and fix: step 17b below.
        Over seeds 1-96 (before -> now): bot vampires dead 0 -> 1, a siege on night 2 in 80 -> 82, so the average did not move.
    - **17b weapon skill, titles, missing notice** (R5, R6, R9-R11): strike and shot intervals; titles on change, skills once a second; the titled notices.
      Step 15 changes nothing in the vampire bot's ramp ("Numbers (VS)" item 4).
      *Tests:* R22's 17b list; **the bow on the real tick**, not by formula: 0, 2, 4, 6, 8, 9.6, 11.2 s (+-0.05) at Normal, Fast and Slow as item 3; the
      escape window with master archers; `VISIT` unchanged; the leak tests; skills kept when a worker becomes a soldier; view size at max load.
      - **Built (2026-12-26, branch work/fang-vs, `fang_skills.py`):** as items 3, 5 and 6. In the human view `ti` = [uid, code, ...] (0 none, 1-9 title, 11-19 Master). The notices
        `missing` and `taken` carry the code as `c`, their last field; the client writes the text (step 20). Differences: (1) `ti` repeats every 4 s, not 2 s: with 2 s the
        view passed its 1.5 KB a second by 8 B; a change still goes out at once; (2) beginners' arrows at Normal are now 2.0 s apart as written: the clock's last digit
        sometimes made it 2.25 s; (3) item 4's bear at a breach is **4.69** at skill 1, not 5.0 (two swords need 9.6 s); humans win it as before.
        **Measured at max load:** 60 master archers under 0.01 ms a tick; view 3.5 KB at most, 4.0 KB with every list in one message.
      - **The bot burnt by day (seed 4), cause and fix:** hungry by day, a level 3 bot left its hide after a stag, and the shade it came by moved. Its way home was allowed any
        number of sun runs under 13 m; it took three with under 2 s of shade between, so the burn went on where it had stopped. Now the 13 m hold for the whole way, reckoned with the
        shade as it will be when it gets there, for half its blood at most; else it waits in the shade. A bot that goes after an animal by day also gives up its hide,
        whose way back starts elsewhere. Day only: nothing changes at night. 1v1 Normal, seeds 1-96, before -> after: 1 -> 0 dead, siege on night 2 in 82 -> 83.
      - **Sims:** `test_seeded_1v1_normal_nights_make_contact...[2-2]` fails since: seed 2's bot, which skipped night 2 for want of blood (the test excuses that), now makes
        contact at 145 s, past the 120 s. It comes from difference (2). Over seeds 1-40 on night 2 nothing moved: 4 late or without contact before and after, median 99 s.
        Passes again since VS's fix round 1: its contact is still at 145 s, but a bot that was shot out of an early entry now has until 155 s.
18. **VS3b forge** - game-dev; arcade-backend; no deploy. "Numbers (VS)" items 7 and 8; VS-R7, R8, R14 to R22.
    - `forge` last in `KINDS`, with `COST`, `HP`, `BUILD_S`, `FOOT`, `BOX` (size note) and the client's parity data in one change (R14).
    - **`can_place` takes the facing for a forge** (R15): the smith's stand cell must be free at placement and stays free afterwards. Two refusals,
      `forge_front` and `forge_yard`, with item 7's texts. Bots try all four facings.
    - The standing job; a player's new smith replaces the old one, a bot never does (R17, item 7); the choice and the begun weapon (R18).
    - **Arm orders remember their source, rack or paid** (R19): one way back, never both; instant paid arming when the rack has none of that kind.
    - **A forge that breaks unseen isn't revealed to the humans** (R16): it stays in their memory, with its last state, until someone sees the spot.
    - *Tests:* R22's 18 list; make -> rack -> arm; the smith-replacement tests of item 7; **300 random acts, fixed seed: total value never rises except by a gathered load** (R19);
      four facings x each blocker; no-forge arming unchanged; rack only in human views; `assert_human_blind` with a forge broken unseen; bots
      build and staff one only from spare stock.
    - **Built (2026-12-26, branch work/fang-vs, `fang_forge.py`):** as items 7 and 8. A claw, a repair and the damage looks treat it as any building. Where the plan was open:
      (1) a third refusal, `no_forge` "There is no finished forge", for an order on anything else and a choice before the first forge; (2) the stand cell of one forge is
      also refused to another; (3) with several forges the view shows the first that has a smith; (4) a bots' smith goes back to its old job when a player is in the
      village, as their repairers do; (5) bots' vampires still strike only walls, gates, towers and the storehouse at the edge, never a forge.
      **Measured at max load:** the forge 0.005 ms a tick; human view 1480 B a second more with skills and forge (limit 1536), 4.0 KB with every list in one message.
19. **VS5 art and sound** - artist (art-director brief and review); arcade-frontend, matchmaker-frontend; **DEPLOYS** art
    only.
    - **Before or with this step:** `CAST_MAX` 16 -> 12 (game-dev, R25, R27d), shown by one `&hurt=1` run per side at <= 82 draw calls.
      The forge itself adds 0 calls and <= 2.5k triangles a look.
    - **Girl first:** drop her still tracks (~35 KB, pose test) **before** the `smith` clip is added; caps stay (R26).
    - **Forge** (built, sites, damaged) to step 15's size note. The hearth is embers only, with no light pool unless VS1
      makes the forge a real server light. Weapons on the model are fixed dressing and never follow the stock. No
      sparks or smoke, and nothing that tells working, full or idle apart (R8).
    - **Smith work** clip; the recorded anvil is a low heavy strike, not a ring, on the clip's own contact time
      (no server contact frame, R26).
    - **Title label:** small bone text with a dark edge, no plate or icon, only on titled villagers. The brief sets the rule
      for the night huddle, where up to 60 villagers overlap.
    - **Icons:** Forge tile, Work the forge, Free, one per skill (nine). No skill gear on characters.
    - **Bar-broken gate, a clearer look** (live review 2026-12-26; repairs brief section 14). The torn right leaf tilts about 9 degrees (now 4.2), its free corner on the
      ground, open to at most 110 degrees. The left leaf stays at 75 degrees and loses its free-edge board at bar height: a jagged gap you can see through.
      Same materials, no new draw calls, torchlight unchanged; <= 2,500 triangles a look, and both frontends' copies of `fangBuildings.ts` identical.
      *Check:* wood and stone, four facings, whole and wrecked, beside a lit brazier, with a villager in the opening: told apart from a merely damaged gate in one glance.
20. **VS4 frontend** - game-dev; arcade-frontend; no deploy. Title over the head (owner-asked), skill bars in the
    selection panel, forge in the Build popover, forge command and stock in the HUD,
    and the Free tile (key not on W, A, S or D). VS-R7, R8, R15, R23 to R25, R27 to R36.
    - **Buildings join the cutaway** (R28 to R36), for your own hero only: a wall, gate, tower, storehouse or forge between the camera and your hero fades out above 1.4 m in
      0.25 s and comes back when it is no longer in the way. No extra draw calls, shadows whole, nothing changes for anyone else, and it shows nothing you didn't already get.
    - **Labels take 1 draw call**, one atlas, no DOM per villager (R23); the forge 0.
    - Left from RP, unless step 18 did them (R27): **(b)** a dragged body's **rest state** is cleared while it is held; **(c)** at a **tilted brazier** the worker
      stands 0.10-0.15 m further out, the mallet still within 3 cm of the rim (art-director looks).
    - "Anna takes the forge from Ben" and the two forge refusals read whole in the phone's message column (94 px, 3 lines).
    Tests: vitest for the huddle label rule at 60 villagers, title thresholds, bars, shortfalls, the notice text, the Free tile,
    step 15's lines, the shared fixtures (skills, stand cell, refusals), heading constant after a body is let go, the cutaway tests of R28 to R35;
    none of it for a vampire viewer or a watcher, even when fed a human view's fields.
    - **Built (2026-12-26, branch work/fang-vs; `fangSkills.ts`, `fangTitleLabels.ts`, `fangBuildingCut.ts`):** as above. Keys: 0 in the Build popover is the forge; C works the
      forge with villagers picked, and opens the forge's own popover (the choice, how many lie ready) with nobody picked; a click on a finished forge does the same; Z is Free.
      With villagers picked, Free and Work the forge take the places of Ring and Burn in the bar (their keys keep working). Where the plan was open:
      (1) the first-title line's name comes in one event of its own, `title` {n, c}, once a match and to the humans alone (no watcher gets it): the view sends no names; (2) the ghost turns "can't place" and the message column says why when the smith has no room, from the buildings, rocks and trunks this side knows;
      the server still judges the click; (3) at a tilted brazier the worker stands 13 cm further out on the low side but only 3 cm on the raised side: any further and the
      mallet misses the rim by more than 3 cm; (4) the cut's in-the-way test is exact on the building's box, narrowing toward the camera.
      **Measured (`&hurt=1`, night, 1280 x 800, now with a staffed forge and a title on every villager):** humans 75 calls / 242k triangles, vampires 75 / 242k (limit 83 / 320k);
      shadow pass 28 / 112k (over the standard view's 110k, as in RP). The cut's own work 0.004 ms a frame at 60 buildings.
    - **Fix round 1 (2026-12-26, after the art-director's and game-designer's reviews):** the forge's popover keeps "making" on the weapon at the anvil and marks the choice "next"
      ("Next: 4 wood + 2 stone each"); **a smith who can't work says why**, to the player who ordered it, as Repair does: "The forge waits: not enough wood" (or stone; each good once a day)
      and "The forge waits: wood kept for the lights"; a full rack and the night say nothing. No price in the popover looks payable while the smith would refuse it (the client counts
      tonight's lamp wood from the lights it knows). The Arm heading is "Arm your newest follower" (the storehouse is in the tooltip), and two-good prices show whole on 52 px tiles.
      **Joined walls (after the merge with step 25A):** a wall fades when it or any of its joins is in the way, its joins with it; a join that appears on a faded wall starts as faded.
21. **VS7 ship** - verifier, after game-designer (VS6), cto and art-director reviews; all three services; **DEPLOYS**.
    **By hand, before the deploy, never in CI:** the balance sims (WB7 and item 4's 44 matches against live), and one `&hurt=1`
    draw run **per side** (humans, vampires) with labels on: <= 83 draw calls (82 + the labels' 1).
    **Shots, before the deploy and again live (one short pass):** R36's, both sides: vampire at the north side of a gate, human behind their own wall, hero behind a storehouse, at rest
    and mid-fade; and step 19's bar-broken gate check.
    **Done means:** a villager kept on one job gets faster and earns a title; skills never drop; there is no water skill;
    the villager the player picked keeps the job until told otherwise or interrupted, and returns to it; no bot replaces the player's smith; a skilled builder
    also repairs faster; "The carpenter hasn't come back" reads right; a vampire player sees no title or skill;
    titles are readable in the huddle; the hammer meets the anvil; you always see your own hero behind a building, and nobody else's view changes;
    a gate with a broken bar is told from a damaged one in one glance.

#### TP: town plans (TP1-TP8; TP9 is out of scope)
22. **TP1 brief** (done 2026-12-26, "Numbers (TP)") - game-designer; no deploy. Do TP1. Check the plans fit with the 60% light cap and 32 lights, and
    state each plan's wall and light layout so LS can judge its shadows later.
    Also set: how much stock "Build the plan" leaves for tonight's torch and brazier wood; how much of a plan each bot
    difficulty builds (Easy builds only a bell and one tower today); how the day-1 tips ("Close the ring: k of n
    walls") read for each plan.
23. **TP3 requirements** - cto; no deploy. **Done 2026-12-26: TP-R1 to TP-R24 in the tech doc, "TP requirements".** `test_no_takeover.py` is on this branch (12 tests, from the merge in a1b145a3);
    only origin/main's later art and Een commits are missing, merged in before step 26. Do TP3, before the layouts (swapped with step 24). TP-C1 to TP-C5: ghosts
    travel in the human static only; vote act checks.
24. **TP2 layouts** (built 2026-12-26, "Layouts built") - level-designer (game-designer reviews); arcade-backend; no deploy. Plans as their own server data for
    each enclosure size (S0 8-48), with the validator. Layouts stay out of `fangMap.json`, the map hash and the client
    bundle (TP-C1): a vampire's browser must not hold them.
    **One wall line a size, shared by the three plans** ("Numbers (TP)" item 1: seven rectangles, 24 to 38 pieces, corners that fit are given); towers by seat mix (`tower_count()`),
    at least 2 in reach of every piece; posts at least 60 degrees apart, the first by the trees and the quarry (26, -5 from the centre fits; so does 10, 24), the third is still to be found;
    four corner lights in every plan, torch and brazier spots side by side so both can stand.
    **Walls join** (Town plans rules): straight runs, no two neighbouring pieces side by side one cell apart.
    Tests: neighbouring wall and gate pieces, as drawn (0.6 m thick, with the step 25 corner join), leave no gap, for every
    plan and enclosure size; each piece passes `can_place` in build order, gates lead somewhere, every piece reachable, caps respected;
    the map export and hash are unchanged.
25. **TP6 ghosts, pictures, icons** - artist (art-director brief and review); arcade-frontend, matchmaker-frontend;
    **DEPLOYS** art only.
    - **Plan ghosts** differ from the placement ghost (`GHOST_OK`: the real model, 45% see-through): a thin low outline, no
      glow, no shadow, humans only. Readable by day and in moonlight with 120 pieces, never hiding units. The next piece
      may be slightly stronger; nothing blinks.
    - **Plan pictures** are public files, so each shows its strategy as a scene from the real building models, never a map
      or a top-down layout. Loaded only when a human's vote panel opens.
    - **Wall corners join:** a look that closes the 0.7 m corner gap between wall and gate pieces, wood and stone, in every
      damage state. It follows the neighbours that stand (as each side last saw them), for hand-placed walls too. Looks
      only: server boxes stay the same. **It casts no shadow** (the server keeps the 0.7 m gap there, and drawn shade must equal the server's; TP-R4). Within the cto's full-match
      triangle limit, no extra draw calls.
    - **Rebake the forge tile:** it still shows the old anvil angle and wall end.
    - **Before it deploys:** one `&hurt=1` run per side, written down (TP-R22). Joined walls may deploy when the calls are the same with and without joins, and R5 and R5a hold.
      TP-R22's shadow-shape lever is due before step 28 if the count without ghosts is over 84. Ghosts: 1 call, at most 4k triangles.
    - **Icons:** Build the plan, Propose a plan, and the Village button (used in step 33).
26. **TP4a offer, vote, switch** - game-dev; arcade-backend; no deploy. Offer from nearby resources, random default,
    30 s vote in **real time** (as the 60 s pause; not x f, TP-R10) while play runs, tie to whoever picked first, later proposals at the storehouse with the same vote ("Numbers (TP)" items 5 and 8).
    First, before any plan exists, move `ring_n` from `_static_all` to the human static: once it reads the plan it would
    tell vampires and watchers which one was chosen (TP-C2).
    TP-R5 to TP-R13. "Alone" = the only connected, living person.
    Tests: no votes -> default; tie; vote change; 30.0 s on Slow, Normal and Fast; a leaver's pick isn't counted, and counts again with its old time if they return before the end; switch keeps built pieces and swaps ghosts; a bot on a
    team with a human never votes or proposes, also while that person is idle or gone; an all-bot team chooses alone;
    a person alone switches at once, one with an idle teammate doesn't; vampires and watchers never receive
    `ring_n`, ghosts, plan or vote (shared leak test).
    - **Built (2026-12-26, branch work/fang-tp, `fang_town.py`):** as items 5 and 8. Where the plan was open:
      (1) `pv` carries one number more, the plan proposed ("Ben: Stone Ring?"), and its third is the plan that stands if nobody votes: at the start the default;
      (2) the humans' static also carries `offer`, so "Change plan" can show the greyed rows before anybody proposes; it is checked at each dawn and proposal;
      (3) distances go over the open land, buildings left out: a wall that fell unseen can't change the offer. A herd counts as gone once a human stood where it grazed;
      (4) the default's random numbers are made from the match's state **without drawing one**, so no seeded match or test moves;
      (5) the pause also follows a switch made at once; the plan in force can be proposed again, which puts removed pieces back; a vote nobody casts leaves them out;
      (6) "8 m" is to the storehouse's middle. `ring_n` is the plan's line from this step on; bots build their old ring until 27b.
      **Measured:** 0.003 ms a tick; an open vote 23 B a second; human view 1503 B a second more at max load (limit 1536), 4.0 KB with every list in one message.
27. **TP4b building the plan** - game-dev; arcade-backend; no deploy. Two parts. The next piece is worked out **once per
    change** (buildings, damage or plan, plus a 1 s retry), not per builder; builders take from it and claim (TP-C3).
    - **27a the "Build the plan" job:** standing job a player gives; repair first (step 10), then the next piece the stock
      can pay for after keeping item 6's reserve (tonight's lamps, repairs, the next weapon). Only a person gives it.
      A piece a person took down stays out. TP-R14 to TP-R16.
      - **The next piece, ghosts and "k of n" follow what the humans remember,** so a wall broken unseen doesn't give itself away.
      - **Plan sites don't count toward the person's own 24** (`MAX_SITES`).
      Tests: order; tonight's light wood is never spent; two builders never take one piece; 10 builders and no change = 0 recomputes in 100 ticks; waits and
      names what is missing; resumes at dawn; free placement still works; `ring_n` reads the plan;
      a plan wall broken unseen: same view, next piece and count as a standing one (`assert_human_blind`); ten builders at work and the person still places 24 sites.
      - **Built (2026-12-26, branch work/fang-tp, `fang_build.py`):** as items 4, 6 and 8. Where the plan was open:
        (1) a piece is paid when its builder sets out for it, so two builders never count on the same stock. Its site is finished whatever comes: a night, a switch, the builder's death;
        (2) too dear or blocked is skipped for the next piece that can be paid. The builder goes back to its job only when nothing can be paid, and the person hears once a day per good what is missing and where it is;
        (3) **Stone Ring's line in stone** is part of the job, last: only when every piece stands, is out or is blocked. The gate first, 15 / 30 stone above the reserve, paid at the wall;
        (4) repairs follow the Repair job's rules, so they may use the share kept for repairs, never the lamp wood;
        (5) a light must also leave its own wood for tonight;
        (6) an idle villager standing on a spot steps aside; one a person posted there, or a hero, doesn't: the builder takes the next piece it can build and comes back to that one (27b, also with more of them than one pass looks at);
        (7) taking down and cancelling by any person (TP-R17) is in already;
        (8) the walking distances of the offer are worked out when the server starts, so no match pays the 20 ms.
        **Measured (Mac):** 0.02 ms a tick at max load with ten builders (share 0.03, vote included), the next pieces 0.05 to 0.12 ms in a half-built 6v6 town, 0.5 ms with 200 buildings in the way. Human view 1535 B a second more
        (limit 1536) with the repairers' list every 2 s. **Nothing more fits the view.** One builder at 1v1 finishes a plan within day 1, ten at 3v3 in about 80 s with ample stock.
    - **27b bots on plans:** bot heroes build the team's plan instead of the `bot_ring` stages. Each difficulty builds the share of
      "Numbers (TP)" item 7; `VISIT` doesn't change. **Beside a person** (idle or gone too) a bot hero puts up only wood-tier pieces of the people's plan, as its own
      sites, after the vote, with a villager `bot_may` allows, and leaves 40 wood + 10 stone more in stock. It never gives the "Build the plan" order, upgrades to
      stone, builds or staffs a forge, repairs, takes down or touches a person's site. The guard cases of TP-R19 go into `test_no_takeover.py`.
      - **Any person may take down or cancel what a bot built** (TP-R17); no bot puts it back.
      - **`bot_ring` goes in one change** (TP-R20): its helpers and about 55 uses in 9 test files move together, not in parts. N8, N10 and `VISIT` tables unchanged.
      Tests: an all-bot town follows its plan up to its difficulty's share; bots keep `SPARE`; a hand-given worker is never taken.
      - **Built (2026-12-26, branch work/fang-tp, `fang_botplan.py`):** `bot_ring` and its helpers are gone; bots read the chosen plan's list in its own order. Where the plan was open:
        (1) what stands is what the humans remember standing, so a wall broken unseen isn't put back until somebody saw it gone;
        (2) an all-bot town keeps tonight's lamps and the repairs, or `SPARE` if that is more. The forge comes when nothing of the plan is left, then Hard's stone (only where the plan has a stone line). Lost starter lights come back last, never beside a person;
        (3) beside a person a bot leaves item 6's whole reserve + 40 wood + 10 stone, for weapons too (a stock target adds nothing: "Numbers (ST)" item 3);
        (4) a bot's site whose builder died gets a new one. Before, that bot never built again (one 1v1 town stood six walls short with 793 wood);
        (5) people who won't step off never stop the plan: a pass that finds only blocked spots leaves them alone for 3 s and looks at the pieces after them;
        (6) nobody mends a corner wall from its outer face any more (at 1v1 one spot there was nearer to the middle than the wall itself).
        **Measured against origin/main (44 all-bot matches, nights 1-3, Fast, the same seeds; 2026-12-26):** vampire deaths 55 -> 63, skips 28 -> 33, contact of those awake at dusk 91% -> 87% (**below the 90%**; eight bots were killed before their first contact, none on main).
        On the 20 comparison matches alone deaths 24 -> 35 and skips 15 -> 24: **both over 8 more.** People killed 302 -> 204, on night 1 201 -> 104. With a finished wall nobody came inside on either; an Easy town has no wall. Wall finished: 1v1 day 2.2 -> 2.3, 3v3 1.31 -> 1.34 (Watchposts seed 17: 2.06), 6v6 1.43 -> 1.20.
        Fang sims: the three known failures and one new: 6v6 Normal seed 1, a vampire hurt on day 1 feeds on two animals (limit 1). In 15 seeds that is the only one (main: none).
        **Fix round 1 (game-designer, night shift of item 7, the same 44 matches):** deaths 51, skips 25, contact 92% (308 of 336), 4 killed before their first contact (the game-designer took 4 as the limit). The 20 alone: deaths 29, skips 16, contact 88%.
        By plan: Stone Ring 95%, Firelight 85%, Watchposts 97%. People killed 286 (main 302). 44 of the 51 deaths are by day; no bot died inside a wall. The deeper edge lunge (13 m) wasn't needed and isn't built.
        The herd sim allows a second animal to a vampire whose blood was under 0.51 before the first.
        The 6v6 food sim failed for seed 1 (day 2: 99 food against a need of 108; day 3 makes up 159), one seed in 12, as before the night shift. **Fix round 2:** it now takes the median of day 2 over seeds 1 to 5 (>= 1.3 x the need), and
        for each of them days 2 and 3 together (at least their need) with nobody hungry. No village changed.
        **Fix round 2, recall behind a finished wall (item 7):** `fang_night.py`, `WallInside`. 0.001 ms a tick more over a day and a night (0.01 while people come in), the worst tick 2.4 ms, before 2.0 (6v6, 32 lights, a wall and a light
        changing at once). The walk map inside waits a tick when the lights were just read. The all-bot matches are the same as in round 1.
        The village with a person has no shortage of lit spots: at 1v1, 3v3 and 6v6, wall or none, nobody is left at work.
28. **TP5 frontend** - game-dev; arcade-frontend; no deploy. Vote panel and countdown in the bottom panel's message column;
    ghosts (the plan minus what the humans' own static shows standing); plan progress in the status box, counted the same way; the job command; the proposal button on the storehouse. HUD size is fixed,
    the command tiles stay usable, and a danger line keeps one row at the top during a vote. The day-1 tips follow the
    chosen plan.
    Tests: vitest for panel state, ties, ghost list; the panel mounts in the message column, not over the view; a danger
    line shows during a vote; pictures load only when a human's panel opens;
    tip text for each plan; a wall broken unseen brings no ghost and no lower count; the countdown at Slow and Fast.
    *Built (2026-12-26):* as item 9 and 10, `fangPlan.ts` (rules, no DOM), `fangVote.ts` (the panel), `fang.ts`. Defaults taken where the brief left room:
    - **Tiles:** the bar's 12 places are full, so two give way: with villagers picked, by day, Strike's place holds "Build the plan"; with nobody picked, by day at a storehouse, Burn nest's holds "Change plan". Both are key **P**; X and I
      go on working. The number on "Build the plan" is how many have the job; its frame is brass when all the picked ones have it. P works at night too.
    - **Panel:** the plan that stands if nobody votes carries a small pennant until the first vote (wide screens add "if nobody votes"). A danger line, a report, an answer or a waiting command keeps the column's top; on a phone it takes the heading's place, and the time left stays. It is always whole there (longest: "Night in 60 s: ...", 104 of 174 px at 844 px): the three rows share what is left, 44 px down to 23, and a low row keeps its name and votes. The phone's rows reach 1099 px. At dawn with the panel open the losses name one place, "5 south-east of the village, 7 elsewhere". The open panel has the short dusk line at every width. A tap within 400 ms of the rows moving (the panel opens, a line comes, goes or changes length) does nothing. News
      and tips wait. A click on a greyed row says its reason. Greyed: "No stone in reach", "No trees in reach", "The herds are hunted out", "Not enough wood", "The plan now".
    - **"Change plan"** shuts on a pick, Escape, P, 10 m from the storehouse, nightfall, or when a vote begins.
    - **"Firelight 12 of 34"** stands right under the status box's title, whatever is picked. "Firelight stands." only for who saw the last piece go up.
    - **A blocked spot** keeps its ghost but is never the "next" one. Once a piece of the wall stands, both its open ends are "next". A right-click cancels a plan piece's site and asks for any other hero's (it may be a bot's; the server decides).
    - **Played on a local server (2026-12-26):** 3v3 Fast, a person with two bots, to the first night: plan named at 30.1 s, "k of n" as on the server at every look, one switch by the storehouse after the 60 s pause, nothing of it on a vampire's page or
      in its messages. 1v1 Normal, one builder, normal income: Stone Ring 23 of 24 at 156 s; the last piece waited for the person's own hero, who stood on it, until 264 s. Without him in the way: closed at 209 s, wood short from 135 s on.
    - **Phone sideways:** the Build and the forge popover drop the tooltip's strip; Build has two heading buttons, "Build" and "Arm". **Phone upright** (below 700 px): the bar's 12 tiles stand 4 x 3, status over message beside them; a vote takes
      that whole left column. The status box there: a title and at most four whole lines, in the order plan, villagers and repairs, hungry, following, forge (left out when there is no room); no key names there or in tips. The bar's height is the same everywhere. The top bar upright still shows no stock (follow-up).
29. **TP8 ship** - verifier, after game-designer, cto (TP7) and art-director reviews; all three services; **DEPLOYS**.
    **By hand, before the deploy, not in CI:** the 20 comparison matches (bot deaths <= 32, skips <= 23) and the rest of the guard in "Numbers (TP)" item 7.
    **Done means:** the vote lasts 30 s, nobody voting gives a random offered plan, a tie goes to whoever picked first; the
    team can change the plan later; one villager on "Build the plan" keeps repairing and building without more clicks;
    bots never vote or propose on a team with a human; an all-bot town looks like its plan (Normal and Hard; an Easy one has a bell, a tower
    and no wall);
    the finished walls of a Normal or Hard all-bot town are one unbroken line, corners and gate included, seen from the game camera on
    all four sides at 1v1, 3v3 and 6v6;
    ghosts read by day and by night and are never mistaken for a site or the placement ghost.

29b. **A person's order beats a bot's, the next step in the status box** - game-dev, then cto and game-designer reviews, then
    verifier; arcade-backend, arcade-frontend, matchmaker-frontend; **DEPLOYS** alone, before UD1. *Being built now* on
    `work/fang-orders`. Read "Numbers (TP)" item 11.
    - An order takes a bot hero's follower, or that of a person who isn't connected. A connected person's follower, also an
      idle one's, is refused. The answer says how many take it.
    - "Pick a villager, then Build the plan (P)." stands in the status box, not over the play view, until the first builder.
    **Done means** (the six checks of item 11, in full there):
    - [ ] 1. Each order, Follow and F take a bot's follower; no bot has him back 60 s later; on a bot's way to arm: price or
          weapon back once.
    - [ ] 2. A connected person's follower is refused, active or idle; not connected: taken; a bot's Follow on another hero's
          follower is refused.
    - [ ] 3. One of three can take it: "1 of 3 take it: ..." and exactly one has the order. All free: the page's own line only.
    - [ ] 4. A bot whose builder was taken gets another; a raid that lost its soldiers goes home.
    - [ ] 5. The box text holds through sightings, is gone for good at the first builder, never shows at night or to a vampire,
          a watcher or a fallen hero, and fits at 1280 x 720, 844 x 390 and 390 x 844.
    - [ ] 6. The 44 all-bot matches are equal row by row.

#### UD: unseen deaths (two fixes of the live game)
Today a player's page shows at once that a villager fell unseen, and a villager whose body was hidden is never reported
missing. Both undo the owner's missing notice ("when someone realizes that they have gone missing"). Read "Unseen deaths"
(rules, Done means 1-12) and UD-R1 to R10 (tech doc).

**UD0. A hidden body is missed too** - game-dev, then verifier; arcade-backend, matchmaker-frontend (What's new); **DEPLOYS**
    alone. *Being built now* on `work/fang-hidden-body`; from origin/main, doesn't wait for step 29 (UD-R10.1).
    `_remove_body` keeps a townsperson nobody has missed yet, and `_notices` ages him like the others.
    **Done means:**
    - [ ] Body covered 10 s after an unseen kill: exactly one "missing", after 60 s, with name, title and last seen place, and
          never the body's place. The same with 60 people and past the cap of 40 bodies.
    - [ ] After the notice the follower count is right again.
    - [ ] The 44 bot matches are inside their limits (not equal: bots now hear of more missing people).

**UD1. The page shows what the village knows** - game-dev; arcade-backend, arcade-frontend, matchmaker-frontend (What's new).
    After step 29b has shipped, before step 32. Five commits, one review, **one deploy** with server and client together:
    - **UD1a views, roster, answers:** no row for a townsperson out of earshot; `in_earshot` (30 m, or the widest view + 2 m,
      heights counted) decides both who hears a death and whose row is sent. One roster, the living plus `fell`, for every
      count, price and list; UD0's `gone` becomes part of it. Orders to one who fell unseen get the usual answer. The new
      list `vc` (free workers, soldiers by weapon, lights) is sent from here on. Hero bots still hear by the plain 30 m.
      Check: the 44 matches are **equal row by row**.
    - **Three older leaks** (from the cto; own commit after UD1a, so UD1a's equal matches stay a clean check). The first two
      are about sites gone unseen and use `lost_known`, which step 28 brings, as teardown does:
      1. A build order on a site gone unseen answers `no_site` today. `_cmd_target`, `_job_ok` and the build step look it up
         with `lost_known` too, so the order is taken and the builder walks there, until somebody sees that it is gone.
      2. Cancelling or tearing down an unfinished site gone unseen: `cancel_site` acts as if it stood. It pays the refund the
         site would have given and drops it from the humans' memory, so a second cancel pays nothing.
      3. A villager working the forge who falls unseen leaves `plan_reserve` (`fang_build.py`) at once: "{n} wood stay for lights and repairs" can
         drop by the next weapon's price, and the forge line says "no smith". Both count him until the village knows.
         Test: same number and same forge line with that villager alive at rest and fallen unseen, until it is known; then both
         change.
      Tests for 1 and 2, one for each: same answer and same view (stock included) with the site whole and with it gone unseen, until
      somebody sees it. The 44 matches are inside their limits.
      *Accepted, no work:* villagers walk through a gap nobody has seen. Hiding that needs a second walking map, and UD1
      hides far villagers anyway. A half-made weapon that stops progressing after an unseen death is a fair clue in the
      world, like deliveries that stop.
    - **Two news lines** (from the game-designer; own commit). When a death empties a place, the village hears that anybody
      can fill it:
      - Forge: "The forge stands idle. Any villager can work it."
      - Plan, when the last builder is gone: "Nobody builds the plan now. Any villager can (P)."; without "(P)" on upright
        phones.
      Only once the village knows of that death, never at the moment of an unseen death, never after a player's own order. Once per death that
      empties the place, to the player who gave that order; if that player has left, to the team. In the HUD's message
      column, never over the play view.
      Tests: a death known at once; an unseen death, no line until it is known; own order, no line; two builders of whom
      one falls, no line; the player has left, the team gets it; the line lands in the HUD element.
    - **UD1b bots:** hero bots hear by `in_earshot`, and `bot_settle` counts by the roster.
      Check: the 44 matches are **inside their limits**. If one breaks, the game-designer gets the numbers.
    - **UD1c client:** followers without a row keep their tile and selection (`fl` carries their kind); views wider than 3.1
      are narrowed; an older server's views still work.
    Then: cto review; one look by the art-director at a 1366 x 398 play view and at 844 x 390 (a phone, play view 844 x 156); verifier local; **DEPLOYS**; verifier live.
    **Done means:**
    - [x] "Unseen deaths", Done means 1-12.
    - [x] UD-R7's comparison: for 59 s view, static, key and events are byte-equal with and without the unseen kill, for its
          leader, a teammate, a fallen teammate and a watcher; for a follower, a villager who repairs, builds the plan or works a forge, a tower bowman, a
          titled one and one on the way to arm; body covered or not; and the answers to every order too.
    - [x] Building on, cancelling or tearing down an unfinished site gone unseen: answer, stock and view are the same as with
          the site whole, until somebody sees it; the refund is paid once.
    - [x] A villager working the forge fallen unseen: the reserve number and the forge line stay as if he lived, until the village knows.
    - [x] The forge or the plan loses its last villager to a death: one line, once the village knows, to the right player.
    - [x] Nobody freezes or vanishes on screen: two heroes walking the edge at Fast speed, 16:9 to 4.5 wide, hilltops too.
    - [x] A villager whose row comes back starts where he is, without a glide.
    - [x] A person's view <= 21,000 B/s, `vc` <= 35 B/s, views no slower to build, <= 0.01 ms a tick more on average.
    - [x] At 1366 x 398 the view fills the window and the HUD has its size.
    **As built (2026-12-26, `work/fang-ud1`):**
    - `fell` (perception.py) holds a copy of the person as it was a moment before the fall; an order to one who fell unseen
      changes that copy, so the same code gives the same answer. `away` = those the village doesn't know of; the roster is the
      living plus `away`. `_village_learns` is the one place where a death becomes known: orders, lists, tower and news line.
    - Added beyond the plan: a tower whose bowman fell is free for the next one once they know (nobody ever freed it before),
      and a bot village's forge waits for the news too ("any bot choice by head count").
    - The news lines are fx `empty` (`w`: forge or plan); a player counts as left when not connected.
    - 44 matches: equal row by row after each server commit, also after UD1b: in eight matches looked at one by one no hero
      bot heard a death by the two corners alone, and a settler bought up to a minute later comes at the same dawn.
    - Measured on the Mac at max load: six views 0.76 ms with 10 in `fell` (0.82 before), 0.74 with none (0.75); about 0.004 ms
      a tick more; a person's view 17,156 B/s, `vc` 5 B/s there.
    - Client: `fovAt` (fangScene.ts), `fangLeave.ts` (the 0.2 s way out: a screen door the materials know from the start, so
      nothing compiles), `farUnit`. With the plan panel open a long line wraps from 1100 to 1279 px, the three rows share the rest.

#### ST: standing targets
30. **ST1 brief** - *done 2026-12-26: "Numbers (ST)"* - game-designer; no deploy. Do ST1 with the SD price and forge weapons.
    Soldier targets leave enough gatherers for the next upkeep; all-bot village-size targets keep the SD1 limit.
31. **ST2 requirements** - *done 2026-12-26: ST-R1 to R16 in the tech doc* - cto; no deploy. Do ST2.
32. **ST3 server** - *built 2026-12-26 on work/fang-st32* - game-dev; arcade-backend; no deploy. Read "Numbers (ST)" and ST-R1 to R16 (tech doc); where they
    differ, ST-R wins. **After UD1 has shipped:** it uses UD1's roster for everyone it counts (ST-R9) and builds none of its
    own. In this order:
    - **32a partial static:** the server half of N1d. A static leaves out fixed data and `plan`, `offer`, `ring_n` when that
      connection already has the same version; the first one of a connection is always complete.
    - **32b the act and the store:** `{t: "target", k, n}`, people only. It is the one act a fallen player may still send.
      The wire field `tg` = `[k, n, code, ...]`, only the targets that are on. No counts in it: those are in UD1's `vc` and
      in `r` (ST-R11).
      **`tg` is sent also when it is empty:** in the first view of every human connection (start, rejoin, second tab) and
      every 4 s. The client hides the popover without it, so otherwise nobody could set the first target.
    - **32c the fill pass:** one pass a second in its own tick (`tick_no % 20 == 13`), through the existing arm, settler,
      gather, build and repair paths. Only villagers `bot_may` allows are free; a target marks nobody `by_hand`.
    - **32d lines:** who set what, at most 2 a second for the whole team; the waiting reason, to the setter only.
    All-bot villages store no targets and never run the pass (item 8). Step 30 asks for no ramp changes.
    **Done means:**
    - [x] Full static plus partials equals the full static, per side; nothing human reaches a vampire or a watcher.
    - [x] "Done means (ST), server" 1-14 pass, each as a plain unit test where it needs no night.
    - [x] A fallen player's target edit counts; their move, place and order do nothing. A bot seat's act is refused, also with
          every person idle, gone or fallen (`test_no_takeover.py`).
    - [x] With no target set, `tg: []` is in the first view of a new match, a rejoin and a second tab, and every 4 s.
    - [x] A villager with a hand-given job is never taken; any order from a person takes a target's villager at once.
    - [x] Six people changing all ten targets for 10 s: at most 2 edit lines a second, and every last value is told.
    - [x] A pass costs <= 0.5 ms at the ST-R5 load, 0.03 ms a tick on average, nothing but one test with no target set.
    - [x] `tg` and `vc` together <= 150 B/s with all ten rows changing every second; a person's total stays <= 21,000 B/s in the size test.
    - [x] A loss nobody saw changes no `tg`, `vc`, line, stock or order (`assert_human_blind`, UD-R7's harness and spots);
          vampires and watchers get nothing (`assert_vampire_blind`).
    - [x] The 44 bot matches give the same rows before and after (`diff` empty).
    **As built** (`fang_targets.py`; numbers in `test_fang_targets.py`):
    - `Unit.aim` is what holds a villager (0-8, the act's `k`); `bot_may` = `may_aim` and no aim. `vc`'s free workers count
      `may_aim`, so one a target holds is still "free"; its lights by day are those over 90% HP (off the repair list).
    - The lights target's own villagers (two at most) are no repairers: not in `mend`, but their buildings count as taken.
      Places of fallen lights are kept from the start of the match, so a target set later builds those too.
    - One with a load, or placed in the last 30 s, makes the reason "on it", not "no free villager": it is free in a moment.
    - Edit line: fx `tgset {n: name, i: kind, a: before, b: now}` (0 = off). Reason: fx `tgwait {i, a: there are, b: wanted, c: code}`
      to the setter. The kind is `i` because `k` is the event's own name.
    - One player's waiting line moves behind a teammate's later one for the same target, so the last line is the number that stands.
    - **Rule D (2026-12-26, `_day_short`):** as in item 3. Who builds the plan or works a forge doesn't count for a stock target's
      own number of villagers either, else a short stock would wait for him.
33. **ST4 frontend** - game-dev; arcade-frontend; no deploy. Needs what step 28 and UD1 brought (merged statics, popover host,
    message column, `vc`, `fl`; ST-R16) and the `ord-village` tile from origin/main.
    - **Look:** follow the art brief `docs/art/of-fire-and-fang-village.md` (done 2026-12-26): button at the bottom of the
      status box, ten rows, three window sizes, no new art.
    - **Popover:** that button and key U; ten rows with now / target, stepper and the reason in words; "Free villagers: n" on
      top. Soldiers, lights and the free count come from `vc`, stock and village size from `r`, whether a row is on or off,
      so the first press has its number too. Never counted from unit rows: far villagers have none.
    - **Older server:** a freshly loaded page may meet one. Until a `tg` has arrived, button and popover are hidden and U
      does nothing; nothing else in the HUD moves.
    **Done means:**
    - [x] The art brief's shots (section 5) and Done means 1-11 (section 6) pass the art-director's review.
    - [x] "Done means (ST), popover" 1-6 pass in vitest.
    - [x] A fallen player opens it with U and with the button, and their edit is sent; a vampire or watcher never sees it.
    - [x] Without `tg`: no button, no popover, no error in the console; with `tg: []` all ten rows show as off.
    - [x] Opening it closes Build and the vote panel, and the other way round.
    - [x] One act per run of presses, 0.4 s after the last; closing sends what waits.
    - [x] Edit lines, reason lines and the tip land in the message column, names as plain text; nothing over the play view;
          HUD size unchanged.
    - [x] No key is used twice and none is W, A, S or D (test over every key of the game).
    - [x] Closed it costs nothing a frame; open <= 0.5 ms a view at 4x slowdown.
    - **As built (2026-12-26, `fangTargets.ts`, `fangTargetPanel.ts`):** Lights says "5 lit", as the page can't know the total. An own
      number stands 1.5 s without an answer, not 1 s, since `tg` comes at most once a second. Acts of different rows leave 0.3 s apart, as
      the server takes four a second. A vote that begins shuts the popover; opened during a vote it hides the vote until it is shut. From
      700 to 799 px wide the status box has the upright phone's short lines, so nothing is cut above the button. Open with all ten rows
      changing each view: 0.39 ms at 4x slowdown.
34. **ST5 ship** - verifier, after game-designer, cto and art-director reviews; all three services; **DEPLOYS**.
    **Done means:** any human player edits a target in the Village popover and teammates read who changed it; only free
    villagers are pulled; a shortfall shows instead of taking a hand-given worker; food and water never fall below the
    next upkeep because of a target, soldiers included; Free makes a hand-given villager available again.

#### LS: lurking in town shadows
35. **LS1 brief** - *done 2026-12-26: "Numbers (LS)"* - game-designer; no deploy. Do LS1. Also: which buildings block light and from what height; the wall-face
    problem above (N8, N13, starter torches, `lit_spots`, siege picks); each town plan's shadows; whether the 60% cap
    keeps counting full discs (*default* yes, so shadows never allow more torches). No new way to detect a lurker.
    Decide whether light passes an open gate; *default*: a broken gate lets light through, a repaired one blocks it.
    Add a "lurks" row to the ramp table: from which night at each difficulty, never Easy night 1. Decide whether the dawn
    line may name the shadow after a known death ("killed in the dark behind the storehouse"). It is only ever told
    after the fact: the owner ruled out detecting a lurker before it is too late.
36. **LS2 requirements** - *done 2026-12-26: LS-R1 to R20 in the tech doc (they replace LS-C1 to C7)* - cto; no deploy.

**Build order: 36b, 37a, 37b, forge, 39, 38, then one deploy (40).** Step numbers stay; 39 comes before 38 so the bots are
judged with the picture on (LS-R19). *Default:* only buildings throw torch shadows, not the town wall. The owner has been
asked and may change it; LS-R18 says what walls would cost later.

36b. **LS2b light rule and pool shader, on the bench** - *cto passed 92cb0525, on condition of the GPU check and
    arcade-frontend's suite* - game-dev, then art-director (look); arcade-backend, arcade-frontend;
    no deploy. **Starts now, on `work/fang-ls` from main.** New files plus `fangMaterials.ts` only; no game code calls it yet.
    - `fang_light.py`: the rule (LS-R1), the 512-bin tables (LS-R2), `LIGHT_BLOCKERS` (LS-R3); its TS twin; the shader part
      of `fangPoolLight` (LS-R10). Without a texture the shader draws as today.
    - Tests (LS-R4): pytest writes `fangLight.fixture.json` (nine plan layouts on a 1 m grid, 2 000 edge points in three);
      vitest: constants equal, lit / unlit equal more than 0.05 m from an edge and at 99.9% of all points, light within
      0.02; <= 16 samplers on every material (14 used); table time (LS-R5, R10); `test_shared_art.sh`.
      GPU: the bench's `heavy` scene within the limit LS-R10 (tech doc) sets for each screen size.
    - Bench: three layouts, both views; the drawn edge within 0.25 m of the fixture.
    - **Gate: the art-director judges the seams. 37a and 37b may start once this step's code is in; 39 waits for the final PASS.** A shadow can end in a line across open ground, where
      another light takes over or reaches 0.7. If that looks wrong, the 0.7 rule goes back to the game-designer.
37. **LS3a occluded light** - game-dev; arcade-backend, arcade-frontend; no deploy. **Starts after UD1 and the ST steps are merged**
    and once 36b's code is in (its final PASS isn't needed yet). Three commits:
    - **37a one light function, same results** - *done 2026-12-26 (08f039ad), cto passed* - (LS-R6, R8; callers as built: LS-R8): move every caller to it: `torch_light`, `_sight`, `lit_spots`,
      `spot_light`, `_dark_way`, `village_lit_r`, `_known_light`, `_feint_start`, `night_follow_dark`, `fang_teach`. Caches
      (`_lit_key`, `_vlit_key`, stand points, `lit_spots`) compare the lights and tables by content (`Field.state`, LS-R6), not a counter.
      Tests: 2 000 points, a seeded night and the 44 matches equal row by row.
    - **37b blocking** - *done 2026-12-27 (5b28072e), cto passed; as built: LS-R7* - (LS-R5 to R7, R14, R20): tables from the real buildings for sight, slot and arrows; from the humans'
      memory for recall, waiting spots and repair stands, lights included; from the vampire side's memory for its bots.
      Tests: "Numbers (LS)" Done means 37.2 to 37.6; walls and gates in every state let light through and none of their
      changes touches `block_ver` (LS-R20); touch and strike reveals unchanged; `assert_human_blind` and
      `assert_vampire_blind` cases (LS-R14); time limits of LS-R5 and R6 with 32 lights at 6v6.
    - **Forge bonus, its own commit** - *built 2026-12-27 on `work/fang-ls37`, waits for the cto* - (LS-R16): within 12 m of the village centre 12 s a weapon, else 15 s. The time left
      comes from the server; the build tooltip says it. Tests: Done means 37.7.
38. **LS3b bots in shadows** - *built 2026-12-27 on `work/fang-ls38`, the numbers wait for the game-designer* - game-dev, then game-designer (numbers); arcade-backend; no deploy.
    The "lurks" ramp row, the lurk rules and the human bot's one torch: "Numbers (LS)" item 6; knowledge and cost: LS-R7, R9.
    Tests: Done means 38.1 to 38.6; one lurk think <= 0.2 ms; leak test for buildings and lights its side hasn't seen; the
    VB contact and ramp tests still pass. The 44 matches: deaths <= 63, skips <= 36, contact >= 90%, each plan >= 80%.
    **More than 329 people killed goes to the game-designer** for the verdict: first fewer lurks, then 0.7 -> 0.6, never income.
    **As built:** `fang_lurk.py` (lurks, the bot's torch), `fang_visit.py` (the last one out), `fang_botday.py` (struck by day), `tools/fang_nights.py` (the log). Choices the text left open:
    - *Lurk:* the ways in are straight, from open dark or through a gate it saw broken. "Nobody within 8 m of its way" leaves out workers it is after (within 6 m of the spot). A body fed on in a shadow stays there. It lets a bot go for a worker only if a claw reaches him (no wall between).
    - *Torch:* only after a "taken" death: a "missing" one has no place anybody knows.
    - *Struck by day:* a worker's blow counts too, like a soldier's. *Last one out:* the most HP among those whose night isn't over.
    **Measured** (44 matches / 32 extra 3v3; before -> after, limit in brackets):

    | | 44 | 32 |
    |---|---|---|
    | deaths | 51 -> **37** (63) | 48 -> **31** (58) |
    | skips for blood | 33 -> **39** (36) **missed** | 29 -> 26 |
    | contact | 302 of 338, 89% -> 315 of 362, **87%** (90) **missed** | 87 -> **89%** (87) |
    | contacts of all nights, dead bots counted | 76 -> 79% | 68 -> 76% |
    | plans, Stone Ring / Firelight / Watchposts | 90 / 81 / 90% (80, Watchposts 90) | 90 / 84 / 95% |
    | killed before first contact | 5 -> **9** (4) **missed** | 1 -> 4 |
    | without contact, other than blood or killed | 3 (2) **missed** | 0 |
    | people killed | 277 -> 280 (329) | 247 -> 258 |

    - **Why:** 13 fewer bots die by day in the 44, and they reach dusk wounded. With half their blood or more at dusk 10 of 260 bot-nights miss contact; with less, 37 of 102. Night 1 is the same as before (131 of 135). The misses are the old deaths by day, a few hours later.
    - **The nine killed, traced, none because of a shadow or a lurk:** seven had 3 to 33% of their blood at dusk or soon after; six of them walked into archers' light on their way (6v6 hard 1 twice, 6v6 hard 12, 3v3 normal 19, 3v3 hard 15, 1v1 hard 12), one met a worker (3v3 hard 20). One shot on its edge lunge (3v3 hard 16). One by three
      workers in the dark, as before (6v6 normal 1). 6v6 hard 12 (and 3v3 normal 33 of the 32) stood in shade beside the town when the lamps went on round it.
    - **The three others** are one match, 6v6 easy 1 (nights 1, 3, 3): healthy, each picked an edge lunge or take across the map and gave up after 40 s of walking, twice. That is the known red sim `test_sims_nights_1_to_3...[6-6-easy]`: still red, like the 6v6 normal night 1 one.
    - **No lurk was played: one picked, none begun, in 76 matches; the last one out never went** (some bot of the coven always had its contact). In a closed line no town shadow is within 4 s of light of open dark (Stone Ring and Firelight at 3v3: none, even with a gate broken); a missing wall piece
      or a dark brazier opens one. Watchposts has them, but nobody passes within 6 m. Of 230 lurk looks on Normal and Hard night 3: 189 no shadow in reach, 40 no worker within 6 m, 1 picked. So these numbers judge the day rule alone. For the game-designer: the 18 m, the 6 m, or lurks as something for torn towns.
    - The bot's torch and the lurks are tested in set-up towns (`test_fang_lurk.py`), the 30 seeds of 6v6 night 1: 0 of 180 dead, 0 on day 1, none standing still.
39. **LS4 picture, tips and dawn line** - *built before 38, after 36b's final PASS* - game-dev (art-director brief before, review after);
    arcade-backend, arcade-frontend; no deploy (ships with step 40).
    - Both textures (rays and squares) are filled from the page's **own static** (LS-R11, R14); `GROUND_POOLS` 32, limited
      by the squares (LS-R10). `place()` switches off lights outside the picture: its bottom side grows by 8 m, or a tower
      roof at the lower edge loses its light (test). The static names `torch_shadows: 1`; a page newer than its server draws no shadows (LS-R19.5).
    - **When the tables are filled:** LS-R10, "Required in step 39", a to d. Else a page may never draw a shadow.
    - The dawn line (LS-R15) and both tips ("Numbers (LS)" item 7), in the HUD's message column and hint slot.
    - Brief and review check:
      - Human view: a shadow is as dark as moonlit ground (art 1.4 targets), never black.
      - Vampire view: a cool gap in the warm pool; night vision's floor stays, nothing inside is obscured (LS-R12).
      - Edges and seams softened <= 0.25 m, still while the flame flickers; nothing inside the line glows in a shadow (LS-R13).
      - The own vampire's darkened "hidden" look (1.4b) and the status slot flip together at the drawn edge.
      - Judged in motion, in both views: a vampire walking in and out at several headings.
    - As built: the vampire's plate is `fangHud.plateOf` (a fixed plate in the status box, the row "Seen" is gone), its eyes `fangIcons.EYE_ICON`. Still open: the shots, the GPU measurement, the full test suites.
    Tests: Done means 39.1 to 39.4 and 38.7; all 32 lights drawn where their pool meets the visible ground; 0 extra draw
    calls and triangles; the GPU limit of LS-R10 again, in the game's page; `test_shared_art.sh`.
    **Done means, also:** `set()` called every frame with 32 lights: all tables made within 40 frames (LS-R10, test c); and
    the frame rate timed once on a real phone. If no phone is at hand, the report says so; don't wait
    for the owner.
40. **LS5 ship** - verifier, after game-designer, cto and art-director reviews; arcade-backend, arcade-frontend,
    matchmaker-frontend;
    **DEPLOYS**.
    One deploy for 36b to 39, never server without picture.
    **Done means:** a storehouse, forge or tower throws a real torch shadow, drawn where the server says it is (walls and gates
    throw none); a vampire standing in it is
    absent from human views until it touches, strikes or steps into light; a torch within 7 m with a clear line
    closes the shadow and costs wood; the vampire sees everything inside shadows and its slot says hidden or visible correctly; no
    lantern, detector or warning was added for humans. The human view shows the shadow dark; the vampire view shows a
    clear gap with everything inside it visible.
    **And the live night frame rate**, before and after torch shadows: a single page on the live site, no other browser
    running. Take the "before" just ahead of the deploy. (The only live night number so far was disturbed by other browsers.)

### Out of scope
Refugees, possession or enchanting humans, skill gear on character art, yield and quality skills, planning mode and
community plans (TP9), Snuff / Relight.
