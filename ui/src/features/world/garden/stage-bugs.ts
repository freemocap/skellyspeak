import { hash2 } from '../../../domain/world/noise'
import { BLACK, BUILDS, EYES_WHITE, INKS, STANDS, bodyOf, coatOf, headOf, neckOf, type Look, type Part } from '../art/beetles'
import { shadeOf, type Plot } from '../art/garden'
import { kingBody, kingHead, type Bearing } from '../art/king'
import { CLEAR, RAMPS, mix, type Color } from '../art/palette'
import type { Sprite } from '../art/pixels'
import type { Bug } from './night'
import { litSprite, mirrored, type Daylight } from './stage-light'
import type { Specks } from './stage-specks'
import type { Kept, Store } from './stage-store'

/** The beetles as one sees them. Where each of them is and what it does comes from the night; how it looks while it does that is here:
 * that it hops when something bounces off its back, chews, bursts open, and waddles away once it is full. */

export interface Box { left: number; top: number; right: number; bottom: number }
/** What the rest of the picture has to know of one of them, in pixels of the picture. */
export interface Seen {
  bug: Bug
  /** Where the pole of its sign stands on its back, and where its feet are. */
  back: { x: number; y: number }
  foot: number
  /** What nothing may be in front of, from its eyes down or from the crown of a king, and all of it. */
  face: Box
  body: Box
  /** How far it has gone down on its knees under its sign, and how far it can. */
  bow: number
  bows: number
  /** Whether it can still be met. The others have folded their signs. */
  meets: boolean
}
type Doing = Bug['state']
interface Crawler {
  bug: Bug; doing: Doing; since: number; x: number; lift: number; walked: number
  /** 1 to the left, -1 to the right, and what is between them while it turns. */
  turn: number
  /** So long ago something bounced off its back, came down on it without freeing it, and it took a bite. */
  startled: number; flinched: number; bitten: number
  /** How far it goes down under its sign, and how far it should. */
  bow: number; bends: number
  burped: boolean; opened: boolean
  /** How far something has pushed it back. */
  push: number
  /** How high the crown of a king is over his head, how fast it goes there, and how far it has slipped. */
  crown: { up: number; speed: number; aside: number }
  at: { x: number; y: number }
}

export interface Bugs {
  step: (seconds: number, bugs: readonly Bug[]) => void
  startle: (id: number) => void
  flinch: (id: number) => void
  bite: (id: number) => void
  /** It has to go down so far for its sign. */
  bend: (id: number, much: number) => void
  /** Whoever is aimed at looks back. */
  aimed: (id: number | null) => void
  /** Has the king drawn while there is time for it: he is the largest of them, and comes when everybody looks. */
  expects: () => void
  /** Everybody whose feet are between these two heights, those farther away first. */
  draw: (paper: CanvasRenderingContext2D, from: number, to: number) => void
  seen: () => readonly Seen[]
  find: (id: number) => Seen | null
  /** So many have been freed whose butterflies are not out yet. */
  readonly shut: number
  clear: () => void
}

/** How many pictures there are of a step, and of everything else that goes from 0 to 1. */
const [STEPS, PARTS] = [16, 4]
/** So much of its way it has come at once when it bursts out of the brambles. */
const BURSTS = 0.09
/** So far it goes at its own pace, before it brakes. */
const BRAKES = 0.9
/** How fast they run away, waddle off when they have eaten, are carried, and how fast the golden one runs on, in pixels a second. */
const PACE = { flees: 210, full: 46, carried: 78, gold: 130 }
/** When it takes its first bite, and how long it takes from one to the next: the night has the same. */
const BITES = { first: 1.3, again: 1.9 }
/** So long the king trembles before he bursts, how long it takes to open, and until nothing is left of what has opened. */
const [TREMBLES, OPENS, STAYS] = [0.5, 0.16, 0.36]
/** Its eyes and what is written on it are as bright at night, and so is everything that is of gold. */
const SHINES: ReadonlySet<Color> = new Set([EYES_WHITE, BLACK, ...INKS, ...RAMPS.gold.slice(2), ...coatOf('gold', 0).shell.slice(2)])
const GAZES: readonly (readonly [number, number])[] = [[-1, 0], [-1, 0.5], [0.7, 0], [-1, -0.4], [-0.4, -0.7]]

/** What a picture of its body and one of its head is known by: nothing but what can be seen in it. */
export const named = (kind: Bug['kind'], own: number, { step, dips, opens, fat, hangs, bare, look, gaze, bites, cheeks, feelers, crown, grips }: Bearing) => {
  const who = kind === 'king' ? kind : `${kind} ${own}`
  return {
    body: `${who} body ${step} ${dips} ${opens} ${fat} ${hangs} ${bare}`,
    head: `${who} head ${look} ${gaze} ${bites} ${cheeks} ${feelers} ${crown} ${grips ?? false}`,
  }
}
/** There are only so many pictures of everything, or there would be no end to them. */
export function rounded(pose: Bearing): Bearing {
  const whole = (n: number) => Math.round(n * PARTS) / PARTS
  return {
    ...pose, step: Math.floor((((pose.step % 1) + 1) % 1) * STEPS) / STEPS, bites: whole(pose.bites), feelers: whole(pose.feelers),
    opens: whole(pose.opens), dips: Math.round(pose.dips),
  }
}
/** A shell flies open a little too far, and comes back. */
const opened = (t: number) => t <= 0 ? 0 : t >= 2 ? 1
  : 1 + 2.4 * (Math.min(1, t) - 1) ** 3 + 1.4 * (Math.min(1, t) - 1) ** 2 + (t < 1 ? 0 : Math.sin((t - 1) * Math.PI) * 0.26)
const meets = (doing: Doing) => doing === 'comes' || doing === 'eats' || doing === 'struck'
/** So much of the light in it shines through. */
const glowing = ({ width, height, data }: Sprite, much: number): Sprite =>
  ({ width, height, data: data.map(tone => tone === CLEAR ? CLEAR : mix(tone, RAMPS.cream[5], much)) })

export function createBugs({ plot, daylight, store, specks, still, thumps, opens, lifts }: {
  plot: () => Plot
  daylight: Daylight
  store: Store
  specks: Specks
  still: boolean
  /** The king has set a foot down. */
  thumps: () => void
  /** One of them has opened, and what comes out of it begins here. */
  opens: (bug: Bug, x: number, y: number) => void
  /** How far butterflies have lifted this one, or null as long as they are on their way. */
  lifts: (bug: Bug) => number | null
}): Bugs {
  const crawlers = new Map<number, Crawler>()
  /** Nothing is to be seen any more of these, although the night may still know them for a while. */
  const gone = new Set<number>()
  let [clock, wary]: [number, number | null] = [0, null]

  const footOf = ({ lane, kind }: Bug): number => {
    const { rows, apart } = plot(), whole = Math.floor(lane), low = rows[Math.min(rows.length - 1, whole)] ?? 0
    return Math.round(low + (lane - whole) * apart + (kind === 'king' ? 5 : 0))
  }
  /** It bursts out of the brambles, and goes on at its own pace from there. A king never hurries. */
  function middleAt({ kind, at }: Bug): number {
    const { width, bed, hedge } = plot(), from = width - hedge * 0.6, to = bed + 14, bursts = kind === 'king' ? 0 : BURSTS
    // It brakes before the bed: from there on it gets slower until it stands. The golden one does not even think of it.
    const t = Math.max(0, (at - BRAKES) / (1 - BRAKES))
    const far = kind === 'gold' ? at : (Math.min(at, BRAKES) + (1 - BRAKES) * (t - t * t / 2)) / (1 - (1 - BRAKES) / 2)
    return from + (to - from) * (far + bursts * (1 - Math.exp(-at * 34)) * (1 - at)) + BUILDS[kind].front
  }
  /** So long it takes from the moment it is freed until it opens. */
  const trembles = ({ kind }: Bug) => kind === 'king' ? TREMBLES : 0.05

  function poseOf(one: Crawler): Bearing {
    const { bug, doing, since, startled, flinched, bitten, walked } = one, { stride } = BUILDS[bug.kind]
    const own = hash2(bug.id, 7, 3), kingly = bug.kind === 'king'
    const blinks = !still && (clock + own * 9) % (2.6 + own * 2) < 0.12, glance = Math.floor((clock + own * 20) / 1.7)
    const steady: Look = kingly || bug.kind === 'gold' ? 'proud' : bug.id % 3 === 0 ? 'cross' : 'calm'
    const pose: Bearing = {
      ...STANDS, step: walked / stride, look: blinks ? 'shut' : steady, feelers: Math.sin(clock * 2.6 + own * 7) * 0.3,
      gaze: wary === bug.id ? [-1, -0.7] : GAZES[Math.floor(hash2(glance, bug.id, 6) * GAZES.length * 1.4) % GAZES.length],
      crown: one.opened ? null : [Math.round(one.crown.up), Math.round(one.crown.aside)],
    }
    const does = (more: Partial<Bearing>) => Object.assign(pose, more)
    // It hops, and then it shakes its head over so much rudeness.
    if (startled < 0.26) does({ look: 'wide', gaze: [-1, -0.4], feelers: -0.8, dips: 0 })
    else if (startled < 0.75) {
      does({ look: 'cross', gaze: [-1, -0.4], feelers: 0.4, dips: startled < 0.33 ? 2 : 0 })
      if (startled > 0.34 && startled < 0.7) does({ leans: Math.round(Math.sin(startled * 44) * 1.6) })
    }
    if (flinched < 0.32) does({ look: 'wide', dips: flinched < 0.08 ? 3 : 0, feelers: -0.7 })
    switch (doing) {
      case 'eats': {
        // It stops, sniffs at it, draws its head back, and snaps. Then it chews for a while.
        const next = bitten < 5 ? BITES.again - bitten : BITES.first - since, chews = Math.sin(clock * 13 + own * 5)
        const sniffs = Math.sin(clock * 11 + own * 3) > 0.2
        does({ gaze: [-0.8, 0.9] })
        if (bitten < 0.17) does({ look: 'glad', leans: 5, nods: 3, bites: bitten < 0.09 ? 1 : 0, dips: 1 })
        else if (next < 0.34) does({ look: 'wide', leans: -2, nods: -2, bites: Math.min(1, (0.34 - next) / 0.24), feelers: 0.6 })
        else if (bitten < 1.3) does({ look: 'glad', cheeks: 1, bites: chews > 0.3 ? 0.4 : 0, nods: chews > 0 ? 1 : 0, leans: 1 })
        else if (since < 0.22) does({ leans: 2, nods: 1, feelers: -0.5 })
        else does({ nods: sniffs ? 1 : 0, leans: sniffs ? 2 : 1, feelers: -0.3 })
        break
      }
      case 'struck': does({ look: 'wide', feelers: -1, dips: since < 0.1 ? 0 : 1 }); break
      case 'free': does({ look: 'wide', bare: since > trembles(bug), opens: opened((since - trembles(bug)) / OPENS), feelers: -1 }); break
      case 'carried': does({ look: 'wide', gaze: [0, 1], hangs: one.lift > 4, step: clock * 2.6, bites: 0.6, feelers: 0.8 }); break
      case 'full': {
        // It swallows, throws its head back for what has to come out, and goes.
        const [swallows, burps] = [since < 0.44, since > 0.44 && since < 0.78]
        does({ fat: 1, look: swallows || since > 0.8 ? 'glad' : 'shut', cheeks: swallows ? 1 : 0, bites: burps ? 1 : 0, feelers: 0.5 })
        does({ nods: swallows ? 2 : since < 0.78 ? -2 : Math.round(Math.sin(walked / stride * Math.PI * 4)) })
        break
      }
      case 'flees': if (bug.kind !== 'gold') does({ look: 'wide', feelers: since < 0.2 ? -1 : 0.9, bites: 0.7, gaze: [-1, 0] }); break
      default:
    }
    pose.dips = Math.min(BUILDS[bug.kind].up - 1, pose.dips + one.bow)
    return rounded(pose)
  }

  function moves(one: Crawler, dt: number): void {
    const { bug, doing, since } = one, before = one.x, { width, bed } = plot(), foot = footOf(bug)
    const { stride, high, front, up } = BUILDS[bug.kind], gold = bug.kind === 'gold'
    /** Whoever has had enough, or is afraid, turns around first. */
    const turns = (doing === 'full' && since > 0.95) || (doing === 'flees' && !gold && since > 0.2), toward = turns ? -1 : 1
    if (meets(doing)) one.x += (middleAt(bug) - one.x) * (still ? 1 : 1 - Math.exp(-dt * 24))
    else if (doing === 'flees' && gold) one.x -= PACE.gold * dt
    else if (turns) one.x += dt * (doing === 'full' ? PACE.full * Math.min(1, since - 0.95) : PACE.flees * Math.min(1, (since - 0.2) * 4))
    else if (doing === 'carried') {
      const lift = lifts(bug)
      if (lift !== null) {
        one.lift += (lift - one.lift) * Math.min(1, dt * 18)
        one.x += PACE.carried * dt * Math.min(1, Math.max(0, one.lift - 4) / 22)
      }
    }
    if (doing === 'full' || (doing === 'flees' && !gold)) {
      one.turn += Math.sign(toward - one.turn) * Math.min(Math.abs(toward - one.turn), dt * (still ? 99 : 13))
    } else one.turn = 1

    const steps = (walked: number) => Math.floor(walked / stride * 2), walked = one.walked + Math.abs(one.x - before)
    if (bug.kind === 'king' && steps(walked) !== steps(one.walked)) {
      thumps(); one.crown.speed += 26
      const side = steps(walked) % 2 ? -26 : 14
      specks.puff(one.x + side, foot, 7, [RAMPS.dirt[3], RAMPS.dirt[4], RAMPS.cream[3]], 34)
    }
    if (gold && Math.random() < dt * 14) specks.sparks(one.x + (Math.random() - 0.5) * 30, foot - 8 - Math.random() * high, 1, 10)
    one.walked = walked
    // Whatever lands on it pushes it back a little.
    const pushed = one.flinched < 0.5 ? Math.exp(-one.flinched * 11) * (bug.kind === 'king' ? 2.4 : 5) : 0
    one.push = still ? 0 : pushed
    const { crown } = one
    crown.speed += (-crown.up * 190 - crown.speed * 9) * dt; crown.up = Math.max(0, crown.up + crown.speed * dt)
    if (crown.up === 0 && crown.speed < 0) crown.speed *= -0.3
    crown.aside *= Math.exp(-dt * 2)

    const hop = (t: number, long: number, tall: number) => t < long && !still ? Math.sin(t / long * Math.PI) * tall : 0
    if (doing === 'comes' || doing === 'eats') one.lift = hop(one.startled, 0.28, 7)
    else if (doing === 'flees') one.lift = gold ? hop(Math.max(0, bed + front + 26 - one.x), 74 + front, 20) : hop(since, 0.2, 7)
    else if (doing === 'struck' || doing === 'full' || doing === 'free') one.lift = 0
    if (doing === 'flees' && !gold && Math.random() < dt * 16) {
      specks.one({ kind: 'drop', x: one.x + 10, y: foot - high, dx: -30, dy: -30 - Math.random() * 20, floor: foot, size: 1 })
    }

    if (one.startled - dt < 0.28 && one.startled >= 0.28 && meets(doing)) specks.puff(one.x, foot, 6, [RAMPS.dirt[4], RAMPS.dirt[3]], 40)
    if (doing === 'flees' && !gold && since >= 0.2 && since - dt < 0.2) {
      specks.puff(one.x - 10, foot, 9, [RAMPS.dirt[4], RAMPS.dirt[3], RAMPS.cream[3]], 60)
    }
    if (doing === 'full' && since > 0.46 && !one.burped) {
      // Whatever it has eaten was a word as well.
      one.burped = true
      const large = bug.kind === 'king', [x, y] = [one.x - front - 2, foot - up - (large ? 14 : 5)]
      specks.puff(x, y + 1, large ? 22 : 7, [RAMPS.leaf[4], RAMPS.leaf[5], RAMPS.cream[4]], large ? 62 : 24)
      for (let nth = 0; nth < (large ? 5 : 1); nth += 1) {
        specks.one({
          kind: 'bubble', x: x - nth * 3, y: y + nth % 3 * 5, dx: -13 - nth * 11, dy: -16 - nth * 7 % 19, age: -nth * 0.09,
          tone: INKS[(bug.id + nth) % INKS.length], rows: null, size: bug.id + nth,
        })
      }
      if (large) { specks.letters(x, y, foot, 7, bug.id, 1.3); thumps() }
    }
    if (doing === 'free' && !one.opened) {
      if (bug.kind === 'king' && Math.random() < dt * 40) {
        specks.letters(one.x + (Math.random() - 0.5) * 50, foot - high * 0.7, foot, 1, Math.floor(clock * 60), 1.6)
      }
      if (since > trembles(bug) + OPENS * 0.5) { one.opened = true; opens(bug, one.x, foot - up - high * 0.6) }
    }
    if (doing === 'free' && !still && since > trembles(bug) + STAYS && !gone.has(bug.id)) {
      // Its case flies off, and there is nothing under it but dust.
      const { half } = BUILDS[bug.kind]
      specks.poof(one.x - half * 0.2, foot - up, half * (bug.kind === 'king' ? 1.2 : 1), [RAMPS.cream[4], RAMPS.cream[3], RAMPS.dirt[4]])
      specks.one({
        kind: 'case', x: one.x - half * 0.2, y: foot - up - high * 0.6, dx: 30 + bug.id % 4 * 6, dy: -118, floor: foot, spins: 9, turn: 0.95,
        of: { kind: bug.kind, seed: bug.id % 35 },
      })
    }
    if (one.x > width + BUILDS[bug.kind].half + 30 || one.x < -60 || (doing === 'free' && since > trembles(bug) + STAYS)) {
      crawlers.delete(bug.id); gone.add(bug.id)
    }
  }

  function seen({ bug, at, doing, bow }: Crawler): Seen {
    const { half, high, head, up, front } = BUILDS[bug.kind], king = bug.kind === 'king'
    const middle = { x: at.x - front + head, y: at.y - up - head * 0.9 + bow }, back = { x: at.x + 1, y: at.y - up - high + bow }
    const face = { left: at.x - front - 1, right: middle.x + head * 0.9, top: middle.y - (king ? head + 13 : head * 0.8), bottom: middle.y + head }
    const body = { left: at.x - front, right: at.x + half + 3, top: at.y - up - high, bottom: at.y + 2 }
    return { bug, bow, bows: king ? 0 : up - 2, foot: footOf(bug), back, face, body, meets: meets(doing) }
  }

  /** Its body and its head, from the middle of its shell on the ground, also the other way round. Each is kept by itself: they do not
   * change at the same time. */
  function parts(one: Crawler, back: boolean): readonly { art: HTMLCanvasElement; x: number; y: number }[] {
    const { bug: { kind, id }, doing, since } = one, pose = poseOf(one), own = id % 35, names = named(kind, own, pose)
    // It lights up where something lands. In a king it goes on getting brighter until he bursts.
    const burst = since - trembles(one.bug), glows = burst < 0 ? since / TREMBLES * 0.8 : Math.max(0, 0.8 - burst * 5)
    const shines = still ? 0 : one.flinched < 0.004 ? 1 : doing === 'free' && kind === 'king' ? Math.round(glows * 5) / 5 : 0
    // What it is doing changes its picture, and what light it is in only its colors.
    const kept = (name: string, make: () => Part): Kept<Part> => store.lit(name, `${shines} ${back} ${daylight.name}`, make, art => {
      const light = litSprite(art, daylight.folk, SHINES), bright = shines > 0 ? glowing(light, shines) : light
      return back ? mirrored(bright) : bright
    })
    const body = kept(names.body, () => kind === 'king' ? kingBody(pose) : bodyOf(kind, own, pose))
    const head = kept(names.head, () => kind === 'king' ? kingHead(pose) : headOf(kind, own, pose)), neck = neckOf(kind, pose)
    const piece = ({ art, x, y }: Kept<Part>, on: number, down: number) => ({ art, x: back ? x - on - art.width : on - x, y: down - y })
    return [piece(body, 0, 0), piece(head, neck.x, neck.y)]
  }

  return {
    step(dt, bugs) {
      clock += dt
      for (const bug of bugs) if (!crawlers.has(bug.id) && !gone.has(bug.id)) {
        crawlers.set(bug.id, {
          bug, doing: bug.state, since: 0, x: middleAt(bug), lift: 0, walked: hash2(bug.id, 1, 2) * 20, turn: 1, startled: 9, flinched: 9,
          bitten: 9, bow: 0, bends: 0, burped: false, opened: false, push: 0, crown: { up: 0, speed: 0, aside: 0 },
          at: { x: middleAt(bug), y: footOf(bug) },
        })
      }
      for (const one of [...crawlers.values()]) {
        // Whoever has been taken out of the night while it was still coming is not there any more.
        if (meets(one.bug.state) && !bugs.includes(one.bug)) { crawlers.delete(one.bug.id); continue }
        if (one.bug.state !== one.doing) { one.doing = one.bug.state; one.since = 0 }
        one.bow += Math.sign(one.bends - one.bow) * Math.min(Math.abs(one.bends - one.bow), still ? 99 : dt * 34)
        one.since += dt; one.startled += dt; one.flinched += dt; one.bitten += dt
        moves(one, dt)
        const shakes = one.doing === 'free' && one.bug.kind === 'king' && one.since < TREMBLES && !still ? Math.round(Math.sin(clock * 90) * 1.5) : 0
        one.at = { x: Math.round(one.x + one.push) + shakes, y: footOf(one.bug) - Math.round(one.lift) }
      }
    },
    startle(id) { const one = crawlers.get(id); if (one) { one.startled = 0; one.crown.speed += 60; one.crown.aside = 3 } },
    flinch(id) { const one = crawlers.get(id); if (one) { one.flinched = 0; one.crown.speed += 90; one.crown.aside = -4 } },
    bite(id) { const one = crawlers.get(id); if (one) one.bitten = 0 },
    bend(id, much) { const one = crawlers.get(id); if (one) one.bends = much },
    aimed(id) { wary = id },
    expects() {
      for (let nth = 0; nth < STEPS; nth += 1) {
        const pose: Bearing = { ...STANDS, look: 'proud', step: nth / STEPS, crown: [0, 0] }
        store.ahead(named('king', 0, pose).body, () => kingBody(pose))
        if (nth < GAZES.length) store.ahead(named('king', 0, { ...pose, gaze: GAZES[nth] }).head, () => kingHead({ ...pose, gaze: GAZES[nth] }))
      }
    },
    draw(paper, from, to) {
      const rank = ({ bug, doing }: Crawler) => footOf(bug) * 2 + Number(doing !== 'full')
      const here = [...crawlers.values()].filter(({ bug }) => { const foot = footOf(bug); return foot > from && foot <= to })
        .sort((one, other) => rank(one) - rank(other) || other.bug.id - one.bug.id)
      for (const one of here) {
        const { bug, at, turn, lift } = one, { half } = BUILDS[bug.kind]
        const wide = Math.max(8, Math.round((half * 2 + 12) * (1 - Math.min(0.6, lift / 70)) / 4) * 4)
        const { art: shade } = store.get(`shade ${wide}`, () => ({ art: shadeOf(wide, Math.max(4, Math.round(wide / 5))) }))
        paper.drawImage(shade, at.x - Math.round(wide / 2) - (turn > 0 ? 3 : -3), footOf(bug) - Math.round(shade.height / 2) + 1)
        // While it turns around one sees it from the front, and it is narrow.
        const wides = Math.max(0.2, Math.abs(turn))
        for (const { art, x, y } of parts(one, turn < 0)) {
          const across = Math.max(1, Math.round(art.width * wides))
          paper.drawImage(art, 0, 0, art.width, art.height, Math.round(at.x + x * wides), at.y + y, across, art.height)
        }
      }
    },
    seen: () => [...crawlers.values()].map(seen),
    find(id) { const one = crawlers.get(id); return one ? seen(one) : null },
    get shut() { let sum = 0; for (const { doing, opened } of crawlers.values()) if (doing === 'free' && !opened) sum += 1; return sum },
    clear() { crawlers.clear(); gone.clear() },
  }
}
