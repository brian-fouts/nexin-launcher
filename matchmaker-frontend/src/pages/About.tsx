// About Nexin (owner feedback 59069728 + 962f928a, 2026-12-19): who runs Nexin, what it is, where to find us.
import './menagerie.css'

export const ABOUT_LINKS = [
  { label: 'Join us on Discord', url: 'https://discord.gg/WE38FBn2kv' },
  { label: 'Follow Nexin on Facebook', url: 'https://www.facebook.com/NexInQ/' },
] as const

export default function About() {
  return (
    <div className="mng">
      <div className="mng-head">
        <h1>About Nexin</h1>
        <p>
          Nexin is a game platform built and run by TpsReports. It brings together three kinds of games: old
          favourites brought back to life for the nostalgia, fresh takes on the classics, and a few originals you
          won't find anywhere else.
        </p>
      </div>
      <section className="crd-section">
        <h2>Find us</h2>
        <ul className="about-links">
          {ABOUT_LINKS.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="noreferrer">{l.label}</a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
