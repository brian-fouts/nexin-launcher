import { beforeAll, describe, expect, it } from "vitest";

// Owner 2026-12-19: "gong is awful. replace it. there is no case where i ever want to hear that sound again" and
// "zap1 is awful. replace it. i never want to hear it again". No file, clip id or credit by those names may come back.
const BANNED = ["gong", "zap1", "gasp", "thud1", "thud2"]; // owner 2026-12-20: "get rid of the gasp sound. delete it permanently everywhere"
// Owner 9826b80d: "the death sound effect is awful. i don't want it for anything ... delete it. i don't ever want to
// hear it again": thud1 and thud2, and the two recordings they were cut from, under any name.
const BANNED_RECORDINGS = /BigSoundBank\s*#?2452\b|\bbsb\/2452\b|impact_punch_heavy_000/i;
let fs: any;
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  fs = await import("node:fs");
});
const root = new URL("../", import.meta.url); // the frontend folder

function files(dir: URL): URL[] {
  const out: URL[] = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true }) as { name: string; isDirectory(): boolean }[]) {
    if (e.name === "node_modules" || e.name === "dist") continue;
    const u = new URL(e.name + (e.isDirectory() ? "/" : ""), dir);
    if (e.isDirectory()) out.push(...files(u));
    else out.push(u);
  }
  return out;
}

/** A banned name used as a clip id or file name: "gong", 'zap1', "a|zap1", gong.mp3, "gong": (...). */
const usesBanned = (text: string, name: string): boolean =>
  new RegExp(`["'|/]${name}(\\.mp3)?["'|:]|\\b${name}\\.(mp3|wav|ogg|flac)\\b`, "i").test(text);

describe("banned sounds never come back (owner)", () => {
  it("the matcher catches ids, pick lists and file names, not other words", () => {
    expect(usesBanned('play("gong", { vol: 1 })', "gong")).toBe(true);
    expect(usesBanned('play("zap2|zap1")', "zap1")).toBe(true);
    expect(usesBanned("  gong.mp3: BigSoundBank #1482", "gong")).toBe(true);
    expect(usesBanned(' "gong": ("bsb/1482.flac", 0, 3.5, 2.0, {}),', "gong")).toBe(true);
    expect(usesBanned("// the gong is gone for good", "gong")).toBe(false);
    expect(usesBanned('play("zap2")', "zap1")).toBe(false);
    expect(usesBanned('play("thud1|thud2", { vol: 0.4 })', "thud2")).toBe(true);
    expect(usesBanned('play("e_gasp", { vol: 0.4 })', "e_gasp")).toBe(true);
    expect(usesBanned("  e_gasp.mp3: BigSoundBank #3534", "e_gasp")).toBe(true);
    expect(usesBanned('"Male Gasp 2.wav" by jawbutch', "e_gasp")).toBe(false);
  });

  it("no sound file is named after a banned sound", () => {
    const names = files(new URL("public/", root)).map((u) => u.pathname.split("/").pop()!.toLowerCase());
    for (const b of BANNED) expect(names.filter((n) => n.startsWith(b + ".") || n.includes(b))).toEqual([]);
  });

  it("no code, clip list, cutter table or credit names a banned sound", () => {
    const texts = [...files(new URL("src/", root)), ...files(new URL("tools/", root)), ...files(new URL("public/sfx/", root))]
      .filter((u) => /\.(ts|tsx|js|mjs|json|py|txt)$/.test(u.pathname) && !u.pathname.endsWith("bannedSounds.test.ts"));
    expect(texts.length).toBeGreaterThan(5);
    const hits: string[] = [];
    for (const u of texts) {
      const t = fs.readFileSync(u, "utf8") as string;
      for (const b of BANNED) if (usesBanned(t, b)) hits.push(`${u.pathname.split("/src/").pop()}: ${b}`);
    }
    expect(hits).toEqual([]);
  });

  it("the old death thuds' recordings are not cut or credited under another name (owner 9826b80d)", () => {
    expect(BANNED_RECORDINGS.test("  oof.mp3: BigSoundBank #2452, CC0 (body fall)")).toBe(true);
    expect(BANNED_RECORDINGS.test('"oof": ("bsb/2452.flac", 0.05, 0.6, 0.3, {}),')).toBe(true);
    expect(BANNED_RECORDINGS.test("  groan1.mp3: BigSoundBank #2111, CC0")).toBe(false);
    const hits = [...files(new URL("tools/", root)), ...files(new URL("public/sfx/", root))]
      .filter((u) => /\.(py|sh|txt|json)$/.test(u.pathname) && BANNED_RECORDINGS.test(fs.readFileSync(u, "utf8") as string));
    expect(hits.map((u) => u.pathname)).toEqual([]);
  });

  it("every clip the games that played e_gasp still play is loaded and on disk (no dangling id)", async () => {
    const { FILES } = await import("./audio");
    const credits = fs.readFileSync(new URL("public/sfx/CREDITS.txt", root), "utf8") as string;
    const onDisk = (n: string) => fs.existsSync(new URL(`public/sfx/${n}.mp3`, root))
      || credits.includes(`\n  ${n}.mp3: Epidemic Sound (subscription)\n`); // Epidemic files are copied in at deploy
    let seen = 0;
    for (const g of ["castle", "chonk", "escape"]) {
      const src = fs.readFileSync(new URL(`src/games/${g}.ts`, root), "utf8") as string;
      for (const m of src.matchAll(/\bplay\("([a-z0-9_|]+)"/g)) for (const n of m[1].split("|")) {
        seen++;
        expect(FILES, `${g}.ts plays ${n}`).toContain(n);
        expect(onDisk(n), `${g}.ts plays ${n}`).toBe(true);
      }
    }
    expect(seen).toBeGreaterThan(5);
  });
});
