import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";

// feedback ec8f6c14 (navGuard.ts): Tower Defense wires the guard to its map, the top bar's message line and the match
const src = readFileSync(new URL("./App.tsx", import.meta.url), "utf8") as string;

describe("Tower Defense: no gesture kicks (feedback ec8f6c14)", () => {
  it("installs the guard once per page and disposes it on unmount", () => {
    expect(src.match(/installNavGuard\(/g)?.length).toBe(1);
    expect(src).toMatch(/g\.dispose\(\)/);
  });
  it("the map viewport is the play view", () => {
    expect(src).toMatch(/setPlayView\(hello \? hostRef\.current : null\)/);
    expect(src).toMatch(/className="viewport" ref=\{hostRef\}/);
  });
  it("the Back hint is a toast: the top bar's message line (the HUD), never over the map", () => {
    expect(src).toMatch(/installNavGuard\(\{ hint: \(t\) => toastRef\.current\(t\), exit: "Quit at the top" \}\)/);
    expect(src).toMatch(/const toastRef = useRef\(toast\)/);
    expect(src).toMatch(/<MessageLine text=\{msgNow\.text\}/);
  });
  it("B opens the build menu at the pointer, as a right-click does (no action needs the right button)", () => {
    expect(src).toMatch(/e\.code === "KeyB" && !e\.repeat && !e\.ctrlKey && !e\.metaKey && !e\.altKey\) \{\n\s+if \(menuRef\.current\) setMenu\(null\);\n\s+else openMenu\(pointerRef\.current/);
    expect(src).toMatch(/e\.preventDefault\(\);\n\s+openMenu\(e\.clientX, e\.clientY\)/);
    expect(src).toMatch(/pointerRef\.current = \[e\.clientX, e\.clientY\]/);
  });
  it("in a match = the connected player before game over; redirects and relaunches don't prompt", () => {
    expect(src).toMatch(/const inMatch = isPlayer && conn !== "closed" && snap\?\.phase !== "over"/);
    expect(src).toMatch(/guardRef\.current\?\.leave\(\); window\.location\.href = msg\.url;/);
    expect(src).toMatch(/guardRef\.current\?\.leave\(\); window\.location\.href = LAUNCHER_URL;/);
  });
});
