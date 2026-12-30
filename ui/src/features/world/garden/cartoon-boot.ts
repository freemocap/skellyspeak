import { STANDS } from '../art/beetles'
import { ROSY, WELLY, bloomOf, leafOf, wellyOf } from '../art/cartoon'
import type { Bearing } from '../art/king'
import { RAMPS, color, type Ramp } from '../art/palette'
import { along, arc, beyond, bow, brakes, even, gathers, keyed, soft, swings, type Cartoon, type Place, type Stage } from './cartoon'
import type { Act, Reaches } from './gardener'

/** A beetle that is still hungry in the morning finds a flower that stands too high, in an old boot. So it goes for the boot. */

/** When what happens, in seconds. */
const T = {
  there: 0.84, goes: 1.52, bites: 1.72, strains: 3.12, slips: 3.42, flies: 3.56, inside: 3.66, legs: 4.24, eyes: 4.52, snaps: 5, again: 5.28,
  runs: 5.38, crash: 6.22, lands: 6.84, over: 7.58,
}
/** It jumps for the flower, and it pulls at the boot. */
const JUMPS = [[1, 9], [1.3, 14]] as const, PULLS = [[1.86, 13], [2.28, 14], [2.72, 12]] as const
const STEPS = [5.42, 5.55, 5.67, 5.77, 5.86, 5.94, 6.02, 6.09]

/** What it is: small, quick and red. And so far its stem is from the middle of the shaft. */
const [KIND, OWN] = ['runner', 2] as const
const RUBBER = '4a2413 9c5a1f d08a26 eeb23a fad55e fff0a4'.split(' ').map(tone => color(tone)) as unknown as Ramp
/** From the middle of its shell to its jaws, and how high those are. */
const JAWS = { x: 23, y: 7 }
/** How high the flower stands over the boot, and how large it is. */
const [TALL, LARGE] = [32, 11]

const FIST = [0.85, 1, 1, 1, 1]
const [RIGHT, LEFT]: readonly Reaches[] = [
  { at: [-0.06, -0.27, -0.02], point: [0.7, -0.5, 0.2], palm: [0.4, 0, -0.9], elbow: [-1, 0.1, 0.1], curl: FIST },
  { at: [0.04, -0.27, 0.04], point: [-0.7, -0.5, 0.2], palm: [-0.4, 0, -0.9], elbow: [1, 0.1, -0.1], curl: FIST },
]

function play(stage: Stage) {
  const { specks } = stage
  /** The middle of the shaft of the boot, while it stands there. */
  const stands = () => Math.round(Math.max(stage.beside + 16, stage.right - 200))
  const before = () => stands() + WELLY.long + JAWS.x + 11, bitten = () => stands() + WELLY.toe.x + JAWS.x - 1
  /** How far it has drawn the toe of the boot out, and whether the rubber has taken a little of that back. */
  const drawn = (t: number) => t < T.bites || t > T.inside ? 0 : t > T.flies ? 39 * (1 - gathers(along(t, T.flies, T.inside)))
    : PULLS.reduce((sum, [at, far]) => sum + far * brakes(along(t, at, at + 0.26)) - 3 * soft(along(t, at + 0.26, at + 0.42)), 0)
      + 9 * soft(along(t, T.strains - 0.12, T.strains)) - 4 * along(t, T.slips, T.flies)

  /** The middle of its shell, as long as one sees it. */
  const crawls = (t: number) => t < T.bites
    ? keyed(t, [[-0.1, before() + 116, even], [T.there - 0.2, before() + 14, even], [T.there, before(), brakes], [T.goes, before()], [T.bites, bitten(), soft]])
    : t < T.flies ? bitten() + drawn(t)
    : bitten() + drawn(T.flies) + (stands() + 6 - bitten() - drawn(T.flies)) * gathers(along(t, T.flies, T.inside))
  function hunter(t: number): Bearing {
    const pose = { ...STANDS, step: (before() + 116 - crawls(t)) / 20, look: 'calm' as Bearing['look'], gaze: [-1, 0] as Bearing['gaze'], crown: null }
    if (t < T.there) return { ...pose, look: 'calm', gaze: [-1, -0.8], feelers: -0.3, bites: Math.floor(t * 5) % 2 ? 0.4 : 0 }
    if (t < T.goes) {
      // Up there. It goes down on its knees, jumps, and snaps at the air.
      const jump = JUMPS.find(([at]) => t > at - 0.12 && t < at + 0.3), since = jump ? t - jump[0] : 9
      return {
        ...pose, look: since > 0 && since < 0.3 ? 'cross' : 'wide', gaze: [-0.7, -1], nods: -3, feelers: -0.7,
        dips: since < 0 ? 4 : since < 0.05 ? -3 : since > 0.24 && since < 0.3 ? 3 : 0, bites: since > 0.02 && since < 0.13 ? 1 : 0,
      }
    }
    if (t < T.bites) return { ...pose, look: 'cross', gaze: [-1, 0.6], bites: t > T.goes + 0.06 ? 1 : 0, leans: t > T.goes + 0.06 ? 3 : 0 }
    // With everything it has, and it does not have much. Then the boot has more.
    const slips = t > T.slips, pulls = PULLS.some(([at]) => t > at && t < at + 0.26), trembles = t > T.strains && !slips ? Math.round(Math.sin(t * 70)) : 0
    return {
      ...pose, step: slips ? t * 9 : (PULLS.filter(([at]) => t > at).length + (pulls ? t * 7 : 0)) * 0.37,
      look: slips || t > T.strains + 0.04 ? 'wide' : pulls ? 'shut' : 'cross', gaze: [-1, 0.2], dips: slips ? -1 : pulls ? 4 : 3,
      leans: 4 + trembles, bites: 0.25, feelers: slips ? -1 : 0.8,
    }
  }

  /** Where the boot is, how high whoever is in it lifts it, how far it leans over, and how tall it is. */
  function boot(t: number): Place & { leans: number; high: number } {
    if (t < T.legs) {
      const since = t - T.inside, pull = drawn(t) / 39
      return {
        x: stands() + (since > 0 ? swings(since, 20, 7) * -5 : pull * 3),
        y: stage.foot - (since > 0 ? Math.max(0, swings(since, 17, 9)) * 9 : 0),
        leans: since > 0 ? swings(since, 23, 6) * -12 : pull * 8 + (t > T.strains && t < T.flies ? Math.sin(t * 70) * 0.8 : 0),
        high: since > 0 ? 1 + swings(since, 28, 9) * 0.14 : 1 - pull * 0.05,
      }
    }
    const up = 7 * beyond(along(t, T.legs, T.legs + 0.16)), far = along(t, T.runs, T.crash)
    const x = stands() + 4 * soft(along(t, T.snaps, T.snaps + 0.12)) + 5 * soft(along(t, T.again, T.again + 0.1))
      + (stage.right + 34 - stands() - 9) * far ** 1.7
    const runs = t > T.runs
    return {
      x, y: stage.foot - up - (runs ? Math.abs(Math.sin(t * 21)) * 2.5 : 0),
      leans: runs ? 4 + Math.sin(t * 21) * 2 : 5 * arc(along(t, T.snaps, T.snaps + 0.24)) + 5 * arc(along(t, T.again, T.again + 0.2)), high: 1,
    }
  }
  const rim = (t: number): Place => { const { x, y, leans, high } = boot(t); return { x: x + leans, y: y - WELLY.opening * high } }
  /** The flower, from the earth it stands in. Once somebody comes up beside it, it hangs before their nose, and is always a little ahead. */
  function flower(t: number): { from: Place; by: Place; to: Place } {
    const from = rim(t), { leans } = boot(t), sways = Math.sin(t * 2.2) * 1.6 - leans * 0.5 + swings(t - T.inside, 15, 3.4) * 13
    const over = t < T.eyes - 0.1 ? 0 : beyond(along(t, T.eyes - 0.1, T.eyes + 0.12))
    const flees = arc(along(t, T.snaps - 0.02, T.snaps + 0.3)) * 7 + arc(along(t, T.again - 0.02, T.again + 0.26)) * 7
      + (t > T.runs ? 4 + Math.sin(t * 21 + 1) * 2.4 : 0)
    const up = { x: from.x + sways, y: from.y - TALL }
    const hangs = { x: from.x + 24 + flees, y: from.y - 15 - flees * 0.5 + (t > T.runs ? Math.sin(t * 21) * 3 : swings(t - T.eyes, 14, 4) * 6) }
    return {
      from, by: { x: from.x + sways * 0.2 + over * 5, y: from.y - TALL * (0.5 + over * 0.72) },
      to: { x: up.x + (hangs.x - up.x) * over, y: up.y + (hangs.y - up.y) * over },
    }
  }
  /** On its way back it turns over, and it is planted where it comes down. */
  function tossed(t: number): { at: Place; turn: number } {
    const far = along(t, T.crash + 0.06, T.lands), skull = { x: stage.head.x, y: stage.head.y - 17 * stage.tall }
    const from = { x: stage.right + 8, y: stage.foot - 40 }
    return {
      at: { x: from.x + (skull.x - from.x) * far, y: from.y + (skull.y - from.y) * far - arc(far) * Math.max(30, Math.min(from.y, skull.y) * 0.8) },
      turn: (1 - far) * Math.PI * -4 + swings(t - T.lands, 17, 4) * 0.7,
    }
  }
  const petals = () => bloomOf(ROSY, LARGE, 1)

  return {
    him(t: number): Act {
      const kept = { right: RIGHT, left: LEFT }
      if (t < T.bites) return { ...kept, chest: { lean: 3 }, head: { turn: 50, lean: 6 }, glad: t > JUMPS[0][0] ? 0.95 : 0.6 }
      if (t < T.flies) {
        const pull = drawn(t) / 39
        return {
          ...kept, chest: { lean: 4 + pull * 5, bend: 2 + pull * 3 }, head: { turn: 52, lean: 5 + pull * 5 }, glad: 0.5 - pull * 0.4,
          open: 0.6 + pull * 0.9,
        }
      }
      if (t < T.inside + 0.3) return {
        ...kept, chest: { lean: -7, bend: 6, at: [-0.03, -0.02, 0] }, head: { turn: 48, bend: 8, lean: -11 }, glad: 0,
        lid: t > T.inside ? 1 : 0, open: 0.3, quick: 30,
      }
      if (t < T.legs) return { ...kept, chest: { lean: 11, bend: 8, at: [0.03, -0.01, 0] }, head: { turn: 55, lean: 12 }, glad: 0.1, open: 0.6 }
      if (t < T.crash) return {
        ...kept, chest: { lean: t < T.eyes ? -4 : 4, bend: 0 }, head: { turn: 54, lean: t < T.eyes ? -7 : 6 }, glad: t < T.eyes ? 0 : 0.85,
        open: 1.25,
      }
      if (t < T.lands) return { ...kept, chest: { lean: -2, bend: -2 }, head: { turn: 52, lean: 2 }, glad: 0.2, open: 0.8 }
      // Something is on his head now.
      const nods = t < T.lands + 0.16
      return {
        ...kept, chest: { lean: 0, bend: nods ? 7 : -2 }, head: nods ? { turn: 46, bend: 26, lean: 4 } : { turn: 42, bend: -13, lean: 8 },
        glad: nods ? 0 : 1, lid: nods ? 1 : 0, open: nods ? 0.2 : 1,
      }
    },
    looks(t: number): Place | null {
      if (t < T.flies) return { x: crawls(t) - 20, y: stage.foot - 14 }
      if (t < T.crash) return { x: boot(t).x, y: stage.foot - 34 }
      return t < T.lands ? tossed(t).at : null
    },
    step(t: number, seconds: number, passes: (at: number) => boolean): void {
      const { foot, right, plot: { rows } } = stage, dirt = [RAMPS.lush[4], RAMPS.lush[3], RAMPS.dirt[4]]
      if (passes(T.there)) specks.puff(before() - 10, foot, 4, dirt, 26)
      for (const [at] of JUMPS) if (passes(at + 0.26)) specks.puff(before(), foot, 4, dirt, 30)
      // Its feet go through the grass while it pulls.
      const digs = PULLS.some(([at]) => t > at && t < at + 0.26) || (t > T.slips && t < T.flies)
      if (digs && Math.random() < seconds * 34) specks.crumbs(crawls(t) + 4 - Math.random() * 16, foot, foot + 2, 1, dirt)
      if (passes(T.inside)) {
        stage.shake(2.2); specks.puff(stands(), foot, 9, dirt, 60); specks.puff(stands() + 20, foot, 9, dirt, 60)
        specks.sparks(stands() + 14, foot - 14, 7, 60)
      }
      if (passes(T.legs)) specks.puff(stands() + 8, foot, 6, dirt, 34)
      for (const at of STEPS) if (passes(at)) specks.puff(boot(t).x, foot, 3, dirt, 26)
      if (passes(T.crash)) {
        stage.rustle(3.4, rows.length - 2); stage.rustle(1.4, rows.length - 1); stage.shake(2)
        specks.letters(right + 2, foot - 24, foot, 9, 4, 1.5)
        specks.puff(right, foot - 10, 14, [RAMPS.dirt[4], RAMPS.cream[3]], 70)
      }
      if (passes(T.lands)) specks.crumbs(stage.head.x, stage.head.y - 18, foot, 6, [RAMPS.dirt[3], RAMPS.pink[4], RAMPS.dirt[4]])
    },
    behind(t: number): void {
      const { foot } = stage
      if (t > T.crash + 0.04) return
      const { x, y, leans, high } = boot(t), legs = t >= T.legs, rests = foot - y
      if (t < T.inside) {
        const at = crawls(t), jump = JUMPS.find(([from]) => t > from && t < from + 0.26)
        const up = jump ? arc(along(t, jump[0], jump[0] + 0.26)) * jump[1] : t > T.flies ? 5 : 0, pose = hunter(t)
        stage.shade(at, foot, 34)
        // Rubber: as thick as the toe where it still belongs to the boot, and as thin as a string where it is pulled.
        const pull = drawn(t) / 39, toe = { x: x + WELLY.toe.x - 7, y: foot - 9 }
        const jaws = { x: at - JAWS.x - pose.leans + 4, y: foot - JAWS.y - up }, thin = 6.4 - 3.4 * pull
        if (t > T.bites && pull > 0.02) {
          stage.stem([toe, { x: (toe.x + jaws.x) / 2, y: (toe.y + jaws.y) / 2 + (1 - pull) }, jaws], share => thin + (12 - thin) * (1 - share) ** 3, RUBBER)
        }
        stage.beetle(KIND, OWN, pose, at, foot - up)
      }
      stage.shade(x + 6, foot, 44 - rests)
      // What used to be a beetle: six legs under a boot, and two eyes at the top of it.
      if (legs) {
        stage.beetle(KIND, OWN, { ...STANDS, crown: null, step: t > T.runs ? -(x - stands()) / 17 : 0, dips: 0 }, x + 7, foot, { back: true, head: false })
      }
      stage.put('welly', wellyOf, x, y + 1, { leans, high })
      const { from, by, to } = flower(t), line = bow(from, by, to, 12)
      stage.stem(line, 2)
      for (const [nth, back] of [[3, false], [5, true]] as const) stage.put('leaf 9', () => leafOf(9), line[nth].x, line[nth].y, { back })
      if (t > T.eyes) {
        const out = beyond(along(t, T.eyes, T.eyes + 0.14)), bites = [T.snaps, T.again].some(at => t > at - 0.1 && t < at)
        const snapped = [T.snaps, T.again].some(at => t >= at && t < at + 0.12)
        const leansOut = arc(along(t, T.snaps - 0.08, T.snaps + 0.14)) * 6 + arc(along(t, T.again - 0.08, T.again + 0.14)) * 7 + (t > T.runs ? 5 : 0)
        const since = t - T.eyes
        const pose: Bearing = {
          ...STANDS, crown: null, look: since < 0.2 ? 'wide' : since < 0.29 ? 'shut' : snapped ? 'glad' : t > T.again ? 'cross' : 'wide',
          gaze: since < 0.2 ? [0.6, 0.3] : [-1, 0], bites: bites || (t > T.runs && Math.floor(t * 9) % 2 === 0) ? 1 : 0,
          feelers: since < 0.2 ? -0.8 : 0.2,
        }
        // Only what is over the edge of the shaft is there to see.
        const hy = from.y - 7 * out + 3
        stage.beetle(KIND, OWN, pose, 0, 0, { back: true, body: false, head: { x: from.x + 1 + leansOut, y: hy }, below: from.y + 2 })
      }
      stage.put(`bloom ${LARGE}`, petals, to.x, to.y)
    },
    before(t: number): void {
      if (t < T.crash + 0.06) return
      const { at, turn } = tossed(t), ends = { x: at.x - Math.sin(turn) * 3, y: at.y + Math.cos(turn) * 3 }
      const top = { x: at.x + Math.sin(turn) * 13, y: at.y - Math.cos(turn) * 13 }
      stage.stem([ends, { x: (ends.x + top.x) / 2 + Math.cos(turn) * 1.5, y: (ends.y + top.y) / 2 + Math.sin(turn) * 1.5 }, top], 2)
      stage.put(`bloom ${LARGE}`, petals, top.x, top.y)
    },
    looked: (t: number): Place => t < 1 ? { x: stands() + 8, y: stage.foot - 34 } : { x: stage.head.x + 3, y: stage.head.y - 14 * stage.tall },
  }
}

export const bootEater: Cartoon = {
  seconds: T.over, play,
  moments: [
    ...JUMPS.map(([at]) => ({ at: at + 0.12, kind: 'munch' as const })), { at: T.bites, kind: 'munch' },
    ...PULLS.map(([at]) => ({ at, kind: 'step' as const })), { at: T.flies, kind: 'whoosh' }, { at: T.inside, kind: 'thud' },
    { at: T.legs, kind: 'pop' }, { at: T.eyes, kind: 'pop' },
    { at: T.snaps, kind: 'munch' }, { at: T.again, kind: 'munch' }, ...STEPS.map(at => ({ at, kind: 'step' as const })),
    { at: T.crash, kind: 'thud' }, { at: T.crash + 0.08, kind: 'whoosh' }, { at: T.lands, kind: 'pop' },
  ],
}
