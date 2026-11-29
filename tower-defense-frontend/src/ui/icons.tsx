// Small SVG glyphs for towers and HUD stats.
import type { ReactElement } from "react";

const glyphs: Record<string, ReactElement> = {
  machine_gun: (
    <g>
      <rect x="6" y="13" width="12" height="8" rx="2" />
      <rect x="17" y="14" width="10" height="2.4" rx="1" />
      <rect x="17" y="18" width="10" height="2.4" rx="1" />
      <rect x="9" y="21" width="6" height="5" rx="1" />
    </g>
  ),
  laser: (
    <g>
      <path d="M16 3 L21 11 L16 19 L11 11 Z" />
      <rect x="14" y="19" width="4" height="9" rx="1" />
      <path d="M21 11 L29 11" strokeWidth="2" stroke="currentColor" />
    </g>
  ),
  flamethrower: (
    <g>
      <path d="M16 3 C21 9 24 13 22 19 C21 24 17 27 16 27 C12 27 9 23 10 19 C10.5 16 13 14 13 10 C15 13 15.5 15 17 16 C18 12 17.5 7 16 3 Z" />
    </g>
  ),
  cannon: (
    <g>
      <circle cx="11" cy="21" r="5" />
      <rect x="10" y="13" width="17" height="7" rx="3.5" transform="rotate(-20 18 16)" />
    </g>
  ),
  ice: (
    <g>
      <path d="M16 3 L18 13 L28 11 L19 17 L24 27 L16 20 L8 27 L13 17 L4 11 L14 13 Z" />
    </g>
  ),
  rocket: (
    <g>
      <path d="M16 3 C20 7 21 13 20 20 L12 20 C11 13 12 7 16 3 Z" />
      <path d="M12 16 L8 23 L12 22 Z M20 16 L24 23 L20 22 Z" />
      <path d="M14 22 L18 22 L16 28 Z" />
    </g>
  ),
  slime: (
    <g>
      <path d="M16 4 C19 10 24 14 24 19 C24 24 20 28 16 28 C12 28 8 24 8 19 C8 14 13 10 16 4 Z" />
    </g>
  ),
  plague: (
    <g>
      <circle cx="16" cy="13" r="8" />
      <rect x="11" y="19" width="10" height="6" rx="2" />
      <circle cx="13" cy="13" r="2" fill="#141821" />
      <circle cx="19" cy="13" r="2" fill="#141821" />
    </g>
  ),
  tesla: (
    <g>
      <path d="M18 3 L9 18 L15 18 L13 29 L23 13 L17 13 Z" />
    </g>
  ),
  marker: (
    <g>
      <path d="M3 16 C8 8 24 8 29 16 C24 24 8 24 3 16 Z" />
      <circle cx="16" cy="16" r="4.5" fill="#141821" />
      <circle cx="16" cy="16" r="2" />
    </g>
  ),
  oil: (
    <g>
      <rect x="9" y="7" width="14" height="20" rx="3" />
      <rect x="8" y="12" width="16" height="2" fill="#141821" />
      <rect x="8" y="20" width="16" height="2" fill="#141821" />
    </g>
  ),
  beacon: (
    <g>
      <path d="M13 28 L14.5 10 L17.5 10 L19 28 Z" />
      <path d="M16 2 L19 6 L16 10 L13 6 Z" />
      <circle cx="16" cy="6" r="6" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.6" />
    </g>
  ),
};

/** Dark tower colours (cannon, oil) would vanish on the dark HUD: lift them. */
export function iconColor(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (lum >= 110) return hex;
  const k = (110 - lum) / 255 + 0.35;
  const lift = (c: number) => Math.round(c + (235 - c) * Math.min(0.85, k));
  return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
}

export function TowerIcon({ type, color, size = 32 }: { type: string; color: string; size?: number }) {
  return (
    <span className="tower-icon" style={{ width: size, height: size, ["--tc" as string]: iconColor(color) }}>
      <svg viewBox="0 0 32 32" width={size * 0.72} height={size * 0.72} fill="currentColor">
        {glyphs[type] ?? <circle cx="16" cy="16" r="10" />}
      </svg>
    </span>
  );
}

export const Heart = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="#ff5d6c">
    <path d="M12 21 C5 15 2 12 2 8 C2 5 4.5 3 7 3 C9 3 10.8 4.2 12 6 C13.2 4.2 15 3 17 3 C19.5 3 22 5 22 8 C22 12 19 15 12 21 Z" />
  </svg>
);

export const Coin = () => (
  <svg viewBox="0 0 24 24" width="20" height="20">
    <circle cx="12" cy="12" r="10" fill="#f5c451" />
    <circle cx="12" cy="12" r="7" fill="none" stroke="#c4902a" strokeWidth="1.6" />
    <path d="M12 7.5 L12 16.5" stroke="#c4902a" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

export const Waves = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#a9b8ff" strokeWidth="2" strokeLinecap="round">
    <path d="M3 8 C6 5 9 11 12 8 C15 5 18 11 21 8" />
    <path d="M3 15 C6 12 9 18 12 15 C15 12 18 18 21 15" />
  </svg>
);

export const Clock = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#cfd8e3" strokeWidth="2" strokeLinecap="round">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7 L12 12 L15.5 14" />
  </svg>
);

export const Eye = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#cfd8e3" strokeWidth="2">
    <path d="M2 12 C5.5 6 18.5 6 22 12 C18.5 18 5.5 18 2 12 Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const PauseGlyph = ({ paused }: { paused: boolean }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    {paused ? <path d="M7 4 L20 12 L7 20 Z" /> : <><rect x="6" y="4" width="4.5" height="16" rx="1" /><rect x="13.5" y="4" width="4.5" height="16" rx="1" /></>}
  </svg>
);
