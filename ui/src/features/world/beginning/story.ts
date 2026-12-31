import type { Gesture } from './acting'

export type IntroBring = 'hop' | 'brambles' | 'network' | 'bridges'
export type IntroSampleKind = 'talk' | 'games' | 'build' | 'network' | 'ranks' | 'board' | 'translators'

export interface IntroStep {
  says: string
  does: Gesture
  brings?: IntroBring
  sample?: IntroSampleKind
}

export interface IntroBeat extends IntroStep {
  /** Optional secondary cards offered when the learner pauses to press "Learn more". */
  more?: readonly IntroStep[]
}

/** What the great Skelly tells his tiny courier, one beat at a time: what he does, what lights up on the globe,
 * which compact in-game sample appears beside his line, and optional deeper pauses for curious players. */
export const STORY: readonly IntroBeat[] = [
  { says: 'Hello! We are Skelly. You, little one, are Our courier on the ground.', does: 'hello', brings: 'hop' },
  { says: 'Oh no. Babel brambles! They cut towns off whenever people stop understanding each other.', does: 'shock', brings: 'brambles' },
  {
    says: 'Brambles cannot hold bones. Walk into a town, talk with locals, and the brambles let go.',
    does: 'bones',
    sample: 'talk',
    more: [
      {
        says: 'Talk with locals or play town games in the square, café, gym, and garden to earn coins.',
        does: 'show',
        sample: 'games',
      },
      {
        says: 'Spend coins to build and upgrade places in town. Every improvement pushes your town’s range farther.',
        does: 'bones',
        brings: 'network',
        sample: 'build',
      },
    ],
  },
  {
    says: 'Every cleared square joins SkellyNet. Golden roads link nearby cities. Bigger cities reach farther.',
    does: 'show',
    brings: 'network',
    sample: 'network',
    more: [
      {
        says: 'Upgrade a city’s hub rank to stretch its links to neighbors, or lay sea cables across oceans.',
        does: 'show',
        brings: 'network',
        sample: 'ranks',
      },
    ],
  },
  {
    says: 'Linked neighbors post on the SkellyNet Message Board. Upvote news, earn coins, and bridge languages.',
    does: 'go',
    brings: 'bridges',
    sample: 'board',
    more: [
      {
        says: 'Your board shows your connected line first. Hire café guests or close friends to translate between languages.',
        does: 'go',
        brings: 'bridges',
        sample: 'translators',
      },
    ],
  },
]
export const ASKS = 'Where shall we start SkellyNet? Choose as many languages as you like.'
export const FAREWELL = 'Carry the word, little courier. Connect the world!'
