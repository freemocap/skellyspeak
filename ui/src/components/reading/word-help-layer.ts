import { supportsPopover } from '../controls/popover-support'
import { readingLayerOrigin } from './reading-layer'

/** Keep touch word help outside message clipping and software WebView fixed layers. */
export function wordHelpLayer(anchor: HTMLElement | null) {
  const touch = anchor !== null && (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)
  return { popover: !touch && supportsPopover(), host: anchor?.closest('dialog[open]') ?? document.body }
}

export function positionWordHelp(card: HTMLElement, word: HTMLElement) {
  const viewport = window.visualViewport
  // A dialog cuts off whatever goes over its edges, so in there the card has only the room that is in both.
  const around = card.hasAttribute('popover') ? undefined : card.closest('dialog')?.getBoundingClientRect()
  const left = Math.max(viewport?.offsetLeft ?? 0, around?.left ?? 0), top = Math.max(viewport?.offsetTop ?? 0, around?.top ?? 0)
  const width = Math.min((viewport?.offsetLeft ?? 0) + (viewport?.width ?? window.innerWidth), around?.right ?? Infinity) - left
  const height = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight), around?.bottom ?? Infinity) - top
  card.style.maxWidth = `${Math.max(0, Math.min(320, width - 16))}px`
  card.style.maxHeight = `${Math.max(0, height - 16)}px`
  const style = getComputedStyle(word)
  for (const name of ['--reading-scale', '--script-scale']) card.style.setProperty(name, style.getPropertyValue(name))
  const box = word.getBoundingClientRect(), size = card.getBoundingClientRect()
  const origin = card.hasAttribute('popover') ? { left: 0, top: 0 } : readingLayerOrigin(card.parentElement ?? document.body)
  const start = getComputedStyle(word).direction === 'rtl' ? box.right - size.width : box.left
  card.style.left = `${Math.max(left + 8, Math.min(start, left + width - size.width - 8)) - origin.left}px`
  const above = box.top - size.height - 4
  card.style.top = `${Math.max(top + 8, Math.min(above >= top + 8 ? above : box.bottom + 4, top + height - size.height - 8)) - origin.top}px`
}
