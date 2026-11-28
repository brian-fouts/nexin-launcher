import { Link, Route, Routes } from 'react-router-dom'
import Checkers from './pages/Checkers'
import Health from './pages/Health'
import { LAUNCHER_URL } from './game/protocol'

function App() {
  return (
    <>
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <nav
          style={{
            borderBottom: '1px solid var(--border)',
            padding: '1rem 1.5rem',
            display: 'flex',
            gap: '1.5rem',
            alignItems: 'center',
          }}
        >
          <Link to="/" style={{ color: 'inherit', textDecoration: 'none', fontWeight: 600 }}>
            Nexin Checkers
          </Link>
          <Link to="/health" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
            Game API Health
          </Link>
          <a href={LAUNCHER_URL} style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
            All games
          </a>
        </nav>
        <main style={{ flex: 1, padding: '1.5rem', maxWidth: 900, margin: '0 auto', width: '100%' }}>
          <Routes>
            <Route path="/" element={<Checkers />} />
            <Route path="/checkers" element={<Checkers />} />
            <Route path="/health" element={<Health />} />
          </Routes>
        </main>
      </div>
    </>
  )
}

export default App
