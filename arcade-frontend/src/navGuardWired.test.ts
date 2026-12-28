import { beforeAll, describe, expect, it } from "vitest";

// feedback ec8f6c14 (navGuard.ts): the play page wires the guard to its canvas, the HUD message line and the match state
let main = "";
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  const fs = await import("node:fs");
  main = fs.readFileSync(new URL("./main.ts", import.meta.url), "utf8") as string;
});

describe("arcade play page: no gesture kicks (feedback ec8f6c14)", () => {
  it("installs the guard once per play page, the canvas is the play view", () => {
    expect(main.match(/installNavGuard\(/g)?.length).toBe(1);
    expect(main).toMatch(/guard\.setPlayView\(canvas\)/);
  });
  it("the Back hint goes to the HUD message line (toast -> Hud.notice), never over the play view", () => {
    expect(main).toMatch(/installNavGuard\(\{ hint: \(t\) => toast\(t\), exit: "Launcher at the top" \}\)/);
  });
  it("in a match = a player before game over; a lost socket, a redirect and the launcher link don't prompt", () => {
    expect(main).toMatch(/guard\.setInMatch\(me\.role === "player" && shows !== "ended"\)/);
    expect(main).toMatch(/ws\.onclose = \(\) => \{\n\s+guard\.setInMatch\(false\)/);
    expect(main).toMatch(/guard\.leave\(\);\n\s+location\.href = m\.url/);
    expect(main).toMatch(/bar\.querySelector\("a"\)\?\.addEventListener\("click", \(\) => guard\.leave\(\)\)/);
  });
});
