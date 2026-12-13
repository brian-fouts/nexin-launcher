import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { initial, type Store } from "../game/store";
import type { SeatView, View } from "../net/protocol";
import { Waiting } from "./Waiting";

const seat = (n: number, name: string, host = false) => ({ seat: n, name, host, color: "#e8b04a" }) as unknown as SeatView;
const store: Store = { ...initial, hello: { role: "player", identity: "a", menus: { teases: {}, emotes: {} },
  settings: { starting_chips: 1500, blind_minutes: 10, action_seconds: 30, starting_blinds: "10/20", max_players: 6,
    antes: false, tease_after_seconds: 20 },
  schedule: [{ level: 1, sb: 10, bb: 20, ante: 0 }] } };

function render(seats: SeatView[], host: boolean, role: "player" | "watcher" = "player") {
  const view = { state: "waiting", now: 0, host: "a", max_players: 6, seats, watchers: [], rematch: null, result: null,
    you: { seat: role === "player" ? 0 : null, role, identity: "a", name: "Ann", color: "#e8b04a", host } } as View;
  return renderToStaticMarkup(<Waiting view={view} store={store} start={() => {}} />);
}

describe("Waiting (the Hold'em lobby)", () => {
  it("host with a second player can start; open seats fill the table", () => {
    const html = render([seat(0, "Ann", true), seat(1, "Bo")], true);
    expect(html).toContain("Start the game");
    expect(html.match(/open seat/g)).toHaveLength(4);
  });
  it("guest waits for the host", () => {
    expect(render([seat(0, "Ann", true), seat(1, "Bo")], false)).toContain("Waiting for the host to start");
  });
  it("names are text, never markup", () => {
    expect(render([seat(0, "<img src=x>", true)], true)).not.toContain("<img src=x");
  });
  it("no share or invite control for host, guest or watcher (owner rule: sharing is the launcher only)", () => {
    for (const html of [render([seat(0, "Ann", true)], true), render([seat(0, "Ann", true), seat(1, "Bo")], true),
      render([seat(0, "Ann", true), seat(1, "Bo")], false), render([seat(0, "Ann", true)], false, "watcher")]) {
      expect(html).not.toMatch(/invite|share|copy link|link copied/i);
    }
  });
});
