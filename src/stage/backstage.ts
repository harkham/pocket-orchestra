import { instrument } from '../../shared/instruments'
import type { AudioEngine } from '../audio/engine'
import { decimal, t } from '../i18n'
import type { Session } from '../net/session'

/** What the stage calls a musician who plays on its own screen. */
export const HERE = 'here-'

/** Kept out of the part refreshed every second: a link must be able to hold the focus. */
export const colophon = () =>
  `Version ${__VERSION__}${__COMMIT__ && ` (${__COMMIT__})`}${
    __REPOSITORY__ && ` <a href="${__REPOSITORY__}">${t.backstage.source}</a>`
  }`

const ms = (v: number) => (Number.isFinite(v) ? `${decimal(v)}\u00a0ms` : '…')
const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)

/** Behind the scenes: what synchronization measures, live. */
export function backstage(session: Session, engine: AudioEngine, online: boolean): string {
  const { clock } = session
  const words = t.backstage
  const within = (v: number) => words.within(ms(v))
  const rows = session.musicians
    .map((m) => {
      const here = m.id.startsWith(HERE)
      return `<tr style="--ink:${instrument(m.instrument).color}">
        <th scope="row">${escapeHtml(m.name)}</th><td>${t.instruments[m.instrument].label}</td>
        <td>${here ? words.thisScreen : ms(m.rtt)}</td><td>${here ? '' : within(m.err)}</td>
        <td>${m.afar ? words.afar : m.trim ? ms(m.trim) : words.untuned}</td></tr>`
    })
    .join('')
  const pts = clock.points
  const best = clock.rtt
  const last = pts.at(-1)?.at ?? 0
  const first = Math.min(last - 20000, pts[0]?.at ?? 0)
  const center = clock.toRoom(last) - last
  const reach = Math.max(2, ...pts.map((p) => Math.abs(p.offset - center)))
  const dots = pts
    .map((p) => {
      const x = 6 + ((p.at - first) / (last - first || 1)) * 288
      const y = 40 - ((p.offset - center) / reach) * 32
      const counts = p.rtt <= best * 1.3 + 0.5
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${counts ? 3.6 : 2}" opacity="${counts ? 1 : 0.45}"/>`
    })
    .join('')
  return `
    <h2>${words.title}</h2>
    <p>${online ? words.online : words.solo}</p>
    <figure>
      <svg viewBox="0 0 300 80" role="img" aria-label="${words.chart}">
        <line x1="0" x2="300" y1="40" y2="40"/>${dots}
      </svg>
      <figcaption>${words.caption(within(reach))}</figcaption>
    </figure>
    <dl>
      <div><dt>${words.roundTrip}</dt><dd>${ms(best)}</dd></div>
      <div><dt>${words.uncertainty}</dt><dd>${within(clock.error)}</dd></div>
      <div><dt>${words.drift}</dt><dd>${decimal(clock.driftPpm)}\u00a0ppm</dd></div>
      <div><dt>${words.delay}</dt><dd>${engine.running ? ms(engine.latency) : words.muted}</dd></div>
    </dl>
    ${rows && `<table><thead><tr>${words.columns.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`}`
}
