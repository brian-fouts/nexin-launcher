// Mounts the real App in jsdom on a FakeSocket (DOM tests only).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import App from "../App";
import { setMuted } from "../audio/sounds";
import { FakeSocket } from "./fakeSocket";
import type { ServerMessage } from "../net/protocol";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export type Mounted = { root: Root; el: HTMLElement; ws: FakeSocket; emit: (...m: ServerMessage[]) => void;
  key: (init: KeyboardEventInit, target?: EventTarget) => void; click: (sel: string | Element) => void;
  $: (sel: string) => HTMLElement | null; unmount: () => void };

/** `path`: the page URL the game opens with (the launcher's ticket link by default). */
export function mountApp(path = "/?ticket=test"): Mounted {
  setMuted(true);
  (globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;
  window.history.replaceState({}, "", path);
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  act(() => root.render(<App />));
  const ws = FakeSocket.last!;
  const $ = (sel: string) => el.querySelector<HTMLElement>(sel);
  return {
    root, el, ws, $,
    emit: (...m) => { for (const x of m) act(() => ws.emit(x)); },
    key: (init, target = window) => act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })); }),
    click: (sel) => act(() => { (typeof sel === "string" ? $(sel)! : sel as HTMLElement).click(); }),
    unmount: () => { act(() => root.unmount()); el.remove(); },
  };
}
