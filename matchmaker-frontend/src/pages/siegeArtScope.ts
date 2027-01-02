// Nexin Siege: how the view moves when a sniper looks through his scope (docs/art/nexin-siege.md "Scope",
// docs/arcade/nexin-siege-balance.md section 4). The picture glides out along his aim and back: the same angle and the
// same size, nothing laid over it. Numbers only: the page adds the answer to its own place for SiegeScene.look().

/** m: how far the view goes out at most; s: to get there or back; m/s: never faster, so what the server sends is already there */
export const SCOPE_M = 25, SCOPE_S = 0.5, SCOPE_V = 40

export class ScopeView {
  /** metres from him to the middle of the view, now */
  x = 0; y = 0
  private vx = 0; private vy = 0
  /** he looks through it, or the view is still on its way back */
  get out(): boolean { return this.x !== 0 || this.y !== 0 }
  /** Each frame. `on`: the scope is up. (dx, dy): from him to what he points at, metres, as far as it goes. */
  update(dt: number, on: boolean, dx: number, dy: number): this {
    const d = Math.hypot(dx, dy), k = on ? Math.min(1, SCOPE_M / (d || 1)) : 0, tx = dx * k, ty = dy * k
    if (dt <= 0) return this
    // a spring without a bounce that is as good as there after SCOPE_S, held to the speed the land is sent at
    const w = 11, e = Math.exp(-w * dt), ox = this.x - tx, oy = this.y - ty, ax = (this.vx + w * ox) * dt, ay = (this.vy + w * oy) * dt
    let nx = tx + (ox + ax) * e - this.x, ny = ty + (oy + ay) * e - this.y; const l = Math.hypot(nx, ny), c = l > SCOPE_V * dt ? (SCOPE_V * dt) / l : 1
    nx *= c; ny *= c; this.x += nx; this.y += ny; this.vx = nx / dt; this.vy = ny / dt
    if (!on && Math.hypot(this.x, this.y) < 0.01) this.x = this.y = this.vx = this.vy = 0
    return this
  }
  reset(): void { this.x = this.y = this.vx = this.vy = 0 }
}
