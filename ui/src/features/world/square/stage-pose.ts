import type { Face } from '../art/passers-by'

/** How somebody holds themself at a moment: how far up from the edge of their step they are, what their head does over their shoulders,
 * what their face says, and whether an arm is up. Everything has a reason: they breathe, walk, speak, look for somebody, or are glad. */

/** `seeks` is whoever looks for somebody and says nothing just now, and `no` whoever is not the one. */
export type Mood = 'calm' | 'seeks' | 'speaks' | 'found' | 'smiles' | 'cheers' | 'no'
type Arm = 'waves' | 'seeks' | null
export interface Pose { up: number; head: { x: number; y: number }; face: Face; arm: Arm }

/** What there is to know of somebody for that. */
export interface Moment {
  mood: Mood
  /** For how long they have been in that mood, and the time that goes on for everybody. */
  t: number
  clock: number
  /** A share between 0 and 1 of their own, so that no two of them do the same at once. */
  own: number
  waves: boolean
  blink: boolean
  look: -1 | 0 | 1
  /** How far they have walked, and which way they are going, while they walk. */
  walked: { far: number; to: -1 | 1 } | null
}

/** So long somebody shakes their head before they are crossed out. */
export const SHAKES = 0.55
/** So long somebody who was found is glad on the spot before they go, and so long everybody cheers and smiles. */
export const JOY = 0.6
export const CHEERS = 3
export const SMILES = 4
/** How far one step goes, in pixels. */
const STEP = 25
/** Somebody who is waiting looks around for so long, and then rests for so long. */
const [AROUND, RESTS] = [2.4, 2.8]
const MOUTHS: readonly Face['mouth'][] = ['open', 'closed', 'wide', 'open', 'closed', 'open', 'wide', 'closed']

const swing = (t: number) => Math.abs(Math.sin(t * Math.PI))
const at = (up: number, face: Face, head = { x: 0, y: 0 }, arm: Arm = null): Pose => ({ up, head, face, arm })
const LAUGHS: Face = { mouth: 'wide', blink: false, glad: true }

export function poseOf(now: Moment): Pose {
  const { mood, t, clock, own, waves, blink, look, walked } = now
  if (walked) {
    const { far, to } = walked, up = swing(far / STEP) * 3.4, head = { x: 0, y: swing((far - 5) / STEP) - 0.5 }
    if (mood === 'found') return at(up, Math.floor(clock * 7) % 3 ? LAUGHS : { ...LAUGHS, mouth: 'closed' }, head, 'waves')
    return at(up, { mouth: 'closed', blink, look: to }, head, mood === 'seeks' ? 'seeks' : null)
  }
  // Their chest goes up when they breathe in, and the head comes after it.
  const breath = (late: number) => Math.sin(clock * 1.9 + own * 9 - late) > 0.35 ? 1 : 0, chest = breath(0), head = { x: 0, y: breath(0.5) - chest }
  const calm = at(chest, { mouth: 'closed', blink, look }, head)
  switch (mood) {
    case 'speaks': return at(chest, { mouth: MOUTHS[Math.floor(clock * 8.5) % MOUTHS.length], blink, look }, { x: 0, y: Math.max(0, Math.sin(clock * 6.3)) * 1.2 })
    case 'seeks': {
      const step = t % (AROUND + RESTS), looks = ([1, 1, -1, 1] as const)[Math.floor(step / 0.6) % 4]
      return step < AROUND ? { ...calm, face: { mouth: 'closed', blink, look: looks }, head: { x: looks, y: head.y }, arm: 'seeks' } : calm
    }
    case 'found': return at(swing(t / JOY * 2) * 8, LAUGHS)
    case 'cheers': {
      const jump = swing((t + own * 0.6) * 2.35)
      return at(jump * 7, jump > 0.2 ? LAUGHS : { ...LAUGHS, mouth: 'closed' }, { x: 0, y: jump > 0.6 ? 1 : 0 }, own < 0.5 ? 'waves' : null)
    }
    case 'smiles': { const late = (t - own * 0.5) / 0.28; return at(late > 0 && late < 1 ? swing(late) * 3 : chest, { mouth: 'closed', blink: false, glad: true }) }
    case 'no': return at(0, { mouth: 'closed', blink: true, sorry: true }, { x: Math.sin(t / SHAKES * Math.PI * 5) * 4.2, y: 0 })
    case 'calm': {
      if (!waves) return calm
      const beat = (clock * 1.5 + own) % 1
      return at(swing(beat * 2) * (beat < 0.5 ? 6 : 2), { mouth: beat < 0.6 ? 'wide' : 'open', blink: false }, undefined, 'waves')
    }
  }
}

/** The same without any movement. */
export const stillPose = ({ mood, waves }: Pick<Moment, 'mood' | 'waves'>): Pose => {
  const glad = mood === 'found' || mood === 'smiles' || mood === 'cheers'
  return at(0, { mouth: mood === 'cheers' || mood === 'found' ? 'wide' : 'closed', blink: false, glad }, undefined, waves ? 'waves' : null)
}
