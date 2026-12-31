import { hash2 } from '../../../domain/world/noise'
import { bytesIn, css, letGo, sheetOf } from '../art/canvas'
import { SKIES, cloudOf, moonOf, skyOf, starsOf } from '../art/garden-sky'
import { CLEAR, RAMPS, color, mix } from '../art/palette'
import { at, put, sprite, type Sprite } from '../art/pixels'
import { MIDDLE, squareOf, streetOf } from '../art/square'
import { litGround, litSprite, type Light } from '../garden/stage-light'
import type { Layout } from './stage-layout'
import type { SquarePlan } from './stage'

/** The square itself, which is painted once for each size, and what goes on over it: clouds and smoke by day, and stars at night. People
 * are never darker than by day, because what color their shirts are is what the game is about. */

export interface Ground {
  lay: (layout: Layout) => void
  step: (seconds: number) => void
  /** Everything that is behind the people. */
  draw: (paper: CanvasRenderingContext2D) => void
  /** The shade that somebody throws on the ground beside them. */
  shade: (paper: CanvasRenderingContext2D, x: number, edge: number) => void
  /** The face of a step, over those who stand behind its edge. */
  edge: (paper: CanvasRenderingContext2D, row: number) => void
  /** A light behind somebody who has been found, `much` from 0 to 1. */
  bright: (paper: CanvasRenderingContext2D, x: number, y: number, much: number) => void
  bytes: () => number
  clear: () => void
}

/** What is far away is dark and blue at night. The steps are in the light of lamps that stand behind whoever looks. */
const NIGHT: Light = { by: [0.3, 0.4, 0.58], plus: [8, 12, 40] }
const LAMPLIGHT: Light = { by: [0.58, 0.47, 0.46], plus: [16, 8, 18] }
/** So far below the edge of a step people reach while they hop. */
const UNDER = 14
/** How far the light around somebody goes. */
const GLOW = 52
/** How large the shade of somebody is, and how far to the right it falls, because the light comes from the left. */
const SHADE = { width: 72, height: 22, aside: 9 }
/** Smoke rises from a chimney in so many puffs, each of which is there for so long. */
const [PUFFS, LASTS] = [4, 5.2]
/** The houses in the middle, which are seen first. */
const AHEAD = [-1, 0, -2, 1, -3, 2].map(nth => MIDDLE + nth)

export function createGround({ look, seed, night }: SquarePlan, still: boolean): Ground {
  const street = streetOf(look, seed), glow = sheetOf(rays()), shadow = sheetOf(shadeOf(night)), clouds = night ? [] : [2, 3, 4].map(nth => sheetOf(cloudOf(nth))), moon = night ? sheetOf(moonOf()) : null
  let sky: HTMLCanvasElement | null = null, town: HTMLCanvasElement | null = null, layout: Layout | null = null, clock = 0
  let stars: ReturnType<typeof starsOf> = [], chimneys: readonly { x: number; y: number }[] = []
  /** Houses that another size of the picture would show are drawn one at a time before anybody asks for them. */
  const soon = AHEAD.flatMap(nth => [() => { street.house(nth, true) }, () => { street.house(nth, false) }, () => { street.tree(nth) }])

  function lay(next: Layout): void {
    layout = next
    const { width, ground, edges } = next, { town: painted, glow: shines, lamps, smoke } = squareOf(next, look, seed, street), above = skyOf(width, ground + 6, SKIES[night ? 'night' : 'day'])
    chimneys = smoke; stars = night ? starsOf(width, ground) : []
    for (const { x, y, bright } of stars) if (bright < 2) put(above, x, y, mix(at(above, x, y), RAMPS.white[5], bright ? 0.7 : 0.38))
    letGo(sky, town)
    sky = sheetOf(above); town = sheetOf(night ? dark(painted, shines, lamps, ground, edges[0]) : painted)
  }
  function starlight(paper: CanvasRenderingContext2D): void {
    paper.fillStyle = css(RAMPS.white[5])
    for (const { x, y, bright, nth } of stars) {
      // The others are painted into the sky.
      if (bright < 2) continue
      const twinkles = still ? 1 : 0.6 + 0.4 * Math.sin(clock * (1.2 + (nth % 5) * 0.4) + nth)
      paper.globalAlpha = twinkles; paper.fillRect(x, y, 1, 1)
      if (twinkles > 0.8) { paper.globalAlpha = 0.4; paper.fillRect(x - 1, y, 3, 1); paper.fillRect(x, y - 1, 1, 3) }
    }
    paper.globalAlpha = 1
  }
  function puffs(paper: CanvasRenderingContext2D): void {
    paper.fillStyle = css(night ? RAMPS.slate[3] : RAMPS.white[4])
    for (const [nth, { x, y }] of chimneys.entries()) for (let puff = 0; puff < PUFFS; puff += 1) {
      const age = ((still ? 0 : clock / LASTS) + puff / PUFFS + nth * 0.37) % 1, r = Math.round(0.6 + age * 2.6)
      const [px, py] = [Math.round(x + Math.sin(age * 5 + nth) * 2 + age * 8), Math.round(y - 1 - age * 20)]
      paper.globalAlpha = (1 - age) ** 1.4 * (night ? 0.26 : 0.5)
      paper.fillRect(px - r, py - r + 1, r * 2 + 1, r * 2 - 1); paper.fillRect(px - r + 1, py - r, r * 2 - 1, 1); paper.fillRect(px - r + 1, py + r, r * 2 - 1, 1)
    }
    paper.globalAlpha = 1
  }
  return {
    lay,
    step(dt) { clock += dt; soon.shift()?.() },
    draw(paper) {
      if (!sky || !town || !layout) return
      const { width, ground } = layout
      paper.drawImage(sky, 0, 0)
      starlight(paper)
      if (moon) paper.drawImage(moon, Math.round(width * 0.8), Math.round(Math.max(3, ground * 0.1)))
      clouds.forEach((art, nth) => {
        const wide = width + 160, x = (hash2(nth, 3, seed) * wide + (still ? 0 : clock * (1.6 + nth * 0.7))) % wide - 100
        paper.drawImage(art, Math.round(x), Math.round(ground * (0.02 + nth * 0.13)))
      })
      paper.drawImage(town, 0, 0)
      puffs(paper)
    },
    shade(paper, x, edge) { paper.drawImage(shadow, x - (SHADE.width >> 1) + SHADE.aside, edge - SHADE.height) },
    edge(paper, row) {
      if (!town || !layout) return
      const { edges, riser, width, height } = layout, y = edges[row], high = Math.min(Math.max(riser, UNDER), height - y)
      if (high > 0) paper.drawImage(town, 0, y, width, high, 0, y, width, high)
    },
    bright(paper, x, y, much) {
      if (much <= 0) return
      paper.globalAlpha = Math.min(1, much); paper.drawImage(glow, x - GLOW, y - GLOW); paper.globalAlpha = 1
    },
    bytes: () => bytesIn(sky, town, glow, shadow, moon, ...clouds),
    clear() { letGo(sky, town, glow, shadow, moon, ...clouds); sky = town = null },
  }
}

/** The town at night. From where the houses stand to the first step the light gets warmer, and windows and lamps shine by themselves. */
function dark(town: Sprite, shines: Sprite, lamps: readonly { x: number; y: number; reach: number }[], ground: number, first: number): Sprite {
  const far = litGround(town, NIGHT, lamps.map(lamp => ({ ...lamp, much: 0.8 }))), near = litSprite(town, LAMPLIGHT), { width, data } = far
  for (let n = ground * width; n < data.length; n += 1) data[n] = mix(data[n], near.data[n], Math.min(1, (Math.floor(n / width) - ground) / (first - ground)) * 0.92)
  shines.data.forEach((tone, n) => { if (tone !== CLEAR) data[n] = tone })
  return far
}
function shadeOf(night: boolean): Sprite {
  const { width, height } = SHADE, art = sprite(width, height), tone = color('1b1430', night ? 70 : 52)
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (((x + 0.5) / width * 2 - 1) ** 2 + ((height - y) / height) ** 2 < 1) put(art, x, y, tone)
  return art
}
/** Rays of warm light, which are gone before they come to an edge. */
function rays(): Sprite {
  const size = GLOW * 2, art = sprite(size, size), tone = color('ffe070') & 0xffffff
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const [a, b] = [x - GLOW, y - GLOW], beam = 0.7 + 0.3 * Math.sin(Math.atan2(b, a) * 12), much = Math.max(0, 1 - Math.hypot(a, b) / GLOW) * beam
    art.data[y * size + x] = ((Math.round(Math.min(1, Math.floor(much * 10) / 6.4) ** 1.3 * 220) << 24) | tone) >>> 0
  }
  return art
}
