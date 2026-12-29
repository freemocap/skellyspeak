import type { Gesture } from './acting'

export type IntroBring = 'hop' | 'brambles' | 'network' | 'bridges'
export type IntroSampleKind = 'talk' | 'network' | 'board'

/** What the great Skelly tells his tiny courier, one beat at a time: what he does, what lights up on the globe,
 * and which compact in-game sample appears beside his line. */
export const STORY: readonly { says: string; does: Gesture; brings?: IntroBring; sample?: IntroSampleKind }[] = [
  { says: 'Hello! We are Skelly. You, little one, are Our courier on the ground.', does: 'hello', brings: 'hop' },
  { says: 'Oh no. Babel brambles! They cut towns off whenever people stop understanding each other.', does: 'shock', brings: 'brambles' },
  { says: 'Brambles cannot hold bones. Walk into a town, talk with locals, and the brambles let go.', does: 'bones', sample: 'talk' },
  { says: 'Every cleared square joins SkellyNet. Golden roads link nearby cities. Bigger cities reach farther.', does: 'show', brings: 'network', sample: 'network' },
  { says: 'Linked neighbors post on the SkellyNet Message Board. Upvote news, earn coins, and bridge languages.', does: 'go', brings: 'bridges', sample: 'board' },
]
export const ASKS = 'Where shall we start SkellyNet? Choose as many languages as you like.'
export const FAREWELL = 'Carry the word, little courier. Connect the world!'
