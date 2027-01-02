// Nexin Siege's shop pictures (docs/art/nexin-siege.md "Shop"): renders of the game's own models, 192 px with nothing behind
// them, made to read at 70 px. Fetched when the shop is built, by this game only.
import type { GunName } from "./siegeArtGuns";

export type SiegeItem = GunName | "energy-core" | "blade" | "grenade" | "grenade-frag" | "grenade-smoke" | "pulse" | "vest" | "combat" | "plate" | "medkit" | "injector" | "welder" | "turret-gun" | "turret-rocket" | "barricade" | "sensor" | "car"
  | "ammo-rifle" | "ammo-battle" | "ammo-smg" | "ammo-shotgun" | "ammo-hmg" | "rocket";
export const SIEGE_ITEMS: readonly SiegeItem[] = ["pistol", "rifle", "battle", "smg", "shotgun", "hmg", "launcher", "plasma", "plasma-rifle", "plasma-carbine", "plasma-cannon", "energy-core", "blade", "grenade", "grenade-frag", "grenade-smoke", "pulse", "vest", "combat", "plate",
  "medkit", "injector", "welder", "turret-gun", "turret-rocket", "barricade", "sensor", "car", "ammo-rifle", "ammo-battle", "ammo-smg", "ammo-shotgun", "ammo-hmg", "rocket"];
/** the picture of an item, under the site's base path */
export const siegeItemUrl = (i: SiegeItem, base = import.meta.env.BASE_URL): string => `${base}siege/items/${i}.webp`;
