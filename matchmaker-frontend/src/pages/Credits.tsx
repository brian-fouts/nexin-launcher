// Credits: where every asset in our games came from.
import { CREDITS } from './creditsData'
import './menagerie.css'

export default function Credits() {
  return (
    <div className="mng">
      <div className="mng-head">
        <h1>Credits</h1>
        <p>The art, models, textures and sounds in our games, and who made them. Thank you.</p>
      </div>
      {CREDITS.map((s) => (
        <section key={s.title} className="crd-section">
          <h2>{s.title}</h2>
          <table className="crd-table">
            <thead><tr><th>What</th><th>By</th><th>License</th><th>Used in</th></tr></thead>
            <tbody>
              {s.items.map((c) => (
                <tr key={c.what + c.url}>
                  <td><a href={c.url} target="_blank" rel="noreferrer">{c.what}</a>{c.note && <small>{c.note}</small>}</td>
                  <td>{c.by}</td>
                  <td>{c.licenseUrl ? <a href={c.licenseUrl} target="_blank" rel="noreferrer">{c.license}</a> : c.license}</td>
                  <td>{c.usedIn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  )
}
