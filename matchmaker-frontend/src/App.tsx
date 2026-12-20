import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Route, Routes, useNavigate } from 'react-router-dom'
import { useAuth } from './contexts/AuthContext'
import Health from './pages/Health'
import GamesPage from './v2/GamesPage'
import GamePage from './v2/GamePage'
import LobbyPage from './v2/LobbyPage'
import RejoinPage from './v2/RejoinPage'
import LFGGroups from './pages/LFGGroups'
import LFGDetail from './pages/LFGDetail'
import CreateLFG from './pages/CreateLFG'
import LFGMyRsvps from './pages/LFGMyRsvps'
import DiscordCallback from './pages/DiscordCallback'
import DiscordLinkCallback from './pages/DiscordLinkCallback'
import MyAccount from './pages/MyAccount'
import LauncherUpdatesPage from './updates/Updates'
import FeedbackPage from './feedback/FeedbackPage'
import { startPreloading, type Progress } from './preload'
import TopNav from './TopNav'

// 3D (three.js) only downloads when the page is opened
const Menagerie = lazy(() => import('./pages/Menagerie'))
const Credits = lazy(() => import('./pages/Credits'))
const About = lazy(() => import('./pages/About'))
const Crowd = lazy(() => import('./pages/Crowd'))
const Terrain = lazy(() => import('./pages/Terrain'))
const Stronghold = lazy(() => import('./pages/Stronghold'))
const Effects = lazy(() => import('./pages/Effects'))
const Sounds = lazy(() => import('./pages/Sounds'))

function App() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [showProfileMenu, setShowProfileMenu] = useState(false)
  const [preload, setPreload] = useState<Progress | null>(null)
  useEffect(() => startPreloading(setPreload), [])

  const handleLogout = () => {
    logout()
    setShowProfileMenu(false)
    navigate('/')
  }

  const preloadText = preload && preload.total > 0 && (
    <span data-testid="preload" className="nexin-preload" title="Game files are fetched ahead of time so games start instantly">
      {preload.finished ? 'Games ready to play ✓'
        : `Preparing games… ${Math.round((100 * preload.bytesDone) / Math.max(1, preload.bytesTotal))}%`}
    </span>
  )
  const version = <p className="nexin-version">Nexin v2.4.1</p>

  return (
    <div className="nexin-app" style={{ minHeight: '100vh', background: '#000', color: '#fff', fontFamily: "'Inter', sans-serif", display: 'flex', flexDirection: 'column' }}>
      {/* Top bar – Figma design */}
      <header className="nexin-header">
        <div className="nexin-header-left">
        <Link to="/" className="nexin-brand" aria-label="Nexin home">
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 2,
              background: '#E8000E',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ color: '#fff', fontSize: '0.875rem', fontWeight: 800 }}>N</span>
          </div>
          <span style={{ letterSpacing: '0.1em', fontSize: '0.75rem', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase' }}>
            Nexin OS
          </span>
        </Link>
        <TopNav signedIn={!!user} footer={version} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div className="nexin-status">
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: '#4ade80',
                animation: 'pulse 2s infinite',
              }}
            />
            <span style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.4)' }}>System Online</span>
          </div>
          {preloadText}

          {user && (
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setShowProfileMenu((v) => !v)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  background: 'transparent',
                  border: 'none',
                  color: 'inherit',
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 2,
                    background: 'var(--surface)',
                    border: '2px solid #E8000E',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1rem',
                    fontWeight: 600,
                  }}
                >
                  {user.username?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div style={{ textAlign: 'left', display: 'none' }}>
                  <p style={{ fontSize: '0.75rem', color: '#fff', margin: 0, lineHeight: 1.2 }}>{user.username}</p>
                  <p style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.35)', margin: '2px 0 0' }}>@{user.username}</p>
                </div>
                <span style={{ color: 'rgba(255,255,255,0.3)', fontSize: '0.75rem', marginLeft: 4 }}>
                  {showProfileMenu ? '▲' : '▼'}
                </span>
              </button>

              {showProfileMenu && (
                <>
                  <div
                    role="presentation"
                    style={{ position: 'fixed', inset: 0, zIndex: 40 }}
                    onClick={() => setShowProfileMenu(false)}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: '100%',
                      marginTop: 8,
                      width: 176,
                      borderRadius: 2,
                      padding: '0.25rem 0',
                      zIndex: 50,
                      background: '#111',
                      border: '1px solid rgba(255,255,255,0.1)',
                    }}
                  >
                    <div style={{ padding: '0.5rem 1rem', borderBottom: '1px solid rgba(255,255,255,0.1)', marginBottom: 4 }}>
                      <p style={{ fontSize: '0.75rem', color: '#fff', margin: 0 }}>{user.username}</p>
                      <p style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.35)', margin: '2px 0 0' }}>@{user.username}</p>
                    </div>
                    <Link
                      to="/account"
                      style={{
                        display: 'block',
                        width: '100%',
                        textAlign: 'left',
                        padding: '0.5rem 1rem',
                        fontSize: '0.75rem',
                        color: 'rgba(255,255,255,0.6)',
                        textDecoration: 'none',
                      }}
                      onClick={() => setShowProfileMenu(false)}
                    >
                      My Account
                    </Link>
                    <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: 4 }}>
                      <button
                        type="button"
                        onClick={handleLogout}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          padding: '0.5rem 1rem',
                          fontSize: '0.75rem',
                          background: 'transparent',
                          border: 'none',
                          color: '#E8000E',
                          cursor: 'pointer',
                        }}
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Layout lives in index.css (.nexin-*) so the phone media query can win over it (§14 step 3). */}
      <div className="nexin-shell">
        {/* Main content */}
        <main className="nexin-main">
          <Routes>
            <Route path="/" element={<GamesPage />} />
            <Route path="/games/:gameId" element={<GamePage />} />
            <Route path="/join/:sessionId" element={<LobbyPage />} />
            {/* share links (a454b089): the path slug is cosmetic, the id decides the game (L5c) */}
            <Route path="/g/:gameId" element={<GamePage />} />
            <Route path="/g/:slug/join/:sessionId" element={<LobbyPage />} />
            <Route path="/rejoin/:sessionId" element={<RejoinPage />} />
            <Route path="/health" element={<Health />} />
            <Route path="/updates" element={<LauncherUpdatesPage />} />
            <Route path="/feedback" element={<FeedbackPage />} />
            <Route path="/about" element={<Suspense fallback={<p>Loading…</p>}><About /></Suspense>} />
            <Route path="/credits" element={<Suspense fallback={<p>Loading…</p>}><Credits /></Suspense>} />
            <Route path="/crowd" element={<Suspense fallback={<p>Loading…</p>}><Crowd /></Suspense>} />
            <Route path="/effects" element={<Suspense fallback={<p>Loading…</p>}><Effects /></Suspense>} />
            <Route path="/sounds" element={<Suspense fallback={<p>Loading…</p>}><Sounds /></Suspense>} />
            <Route path="/terrain/:pick?" element={<Suspense fallback={<p>Loading…</p>}><Terrain /></Suspense>} />
            <Route path="/stronghold/:pick?" element={<Suspense fallback={<p>Loading…</p>}><Stronghold /></Suspense>} />
            <Route path="/menagerie/:pick?" element={<Suspense fallback={<p>Loading…</p>}><Menagerie /></Suspense>} />
            <Route path="/lfg" element={<LFGGroups />} />
            <Route path="/lfg/new" element={<CreateLFG />} />
            <Route path="/lfg/:lfgId" element={<LFGDetail />} />
            <Route path="/lfg/my-rsvps" element={<LFGMyRsvps />} />
            <Route path="/account" element={<MyAccount />} />
            <Route path="/discord-callback" element={<DiscordCallback />} />
            <Route path="/discord-link-callback" element={<DiscordLinkCallback />} />
          </Routes>
        </main>
      </div>
    </div>
  )
}

export default App
