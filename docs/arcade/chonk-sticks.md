# Chonk Sticks

Team hook-shot arena (genre: "Pudge Wars"). Code: `arcade-backend/arcade/games/chonk.py`,
`arcade-frontend/src/games/chonk.ts`.

## What makes it fun

- **Skill shots with a huge payoff.** You throw a hook-on-a-stick across the river and drag whoever you catch onto
  your bank for a chomp. Landing a long, leading shot on a dodging enemy is the highlight of the arcade.
- **Bullseye.** A hit through the dead center is an instant kill, with a big "BULLSEYE" for everyone to see.
- **Bank shots.** Hooks bounce once off the top and bottom walls (setting), so there are trick shots around rocks.
- **Getting chonkier is a double-edged sword.** Every kill makes you bigger: longer hook, easier bullseyes, but
  slower and a bigger target. Dying shrinks you. The leader is always the juiciest target.
- **Team saves and hook clashes.** Hook a teammate who's being dragged to pull them back. Two hooks that meet clang
  and both fall. River snacks (speed, double damage, big hook, heal) are worth risking a throw.

## Rules (v1 defaults)

- 1-10 humans + bots, two teams (Left/Right bank), auto-balanced. Drop-in allowed.
- WASD move (250 u/s, −12 per chonk level), mouse aim, click or Space = hook (2.6 s cooldown).
- Hook: 1150 u/s, range 620 + 35 per level, 35 damage on hit + 30 chomp when dragged in; 100 HP.
- You can't walk into the river toward the enemy, but if you're dragged across you can always walk home.
- Win: first team to the kill target (setting, default 15).
