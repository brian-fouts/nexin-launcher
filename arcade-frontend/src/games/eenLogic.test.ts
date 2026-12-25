// Een table client logic (docs/een-design.md Plan v1 step 5; tech F2, F4, F5).
import { describe, expect, it } from "vitest";
import { CARD_H, CARD_W, INDEX_STRIP } from "./eenAtlas";
import {
  fitPlacardLine, placardLines, PLACARD_NAME_SIZES,
  EEN_CLIPS, RenderGate, TWEEN_MS, Tweens, cardName, drawOrder, linearDim, clickInput, corners, fxSound, fxText, hudModel, keyInput, sceneLayout,
  secondsLeft, sortHand, viewKey, type EenView,
} from "./eenLogic";
import { benchSteps } from "./eenBench";

const FACES = ["g7", "aS", "j2", "mR", "w", "aD2", "g9", "a1", "j0", "m9", "gD2", "aR", "j5"];
function view(over: Partial<EenView> = {}, me: Partial<NonNullable<EenView["me"]>> = {}, nOpp = 3, oppCards = 7): EenView {
  const hand = me.hand ?? FACES.slice(0, 7);
  return {
    turn: "p1", left: 24.3, dir: 1, color: "a", stack: 0, pick: false, top: "a3", hist: ["g3", "a3"], pile: 60,
    seats: [{ id: "p1", n: "Ann", c: hand.length, een: false, bot: false },
      ...["Rusty", "Mira", "Bram"].slice(0, nOpp).map((n, i) => ({ id: `p${i + 2}`, n, c: oppCards, een: false, bot: true }))],
    win: [], over: false, winner: null,
    me: { id: "p1", hand, called: false, drawn: null, pick: false, can: ["aS", "aD2", "w"], een_ok: false, catch_ok: false, msg: null, ...me },
    ...over,
  };
}
const SIZES: [number, number][] = [[375, 480], [1280, 620], [1920, 880], [3440, 1200]];

describe("hand layout (plan step 5)", () => {
  it.each(SIZES)("fits 1-25 cards inside a %i x %i play area, every corner index showing", (w, h) => {
    for (let n = 1; n <= 25; n++) {
      const hand = Array.from({ length: n }, (_, i) => FACES[i % FACES.length]);
      const s = sceneLayout(view({}, { hand, can: hand }), "p1", w, h, 2);
      expect(s.hand).toHaveLength(n);
      for (const c of s.hand) for (const [x, y] of corners(c)) {
        expect(x, `n=${n}`).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(w);
        expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(h);
      }
      if (n > 1) {
        const step = Math.abs(s.hand[1].x - s.hand[0].x), cw = (s.hand[0].h * CARD_W) / CARD_H;
        expect(step).toBeGreaterThanOrEqual(cw * INDEX_STRIP - 1e-6);
      }
    }
  });

  it("hand cards are >= 96 px tall at 1080p (brief 'Sizes on screen')", () => {
    expect(sceneLayout(view(), "p1", 1920, 880, 2).handH).toBeGreaterThanOrEqual(96);
  });

  it("on your turn the fitting cards are raised and the others dimmed (no glow, outline or ring)", () => {
    const s = sceneLayout(view(), "p1", 1280, 620, 2);
    const base = Math.max(...s.hand.map((c) => c.y));
    for (const c of s.hand) {
      const fits = ["aS", "aD2", "w"].includes(c.key);
      expect(c.dim).toBe(fits ? 1 : 0.6);
      expect(base - c.y > c.h * 0.1).toBe(fits);
    }
  });

  it("off your turn (or while picking a colour) nothing is raised or dimmed", () => {
    for (const v of [view({ turn: "p2" }), view({ pick: true }, { pick: true, can: [] })]) {
      const s = sceneLayout(v, "p1", 1280, 620, 2);
      expect(s.hand.every((c) => c.dim === 1)).toBe(true);
      const ys = s.hand.map((c) => c.y), spread = Math.max(...ys) - Math.min(...ys);
      expect(spread).toBeLessThan(s.handH * 0.1);
    }
  });

  it("the hand reads in order: colour, then value, Wilds last; equal cards get their own ids", () => {
    expect(sortHand(["w", "m1", "g7", "aS", "g0", "a2"])).toEqual(["g0", "g7", "a2", "aS", "m1", "w"]);
    const s = sceneLayout(view({}, { hand: ["g7", "g7", "a1"] }), "p1", 1280, 620, 2);
    expect(s.hand.map((c) => c.id)).toEqual(["hg7#0", "hg7#1", "ha1#0"]);
  });
});

describe("the table", () => {
  it("opponents sit left, top, right in play order, each with a placard on the table inside the play area", () => {
    for (const n of [1, 2, 3]) {
      const s = sceneLayout(view({}, {}, n, 25), "p1", 1280, 620, 2);
      expect(s.placards.map((p) => p.name)).toEqual(["Rusty", "Mira", "Bram"].slice(0, n));
      for (const p of s.placards) {
        expect(p.n).toBe(25);
        const hw = (168 * p.scale) / 2, hh = (48 * p.scale) / 2;
        expect(p.x - hw).toBeGreaterThanOrEqual(0); expect(p.x + hw).toBeLessThanOrEqual(1280);
        expect(p.y - hh).toBeGreaterThanOrEqual(0);
        // never over your hand
        const top = Math.min(...s.hand.map((c) => c.y - c.h / 2));
        expect(p.y + hh).toBeLessThan(top);
      }
    }
    const four = sceneLayout(view({}, {}, 3), "p1", 1280, 620, 2);
    expect(four.seatAt.p2.x).toBeLessThan(400); // next player: left
    expect(four.seatAt.p3.y).toBeLessThan(200); // then top
    expect(four.seatAt.p4.x).toBeGreaterThan(880); // then right
  });

  // phones (artist 2026-12-19: a 25-card hand ran off a phone): the hand tightens to fit; the others sit in rows at the
  // top with their placards at the right edge; nothing overlaps another group or leaves the play area
  it.each([[360, 480], [375, 520], [390, 560], [768, 760], [1280, 620], [1920, 880]])(
    "%i x %i play area, 25-card hands for all four: on screen, groups never overlap, placards clear of every card", (w, h) => {
      const hand = Array.from({ length: 25 }, (_, i) => FACES[i % FACES.length]);
      const s = sceneLayout(view({ hist: ["a1", "a2", "a3", "a4", "a5"] }, { hand, can: hand }, 3, 25), "p1", w, h, 5);
      const bbox = (c: Parameters<typeof corners>[0]) => {
        const p = corners(c); const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
        return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      };
      const hit = (a: number[], b: number[]) => a[0] < b[2] - 0.5 && b[0] < a[2] - 0.5 && a[1] < b[3] - 0.5 && b[1] < a[3] - 0.5;
      const groups = { hand: s.hand, mid: s.cards.filter((c) => c.layer <= 1), opp: s.cards.filter((c) => c.layer === 2) };
      expect(groups.opp).toHaveLength(75);
      for (const c of s.cards) {
        const b = bbox(c);
        expect(b[0] >= -1 && b[1] >= -1 && b[2] <= w + 1 && b[3] <= h + 1, `${c.id} off screen ${b.map(Math.round)}`).toBe(true);
      }
      const pairs: [keyof typeof groups, keyof typeof groups][] = [["hand", "mid"], ["hand", "opp"], ["mid", "opp"]];
      for (const [a, b] of pairs) for (const x of groups[a]) for (const y of groups[b]) expect(hit(bbox(x), bbox(y)), `${x.id} on ${y.id}`).toBe(false);
      for (const p of s.placards) {
        const hw = (168 * p.scale) / 2, hh = (48 * p.scale) / 2, pb = [p.x - hw, p.y - hh, p.x + hw, p.y + hh];
        expect(pb[0] >= 0 && pb[1] >= 0 && pb[2] <= w && pb[3] <= h, `${p.name} placard off screen`).toBe(true);
        for (const c of s.cards) expect(hit(pb, bbox(c)), `${p.name} placard on ${c.id}`).toBe(false);
      }
    });

  it("heaviest scene (25-card hand + 3 x 25 backs + discard + pile) is 109 cards: one instanced mesh", () => {
    const hand = Array.from({ length: 25 }, (_, i) => FACES[i % FACES.length]);
    const s = sceneLayout(view({ hist: ["a1", "a2", "a3", "a4", "a5", "a6"] }, { hand }, 3, 25), "p1", 1920, 880, 6);
    expect(s.cards).toHaveLength(25 + 75 + 5 + 4);
    expect(new Set(s.cards.map((c) => c.id)).size).toBe(s.cards.length); // ids unique (tweens)
  });

  it("the discard keeps each card's id and turn as it sinks; a picked Wild shows its colour", () => {
    const a = sceneLayout(view({ hist: ["a3", "w"] }), "p1", 1280, 620, 2);
    const b = sceneLayout(view({ hist: ["a3", "w_j"] }), "p1", 1280, 620, 2);
    const c = sceneLayout(view({ hist: ["a3", "w_j", "j4"] }), "p1", 1280, 620, 3);
    const d = (s: typeof a) => s.cards.filter((x) => x.id.startsWith("d"));
    expect(d(a).map((x) => [x.id, x.key])).toEqual([["d1", "a3"], ["d2", "w"]]);
    expect(d(b)[1].key).toBe("w_j");
    expect(d(c)[1]).toMatchObject({ id: "d2", rot: d(b)[1].rot });
  });

  it("a watcher sees every hand face down with placards, never a face", () => {
    const v = view(); delete v.me;
    const s = sceneLayout(v, "", 1280, 620, 2);
    expect(s.cards.filter((c) => c.layer >= 2).every((c) => c.key === "back")).toBe(true);
    expect(s.placards.map((p) => p.name)).toContain("Ann");
  });
});

describe("input", () => {
  it("Space draws, E calls Een!, C catches, 1-4 pick a colour only while picking; WASD do nothing", () => {
    expect(keyInput(" ", false)).toEqual({ draw: true });
    expect(keyInput("E", false)).toEqual({ een: true });
    expect(keyInput("c", false)).toEqual({ catch: true });
    expect(keyInput("3", true)).toEqual({ color: "j" });
    expect(keyInput("1", false)).toBeNull();
    for (const k of ["w", "a", "s", "d", "W", "x"]) expect(keyInput(k, true)).toBeNull();
  });

  it("a click on a fitting card plays it; a dimmed card does nothing; the pile draws", () => {
    const v = view(), s = sceneLayout(v, "p1", 1280, 620, 2);
    const fit = s.hand.find((c) => c.key === "aS")!, no = s.hand.find((c) => c.key === "g7")!;
    expect(clickInput(s, v, fit.x, fit.y - fit.h * 0.4)).toEqual({ play: "aS" });
    expect(clickInput(s, v, no.x - (no.h * CARD_W) / CARD_H * 0.45, no.y)).toBeNull();
    expect(clickInput(s, v, s.pile.x, s.pile.y)).toEqual({ draw: true });
    const w = { ...v }; delete w.me;
    expect(clickInput(s, w, fit.x, fit.y)).toBeNull(); // watchers send nothing
  });
});

describe("HUD text", () => {
  it("whose turn, the banner for your choice, the server's line before the last action", () => {
    expect(hudModel(view(), "p1", "").status).toMatchObject({ title: "Your turn", banner: "Play a raised card, or Space" });
    expect(hudModel(view({ stack: 4 }, { can: ["aD2"] }), "p1", "").status.banner).toBe("Draw Two, or Space: take 4");
    expect(hudModel(view({ pick: true }, { pick: true, can: [] }), "p1", "").picking).toBe(true);
    expect(hudModel(view({ turn: "p2" }), "p1", "Rusty played amber 7").status).toEqual(
      { title: "Rusty's turn", banner: undefined, text: "Rusty played amber 7", watching: false });
    const m = hudModel(view({}, { msg: "Time's up: you drew a card" }), "p1", "Rusty played amber 7");
    expect(m.status.text).toBe("Time's up: you drew a card");
    expect(hudModel(view({ over: true, winner: "p3" }), "p1", "").turnLabel).toBe("Mira won");
    expect(hudModel(view({ over: true, winner: null }), "p1", "").turnLabel).toBe("Nobody won");
    expect(fxText({ k: "kept", who: "p2", color: "g" }, view(), "p1")).toBe("The colour stays garnet"); // time ran out on a Wild
  });

  it("tile states: Een! live while it may be called, Catch while a window is open, Draw on your turn", () => {
    expect(hudModel(view({}, { een_ok: true }), "p1", "").een).toBe(true);
    expect(hudModel(view({ turn: "p2" }, { catch_ok: true }), "p1", "")).toMatchObject({ catch: true, een: false, draw: { ready: false } });
    expect(hudModel(view({ stack: 2 }), "p1", "").draw).toEqual({ ready: true, cost: "+2" });
  });

  it("event lines and card names", () => {
    const v = view();
    expect(cardName("jD2")).toBe("jade Draw Two");
    expect(cardName("w_m")).toBe("Wild (amethyst)");
    expect(fxText({ k: "play", who: "p2", card: "a7" }, v, "p1")).toBe("Rusty played amber 7");
    expect(fxText({ k: "caught", who: "p1", by: "p3", n: 2 }, v, "p1")).toBe("Mira caught you: +2");
    expect(fxText({ k: "drew", who: "p2", n: 4, why: "stack" }, v, "p1")).toBe("Rusty took the stack: +4");
    expect(fxText({ k: "got", to: "p1", cards: ["a1"] }, v, "p1")).toBeNull();
    expect(secondsLeft(24.3, 0)).toBe(25);
    expect(secondsLeft(24.3, 30_000)).toBe(0);
  });

  it("sounds are the recorded clips from the brief (your-turn tap only on your turn)", () => {
    expect(fxSound({ k: "play" }, "p1")?.[0]).toBe("een_play");
    expect(fxSound({ k: "drew" }, "p1")?.[0]).toBe("een_deal1"); // one take (owner 2026-12-20)
    expect(EEN_CLIPS).not.toContain("een_deal2");
    expect(fxSound({ k: "turn", who: "p2" }, "p1")).toBeNull();
    expect(fxSound({ k: "turn", who: "p1" }, "p1")?.[0]).toBe("een_turn");
    expect(fxSound({ k: "een" }, "p1")?.[0]).toBe("een_call");
    expect(fxSound({ k: "caught" }, "p1")?.[0]).toBe("een_catch");
  });
});

describe("change only (F4, F5)", () => {
  it("the layout key ignores the clocks and the status line", () => {
    const a = view(), b = view({ left: 3.1, win: [{ who: "p2", left: 1.2 }] }, { msg: "Pick a colour" });
    expect(viewKey(a, 1280, 620, 2)).toBe(viewKey(b, 1280, 620, 2));
    expect(viewKey(a, 1280, 620, 2)).not.toBe(viewKey(view({ pile: 59 }), 1280, 620, 2));
  });

  it("tweens: a new card flies in from its origin, an unchanged card stays put, then everything is still", () => {
    const tw = new Tweens();
    const card = { id: "hg7#0", key: "g7", x: 100, y: 200, rot: 0, h: 100, dim: 1, layer: 3 };
    tw.set([card], 0, () => ({ x: 0, y: 0, rot: 0, h: 50, dim: 1 }));
    expect(tw.pose(card.id, 0)).toMatchObject({ x: 0, y: 0, h: 50 });
    expect(tw.active(TWEEN_MS / 2)).toBe(true);
    expect(tw.moving(card.id, TWEEN_MS / 2)).toBe(true);
    const mid = tw.pose(card.id, TWEEN_MS / 2)!;
    expect(mid.x).toBeGreaterThan(50); expect(mid.x).toBeLessThan(100);
    expect(tw.pose(card.id, TWEEN_MS)).toMatchObject({ x: 100, y: 200, h: 100 });
    expect(tw.active(TWEEN_MS)).toBe(false);
    tw.set([card], 1000, () => null);
    expect(tw.active(1001)).toBe(false); // same target: no tween
    expect(tw.pose("hg7#0", 1000)).toBe(tw.pose("hg7#0", 1010)); // the same object (no per-frame allocation)
  });

  it("a moving card draws above every resting card: movers take the last instance slots, the rest keep their order", () => {
    const s = sceneLayout(view({}, {}, 3, 7), "p1", 1280, 620, 2);
    const flying = new Set([s.cards.find((c) => c.layer === 2)!.id, s.hand[3].id]); // an opponent's card + one of yours
    const out = new Int32Array(160), n = drawOrder(s.cards, (c) => flying.has(c.id), out);
    expect(n).toBe(s.cards.length);
    const ids = Array.from(out.slice(0, n), (i) => s.cards[i].id);
    expect(new Set(ids.slice(-2))).toEqual(flying);
    const rest = s.cards.filter((c) => !flying.has(c.id)).map((c) => c.id);
    expect(ids.slice(0, -2)).toEqual(rest);
    expect(new Set(ids).size).toBe(n);
  });

  it("dimmed cards read 60% on screen: the linear-light factor is 0.6^2.2 (the shader encodes to sRGB after)", () => {
    const enc = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
    for (const grey of [0.2, 0.5, 0.8]) expect(enc(grey * linearDim(0.6)) / enc(grey)).toBeCloseTo(0.6, 1);
    expect(linearDim(0.6)).toBeCloseTo(0.325, 2);
    expect(linearDim(1)).toBe(1);
  });

  it("render on demand: idle frames skip the render", () => {
    const g = new RenderGate();
    expect(g.take(false)).toBe(true); // first frame
    for (let i = 0; i < 60; i++) expect(g.take(false)).toBe(false);
    g.mark();
    expect(g.take(false)).toBe(true);
    expect(g.take(true)).toBe(true); // a card moving
    expect([g.renders, g.skipped]).toEqual([3, 60]);
  });
});

describe("bench script (F6 scene, step 6 motion review)", () => {
  it("covers the deal, a draw, plays, a stack, a Wild with its colour and a Catch on 25-card hands", () => {
    const s = benchSteps();
    const kinds = new Set(s.flatMap((x) => x.fx.map((f) => f.k)));
    for (const k of ["deal", "drew", "play", "color", "caught", "turn"]) expect(kinds).toContain(k);
    expect(s[0].view.me!.hand).toHaveLength(25);
    expect(s[0].view.seats.map((x) => x.c)).toEqual([25, 25, 25, 25]);
    expect(s.some((x) => x.view.stack === 4)).toBe(true);
    expect(s.some((x) => x.view.top === "w_m")).toBe(true);
    for (const x of s) expect(x.view.pile).toBeGreaterThan(8); // the draw pile always shows (review images)
  });
});

describe("Een placard text fits (live check 2026-12-20: 'Rusty (… 6 cards' was cut off)", () => {
  // a serif-ish width: 0.55 em per character
  const measure = (t: string, px: number) => t.length * px * 0.55;
  const inner = 168 - 16; // PLACARD_W (eenTable.ts) less the 8 px margins
  it("a bot's full name and its card count both fit, on two lines", () => {
    const l = placardLines("Rusty (bot)", 6, inner, measure);
    expect(l.name.text).toBe("Rusty (bot)");
    expect(l.count.text).toBe("6 cards");
    expect(measure(l.name.text, l.name.px)).toBeLessThanOrEqual(inner);
    expect(measure(l.count.text, l.count.px)).toBeLessThanOrEqual(inner);
  });
  it("a longer name shrinks the font before cutting it", () => {
    const name = "Sprocket (bot) Jr"; // too wide at 17 px, fits smaller
    const l = placardLines(name, 25, inner, measure);
    expect(l.name.text).toBe(name);
    expect(l.name.px).toBeLessThan(17);
    expect(measure(l.name.text, l.name.px)).toBeLessThanOrEqual(inner);
  });
  it("a name too long for the smallest size is cut with an ellipsis and still fits", () => {
    const l = fitPlacardLine("A very long player name indeed", inner, PLACARD_NAME_SIZES, measure);
    expect(l.text.endsWith("…")).toBe(true);
    expect(l.px).toBe(12);
    expect(measure(l.text, l.px)).toBeLessThanOrEqual(inner);
  });
});
