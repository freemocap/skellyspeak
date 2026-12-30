import { toCanvas } from '../art/canvas'
import { coin } from '../art/icons'
import { crispScale } from '../PixelArt'

const [FLIGHT_MS, APART_MS] = [620, 70]

/** Coins fly from where they were earned to the purse. `landed` is told of the first of them. */
export function flyCoins(host: HTMLElement, from: { x: number; y: number }, to: DOMRect, many: number, landed: () => void): void {
  const size = crispScale(2)
  for (let nth = 0; nth < many; nth += 1) {
    const art = toCanvas(coin(nth)), flying = document.createElement('canvas')
    flying.width = art.width; flying.height = art.height
    flying.className = 'pixel-art gym-coin'
    flying.setAttribute('aria-hidden', 'true')
    flying.getContext('2d')?.drawImage(art, 0, 0)
    Object.assign(flying.style, { width: `${art.width * size}px`, height: `${art.height * size}px`, left: `${from.x}px`, top: `${from.y}px` })
    host.append(flying)
    const [dx, dy, aside] = [to.left + 8 - from.x, to.top + to.height / 2 - from.y - 8, (Math.random() - 0.5) * 80]
    const flight = flying.animate?.([{ transform: 'none' }, { transform: `translate(${aside}px, ${40 + Math.random() * 20}px)`, offset: 0.35 }, { transform: `translate(${dx}px, ${dy}px)` }],
      { duration: FLIGHT_MS, delay: nth * APART_MS, easing: 'cubic-bezier(.4,.1,.5,1)', fill: 'backwards' })
    const done = () => { flying.remove(); if (nth === 0) landed() }
    if (flight) flight.onfinish = flight.oncancel = done; else done()
  }
}
