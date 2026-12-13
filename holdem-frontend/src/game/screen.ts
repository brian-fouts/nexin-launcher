import type { View } from "../net/protocol";

/** What the main area shows: "Starting…" while the lineup's players arrive, else the table (also once it ended). */
export function mainScreen(view: Pick<View, "state">): "starting" | "table" {
  return view.state === "starting" ? "starting" : "table";
}
