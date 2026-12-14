// A WebSocket stand-in for DOM tests and the screenshot harness: records what the game sends, lets the test push
// server messages. Never imported by the game itself.
import type { ClientMessage, ServerMessage } from "../net/protocol";

export class FakeSocket {
  static OPEN = 1;
  static last: FakeSocket | null = null;
  readyState = 1;
  sent: ClientMessage[] = [];
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) { FakeSocket.last = this; }
  send(data: string) { const m = JSON.parse(data); if (m.type !== "ping") this.sent.push(m); }
  close() { this.readyState = 3; }
  addEventListener() { /* ping meter: no pongs here */ }
  removeEventListener() { /* nothing */ }
  emit(m: ServerMessage) { this.onmessage?.({ data: JSON.stringify(m) }); }
}
