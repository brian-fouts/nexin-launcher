// Nexin Nebula's loading and results screens: the page's own cards (main.ts), dressed in the game's stone and iron, with a
// picture of the game across the top and each team under its emblem. Nothing here changes another game's screens.
import { artUrl } from "../artVersion";
import { NEBULA_TEAMS } from "./nebulaMaterial";
import { emblem } from "./nebulaHudArt";
import "./nebulaScreens.css";

/** Which team a results heading ("Winners: Blue (20 kills)") is about, or -1; and that heading without the shared trophy
 *  in front, because the emblem stands there. */
export const headingTeam = (text: string) => NEBULA_TEAMS.findIndex((t) => text.includes(`${t.name} (`));
export const plainHeading = (text: string) => text.replace(/^[^A-Za-z]+/, "");

/** Beside a bot's name in the results: the word, in the HUD's own type (no emoji anywhere in this game). */
export function botWord(): HTMLElement { const e = document.createElement("small"); e.className = "neb-bot"; e.textContent = "bot"; return e; }
export const soundWord = (muted: boolean) => (muted ? "Sound off" : "Sound on");

/** Dresses the card that was just put into the overlay. While `loading`, nothing of the half-built game shows round it. Safe to call again on the same nodes (the score table is kept). */
export function dressNebula(overlay: HTMLElement, loading = false) {
  overlay.classList.toggle("neb-wait", loading);
  const card = overlay.querySelector<HTMLElement>(".card"); overlay.classList.add("neb-screen");
  if (!card || card.querySelector(".neb-banner")) return;
  const banner = document.createElement("div"); banner.className = "neb-banner";
  banner.style.backgroundImage = `url('${artUrl("/art-textures/nebula/screens.webp")}')`;
  const title = card.querySelector("h1"); if (title) banner.append(title);
  card.prepend(banner);
  const sum = card.querySelector<HTMLElement>(".summary"); if (!sum || sum.classList.contains("neb-teams")) return;
  sum.classList.add("neb-teams");
  for (const h of [...sum.querySelectorAll("h2")]) {
    const table = h.nextElementSibling, team = headingTeam(h.textContent ?? ""), box = document.createElement("section");
    h.textContent = plainHeading(h.textContent ?? "");
    if (team >= 0) h.prepend(emblem(team, "big"));
    box.className = h.className; h.before(box); box.append(h); if (table) box.append(table);
  }
  for (const table of sum.querySelectorAll("table")) {
    const deaths = [...table.querySelectorAll("th")].findIndex((x) => x.textContent === "Deaths");
    for (const row of table.querySelectorAll("tbody tr")) row.querySelectorAll("td")[deaths]?.classList.remove("best"); // the most deaths are nothing to be proud of
  }
}
