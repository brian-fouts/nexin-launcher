import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { NAV_MENUS, activeItemId, activeMenuId, visibleItems } from './navMenus'

/** The launcher's navigation: dropdown menus in the top bar (owner 2026-12-19; replaces the left sidebar). */
export default function TopNav({ signedIn, footer }: { signedIn: boolean; footer?: React.ReactNode }) {
  const { pathname } = useLocation()
  const [open, setOpen] = useState<string | null>(null)
  const ref = useRef<HTMLElement>(null)

  // a page change, a click elsewhere or Escape closes the open menu
  useEffect(() => setOpen(null), [pathname])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const activeMenu = activeMenuId(pathname)
  const activeItem = activeItemId(pathname)

  return (
    <nav className="nexin-topnav" ref={ref} aria-label="Main menu">
      {NAV_MENUS.map((m) => {
        const isOpen = open === m.id
        return (
          <div key={m.id} className="nexin-menu">
            <button
              type="button"
              className={`nexin-menu-button${activeMenu === m.id ? ' is-active' : ''}`}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : m.id)}
              // menu-bar feel: with one menu open, pointing at another opens that one
              onMouseEnter={() => { if (open && !isOpen) setOpen(m.id) }}
            >
              {m.label} <span className="nexin-menu-caret">{isOpen ? '▲' : '▼'}</span>
            </button>
            {isOpen && (
              <div className="nexin-dropdown" role="menu">
                {visibleItems(m, signedIn).map((i) => (
                  <Link
                    key={i.id}
                    to={i.path}
                    role="menuitem"
                    className={`nexin-dropdown-link${activeItem === i.id ? ' is-active' : ''}`}
                    onClick={() => setOpen(null)}
                  >
                    {i.label}
                  </Link>
                ))}
                {m.id === 'nexin' && footer}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}
