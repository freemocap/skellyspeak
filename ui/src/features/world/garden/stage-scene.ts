import { hash2, noise2 } from '../../../domain/world/noise'
import { bytesIn, css, letGo, sheetOf } from '../art/canvas'
import { BED, BULBS, bedOf, bulbsOf, gardenLand, glowOf, littleOf, stakeOf, windowsOf, type Plot } from '../art/garden'
import { bramblesOf, type Bramble } from '../art/garden-hedge'
import { MOON, SKIES, SUN, cloudOf, moonOf, skyOf, starsOf, sunOf } from '../art/garden-sky'
import { ACCENTS, CLEAR, RAMPS, color, mix } from '../art/palette'
import { at, crop, put, stamp, type Sprite } from '../art/pixels'
import { GROUND, HOURS, lightAt, litGround, litSprite, type Daylight, type Hour, type Lamp } from './stage-light'
import type { Specks } from './stage-specks'
import type { Store } from './stage-store'

/** Everything that is there before anybody moves: the sky with the moon that is the clock of the night, the hills, the lawn, and the brambles
 * at the end of the rows. It is painted once for each hour, and what is between two hours is one laid over the other. */

export interface Scene {
  /** Lays it out anew. `beds` is whether there is one in each row, as at night. */
  lay: (plot: Plot, beds: boolean) => void
  /** `clock` goes from 0 to 1 while the night does. */
  step: (seconds: number, clock: number) => void
  /** The brambles of a row shake, because somebody comes out of them. */
  rustle: (row: number, much: number) => void
  /** A small flower comes up here, and stays for the night. */
  sow: (x: number, y: number, seed: number) => void
  sky: (paper: CanvasRenderingContext2D) => void
  land: (paper: CanvasRenderingContext2D) => void
  /** What stands in a row behind whoever goes along it, or before them. */
  row: (paper: CanvasRenderingContext2D, nth: number, before: boolean) => void
  /** Small lights in the air, dew, and the first beams of the sun. */
  air: (paper: CanvasRenderingContext2D) => void
  bytes: () => number
  clear: () => void
}

/** How far the light of the small lamps reaches, and of a bulb on the fence. */
const [STAKE, BULB] = [40, 8]
/** One firefly for a square of so many pixels, and so many small flowers at most. */
const [FLIES, SOWN] = [90, 48]
const STARLIGHT = css(RAMPS.white[5])

export function createScene({ store, specks, daylight, still }: { store: Store; specks: Specks; daylight: Daylight; still: boolean }): Scene {
  let plot: Plot = { width: 1, height: 1, sky: 1, rows: [], apart: 1, bed: 0, hedge: 0 }
  let [beds, raw]: [boolean, Sprite | null] = [false, null]
  const painted = new Map<string, HTMLCanvasElement>()
  /** What is painted while there is time for it, so that nobody waits for an hour when it comes. */
  let soon: (() => void)[] = []
  let brambles: Bramble[] = [], stars: ReturnType<typeof starsOf> = [], shakes: number[] = []
  let [clock, along] = [0, 0]
  let sown: { x: number; y: number; seed: number; age: number }[] = []
  /** Who looks out of the dark now and then: where, and for how long yet. */
  let peeps = { x: 0, y: 0, left: 0, next: 2 }

  /** How dark it is, from 0 by day to 1 at night. */
  const dark = () => { const { hour } = daylight; return hour < 1 ? hour : hour > 2.2 ? Math.max(0, 1 - (hour - 2.2) / 0.6) : 1 }

  function lands(of: Hour): HTMLCanvasElement {
    const known = painted.get(of)
    if (known) return known
    if (!raw) { raw = gardenLand(plot, beds); if (beds) for (const foot of plot.rows) stamp(raw, bedOf(), plot.bed - BED.width / 2, foot - 13) }
    const shines = of === 'night' || of === 'deep' ? 1 : of === 'dusk' ? 0.45 : 0
    const lamps: Lamp[] = shines === 0 ? []
      : [
        ...bulbsOf(plot).map(({ x, y }) => ({ x, y, reach: BULB, much: shines * 0.55 })),
        ...(beds ? plot.rows.map(foot => ({ x: plot.bed - 22, y: foot - 3, reach: STAKE, much: shines * 0.8 })) : []),
      ]
    const art = litGround(raw, GROUND[of], lamps)
    if (shines > 0) {
      for (const { x, y, nth } of bulbsOf(plot)) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        put(art, x + a, y + b, a + b === 0 ? ACCENTS.windowHot : BULBS[nth % BULBS.length])
      }
      for (const { x, y } of windowsOf(plot)) { put(art, x, y, ACCENTS.windowHot); put(art, x, y + 1, ACCENTS.windowGlow) }
    }
    const made = sheetOf(art)
    painted.set(of, made)
    return made
  }
  function skies(of: Hour): HTMLCanvasElement {
    const name = `sky ${of}`, known = painted.get(name)
    if (known) return known
    const art = skyOf(plot.width, plot.sky + 2, SKIES[of])
    if (of === 'night' || of === 'deep') for (const { x, y, bright, nth } of stars) if (bright < 2) {
      put(art, x, y, mix(at(art, x, y), nth % 7 === 0 ? RAMPS.gold[5] : RAMPS.white[5], bright === 1 ? 0.68 : 0.36))
    }
    const made = sheetOf(art)
    painted.set(name, made)
    return made
  }
  /** One hour, and over it as much of the next one as has come. */
  function both(paper: CanvasRenderingContext2D, of: (hour: Hour) => HTMLCanvasElement): void {
    const from = Math.max(0, Math.min(HOURS.length - 2, Math.floor(daylight.hour))), share = daylight.hour - from
    if (share < 0.99) paper.drawImage(of(HOURS[from]), 0, 0)
    if (share > 0.01) { paper.globalAlpha = Math.min(1, share); paper.drawImage(of(HOURS[from + 1]), 0, 0); paper.globalAlpha = 1 }
  }

  /** Half of most brambles is outside of the picture, and is left out. */
  const seen = (whole: Sprite, left: number) => crop(whole, 0, 0, Math.min(whole.width, Math.max(1, plot.width - left + 3)), whole.height)
  const beams = () => {
    const known = painted.get('beams')
    if (known) return known
    const made = sheetOf(beamsOf(plot.width, plot.height, plot.sky))
    painted.set('beams', made)
    return made
  }
  const over = (paper: CanvasRenderingContext2D, name: string, size: number, tone: number, most: number, x: number, y: number, much: number) => {
    const glow = store.get(`glow ${name}`, () => ({ art: glowOf(size, tone, most) })).art
    paper.globalAlpha = much; paper.globalCompositeOperation = 'lighter'
    paper.drawImage(glow, Math.round(x) - size, Math.round(y) - size)
    paper.globalAlpha = 1; paper.globalCompositeOperation = 'source-over'
  }

  return {
    lay(next, withBeds) {
      sown = []
      // It takes a while to paint all of it, and there is no need to if everything is where it was.
      if (painted.size > 0 && beds === withBeds && String(Object.values(plot)) === String(Object.values(next))) return
      plot = next; beds = withBeds; raw = null
      letGo(...painted.values()); painted.clear()
      brambles = bramblesOf(plot); stars = starsOf(plot.width, plot.sky); shakes = plot.rows.map(() => 0)
      soon = beds ? [...HOURS.flatMap(hour => [() => { lands(hour) }, () => { skies(hour) }]), () => { beams() }] : []
    },
    step(dt, share) {
      clock += dt; along = share
      soon.shift()?.()
      for (const one of sown) one.age += dt
      shakes = shakes.map(much => Math.max(0, much - dt * 1.6))
      if ((peeps.left -= dt) < 0 && (peeps.next -= dt) < 0 && plot.rows.length > 0) {
        const row = plot.rows[Math.floor(Math.random() * plot.rows.length)]
        peeps = { x: plot.width - 9 - Math.random() * plot.hedge * 0.5, y: row - 12 - Math.random() * 14, left: 1.8, next: 1.5 + Math.random() * 4 }
      }
    },
    rustle(row, much) {
      const nth = Math.max(0, Math.min(shakes.length - 1, Math.round(row)))
      if (still || shakes[nth] === undefined) return
      shakes[nth] = Math.max(shakes[nth], much)
      const { width, hedge, rows } = plot
      specks.letters(width - hedge * 0.8, rows[nth] - 30, rows[nth], 1 + Math.round(much), nth * 5 + Math.floor(clock))
      specks.crumbs(width - hedge * 0.8, rows[nth] - 24, rows[nth], 4 + Math.round(much * 4), [RAMPS.bramble[3], RAMPS.bramble[4], RAMPS.leaf[1]])
    },
    sky(paper) {
      both(paper, skies)
      const { width, sky } = plot, { hour } = daylight, night = dark()
      if (night > 0) for (const { x, y, bright, nth } of stars) {
        // The others are painted into the sky.
        if (bright < 2) continue
        const twinkles = still ? 1 : 0.6 + 0.4 * Math.sin(clock * (1.3 + (nth % 5) * 0.5) + nth)
        paper.fillStyle = STARLIGHT; paper.globalAlpha = night * twinkles; paper.fillRect(x, y, 1, 1)
        if (twinkles > 0.8) { paper.globalAlpha = night * 0.4; paper.fillRect(x - 1, y, 3, 1); paper.fillRect(x, y - 1, 1, 3) }
      }
      paper.globalAlpha = 1
      if (hour < 2.7) {
        // It rises at the left, and has gone behind the brambles when the king comes.
        const x = Math.round(width * (0.07 + along * 0.86)), y = Math.round(sky * 1.02 - Math.sin(Math.min(1, along) * Math.PI) * sky * 0.76)
        over(paper, 'moon', 44, color('9fb4ff'), 0.34, x, y, Math.max(0.3, night))
        paper.drawImage(store.get('moon', () => ({ art: moonOf() })).art, x - (MOON >> 1), y - (MOON >> 1))
      } else {
        const up = Math.min(1, (hour - 2.7) / 1.3), x = Math.round(width * (0.13 + up * 0.05)), y = Math.round(sky * 1.12 - (1 - (1 - up) ** 2) * sky * 0.78)
        over(paper, 'sun', 52, color('ffb060'), 0.5, x, y, 1 - up * 0.45)
        paper.drawImage(store.get('sun', () => ({ art: sunOf() })).art, x - (SUN >> 1), y - (SUN >> 1))
      }
      const light = lightAt(GROUND, daylight.hour)
      for (let nth = 0; nth < 3; nth += 1) {
        const { art } = store.lit(`cloud ${nth}`, daylight.name, () => ({ art: cloudOf(nth + 2) }), made => litSprite(made, light)), wide = width + 120
        const x = Math.round((hash2(nth, 3, 5) * wide + clock * (1.4 + nth * 0.8)) % wide - 90), y = Math.round(sky * (0.1 + nth * 0.16))
        paper.globalAlpha = 0.45 + (1 - night) * 0.5; paper.drawImage(art, x, y); paper.globalAlpha = 1
      }
    },
    sow(x, y, seed) { if (sown.length < SOWN) sown.push({ x: Math.round(x), y: Math.round(y), seed, age: still ? 9 : 0 }) },
    land(paper) {
      both(paper, lands)
      for (const { x, y, seed, age } of sown) {
        const { art } = store.lit(`sown ${seed % 12}`, daylight.name, () => ({ art: littleOf(seed) }), made => litSprite(made, daylight.folk))
        const up = age > 0.9 ? 1 : Math.min(1.25, age / 0.5) - Math.max(0, age - 0.62) * 0.9
        const high = Math.max(1, Math.round(art.height * up))
        paper.drawImage(art, 0, 0, art.width, art.height, x - (art.width >> 1), y - high, art.width, high)
      }
    },
    row(paper, nth, before) {
      const much = shakes[nth] ?? 0
      for (const { row, before: front, x, foot, prop: { art, glow, anchor } } of brambles) {
        if (row !== nth || front !== before) continue
        const lean = much > 0 ? Math.round(Math.sin(clock * 44 + row) * much * 2) : Math.round(Math.sin(clock * 0.9 + row * 2 + (front ? 1 : 0)) * 0.7)
        const [left, top] = [x - anchor.x, foot - anchor.y]
        const { art: bush } = store.lit(
          `bramble ${row} ${front}`, daylight.name, () => ({ art: seen(art, left) }),
          made => shining(litSprite(made, daylight.folk), glow && seen(glow, left), dark() * 0.55)
        )
        const low = Math.round(bush.height * 0.55)
        // Its foot stays where it is.
        if (still || lean === 0) paper.drawImage(bush, left, top)
        else {
          paper.drawImage(bush, 0, 0, bush.width, low, left + lean, top, bush.width, low)
          paper.drawImage(bush, 0, low, bush.width, bush.height - low, left, top + low, bush.width, bush.height - low)
        }
      }
      if (before || !beds) return
      const shines = dark() > 0.3
      const stake = store.get(`stake ${shines} ${daylight.name}`, () => ({ art: shines ? stakeOf(true) : litSprite(stakeOf(false), daylight.folk) })).art
      const foot = plot.rows[nth]
      paper.drawImage(stake, plot.bed - 31, foot - 15)
      if (shines) over(paper, 'stake', 12, color('ffc060'), 0.5, plot.bed - 27, foot - 9, dark() * (0.8 + 0.2 * Math.sin(clock * 7 + nth * 3)))
    },
    air(paper) {
      const { width, height, sky } = plot, night = dark(), { hour } = daylight
      if (night > 0.2 && peeps.left > 0 && peeps.left < 1.6 && !(peeps.left > 0.7 && peeps.left < 0.82)) {
        paper.fillStyle = css(RAMPS.gold[5])
        for (const x of [0, 5]) { paper.fillRect(Math.round(peeps.x) + x, Math.round(peeps.y), 3, 2); }
        paper.fillStyle = css(RAMPS.black[0])
        for (const x of [0, 5]) paper.fillRect(Math.round(peeps.x) + x, Math.round(peeps.y), 1, 2)
      }
      if (night > 0.05) for (let nth = 0; nth < Math.round(width * height / (FLIES * FLIES)); nth += 1) {
        const [t, own] = [still ? 0 : clock * 0.16 + nth * 7, hash2(nth, 1, 13)]
        const x = noise2(t, nth * 3, 21) * width * 1.1 - width * 0.05, y = sky - 4 + noise2(t * 0.8, nth * 3, 22) * (height - sky)
        const shine = Math.max(0, Math.sin(clock * (0.9 + own) + own * 9)) ** 1.6 * night
        if (shine < 0.08) continue
        over(paper, 'fly', 6, color('d8ff6a'), 0.55, x, y, shine)
        paper.fillStyle = css(shine > 0.5 ? RAMPS.gold[5] : RAMPS.leaf[4]); paper.globalAlpha = Math.min(1, shine * 1.6)
        paper.fillRect(Math.round(x), Math.round(y), 1, 1); paper.globalAlpha = 1
      }
      // The sun comes in low, from the left, and everything is wet.
      const dawn = hour > 2.5 ? Math.max(0, 1 - Math.abs(hour - 3.1) / 0.75) : 0
      if (dawn <= 0) return
      paper.globalAlpha = dawn * 0.8; paper.globalCompositeOperation = 'lighter'; paper.drawImage(beams(), 0, 0)
      paper.globalAlpha = 1; paper.globalCompositeOperation = 'source-over'
      paper.fillStyle = css(RAMPS.white[5])
      for (let nth = 0; nth < width / 7; nth += 1) {
        const glint = Math.sin(clock * 3.4 + nth * 2.3)
        if (glint < 0.72) continue
        const [x, y] = [Math.floor(hash2(nth, 5, 17) * width), sky + 6 + Math.floor(hash2(nth, 6, 17) * (height - sky - 10))]
        paper.fillRect(x, y, 1, 1)
        if (glint > 0.93) { paper.globalAlpha = 0.6; paper.fillRect(x - 1, y, 3, 1); paper.fillRect(x, y - 1, 1, 3); paper.globalAlpha = 1 }
      }
    },
    bytes: () => bytesIn(...painted.values()),
    clear() { letGo(...painted.values()); painted.clear(); raw = null; soon = [] },
  }
}

/** The letters in a bramble go on being seen in the dark. */
function shining(bush: Sprite, letters: Sprite | null, much: number): Sprite {
  if (letters && much > 0) letters.data.forEach((tone, n) => { if (tone !== CLEAR) bush.data[n] = mix(bush.data[n], tone, much) })
  return bush
}
/** The first beams of the sun over the lawn. */
function beamsOf(width: number, height: number, sky: number): Sprite {
  const [x0, y0] = [width * 0.14, sky * 0.5], tone = color('ff9a50') & 0xffffff
  const art = { width, height, data: new Uint32Array(width * height) }, dots = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const [a, b] = [x - x0, y - y0], out = Math.hypot(a, b * 1.3) / width, way = Math.atan2(b, a)
    const beam = 0.45 + 0.55 * Math.max(0, Math.sin(way * 19 + noise2(way * 6, 3, 9) * 5))
    const step = Math.floor(Math.max(0, 1 - out * 1.15) * beam * 5 + dots[(y & 3) * 4 + (x & 3)] / 16) / 5
    if (step > 0 && y > sky - 30) art.data[y * width + x] = ((Math.round(step * 62) << 24) | tone) >>> 0
  }
  return art
}
