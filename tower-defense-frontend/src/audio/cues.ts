// Which sounds a new snapshot calls for (pure, so it can be tested without Web Audio).
import type { Snapshot } from "../game/protocol";
import { LAUNCH_SOUND, loopLevel, tickDue } from "./limits";

export type Cue = { sound: string; x: number; z: number };

export type Cues = {
  cues: Cue[];
  tick: number | null; // countdown second to tick (3, 2, 1)
  trumpet: boolean; // a wave just started
  laser: number; // loop levels (0 = silent)
  flame: number;
};

export function soundCues(prev: Snapshot | null, snap: Snapshot): Cues {
  const towers = new Map(snap.towers.map((r) => [r[0], r]));
  const cues: Cue[] = [];
  for (const ev of snap.events) {
    switch (ev[0]) {
      case "shot": {
        const t = towers.get(ev[1] as number);
        if (t) cues.push({ sound: "gun", x: t[2], z: t[3] });
        break;
      }
      case "chain": {
        const t = towers.get(ev[1] as number);
        if (t) cues.push({ sound: "zap", x: t[2], z: t[3] });
        break;
      }
      case "lob": {
        const t = towers.get(ev[1] as number);
        if (t) cues.push({ sound: "oil", x: t[2], z: t[3] });
        break;
      }
      case "built": {
        const t = towers.get(ev[1] as number);
        if (t) cues.push({ sound: "build", x: t[2], z: t[3] });
        break;
      }
      case "blaze": {
        const p = snap.puddles.find((r) => r[0] === ev[1]);
        if (p) cues.push({ sound: "blaze", x: p[1], z: p[2] });
        break;
      }
      case "kill":
        cues.push({ sound: "die", x: ev[2] as number, z: ev[3] as number });
        break;
      case "boom":
        cues.push({ sound: "boom", x: ev[1] as number, z: ev[2] as number });
        break;
      case "frost":
        cues.push({ sound: "frost", x: ev[1] as number, z: ev[2] as number });
        break;
      case "shatter":
        cues.push({ sound: "shatter", x: ev[1] as number, z: ev[2] as number });
        break;
      case "leak":
        cues.push({ sound: "scream", x: 0, z: 0 });
        break;
    }
  }
  // Launches: projectiles that weren't in the last snapshot, by kind (shell, rocket, ice, slime, plague).
  if (prev) {
    const seen = new Set(prev.projectiles.map((p) => p[0]));
    for (const p of snap.projectiles) {
      const sound = LAUNCH_SOUND[p[1] === "shell" ? "cannon" : p[1]];
      if (!seen.has(p[0]) && sound) cues.push({ sound, x: p[2], z: p[3] });
    }
  }
  const counting = (s: Snapshot | null) => (s && s.phase === "countdown" && !s.paused ? s.countdown : null);
  const firing = (type: string) => snap.towers.filter((r) => r[1] === type && r[6] === 1).length;
  return {
    cues,
    tick: tickDue(counting(prev), counting(snap)),
    trumpet: !!prev && prev.phase === "countdown" && snap.phase === "wave",
    laser: snap.paused ? 0 : loopLevel(firing("laser")),
    flame: snap.paused ? 0 : loopLevel(firing("flamethrower")),
  };
}
