import { renderSVG } from 'uqr'
import type { InstrumentId } from '../../shared/instruments'
import { t } from '../i18n'
import { DEEP, PALE } from '../ui/color'
import { type Refs, setText } from '../ui/dom'
import type { Scene } from './scene'
import type { Hall } from './seating'

/** The name of the orchestra, as the stage draws it. */
export const masthead = () =>
  t.masthead.map(({ word, narrow }) => `<span class="${narrow ? 'narrow' : 'wide'}">${word}</span>`).join(' ')

export const qrCode = (url: string) => renderSVG(url, { ecc: 'M', border: 0, blackColor: DEEP, whiteColor: PALE })

/** Tells the style sheet where the podium is. */
export function placePodium(root: HTMLElement, { cx, cy, podium }: Hall): void {
  root.style.setProperty('--cx', `${cx}px`)
  root.style.setProperty('--cy', `${cy}px`)
  root.style.setProperty('--podium', `${podium}px`)
}

/** Lays the page out for a wide or a tall screen. Returns `true` for a tall one. */
export function orient(root: HTMLElement): boolean {
  // From the whole page. The scene alone shrinks when someone plays beside it: it would dither forever.
  const portrait = root.clientWidth < root.clientHeight * 1.05
  root.classList.toggle('is-portrait', portrait)
  return portrait
}

/** Lets the mouse take the instruments of the scene. */
export function pickOn(scene: Scene, pick: (id: InstrumentId) => void): void {
  const { canvas } = scene
  const under = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect()
    return scene.instrumentAt(e.clientX - r.left, e.clientY - r.top)
  }
  canvas.addEventListener('pointermove', (e) => {
    scene.hover = e.pointerType === 'mouse' ? under(e) : null
    canvas.style.cursor = scene.hover ? 'pointer' : ''
    canvas.title = scene.hover ? t.stage.playThe(t.instruments[scene.hover].the) : ''
  })
  canvas.addEventListener('pointerleave', () => (scene.hover = null))
  canvas.addEventListener('click', (e) => {
    const id = under(e)
    if (id) pick(id)
  })
}

/** Makes `button` share the address of the room. Where the clipboard is out of reach, `plain` spells it out. */
export function shareOn(button: HTMLElement, url: string, plain: Element): void {
  button.onclick = async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: t.name, url })
      else {
        await navigator.clipboard.writeText(url)
        setText(button, t.stage.copied)
        setTimeout(() => setText(button, t.stage.text.share), 1800)
      }
    } catch {
      setText(plain, url)
    }
  }
}

export function fullScreenOn($: Refs): void {
  $('full').onclick = () =>
    document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  $('full').hidden = !document.fullscreenEnabled
}
