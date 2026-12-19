# Feedback 2026-12-19 (games): Castle Squabble, Of Fire and Fang, Chonk Sticks

All items were sent by tps (the owner) and accepted on 2026-12-19. The accept plus the headline is the ask. They show in
each game's What's next through `mergeFeedback`, so `updatesData.ts` needs no static `next` bullets. Player text is
context only (`scripts/feedback.sh show <id>`). The deploy that delivers an item runs `scripts/feedback.sh ship <id>`.
(The Menagerie and launcher-tab batch of the same day is [feedback-2026-12-19.md](feedback-2026-12-19.md).)

The steps are ordered by game, the game that is most broken first: Castle ("the game isn't playable like this"), then
Fang (can't build or gather; the map step goes first, as the owner asked), then Chonk.

| Game | Ids | Steps | Plan |
|---|---|---|---|
| Castle Squabble | aafd4caa, 0a5e6e7b, 86cdb030, 2723296f, 11b9d402, 06eabe1b, 73499033, 1c56ae03 | 1-4 | [castle-squabble.md "Feedback 2026-12-19"](arcade/castle-squabble.md#feedback-2026-12-19-walking-pace-only-normal-map-bot-seats-sell-build-area-planned-2026-12-19) |
| Of Fire and Fang | 93e4276e, b110cd7a, 5015f617, 5da1c411, 722856d7, 52e4abcd, 8acc6e9c, 18f97712, 642bf563, 7b3fbc87, 44f1939a, 6517f251, eb14d990 | 5-14 | [of-fire-and-fang.md "Feedback 2026-12-19"](arcade/of-fire-and-fang.md#feedback-2026-12-19-small-dense-map-villager-commands-night-planned-2026-12-19) |
| Chonk Sticks | 9f9e2e5c | 15-18 | [chonk-sticks.md "Feedback 2026-12-19"](arcade/chonk-sticks.md#feedback-2026-12-19-smooth-hook-chains-mine-fixes-no-bullseye-planned-2026-12-19) |

New owner rules recorded with this batch:
- Castle Squabble: one walking pace, no exceptions; upgrade-all-similar is a non-negotiable.
- Of Fire and Fang: small dense map (~90 x 90 m, edge to edge <= 30 s, a verb within 15 s everywhere, no bare
  ground), replacing Q11's 10-30%-of-a-day rule in the design and tech docs.

Constraints: another session owns the Fang soldier and vampire art (`fang-soldier*`, `fang-vampire*` glb); the Fang
villager man (`fang-worker`) F11 rebuild is being pinned. No step here edits those files.

## Steps

CTO plan review (CHANGES, 3d9a1627): [tech/feedback-2026-12-19-games.md](tech/feedback-2026-12-19-games.md)
CQ1-CQ8, FM1-FM8, FS1-FS5, FC1-FC8, FN/FV/FT, FR/FE, CK1-CK5, all folded into the per-game step texts and Done means. Game-designer plan review (CHANGES) folded in the same way;
its one-time HUD hint idea is skipped (the owner didn't ask for it). Art-director plan review (CHANGES) folded in:
the step 6 brief comes before step 5 places scenery (artist works in parallel), reviews on steps 5, 9, 13, 14, 18.


1. Castle: numbers brief: walking pace only, W 5050, full build area (game-designer -> level-designer -> game-designer)
2. Castle: one pace, normal map, build anywhere behind the castle (game-dev)
3. Castle: bot seats like other games, no cap (game-dev)
4. Castle: sell for half (no Banks), no red circles, upgrade-all guard test (game-dev). Deploy + ship.
5. Fang: small dense map (art-director step 6 brief first; game-designer -> level-designer -> game-designer; art-director review). Deploy.
6. Fang: scenery kit and ground variety, no Kenney (art-director -> artist -> art-director, parallel with 5). Deploy + ship 93e4276e.
7. Fang: build refusal says why, gathering works, follower count right (game-dev)
8. Fang: villager commands, server (game-dev)
9. Fang: villager commands, client (game-dev, art-director review). Deploy + ship.
10. Fang: villagers stay in lit town at night, economy kept (game-designer night brief for 10+11 -> game-dev)
11. Fang: vampire bots attack at night (game-dev -> game-designer review)
12. Fang: tear down your own walls and buildings (game-dev)
13. Fang: cave roofs turn see-through (game-dev -> art-director review)
14. Fang: edge arrows to the fort and allies (game-dev, art-director review). Deploy + ship.
15. Chonk: bullseye gone (game-dev, game-designer math check)
16. Chonk: mines land where aimed; a dragged enemy sets them off (game-dev)
17. Chonk: return hook never too fast (game-dev)
18. Chonk: smooth chain, never crosses itself (game-dev, art-director look). Deploy + ship 9f9e2e5c.
