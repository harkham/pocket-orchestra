import { piece } from '../../shared/music/pieces'
import { segmentAt } from '../../shared/transport'
import { languageSwitch, onLanguage, t } from '../i18n'
import type { Session } from '../net/session'
import { Scene } from '../stage/scene'
import { fullScreenOn, masthead, orient, pickOn, placePodium, qrCode, shareOn } from '../stage/set'
import { build, setText } from '../ui/dom'

/** Is there room for the stage beside the instrument? Tablets keep the instrument whole, under the fingers. */
export const seesStage = () => matchMedia('(min-width: 900px) and (min-aspect-ratio: 105/100) and (hover: hover)').matches

/** The stage as a musician sees it from their own computer: everyone who plays, with their instrument beside. */
export function mountVisit(session: Session, code: string, instrument: HTMLElement): HTMLElement {
  const { root, $ } = build<HTMLElement>(`
    <main class="stage is-started is-visit has-guest">
      <canvas data-ref="canvas" aria-hidden="true"></canvas>
      <header class="stage-title"><h1 data-ref="masthead"></h1></header>
      <div class="podium">
        <div class="podium-door">
          <a data-ref="qr" target="_blank" rel="noopener"></a>
          <p><span class="sr" data-ref="codeLabel"></span><strong data-ref="code"></strong></p>
        </div>
      </div>
      <p class="program"><strong data-ref="piece"></strong><small data-ref="composer"></small></p>
      <nav class="tools" data-ref="tools">
        <p class="tagline" data-ref="tagline"></p>
        <p class="count" data-ref="count" role="status"></p>
        <button type="button" data-ref="share"></button>
        <button type="button" data-ref="full"></button>
        <button type="button" data-ref="language"></button>
      </nav>
    </main>`)
  root.append(instrument)

  const scene = new Scene($<HTMLCanvasElement>('canvas'), { now: () => session.now(), state: () => session.state })
  scene.onLayout = (hall) => placePodium(root, hall)
  const sizes = new ResizeObserver(() => {
    const portrait = orient(root)
    // The arcs stop above the words, however many lines they take.
    scene.setFrame({ portrait, top: 26, bottom: Math.max(84, root.clientHeight - $('tools').offsetTop + 14) })
  })
  sizes.observe(root)
  sizes.observe($('tools'))
  pickOn(scene, (id) => session.send({ t: 'swap', instrument: id }))

  const url = location.href
  $<HTMLAnchorElement>('qr').href = url
  $('qr').innerHTML = qrCode(url)
  setText($('code'), code)
  shareOn($('share'), url, $('tagline'))
  fullScreenOn($)

  const showMusicians = () => {
    scene.setMusicians(session.musicians)
    const others = session.musicians.length - 1
    setText($('count'), session.status === 'lost' ? t.stage.lost : others > 0 ? t.stage.withYou(others) : t.stage.onlyYou)
  }
  const showPiece = () => {
    if (!session.state) return
    const { id, composer } = piece(segmentAt(session.state.segments, session.now()).piece)
    setText($('piece'), t.pieces[id])
    setText($('composer'), composer)
  }
  // A change of piece waits for the next bar.
  setInterval(showPiece, 500)
  const speak = () => {
    $('masthead').innerHTML = masthead()
    setText($('tagline'), t.stage.visit)
    setText($('codeLabel'), t.stage.text.codeLabel)
    setText($('share'), t.stage.text.share)
    setText($('full'), t.stage.text.full)
    $('tools').ariaLabel = t.stage.labels.tools
    $('qr').ariaLabel = t.stage.labels.qr
    showMusicians()
    showPiece()
  }
  session.on('musicians', showMusicians)
  session.on('status', showMusicians)
  session.on('strokes', (m) => scene.addStrokes(m.id, m.s))
  languageSwitch($('language'))
  onLanguage(speak)
  speak()
  return root
}
