import { describe, expect, it } from 'vitest'
import { JOY, SHAKES, poseOf, stillPose, type Moment, type Mood } from './stage-pose'

const NOW: Moment = { mood: 'calm', t: 0, clock: 0, own: 0.3, waves: false, blink: false, look: 0, walked: null }
/** Somebody for so many seconds, sixty times in each. */
const film = (how: Partial<Moment>, seconds: number) => Array.from({ length: Math.round(seconds * 60) }, (_, nth) => poseOf({ ...NOW, ...how, t: nth / 60, clock: nth / 60 }))
const ups = (poses: ReturnType<typeof film>) => poses.map(({ up }) => up)

describe('how somebody holds themself', () => {
  it('breathes while nothing happens, and never stands like a cutout', () => {
    const poses = film({}, 6)
    expect(new Set(ups(poses))).toEqual(new Set([0, 1]))
    expect(poses.every(({ arm }) => arm === null)).toBe(true)
  })

  it('goes up and down with every step, and looks where it goes', () => {
    const poses = Array.from({ length: 100 }, (_, far) => poseOf({ ...NOW, walked: { far, to: -1 } }))
    expect(Math.max(...ups(poses))).toBeGreaterThan(3); expect(Math.min(...ups(poses))).toBeLessThan(0.5)
    expect(poses.every(({ face }) => face.look === -1)).toBe(true)
  })

  it('shakes the head and not the shoulders of whoever is not the one', () => {
    const poses = film({ mood: 'no' }, SHAKES), aside = poses.map(({ head }) => head.x)
    expect(Math.min(...aside)).toBeLessThan(-3); expect(Math.max(...aside)).toBeGreaterThan(3)
    expect(new Set(ups(poses))).toEqual(new Set([0]))
    expect(poses.every(({ face }) => face.sorry)).toBe(true)
  })

  it('hops for joy, and lands before it goes', () => {
    const poses = ups(film({ mood: 'found' }, JOY))
    expect(Math.max(...poses)).toBeGreaterThan(7); expect(poses[poses.length - 1]).toBeLessThan(2)
  })

  it('has an arm up to wave, and a hand over the eyes to look for somebody', () => {
    expect(film({ waves: true }, 2).every(({ arm }) => arm === 'waves')).toBe(true)
    expect(Math.max(...ups(film({ waves: true }, 2)))).toBeGreaterThan(5)
    // They look around, and then they rest for a while.
    expect(new Set(film({ mood: 'seeks' }, 5).map(({ arm }) => arm))).toEqual(new Set(['seeks', null]))
    expect(new Set(film({ mood: 'seeks' }, 2).map(({ face }) => face.look))).toEqual(new Set([-1, 1]))
  })

  it('moves the mouth of whoever speaks', () => {
    expect(new Set(film({ mood: 'speaks' }, 2).map(({ face }) => face.mouth))).toEqual(new Set(['open', 'closed', 'wide']))
  })

  it.each(['calm', 'seeks', 'speaks', 'found', 'smiles', 'cheers', 'no'] as Mood[])('stands still where nothing should move: %s', mood => {
    expect(stillPose({ mood, waves: false })).toMatchObject({ up: 0, head: { x: 0, y: 0 }, arm: null })
    expect(stillPose({ mood, waves: true }).arm).toBe('waves')
  })
})
