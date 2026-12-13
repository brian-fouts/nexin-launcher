// Castle Squabble camera jumps and pan (plan "Feedback 2026-12-12: a map five screens long" step 4; step 1 brief item
// 10: pan 1 screen/s with a 0.15 s ease-in, H / M / E ease in <= 0.6 s; CTO M9: nothing allocated per frame, no
// building-layer rebuild; art brief docs/art/arcade-hud.md "Camera jump buttons").
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./hud.css?raw";
import { barLayout } from "./commandBarLogic";
import { TOP_H } from "./hud";
import { HOTKEYS } from "./castleBar";
import { CAMERA_KEY } from "./hudLogic";
import { layerNeedsRedraw, layerScale } from "./castleLayer";
import {
  cameraAt, clampCamX, fitView, JUMP_KEYS, JUMP_SPOTS, JUMP_TIME, jumpForKey, jumpX, newJump, PAN_EASE, panStep, pressedJump,
  PRESSED_NEAR, screenW, startJump, stepJump, viewRect, visible,
} from "./castleCamera";
import { JUMP_ICON, JUMP_TITLE } from "./castleJumpIcons";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { GAMES } from "../info";

const W = 12010, H = 1050, CX = [1005, 11005], CY = 525, CR = 60, PAD = 170;
const WINDOWS = [[1280, 720], [1366, 768], [1512, 860], [1920, 1080], [1024, 768], [1600, 1200], [2560, 1080], [1280, 600]];
const canvasH = (ww: number, wh: number) => wh - TOP_H - barLayout(12, ww).height;
const game = (tm?: number) => ({ w: W, h: H, cx: CX, cyy: CY, me: tm == null ? undefined : { tm } });

function view(ww: number, wh: number, tm = 0) {
  const ch = canvasH(ww, wh);
  const base = viewRect(ww, ch, tm);
  return { base, ...fitView(base, W, H) };
}
/** The world box shown with the camera at the end of a jump to `spot`. */
function shown(ww: number, wh: number, spot: "home" | "middle" | "enemy", tm = 0) {
  const { v, s, base } = view(ww, wh, tm);
  const x = clampCamX(jumpX(spot, game(tm)), v, s, W);
  const at = cameraAt(x, CY, v, s, W, H);
  return { v, s, base, x, at, box: visible(at.f, v) };
}

describe("H / M / E jump targets at the 8 windows (both teams)", () => {
  it("H shows your whole castle, E the whole enemy castle, M no castle; each fills the canvas", () => {
    for (const [ww, wh] of WINDOWS) {
      for (const tm of [0, 1]) {
        const tag = `${ww}x${wh} team ${tm}`;
        for (const spot of JUMP_SPOTS) {
          const { v, base, box, x, at } = shown(ww, wh, spot, tm);
          expect(v, tag).toEqual(base); // the full canvas: no bars
          expect(box.x1 - box.x0, tag).toBeCloseTo(base.w * H / base.h, 6);
          expect(box.x0, tag).toBeGreaterThanOrEqual(-1e-6); // clamped to the map edges
          expect(box.x1, tag).toBeLessThanOrEqual(W + 1e-6);
          expect(at.cx, tag).toBeCloseTo(x, 6); // the clamped target is where cameraAt puts the view (no end stall)
        }
        const home = shown(ww, wh, "home", tm).box, enemy = shown(ww, wh, "enemy", tm).box, mid = shown(ww, wh, "middle", tm).box;
        const mine = CX[tm], theirs = CX[1 - tm];
        expect(home.x0 <= mine - PAD && home.x1 >= mine + PAD, `${tag} H`).toBe(true);
        expect(enemy.x0 <= theirs - PAD && enemy.x1 >= theirs + PAD, `${tag} E`).toBe(true);
        for (const cx of CX) expect(mid.x1 < cx - PAD - CR || mid.x0 > cx + PAD + CR, `${tag} M`).toBe(true);
      }
    }
  });

  it("a spectator: H = the left castle, E = the right one, M = the middle", () => {
    expect(jumpX("home", game())).toBe(CX[0]);
    expect(jumpX("enemy", game())).toBe(CX[1]);
    expect(jumpX("middle", game())).toBe(W / 2);
  });
});

describe("the jump ease (<= 0.6 s, no cut)", () => {
  it("reaches the target in JUMP_TIME <= 0.6 s at 60 fps, monotone, starting and ending at rest", () => {
    expect(JUMP_TIME).toBeLessThanOrEqual(0.6);
    const { v, s } = view(1512, 860);
    const from = clampCamX(CX[0], v, s, W), to = clampCamX(CX[1], v, s, W);
    const j = newJump();
    startJump(j, "enemy", from, to);
    let x = from, t = 0, maxStep = 0, first = NaN;
    while (j.active) {
      const nx = stepJump(j, 1 / 60);
      expect(nx).toBeGreaterThanOrEqual(x - 1e-9);
      if (first !== first) first = nx - x;
      maxStep = Math.max(maxStep, nx - x);
      x = nx; t += 1 / 60;
    }
    expect(t).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(x).toBe(to);
    expect(first).toBeLessThan(maxStep / 10); // eases in: no jump-cut first frame
    expect(maxStep).toBeLessThan((to - from) / 15); // no single frame covers more than ~1/15 of the way
  });

  it("a jump to where the camera already is does nothing", () => {
    const j = newJump();
    startJump(j, "middle", 500, 500);
    expect(j.active).toBe(false);
    expect(stepJump(j, 0.1)).toBe(500);
  });
});

describe("arrow / edge pan: 1 screen a second with a 0.15 s ease-in", () => {
  it("reaches 1 screen/s within PAN_EASE, stops at once on release, restarts from rest on a turn", () => {
    const { v, s } = view(1512, 860);
    const p = { vel: 0 };
    let t = 0;
    while (Math.abs(p.vel) < screenW(v, s) - 1e-6) { panStep(p, 1, v, s, 1 / 60); t += 1 / 60; }
    expect(t).toBeLessThanOrEqual(PAN_EASE + 1 / 60 + 1e-9);
    panStep(p, 1, v, s, 1 / 60);
    expect(p.vel).toBeCloseTo(screenW(v, s), 6); // never faster
    expect(panStep(p, 0, v, s, 1 / 60)).toBe(0);
    expect(p.vel).toBe(0);
    panStep(p, 1, v, s, 1 / 60);
    const dx = panStep(p, -1, v, s, 1 / 60);
    expect(dx).toBeLessThan(0);
    expect(-dx).toBeLessThan(screenW(v, s) / 60 / 2); // ramps again after a turn
  });

  it("E back to H by arrows takes (distance / screen) s + ~half the ease at every window (<= 4.2 s at the review sizes)", () => {
    for (const [ww, wh] of WINDOWS) {
      const { v, s } = view(ww, wh);
      const xE = clampCamX(jumpX("enemy", game(0)), v, s, W), xH = clampCamX(jumpX("home", game(0)), v, s, W);
      const p = { vel: 0 };
      let x = xE, t = 0;
      while (x > xH + 1e-6 && t < 60) { x = clampCamX(x + panStep(p, -1, v, s, 1 / 60), v, s, W); t += 1 / 60; }
      const expected = (xE - xH) / screenW(v, s) + PAN_EASE / 2;
      expect(Math.abs(t - expected), `${ww}x${wh}`).toBeLessThan(0.05);
      if ((ww === 1512 && wh === 860) || (ww === 1920 && wh === 1080)) expect(t, `${ww}x${wh}`).toBeLessThanOrEqual(4.2); // brief: ~4.1 s on V = 2457
    }
  });
});

describe("pressed state follows the camera (art brief: Home with Follow, Middle / Enemy there, none mid-pan)", () => {
  const { v, s } = view(1512, 860);
  const sw = screenW(v, s);
  const xM = clampCamX(W / 2, v, s, W), xE = clampCamX(CX[1], v, s, W), xH = clampCamX(CX[0], v, s, W);
  it("Follow = Home wherever the camera is", () => {
    expect(pressedJump("follow", xE, v, s, game(0))).toBe("home");
  });
  it("Manual: Middle / Enemy within PRESSED_NEAR screen of the spot, else none (Home too: Home means Follow)", () => {
    expect(pressedJump("manual", xM, v, s, game(0))).toBe("middle");
    expect(pressedJump("manual", xM + sw * PRESSED_NEAR * 0.9, v, s, game(0))).toBe("middle");
    expect(pressedJump("manual", xM + sw * PRESSED_NEAR * 1.1, v, s, game(0))).toBeNull();
    expect(pressedJump("manual", xE, v, s, game(0))).toBe("enemy");
    expect(pressedJump("manual", xE, v, s, game(1))).toBeNull(); // team 1's enemy castle is on the left
    expect(pressedJump("manual", xH, v, s, game(1))).toBe("enemy");
    expect(pressedJump("manual", xH, v, s, game(0))).toBeNull();
    expect(pressedJump("manual", (xM + xE) / 2, v, s, game(0))).toBeNull(); // mid-pan
  });
  it("a spectator gets Home near the left castle", () => {
    expect(pressedJump("manual", xH, v, s, game(), true)).toBe("home");
  });
});

describe("keys: H / M / E, never WASD, no clash", () => {
  it("jumpForKey", () => {
    expect([jumpForKey("h"), jumpForKey("M"), jumpForKey("e")]).toEqual(["home", "middle", "enemy"]);
    for (const k of ["w", "a", "s", "d", "c", "b", "r", "u", "t", "1", "Escape", "ArrowLeft"]) expect(jumpForKey(k), k).toBeNull();
  });
  it("How to Play lists H / M / E", () => {
    const castle = GAMES.find((g) => g.slug === "castle-squabble")!;
    expect(castle.controls.join(" ")).toContain("H / M / E");
  });
  it("no building hotkey, the camera toggle, Build (B), upgrade (U), Rescue Strike (R) or WASD uses H / M / E", () => {
    const taken = [...Object.values(HOTKEYS), CAMERA_KEY, "b", "u", "r", "w", "a", "s", "d"].map((k) => k.toLowerCase());
    for (const k of Object.values(JUMP_KEYS)) expect(taken).not.toContain(k);
  });
});

describe("M9: jumps and pans never rebuild the building layers and allocate nothing per frame", () => {
  it("the layer scale is the same at every camera x, so a jump never triggers layerNeedsRedraw", () => {
    for (const [ww, wh] of WINDOWS) {
      const { v, s } = view(ww, wh);
      const st = { sig: "sig", scale: layerScale(cameraAt(CX[0], CY, v, s, W, H).f.s, 2), complete: true, t: 0 };
      const j = newJump();
      startJump(j, "enemy", clampCamX(CX[0], v, s, W), clampCamX(CX[1], v, s, W));
      while (j.active) {
        const x = stepJump(j, 1 / 60);
        const lscale = layerScale(cameraAt(x, CY, v, s, W, H).f.s, 2);
        expect(layerNeedsRedraw(st, { sig: "sig", scale: lscale }, 1000)).toBe(false);
      }
    }
  });
  it("the per-frame camera steps return plain numbers and mutate only the state they are given", () => {
    const { v, s } = view(1512, 860);
    const j = newJump(), p = { vel: 0 };
    startJump(j, "middle", 0, 6000);
    expect(typeof stepJump(j, 1 / 60)).toBe("number");
    expect(typeof panStep(p, 1, v, s, 1 / 60)).toBe("number");
    expect(Object.keys(j).sort()).toEqual(["active", "from", "spot", "t", "to"]);
    const r = pressedJump("manual", 6005, v, s, game(0));
    expect(r === null || typeof r === "string").toBe(true);
  });
});

describe("the HUD's jump buttons (art brief: one iron plate, fixed 32 x 28, no glow, no pill, no emoji)", () => {
  const rule = (sel: string) => {
    const m = css.match(new RegExp(`(^|\\n)${sel.replace(/\./g, "\\.")} \\{([^}]*)\\}`));
    return m ? m[2] : "";
  };
  it("hud.css: fixed size, the toggle's iron and brass, transition on border-color only", () => {
    const b = rule(".hud-jump");
    expect(b).toContain("width: 32px");
    expect(b).toContain("height: 28px");
    expect(b).toContain("box-sizing: border-box");
    expect(b).toContain("flex: none");
    expect(b).toContain("transition: border-color .12s");
    expect(b).toContain("border-radius: 2px");
    expect(rule(".hud-jump.on")).toContain("var(--hud-brass)");
    expect(rule(".hud-camplate")).toContain("flex: none");
    expect(rule(".hud-camplate")).toContain("var(--hud-recess)");
    expect(rule(".hud-jump svg")).toContain("width: 18px");
    for (const sel of [".hud-jump", ".hud-jump.on", ".hud-jump:hover", ".hud-camplate"]) {
      expect(rule(sel), sel).not.toMatch(/0 0 \d+px \d+px rgba\(2[0-9]{2}/); // no glow
    }
  });
  it("icons: inline SVG only (no images, no emoji); Enemy = Home's keep + swords; tooltips name the keys", () => {
    for (const k of JUMP_SPOTS) {
      expect(JUMP_ICON[k].startsWith("<svg")).toBe(true);
      expect(JUMP_ICON[k]).not.toMatch(/<image|url\(|[\u{1F300}-\u{1FAFF}]/u);
      expect(JUMP_TITLE[k]).toContain(`(${JUMP_KEYS[k].toUpperCase()})`);
    }
    const keep = JUMP_ICON.home.match(/d="([^"]+)"/)![1];
    expect(JUMP_ICON.enemy).toContain(keep);
    expect(JUMP_ICON.enemy).toContain("<polygon");
    expect(JUMP_ICON.home).not.toContain("<polygon");
  });

  describe("Hud with jumps (mini DOM)", () => {
    let dom: MiniDom;
    beforeEach(() => {
      dom = miniDom();
      vi.stubGlobal("document", dom.document);
      vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined }));
      vi.stubGlobal("performance", { now: () => 1000 });
    });
    afterEach(() => vi.unstubAllGlobals());

    it("toggle + Home - Middle - Enemy on one plate in the top bar; pressJump writes only on change, one pressed at a time", async () => {
      const { Hud } = await import("./hud");
      const clicks: string[] = [];
      const hud = new Hud({ canvas: dom.canvas, hud: dom.hud, role: "player" } as any, {
        game: "castle-squabble", camera: "follow",
        jumps: JUMP_SPOTS.map((k) => ({ key: k, hot: k[0].toUpperCase(), title: JUMP_TITLE[k], svg: JUMP_ICON[k], onClick: () => clicks.push(k) })),
      });
      const plate = dom.hud.all("hud-camplate")[0];
      expect(plate.parent).toBe(hud.top);
      expect(plate.children.map((c: any) => c.className.split(" ")[0])).toEqual(["hud-cam", "hud-jump", "hud-jump", "hud-jump"]);
      const btns = dom.hud.all("hud-jump");
      expect(btns.map((b: any) => b.title)).toEqual(["Your castle (H)", "Middle of the map (M)", "Enemy castle (E)"]);
      btns[2].onclick();
      expect(clicks).toEqual(["enemy"]);
      const w0 = hud.jumpWrites;
      hud.pressJump("home");
      hud.pressJump("home");
      hud.pressJump("home");
      expect(hud.jumpWrites).toBe(w0 + 1);
      hud.pressJump("enemy");
      expect(btns.map((b: any) => b.classList.contains("on"))).toEqual([false, false, true]);
      hud.pressJump(null);
      expect(btns.some((b: any) => b.classList.contains("on"))).toBe(false);
      expect(hud.jumpWrites).toBe(w0 + 3);
      hud.cameraAvailable(false);
      expect(plate.style.display).toBe("none");
    });
  });
});
