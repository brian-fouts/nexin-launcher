# Of Fire and Fang: the top bar on phones (art brief)

Art-director, 2026-12-26. For game-dev, a small step of its own; arcade-frontend. Look: [arcade-hud.md](arcade-hud.md). **No new art.** Only this game's bar changes; the other games' bars stay as they are.

**What is wrong:** at 844 px wide the numbers are cut ("80/8", "4", "16"), since an often empty message box keeps 200 px. At 390 px the bar shows an empty box and the framerate, but no clock, health or stock.

**What stays:** the bar is 40 px high at every size and in every state, with its stone, iron band and lettering. From 1100 px up nothing changes by a pixel. Nothing goes over the play view.

## 1. Below 1100 px: messages leave the top bar

The box may only go once what it says has another place. It carries "Night: stay in the light", "Dawn: ...", "2 lights dark tonight ..." and "This page is out of date".

- These lines go to the **message column** in the bottom panel, by the rules it has: warnings as danger lines, the rest as news. So a warning also shows during a vote, and news waits.
- "This page is out of date" is a danger line that stays until something more urgent needs the place, and then comes back.
- The colours stay: rust for a warning, brass for good news. Each line is told once, in one place.
- **Then the box is gone**, with no gap where it was. Any later message to it takes the same road; none is lost.

## 2. Phone held sideways (700 to 1099 px)

- Same plaques, icons (24 px) and text as on a desktop, but 6 px at the sides instead of 10, and 4 px between plaques.
- The clock keeps its words: "Day 1 · Night 3:38".
- The framerate box stays at the right edge, with the ping.
- No number is ever cut. If the bar is still too narrow, the framerate box goes first, then the clock drops "Day 1 · ".

## 3. Phone held upright (below 700 px)

One row, left to right. The framerate box is hidden, as in Een.

| Slot | Shows | About |
|---|---|---|
| Clock | sun or moon, "3:37" | 56 px |
| Health | shield, "80" (without "/80") | 44 px |
| Food, water, wood, stone | icon and number, up to three figures | 51 px each |

- That is about 324 px with the gaps: it fits a 360 px phone.
- Icons 16 px, text 13 px, 4 px at a plaque's sides, 4 px between plaques, 8 px at the bar's ends. Plaques without rivets: at this size they are specks beside the numbers. The bar's own two rivets go too.
- Each slot has a fixed width for three figures, so nothing moves when 99 becomes 100. From 1000 on: "1k".
- The day's number moves to the title of the status box: "Humans, day 1", for a fallen player "Fallen, day 1". With villagers picked the title is theirs, and the day may be missing.
- **Fallen:** the health slot shows a dash, grey.
- **Vampires:** clock; the blood tube with "80"; level and its pips, "L3". Same sizes; the rest of the bar stays empty stone.
- **Watchers:** the clock alone.
- Tapping a slot does nothing. No labels, warning colours, bars or arrows are added.

## 4. Shots

Local build, real game page.

1. 844 x 390, 740 x 360, 390 x 844 and 360 x 640: a human by day with stock 40 / 40 / 160 / 20, and with 400 / 400 / 400 / 200, health 100, at night on day 10.
2. The same four sizes for a vampire at night, a fallen human and a watcher.
3. The bar cut out at 390 and 360, three times enlarged, in colour and in grey.
4. 390 and 844: "Night: stay in the light" in the message column; the same during a vote; "This page is out of date".
5. 1280 x 800 and 1100 px wide, before and after, with the difference picture.
6. Two shots at 390 with wood at 99 and at 100, laid over each other.

## 5. Done means

1. No number, word or icon is cut at any of the four phone sizes, in any shot.
2. At 390 and 360 a player reads time, day or night, health and all four stocks without a tap.
3. The six pictures are told apart at 16 px, in grey too: sun and moon, shield, berries, bucket, logs, stone.
4. The bar is 40 px high everywhere. The bottom panel and the play view keep their size.
5. From 1100 px up not one pixel differs. The other games' bars are unchanged.
6. Every line the box used to carry shows in the message column below 1100 px, once, warnings also during a vote. Nothing over the play view.
7. No slot moves when a number changes.
8. No empty box is left in the bar on a phone, except plain stone.
9. A test holds the message road: below 1100 px a message to the top bar reaches the column.
