import { countsFor } from '../../../platform/diagnostics/resources'
import { caseOf } from '../art/beetles'
import { bytesIn, css, letGo } from '../art/canvas'
import type { Plot } from '../art/garden'
import { RAMPS } from '../art/palette'
import { seen as seenAt, type View } from '../art/skeleton'
import type { Spot } from '../art/solid'
import type { Noise } from './cartoon'
import { STANDS, createGardener, type Tool } from './gardener'
import type { Night, NightEvent } from './night'
import { createBeds, type Mode, type Shown } from './stage-beds'
import { createBugs } from './stage-bugs'
import { MORNING, createCartoons } from './stage-cartoon'
import { createFlock } from './stage-flock'
import { createHim } from './stage-him'
import { DAY, createDaylight, lit, litSprite, thinned } from './stage-light'
import { createScene } from './stage-scene'
import { createSigns } from './stage-signs'
import { createSpecks } from './stage-specks'
import { createStore } from './stage-store'
import { GOLDEN, createTools } from './stage-tools'
import { createWords } from './stage-words'

/** The garden as somebody sees it who grows words in it: Skelly at the left with whatever he holds, a bed in each row, and Babel brambles at
 * the right, which the beetles come out of. It is drawn in whole pixels, as large as they can be while all of it fits. What happens in it is
 * decided by the night (`night.ts`), which is read anew for every picture. */

export type { Tool } from './gardener'
export type { Shown } from './stage-beds'
export { lastsFor, momentsOf } from './stage-cartoon'
export type { Moment, Noise } from './cartoon'

export interface GardenStage {
  /** For how many rows there is room now. */
  rows: () => number
  /** The garden by day, with everything that grows in it. */
  day: (plants: readonly Shown[]) => void
  /** From now on this night is drawn, with a bed for each of its rows. */
  night: (night: Night, beds: readonly Shown[]) => void
  /** Calm watering: one plant in a large pot before him, and the others in a row. */
  pots: (plants: readonly Shown[], at: number) => void
  tell: (event: NightEvent) => void
  hold: (tool: Tool) => void
  /** Whom he looks at and aims at. */
  aim: (bug: number | null) => void
  speak: (on: boolean) => void
  /** What he says flies out of the megaphone, to the beetle of the next hit. */
  says: (text: string) => void
  /** What he said last has hit nobody. */
  falls: () => void
  /** Done when the water has come to the plant. */
  pour: (power: number) => Promise<void>
  /** A plant of the view that is shown grows to this step. */
  grow: (nth: number, step: number) => Promise<void>
  /** Its flower is picked, and it is a bud again. */
  pluck: (nth: number) => Promise<void>
  /** A butterfly comes to the plant that is being watered, and stays. */
  visits: (nth: number) => void
  /** A small scene without a word, another one for each number. Done when its light is out, and at once where nothing moves. `hears` is told
   * of every noise at the moment when it is made; `momentsOf` knows all of them beforehand. */
  interlude: (nth: number, hears?: (kind: Noise) => void) => Promise<void>
  /** Cuts it short, wherever it is. */
  skip: () => void
  /** The sign for one of the words on its back. It is moved along with it, by its transform. */
  tag: (bug: number, word: number, element: HTMLElement | null) => void
  /** Which beetle is at this place of the page. */
  hit: (x: number, y: number) => { bug: number; word: number } | null
  plantAt: (x: number, y: number) => number | null
  /** Where something is on the page, for what flies from there. */
  spot: (of: { bug: number } | { plant: number } | 'him') => { x: number; y: number }
  setActive: (active: boolean) => void
  resize: () => void
  dispose: () => void
}
/** The same for whoever goes through it by hand, picture by picture. */
export interface Garden extends GardenStage { step: (seconds: number) => void }
interface How {
  still: boolean
  loud: () => number
  /** Called once before every picture, with the time since the last one. */
  onTick: (seconds: number) => void
}

/** So many pixels of its own have to fit at least: on a computer, on a phone, and on a computer while a small scene is played or he waters
 * his pots, which one looks at from closer by. */
const LEAST = { wide: { width: 470, height: 186 }, narrow: { width: 188, height: 215 }, scene: { width: 330, height: 186 }, pots: { width: 330, height: 122 } }
const NARROW = 700
/** How far the rows are from one another, in CSS pixels, and how much there is over them at least. */
const ROW = { best: 98, most: 122, least: 74 }
const skyFor = (high: number) => Math.max(54, high * 0.15)
/** How large he is, in pixels to the meter. */
const TALL = { wide: 132, narrow: 110 }
/** For so long nothing moves when something lands on a beetle, and so long a picture lasts at most. */
const [HOLD, LONGEST] = [0.05, 0.1]
/** Half of what a thumb covers, in CSS pixels. */
const FINGER = 24
/** Something is aimed at so far below the top of a shell. */
const UNDER = 6
interface Place { x: number; y: number }

export function createGardenStage(canvas: HTMLCanvasElement, how: How): GardenStage {
  return createGarden(canvas, how)
}

/** `byHand` leaves it to whoever has it to go on with `step`. */
export function createGarden(canvas: HTMLCanvasElement, { still, loud, onTick, byHand = false }: How & { byHand?: boolean }): Garden {
  const paper = canvas.getContext('2d')
  let size = { width: 1, height: 1, unit: 1, wide: 1, high: 1 }
  let plot: Plot = { width: 1, height: 1, sky: 0, rows: [0], apart: 1, bed: 0, hedge: 0 }
  let view: View = { x: 0, y: 0, scale: 100 }
  let [active, gone, frame, last, clock, held, shakes] = [true, false, 0, 0, 0, 0, 0]
  let mode: Mode = 'day', night: Night | null = null, tool: Tool = 'slingshot'
  let [aimed, moods, speaks, morning]: [number | null, number, boolean, boolean] = [null, 0, false, false]
  let woods = { light: '', dark: '' }
  let glanced: { at: number | null; left: number } = { at: null, left: 0 }
  /** Who waits for something to be over. */
  let waiting: { left: number; done: () => void }[] = []

  const store = createStore(460), daylight = createDaylight(DAY), signs = createSigns(still)
  const specks = createSpecks(still, (kind, seed, step, gone) => store.lit(
    `case ${kind} ${seed} ${step & 15}`, `${gone} ${daylight.name}`, () => caseOf(kind, seed, step / 8 * Math.PI),
    art => thinned(litSprite(art, daylight.folk), gone)
  ))
  const scene = createScene({ store, specks, daylight, still }), flock = createFlock({ still, store, daylight })
  const beds = createBeds({ still, store, specks, daylight })
  const bugs = createBugs({
    plot: () => plot, daylight, store, specks, still,
    thumps() { if (!still) shakes = Math.max(shakes, 1.2) },
    opens(bug, x, y) {
      const king = bug.kind === 'king'
      flock.joins(x, y, bug.id, king); specks.sparks(x, y, king ? 70 : bug.kind === 'gold' ? 26 : 10, king ? 150 : 62)
      // Something flowers where it has been.
      for (let nth = 0; nth < (king ? 9 : bug.kind === 'gold' ? 3 : 1); nth += 1) {
        const aside = king ? (nth - 4) * 13 : nth * 9 - 6 + (bug.id % 5) * 2
        scene.sow(x + aside, (bugs.find(bug.id)?.foot ?? y) - 1 + ((nth * 5 + bug.id * 3) % 7), bug.id + nth)
      }
      if (!king) return
      specks.letters(x, y, y + 60, 34, bug.id, 2.6)
      specks.one({ kind: 'crown', x: x - 48, y: y - 6, dx: -26, dy: -150, floor: y + 40 })
      if (!still) shakes = 2.4
    },
    lifts: bug => flock.lifts(bug.id),
  })
  const words = createWords(() => getComputedStyle(canvas).fontFamily || 'sans-serif', still)
  const gardener = createGardener({ still, near: () => size.wide < NARROW, loud })
  const cartoons = createCartoons({
    plot: () => plot, store, specks, daylight, scene, gardener, him: at => seenOf(at), meters: at => inMeters(at),
    shake(much) { shakes = Math.max(shakes, much) }, sets,
  })
  /** Where he stands, or has been pushed to. */
  const pushed = (): View => { const { x, y } = cartoons.moved; return x === 0 && y === 0 ? view : { ...view, x: view.x + x, y: view.y + y } }
  const him = createHim({ gardener, view: pushed, size: () => size, daylight, store, alone: () => cartoons.on })
  const tools = createTools({
    still, store, specks, gardener, beds, seen: at => seenOf(at), target: bug => target(bug), startle: bugs.startle,
    idles: () => mode === 'day' && !cartoons.on,
  })
  const release = countsFor('garden', () => bytesIn(canvas) + him.bytes() + scene.bytes() + store.bytes() + words.bytes())

  // --- Where everything is ---

  function rowsFor(wide: number, high: number): number {
    const room = high - skyFor(high)
    let many = wide < NARROW ? 4 : Math.max(4, Math.min(6, Math.round(room / ROW.best)))
    while (many > 2 && room / many < ROW.least) many -= 1
    return many
  }
  function resize(anew = false): void {
    const ratio = window.devicePixelRatio || 1, [wide, high] = [canvas.clientWidth, canvas.clientHeight]
    if (wide < 2 || high < 2) return
    const narrow = wide < NARROW, least = narrow ? LEAST.narrow : morning ? LEAST.scene : mode === 'pots' ? LEAST.pots : LEAST.wide
    const scale = Math.max(1, Math.floor(Math.min(wide * ratio / least.width, high * ratio / least.height)))
    const [width, height, unit] = [Math.ceil(wide * ratio / scale), Math.ceil(high * ratio / scale), scale / ratio]
    const same = width === size.width && height === size.height && unit === size.unit
    if (same && !anew) return
    size = { width, height, unit, wide, high }
    if (!same) { canvas.width = width; canvas.height = height }
    // A night that has begun keeps the rows that it has.
    const many = night?.lanes ?? rowsFor(wide, high), apart = Math.min(ROW.most, (high - skyFor(high)) / many) / unit
    const sky = Math.round(height - many * apart - 3), tall = Math.min(narrow ? TALL.narrow : TALL.wide, (height - 14) / 1.25)
    const { stands } = cartoons, usual = narrow ? 20 : 76
    view = { x: stands === null ? usual : Math.round(width * stands), y: 0, scale: tall }
    plot = {
      width, height, sky, apart, rows: Array.from({ length: many }, (_, nth) => Math.round(sky + (nth + 0.84) * apart)),
      bed: Math.round(usual + (narrow ? 0.46 : 0.78) * tall), hedge: narrow ? 18 : 32,
    }
    lay(); draw()
  }
  function lay(): void {
    // On a phone the small pots stand before his feet.
    view = { ...view, y: Math.round(size.height - 10 - STANDS * view.scale) - (mode === 'pots' && size.wide < NARROW ? 26 : 0) }
    him.again(); scene.lay(plot, mode === 'night')
    const { x, y, scale } = view
    beds.lay(plot, { right: Math.round(x + 0.44 * scale), top: Math.round(y - 0.46 * scale), pot: Math.round(x + 1.04 * scale) }, size.wide < NARROW)
  }
  const inPage = ({ x, y }: Place): Place => {
    const { left, top } = canvas.getBoundingClientRect()
    return { x: left + x * size.unit, y: top + y * size.unit }
  }
  const inPicture = (x: number, y: number): Place => {
    const { left, top } = canvas.getBoundingClientRect()
    return { x: (x - left) / size.unit, y: (y - top) / size.unit }
  }
  const inMeters = ({ x, y }: Place): Spot => [(x - view.x) / view.scale, (view.y - y) / view.scale, 0]
  const seenOf = (at: Spot): Place => { const [x, y] = seenAt(pushed(), at); return { x, y } }
  /** Where something hits a beetle: high on its shell. */
  const target = (id: number): Place | null => { const one = bugs.find(id); return one ? { x: one.back.x, y: one.back.y + UNDER } : null }

  // --- What happens ---

  function hourNow(): number {
    if (morning) return MORNING
    if (mode !== 'night' || !night) return DAY
    const t = Math.min(1, night.time / night.length)
    if (night.phase === 'king') return 2
    if (night.phase !== 'night') return daylight.hour < 2.98 ? 3 : DAY
    return t < 0.2 ? t / 0.2 : t < 0.8 ? 1 : 1 + (t - 0.8) / 0.2 * 0.75
  }
  function lights(dt: number): void {
    const ends = night !== null && night.phase !== 'night' && night.phase !== 'king'
    if (daylight.toward(hourNow(), dt, ends ? daylight.hour < 3 ? 0.95 : 0.24 : 0.8)) {
      woods = { light: css(lit(RAMPS.wood[4], daylight.folk)), dark: css(lit(RAMPS.wood[1], daylight.folk)) }
    }
  }
  /** How he feels, for so long. */
  const feels = (doing: Parameters<typeof gardener.does>[0], long: number) => { gardener.does(doing); moods = long }

  function tell(event: NightEvent): void {
    switch (event.kind) {
      case 'comes': scene.rustle(event.bug.lane, 1); break
      case 'king': scene.rustle(event.bug.lane - 0.5, 2.4); scene.rustle(event.bug.lane + 0.5, 2.4); if (!still) shakes = 1.8; break
      case 'hit': {
        aimed = event.bug.id; chained = event.chain
        gardener.joys(Math.min(1, 0.5 + event.chain * 0.06))
        const goal = () => target(event.bug.id) ?? { x: plot.width, y: 0 }
        if (tool === 'slingshot' || !words.flies(goal)) tools.shoots(event.bug.id, false, event.chain)
        break
      }
      case 'bounced': aimed = event.bug.id; tools.shoots(event.bug.id, true, 0); break
      case 'off': {
        const { id, words: left } = event.bug, at = target(id), foot = bugs.find(id)?.foot ?? 0
        if (at) {
          if (tool === 'slingshot') specks.splash(at.x, at.y, foot, 1)
          if (chained >= GOLDEN) specks.sparks(at.x, at.y, 9, 66)
          specks.letters(at.x, at.y, foot, left.length === 0 ? 6 : 4, id + event.word)
        }
        bugs.flinch(id)
        if (!still) held = HOLD
        break
      }
      case 'bites': {
        const { bug } = event, king = bug.kind === 'king', lanes = king ? Array.from({ length: beds.many }, (_, nth) => nth) : [bug.lane]
        bugs.bite(bug.id)
        for (const lane of lanes) {
          const { x, y } = beds.foot(lane)
          beds.bite(lane); specks.crumbs(x + 6, y - 12, y + 3, king ? 6 : 11, [RAMPS.leaf[4], RAMPS.leaf[3], RAMPS.leaf[2]])
        }
        feels('winces', 0.55)
        break
      }
      case 'saved': flock.dive(event.bug.id); break
      case 'dawn': feels('cheers', 5); break
      default:
    }
  }
  let [potted, chained, guests] = [0, 0, 0]
  /** It is dark: the garden is made ready for a small scene, with nobody and nothing in it, or for what comes after that. */
  function sets(scene: boolean): void {
    if (gone) return
    morning = scene; mode = 'day'; night = null; aimed = null; moods = 0; tools.clear()
    words.clear(); specks.clear(); bugs.clear(); flock.clear(); beds.show('day', [], 0)
    hold('can'); gardener.does('eases'); resize(true); lights(99)
  }

  // --- The picture ---

  function draw(): void {
    if (!paper) return
    const [dx, dy] = shakes > 0.1 ? [Math.round(Math.sin(clock * 83) * shakes), Math.round(Math.cos(clock * 67) * shakes)] : [0, 0]
    paper.imageSmoothingEnabled = false
    paper.setTransform(1, 0, 0, 1, 0, 0)
    scene.sky(paper)
    paper.setTransform(1, 0, 0, 1, dx, dy)
    scene.land(paper)
    if (mode === 'night') {
      let from = -Infinity
      plot.rows.forEach((foot, nth) => {
        scene.row(paper, nth, false)
        beds.draw(paper, nth, night?.leaves[nth])
        poles(from, foot); bugs.draw(paper, from, foot)
        scene.row(paper, nth, true)
        from = foot
      })
      poles(from, Infinity); bugs.draw(paper, from, Infinity)
    } else {
      const played = cartoons.on ? Math.max(0, plot.rows.length - 2) : -1
      plot.rows.forEach((_, nth) => { scene.row(paper, nth, false); if (nth === played) cartoons.behind(paper); scene.row(paper, nth, true) })
      if (played < 0) beds.drawAll(paper)
    }
    him.draw(paper)
    if (cartoons.on) cartoons.before(paper)
    scene.air(paper)
    flock.draw(paper)
    tools.draw(paper); words.draw(paper); specks.draw(paper)
    paper.setTransform(1, 0, 0, 1, 0, 0)
    cartoons.dark(paper)
  }
  /** The sticks that signs are nailed to, of everybody between these two heights. */
  function poles(from: number, to: number): void {
    if (!paper) return
    signs.poles((id, x, y) => {
      const one = bugs.find(id)
      if (!one || one.foot <= from || one.foot > to) return
      // In straight pieces, one pixel aside from one to the next.
      const { x: bx, y: by } = one.back, high = Math.max(1, by + 5 - y), parts = Math.abs(bx - x) + 1
      for (let part = 0; part < parts; part += 1) {
        const [top, low] = [Math.round(high * part / parts), Math.round(high * (part + 1) / parts)], at = x + Math.sign(bx - x) * part
        paper.fillStyle = woods.light; paper.fillRect(at, y + top, 1, low - top)
        paper.fillStyle = woods.dark; paper.fillRect(at + 1, y + top, 1, low - top)
      }
    })
  }
  function step(dt: number): void {
    onTick(dt)
    clock += dt
    lights(dt); cartoons.step(dt)
    // What has been hit stands still for a moment, and everything else with it.
    const goes = held > 0 ? dt * 0.08 : dt
    held = Math.max(0, held - dt); shakes *= Math.exp(-dt * 9)
    if (moods > 0 && (moods -= dt) <= 0) gardener.does(mode === 'day' || night?.phase === 'over' ? 'eases' : 'ready')
    scene.step(goes, night ? night.time / (night.length + 5) : 0); store.step()
    if (mode === 'night' && night) {
      bugs.step(goes, night.bugs)
      const there = bugs.seen().filter(({ meets }) => meets)
      const one = there.find(({ bug }) => bug.id === aimed) ?? there.find(({ bug }) => bug.id === glanced.at)
      // He looks from one to the other, and mostly at the one that is nearest to his plants.
      if (!one || (glanced.left -= dt) <= 0) {
        const near = there.reduce<(typeof there)[number] | null>((best, next) => !best || next.bug.at > best.bug.at ? next : best, null)
        const other = there[Math.floor(Math.random() * there.length)]
        glanced = { at: (Math.random() < 0.6 ? near : other)?.bug.id ?? null, left: 1 + Math.random() }
      }
      gardener.aim(one ? inMeters({ x: one.back.x, y: one.back.y + UNDER }) : null, false)
    }
    signs.place(mode === 'night' ? bugs.seen() : [], size.unit, size.wide, plot.apart, dt, bugs.bend)
    const swarm = night ? Math.max(0, night.swarm - bugs.shut) : mode === 'day' ? Math.min(4, beds.many) : guests
    // They like to be near him, and near the plant that he waters.
    const home = mode === 'pots' ? { x: beds.top(potted).x + 24, y: Math.max(64, plot.height * 0.44) } : { x: view.x + view.scale * 0.62, y: view.y - view.scale * 0.42 }
    flock.step(goes, swarm, home, plot.width, id => bugs.find(id)?.back ?? null)
    beds.step(goes); him.step(goes); words.step(dt)
    tools.step(dt, tool === 'megaphone' && speaks ? Math.min(1, loud()) : 0); specks.step(goes)
    for (const one of waiting) if ((one.left -= dt) <= 0) one.done()
    waiting = waiting.filter(({ left }) => left > 0)
    draw()
  }
  const wait = (seconds: number) => new Promise<void>(done => { if (!paper || !active || seconds <= 0) done(); else waiting.push({ left: seconds, done }) })
  const letWait = () => { for (const { done } of waiting.splice(0)) done() }

  function tick(now: number): void {
    frame = requestAnimationFrame(tick)
    const dt = Math.min(LONGEST, Math.max(0, (now - last) / 1000))
    last = now
    step(dt)
  }
  const run = () => {
    cancelAnimationFrame(frame)
    if (!active || byHand) return
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }
  function into(next: Mode, plants: readonly Shown[], at = 0): void {
    const changed = mode !== next
    mode = next
    if (next !== 'night') night = null
    tools.clear(); words.clear()
    if (changed) { specks.clear(); bugs.clear(); flock.clear(); guests = 0 }
    if (changed || next === 'night') resize(true)
    beds.show(next, plants, at)
  }
  function hold(next: Tool): void { tool = next; gardener.hold(next) }

  resize()
  lights(0)
  run()
  return {
    rows: () => rowsFor(canvas.clientWidth, canvas.clientHeight),
    day(plants) { cartoons.cut(); into('day', plants); hold('can'); gardener.does('eases'); lights(9) },
    night(next, plants) {
      cartoons.cut(); night = next; into('night', plants); aimed = null; bugs.clear(); flock.clear(); hold(next.game)
      gardener.does('ready'); lights(99); bugs.expects()
    },
    pots(plants, at) { cartoons.cut(); into('pots', plants, at); potted = at; hold('can'); gardener.does('ready'); lights(9) },
    tell, hold,
    aim(bug) { aimed = bug; bugs.aimed(bug); const at = bug === null ? null : target(bug); if (at) gardener.aim(inMeters(at), true) },
    speak(on) { speaks = on; gardener.speak(on) },
    says(text) { words.says(text, seenOf(gardener.from.horn), plot.width * 0.5, plot.height - 12) },
    falls: words.falls,
    pour(power) { gardener.tip = 0.3 + power * 0.7; tools.waters(potted, power, 1.1 + power * 0.7); return wait(0.78) },
    async grow(nth, to) { await wait(beds.grow(nth, to)) },
    visits(nth) { const { x, y } = beds.top(nth); guests += 1; flock.joins(x, y, nth * 7 + guests, false) },
    async pluck(nth) { const { x, y } = beds.top(nth); specks.sparks(x, y, 12, 46); await wait(beds.pluck(nth)) },
    interlude: (nth, hears) => still || !paper || !active ? Promise.resolve() : cartoons.play(nth, hears),
    skip: cartoons.cut,
    tag: signs.tag,
    hit(x, y) { const at = inPicture(x, y); return mode === 'night' ? signs.at(bugs.seen(), at.x * size.unit, at.y * size.unit) : null },
    plantAt(x, y) { const at = inPicture(x, y); return beds.at(at.x, at.y, FINGER / size.unit) },
    spot(of) {
      if (of === 'him') return inPage(seenOf(gardener.from.head))
      return inPage('plant' in of ? beds.top(of.plant) : target(of.bug) ?? { x: plot.width / 2, y: plot.height / 2 })
    },
    setActive(on) { if (active !== on) { active = on; if (!on) { letWait(); cartoons.cut() } run() } },
    resize: () => resize(),
    dispose() {
      active = false; gone = true; cancelAnimationFrame(frame); letWait(); cartoons.cut(); release(); signs.clear()
      words.clear(); scene.clear(); him.clear(); store.clear(); letGo(canvas)
    },
    step,
  }
}
