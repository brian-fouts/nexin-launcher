// Every fx kind the Chonk Sticks server emits (arcade-backend chonk.py `self.emit("<kind>", ...)`) and what the client
// does with it (feedback e35ee13e step 4, CTO P1). chonkFxKinds.test.ts reads the server and fails on a kind missing
// here, so a new server event can't be dropped by the client without anyone deciding to. "silent: <why>" marks the
// kinds the client leaves alone on purpose.
export const CHONK_FX: Record<string, string> = {
  arm: "Giant's Arm heave and flail (orcs, arms) + sound",
  backhook: "silent: the Backhook catch also sends chomp/hit, which draw and sound it",
  bite: "fountain rim dust + sound",
  block: "shield block sound",
  boing: "Wall shudder + bounce sound",
  buy: "buy sound (mine only)",
  chomp: "gore + catch texts + sound",
  cut: "silent: the chain cut shows in the chain state; a dropped catch sends save",
  disarm: "hooked pot drops + sound",
  flare: "HUD message line (my team)",
  grapple: "Wall shudder + sound",
  headshot: "gore, HEADSHOT text, HUD log + announcer",
  hit: "gore + sound",
  hooktip: "the hook-back tip (HUD tip)",
  item: "silent: the inventory comes in the next state; each use sends its own effect kind",
  kill: "HUD log, burst, gold popups + sound",
  land: "silent: the Arm's landing is drawn from the chonk's thrown state",
  mine: "blast + sound",
  nouse: "HUD message line (why no mine)",
  save: "HUD message line / sound",
  snack: "snack sound",
  snag: "snag sound",
  spark: "fountain sparks + anvil",
  spawn: "revive sound",
  throw: "thrower's orc throws + sound",
  thunk: "bounce sound",
  totem_down: "totem falls + sound",
  wall_down: "Wall falls + sound",
};

