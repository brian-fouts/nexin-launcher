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
/** A player's name in the shared table, which marks a bot with a picture letter: the name, and whether it is a bot. */
export const plainName = (text: string): [string, boolean] => { const who = text.replace(/ \u{1F916}$/u, ""); return [who, who !== text]; };

/** Dresses the card that was just put into the overlay. Safe to call again on the same nodes (the score table is kept). */
export function dressNebula(overlay: HTMLElement) {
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
    for (const row of table.querySelectorAll("tbody tr")) {
      const cells = row.querySelectorAll("td"), name = cells[0]; cells[deaths]?.classList.remove("best"); // the most deaths are nothing to be proud of
      const [who, bot] = plainName(name?.textContent ?? "");
      if (name && bot) { const tag = document.createElement("small"); tag.textContent = "bot"; name.replaceChildren(who, tag); }
    }
  }
}
