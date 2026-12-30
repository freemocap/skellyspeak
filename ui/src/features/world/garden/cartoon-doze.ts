import { PETAL, ROSY, bloomOf, knobOf, leafOf } from '../art/cartoon'
import { RAMPS } from '../art/palette'
import { along, arc, beyond, bow, brakes, keyed, soft, swings, type Cartoon, type Key, type Place, type Stage } from './cartoon'
import type { Act, Reaches } from './gardener'

/** Skelly waters the garden and falls asleep over it. What he waters then is his own boot, and whatever gets water in this garden grows. */

/** When what happens, in seconds. */
const T = { nods: 0.5, starts: 0.98, sleeps: 1.5, opens: 3.24, tickles: 3.6, sneezes: 5.06, hedge: 5.36, wakes: 5.6, looks: 5.86, sits: 6.5, over: 7.5 }
/** When it grows, and how much of its stem is there after that. */
const GROWS = [[1.74, 0.24], [2.2, 0.56], [2.66, 1]] as const
/** How large its bud is until it opens, as a share of the flower. */
const SWELLS: readonly Key[] = [
  [GROWS[0][0], 0.24], [GROWS[1][0], 0.28], [GROWS[1][0] + 0.2, 0.42, brakes], [GROWS[2][0], 0.44], [GROWS[2][0] + 0.2, 0.7, brakes], [T.opens, 0.8],
]
/** Three times he draws his breath, each time deeper. */
const GULPS = [3.86, 4.2, 4.54] as const

const FIST = [0.85, 1, 1, 1, 1], SPREAD = [0.05, 0.1, 0.06, 0.1, 0.2]
const can = (x: number, y: number): Reaches => ({ at: [x, y, 0.11], point: [1, -0.4, 0.05], palm: [0, -1, 0.3], elbow: [0.1, -1, -0.4], curl: FIST })
const HANGS: Reaches = { at: [-0.1, -0.41, 0.09], point: [-0.02, -1, 0.1], palm: [1, 0, 0.2], elbow: [-0.6, -0.6, 0.4] }

function play(stage: Stage) {
  const { specks } = stage
  /** In meters from the middle of his chest: the edge of his boot, where the stem bends out around the can, and where his nose will be. */
  const [ROOT, OUT, NOSE] = [[0.17, -0.6, 0], [0.6, -0.24, 0], [0.33, 0.17, 0]] as const
  const large = () => Math.round(17 * stage.tall)
  const grown = (t: number) => GROWS.reduce((was, [at, to]) => t < at ? was : was + (to - was) * beyond(along(t, at, at + 0.3)), 0)
  function stem(t: number): Place[] {
    // It gets the worst of what he does, and swings for a while.
    const whips = t > T.sneezes ? swings(t - T.sneezes, 15, 2.6) * 34 * stage.tall : 0
    const breath = t > T.tickles && t < T.sneezes ? -arc(along(t, GULPS[2], T.sneezes)) * 5 : 0, sways = Math.sin(t * 2.4) * 1.4
    const shifted = stage.moved.x
    const root = stage.him(ROOT), out = stage.him(OUT), nose = stage.him(NOSE)
    const all = bow(
      root, { x: out.x + whips * 0.5 - shifted, y: out.y },
      { x: nose.x + whips + breath + sways - shifted, y: nose.y + Math.abs(whips) * 0.24 }, 26
    )
    const share = Math.min(1, grown(t)), whole = share * 26
    if (share <= 0) return []
    const last = Math.floor(whole), line = all.slice(0, last + 1)
    if (last < 26) {
      line.push({ x: all[last].x + (all[last + 1].x - all[last].x) * (whole - last), y: all[last].y + (all[last + 1].y - all[last].y) * (whole - last) })
    }
    return line
  }
  let wet = 0

  function pose(t: number): Act {
    const breathes = Math.sin(t * 3.4)
    if (t < T.starts) {
      const tired = soft(along(t, T.nods - 0.2, T.starts - 0.06))
      return {
        can: 24 + tired * 26, left: can(0.2 - tired * 0.2, -0.05 - tired * 0.12), right: HANGS,
        chest: { bend: 4 + tired * 8, lean: 4 + tired * 3 }, head: { turn: 46, bend: 9 + tired * 24, lean: 6 + tired * 4 }, glad: 0.4,
        lid: tired * 1.05, open: 0.4,
      }
    }
    // No, no. He was not asleep.
    if (t < T.starts + 0.26) return {
      can: 44, left: can(0.03, -0.1), right: HANGS, chest: { bend: 0, lean: 1 }, head: { turn: 46, bend: -6, lean: 2 }, glad: 0.1, lid: 0.35,
      open: 0.7,
    }
    if (t < T.tickles) {
      const pushed = t > GROWS[2][0] + 0.06 ? 7 : 0
      return {
        can: 60, left: can(-0.06, -0.16), right: HANGS, chest: { bend: 11 + breathes * 2.4, lean: 6, at: [0, -0.02, 0] },
        head: { turn: 45, bend: 27 - pushed + breathes * 3, lean: 10 }, glad: 0.55, lid: 1, open: 0.55 + Math.max(0, breathes) * 0.5,
      }
    }
    if (t < T.sneezes) {
      // Something is in his nose, although he has none.
      const deep = GULPS.filter(at => t > at).length, twitches = t < GULPS[0] ? Math.sin(t * 48) * 3 : 0
      const rises: Reaches = {
        at: [-0.16 - deep * 0.02, -0.32 + deep * 0.1, 0.1], point: [-0.3, -1 + deep * 0.5, 0.2], palm: [0.6, 0, 0.8], elbow: [-0.9, -0.4, 0.3], curl: SPREAD,
      }
      return {
        can: 56, left: can(-0.05 - deep * 0.01, -0.15 + deep * 0.015), right: deep === 0 ? HANGS : rises,
        chest: { bend: 6 - deep * 7, lean: 3 - deep * 6, at: [-0.012 * deep, 0.008 * deep, 0] },
        head: { turn: 46 + twitches * 0.4, bend: 12 - deep * 17, lean: 6 - deep * 6 + twitches }, glad: 0,
        lid: deep === 0 ? 0.85 : 0.6 + deep * 0.14, open: 0.6 + deep * 0.75,
      }
    }
    if (t < T.wakes) return {
      can: -8, left: can(-0.13, -0.2),
      right: { at: [-0.3, -0.12, -0.1], point: [-1, 0.2, -0.1], palm: [0, -1, 0.3], elbow: [-0.4, 0.8, -0.3], curl: SPREAD },
      chest: { bend: 12, lean: 8, at: [0.03, -0.05, 0] }, head: { turn: 52, bend: 16, lean: 8 }, glad: 0, lid: 1,
      open: t < T.sneezes + 0.16 ? 1.5 : 0.2, quick: 40,
    }
    const blinks = t < T.wakes + 0.12 || (t > 5.92 && t < 6) || (t > 6.1 && t < 6.18)
    return {
      can: 0, left: can(-0.02, -0.2), right: HANGS, chest: { bend: 2, lean: t < T.sits ? -2 : 3 },
      head: { turn: 49, bend: t < T.sits ? 7 : 5, lean: t < T.looks ? 0 : t < T.sits ? -9 : 9 }, glad: t < T.sits + 0.1 ? 0.05 : 1,
      lid: blinks ? 1 : 0, open: t < T.sits ? 0.45 : 1,
    }
  }
  /** How far it throws him: back a little for each breath, and then all at once. */
  const throws = (t: number) => t < T.sneezes
    ? keyed(t, [
      [GULPS[0], 0], [GULPS[0] + 0.16, -5, brakes], [GULPS[1], -4], [GULPS[1] + 0.16, -10, brakes], [GULPS[2], -9],
      [GULPS[2] + 0.2, -19, brakes], [T.sneezes - 0.12, -21],
    ])
    : keyed(t, [[T.sneezes, -21], [T.sneezes + 0.05, 58, brakes], [T.sneezes + 0.12, 46], [T.wakes - 0.14, 34], [T.wakes + 0.1, 0]])
  return {
    him(t: number): Act { return { ...pose(t), thrown: throws(t) } },
    moved(t: number): Place {
      // It throws him back, boots and all.
      const since = t - T.sneezes
      return since < 0 ? { x: 0, y: 0 } : { x: -13 * brakes(Math.min(1, since / 0.3)), y: -arc(along(since, 0, 0.16)) * 5 }
    },
    step(t: number, seconds: number, passes: (at: number) => boolean): void {
      const { spout, foot, right } = stage, boot = stage.him([0.2, -0.66, 0]), low = stage.him([0, -0.78, 0]).y
      if (t < T.sneezes) {
        wet += seconds * 105
        for (; wet > 1; wet -= 1) {
          const held = along(t, T.nods, T.starts), hits = t > T.sleeps - 0.3 || held > 0.8
          specks.one({
            kind: 'drop', x: spout.x + (Math.random() - 0.5) * 5, y: spout.y + Math.random() * 3,
            dx: 34 * (1 - held) + 6 + (Math.random() - 0.5) * 12, dy: 8 + Math.random() * 14,
            floor: hits ? boot.y + Math.random() * 9 : low + Math.random() * 4, tone: RAMPS.dew[2 + Math.floor(Math.random() * 4)],
            size: 1 + Math.floor(Math.random() * 2),
          })
        }
        // It is full to the brim, and runs over.
        if (t > T.sleeps && Math.random() < seconds * 22) {
          specks.one({
            kind: 'drop', x: boot.x + (Math.random() - 0.3) * 24, y: boot.y - 2 + Math.random() * 5, dx: (Math.random() - 0.3) * 40,
            dy: -34 - Math.random() * 30, floor: low + Math.random() * 3, tone: RAMPS.dew[4 + Math.floor(Math.random() * 2)],
          })
        }
      }
      for (const [at] of GROWS) if (passes(at)) { const { x, y } = stem(at + 0.02).at(-1) ?? boot; specks.sparks(x, y, 5, 34) }
      const nose = stem(t).at(-1)
      if (passes(T.opens) && nose) { specks.sparks(nose.x, nose.y, 18, 60) }
      if (t > T.opens + 0.1 && t < T.sneezes - 0.3 && nose && Math.random() < seconds * 26) {
        specks.one({
          kind: 'spark', x: nose.x + (Math.random() - 0.5) * 14, y: nose.y + (Math.random() - 0.5) * 10, dx: -14 - Math.random() * 12,
          dy: -5 - Math.random() * 9, tone: RAMPS.gold[4],
        })
      }
      if (passes(T.sneezes) && nose) {
        stage.shake(2.6)
        const { x, y } = stage.head
        // Every petal that it had, and everything that was in his nose.
        for (let nth = 0; nth < 26; nth += 1) {
          specks.one({
            kind: 'petal', x: nose.x + (Math.random() - 0.5) * 16, y: nose.y + (Math.random() - 0.5) * 16,
            dx: 130 + Math.random() * (right - nose.x) * 1.7, dy: -70 + Math.random() * 90, floor: foot + 8 + Math.random() * 44,
            tone: RAMPS.pink[2 + nth % 4], rows: PETAL[nth % PETAL.length], spins: Math.random() * 9,
          })
        }
        for (let nth = 0; nth < 30; nth += 1) {
          specks.one({
            kind: 'dust', x: x + 14 + Math.random() * 10, y: y + 9 + (Math.random() - 0.5) * 10, dx: 190 + Math.random() * 330,
            dy: (Math.random() - 0.35) * 150, tone: RAMPS.white[4 + nth % 2], size: 2 + nth % 2,
          })
        }
        specks.puff(stage.him([-0.05, -0.79, 0]).x, low, 12, [RAMPS.lush[4], RAMPS.dirt[4], RAMPS.lush[3]], 54)
      }
      if (passes(T.hedge)) { stage.rustle(3); specks.letters(right + 4, foot - 40, foot, 7, 2, 1.4) }
    },
    behind(): void {},
    before(t: number): void {
      const line = stem(t), top = line.at(-1), since = t - T.sneezes
      if (!top) return
      if (since > 0 && since < 0.26) {
        // The wind that he makes.
        const { x, y } = stage.head, k = stage.tall
        for (const [nth, way] of [-0.42, -0.24, -0.09, 0.05, 0.2, 0.38].entries()) {
          const near = (16 + since * 520 + nth % 2 * 12) * k, far = near + (34 + nth * 17 % 23) * k * (1 - since * 2)
          const to = (r: number): Place => ({ x: x + 6 * k + Math.cos(way) * r, y: y + 8 * k + Math.sin(way) * r })
          stage.streak(to(near), to(far), 3, 1.1 - since * 3.4)
        }
      }
      stage.stem(line, share => 2.6 - share * 0.8)
      const leaf = Math.round(13 * stage.tall), share = Math.min(1, grown(t))
      for (const [at, back] of [[0.16, true], [0.3, false], [0.5, true], [0.68, false]] as const) {
        if (share < at + 0.05 || line.length < 3) continue
        const { x, y } = line[Math.min(line.length - 1, Math.round(at * 26))]
        const long = Math.max(5, Math.round(leaf * Math.min(1, (share - at) * 4) * (1 - at * 0.3)))
        stage.put(`leaf ${long}`, () => leafOf(long), x, y, { back })
      }
      const r = large()
      if (t < T.sneezes) {
        // A bud, a larger one, one that is about to burst, and all of it.
        const opens = t < T.opens ? 0 : beyond(along(t, T.opens, T.opens + 0.24))
        const size = t < T.opens ? Math.round(r * keyed(t, SWELLS)) : r, part = Math.round(opens * 5) / 5
        stage.put(`bloom ${size} ${part}`, () => bloomOf(ROSY, size, part), top.x, top.y - (t < T.opens ? size * 0.5 : 0))
        return
      }
      const knob = Math.max(2, Math.round(r * 0.2))
      stage.put(`knob ${knob}`, () => knobOf(knob), top.x, top.y)
      if (t < T.wakes + 0.1) return
      // Here is something with petals, at last. It is somebody else who wants to sit down.
      const comes = along(t, T.wakes + 0.1, T.sits), from = { x: top.x + 60, y: -16 }, to = { x: top.x + 1, y: top.y - 5 }, sits = comes >= 1
      stage.fly(
        3, sits ? 3 + Math.round(Math.max(0, Math.sin((t - T.sits) * 4.4)) * 2) : t * 50,
        from.x + (to.x - from.x) * soft(comes) + Math.sin(t * 11) * 9 * (1 - comes),
        from.y + (to.y - from.y) * soft(comes) + Math.sin(t * 15) * 5 * (1 - comes)
      )
    },
    looked: (t: number): Place => t < 1 ? stage.head : stem(t).at(-1) ?? stage.head,
  }
}

export const dozer: Cartoon = {
  seconds: T.over, play, stands: 0.36,
  moments: [
    { at: 0.3, kind: 'splash' }, { at: T.starts, kind: 'step' }, { at: 1.3, kind: 'splash' },
    ...GROWS.map(([at]) => ({ at, kind: 'pop' as const })), { at: 2.44, kind: 'splash' }, { at: T.opens, kind: 'pop' },
    { at: 3.6, kind: 'splash' }, { at: T.sneezes, kind: 'whoosh' }, { at: T.sneezes + 0.05, kind: 'thud' }, { at: T.hedge, kind: 'whoosh' },
    { at: T.sits, kind: 'step' },
  ],
}
