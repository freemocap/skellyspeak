/** One night in the garden. Beetles come down out of the brambles to eat what grows there, and each of them carries words that
 * nobody has understood. Whoever knows a word takes it off its back, and a beetle that carries nothing any more is a butterfly.
 * Nothing here knows of a screen, a voice or a clock: whoever plays it says how much time has gone by, and is told what happened. */

export type Game = 'slingshot' | 'megaphone'
/** Most of them walk. A runner is small and quick, a twin carries two words, a golden one runs across and is worth more, and the king
 * comes last, with many words on his back. */
export type BugKind = 'walker' | 'runner' | 'twin' | 'gold' | 'king'

export interface Bug {
  readonly id: number
  readonly kind: BugKind
  /** The row it comes along, with a bed at its end. The golden one runs right through, and the king takes the middle for himself. */
  readonly lane: number
  /** The words that are still on its back, by their places. */
  words: readonly number[]
  /** How far it has come, from the brambles at 0 to the bed at 1. */
  at: number
  /** It comes nearer, it eats, something is on its way to it, it is a butterfly, butterflies carry it off, it has eaten all there was, or it
   * runs away because it gets light. */
  state: 'comes' | 'eats' | 'struck' | 'free' | 'carried' | 'full' | 'flees'
  /** So long it has been doing that, in seconds. */
  since: number
  /** For so long it stands still because something bounced off its back. */
  dazed: number
}

/** The word that is called out at the slingshot, and how often something else was hit for it. */
export interface Call { word: number; bug: number; since: number; times: number; helped: boolean; misses: number }

export interface Night {
  readonly game: Game
  readonly lanes: number
  time: number
  /** So long it lasts until the king comes. */
  readonly length: number
  phase: 'night' | 'king' | 'dawn' | 'over'
  bugs: Bug[]
  /** What is left on each plant. */
  leaves: number[]
  call: Call | null
  /** So many words in a row were right, and so many at most. */
  chain: number
  longest: number
  freed: number
  /** The butterflies that are still around. A few of them carry a beetle off that has come too near. */
  swarm: number
  /** How fast everything goes. It follows whoever plays. */
  tempo: number
  /** So long he looks for another stone, in seconds, after one that went astray. Whoever just shoots at all of them gets nowhere. */
  reloads: number
}

export type NightEvent =
  | { kind: 'comes'; bug: Bug }
  | { kind: 'called'; word: number; again: boolean }
  /** It was right, and something flies to this beetle now. `last` is whether that was all it carried. */
  | { kind: 'hit'; bug: Bug; word: number; chain: number; last: boolean }
  /** It was another one that had been called. */
  | { kind: 'bounced'; bug: Bug; word: number }
  /** What flew there has come. */
  | { kind: 'off'; bug: Bug; word: number }
  | { kind: 'freed'; bug: Bug; worth: number }
  | { kind: 'bites'; bug: Bug; left: number }
  | { kind: 'saved'; bug: Bug }
  | { kind: 'king'; bug: Bug }
  | { kind: 'dawn' }
  | { kind: 'over' }

export const LEAVES = 3
/** So many butterflies stay around at most, and so many it takes to carry a beetle off. */
export const [SWARM, CARRY] = [6, 3]
/** So long something flies until it is there. The words of a megaphone are already on their way while they are being understood. */
export const FLIES = 0.28
const DAZED = 0.9
/** The first bite comes after so long, and each one after that. */
const [FIRST_BITE, BITE] = [1.3, 1.9]
/** A word is called again after so long, and after so long the beetle that has it gives itself away. */
const [AGAIN, HINT] = [3.6, 7]
/** How long he looks for another stone, and so much longer after each further one that goes astray for the same word. */
export const [RELOADS, LONGER] = [1.3, 0.8]
/** After so many of them the beetle that has the word gives itself away. */
const TELLS = 2
/** With so many words a night begins, and another one comes for every few that were right. */
const [FIRST_WORDS, RIGHTS_PER_WORD] = [3, 3]
const GOLD_WORTH = 3
const GOLD_CROSSES = 7

interface Pace {
  length: number
  /** From the brambles to the bed, in seconds. */
  walk: number
  /** So many are on the way at once: in the beginning, and at the end. */
  many: readonly [number, number]
  /** At least so long between two that come. */
  gap: number
  /** Whoever needs so long for a word is neither too fast nor too slow. */
  ideal: number
}
/** Saying a word takes longer than hitting a beetle, and it has to be understood as well. */
const PACES: Record<Game, Pace> = {
  slingshot: { length: 60, walk: 12.5, many: [2.4, 5], gap: 0.75, ideal: 2.1 },
  megaphone: { length: 66, walk: 17, many: [2, 4], gap: 1.1, ideal: 3.1 },
}
/** How fast a night begins, how slow and how fast it can become, and how many there are of them, each from the easiest to the hardest. It
 * follows whoever plays, but whoever wants it calm has it calm to the end. */
const BEGINS = [0.72, 1.24] as const, SLOWEST = [0.55, 1] as const, FASTEST = [1.05, 1.9] as const, CROWD = [0.85, 1.25] as const
/** The night has quieter moments, and each time it gets a little louder after them. */
const SWELL = { times: 3, deep: 0.3 }
/** The king carries so many words, and takes as long for his way as somebody would need for them who goes on as they have just been,
 * and a little longer: that is close for whoever is quick and for whoever is not. It lies between these, in seconds. */
const KING = { words: 5, spare: 1.6, least: 6.5, most: 36 }
/** So many of the last ones tell how long somebody takes for one. */
const LATELY = 8

export interface Plan {
  game: Game
  lanes: number
  /** So many words there are tonight. */
  words: number
  /** How hard it is to be, from 0 to 1. After that the night follows whoever plays. */
  hard: number
  /** Whether two words sound so much alike that nobody should have to tell them apart at the same time. */
  alike?: (one: number, other: number) => boolean
  random: () => number
}

export interface Playing {
  readonly night: Night
  /** So much time has gone by. `pace` is less than 1 while they move more slowly, because somebody is speaking. */
  step: (seconds: number, pace?: number) => NightEvent[]
  /** Something is shot at one of the words of a beetle. */
  shoot: (bug: number, word: number) => NightEvent[]
  /** Somebody has said a word aloud. */
  said: (word: number) => NightEvent[]
  /** Whoever plays has asked what this one is called. */
  help: (word: number) => void
}

export function startNight({ game, lanes, words, hard, alike = () => false, random }: Plan): Playing {
  const wants = Math.min(1, Math.max(0, hard)), between = ([easy, hardest]: readonly [number, number]) => easy + (hardest - easy) * wants
  const pace = PACES[game], begins = between(BEGINS), tempos = [between(SLOWEST), between(FASTEST)], crowd = between(CROWD)
  const night: Night = {
    game, lanes, time: 0, length: pace.length, phase: 'night', bugs: [], leaves: Array.from({ length: lanes }, () => LEAVES), call: null,
    chain: 0, longest: 0, freed: 0, swarm: 0, tempo: begins, reloads: 0,
  }
  let [ids, quiet, sinceHit, golden, lastCalled, rights] = [0, 0.2, 0, false, -1, 0]
  /** What is on its way to a beetle, and how many bites each of them has had. */
  let flying: { bug: Bug; word: number; in: number }[] = []
  const bites = new Map<number, number>()
  /** How long each of the last ones took, with whatever went wrong before it, how long the one takes that somebody is at now, and how long
   * the king will take for all of his way. */
  let [lately, working, reign]: [number[], number, number] = [[], 0, KING.most]
  /** When each word was last there, and how often it still has to come back because it was not known. */
  const [seen, wrong] = [Array.from({ length: words }, () => -99), Array.from({ length: words }, () => 0)]
  let events: NightEvent[] = []
  const tell = (event: NightEvent) => { events.push(event) }
  const told = () => { const all = events; events = []; return all }

  const there = () => night.bugs.filter(({ state }) => state === 'comes' || state === 'eats')
  /** The words of a beetle that nothing is flying to yet. */
  const open = (bug: Bug) => bug.words.filter(word => !flying.some(one => one.bug === bug && one.word === word))
  const carried = () => new Set(night.bugs.flatMap(bug => bug.state === 'comes' || bug.state === 'eats' || bug.state === 'struck' ? bug.words : []))
  const pick = <T,>(from: readonly T[]) => from[Math.floor(random() * from.length)]
  const become = (bug: Bug, state: Bug['state']) => { bug.state = state; bug.since = 0 }

  /** So many words come up by now. There is another one each time that a few were right, so that nobody has to tell more of them
   * apart than they can. */
  const met = () => Math.min(words, FIRST_WORDS + Math.floor(rights / RIGHTS_PER_WORD))
  /** Those that were not known come back soon, then the ones that have been away for longest. */
  function nextWords(many: number): number[] {
    const on = carried(), known = met()
    const all = Array.from({ length: words }, (_, word) => word).filter(word => !on.has(word) && word < known), apart = all.filter(word => ![...on].some(other => alike(word, other)))
    // With nothing else left it is better than nobody at all.
    const free = apart.length >= many ? apart : all
    const worth = (word: number) => night.time - seen[word] + wrong[word] * 8 + random() * 5
    return free.map(word => [worth(word), word]).sort(([one], [other]) => other - one).slice(0, many).map(([, word]) => word)
  }

  function send(kind: BugKind): Bug | null {
    const wanted = kind === 'king' ? Math.min(KING.words, words) : kind === 'twin' ? 2 : 1
    const load = nextWords(wanted)
    if (load.length === 0) return null
    const taken = new Set(night.bugs.filter(({ state, kind: other }) => other !== 'gold' && state !== 'free' && state !== 'carried').map(({ lane }) => lane))
    const lanesLeft = Array.from({ length: lanes }, (_, lane) => lane).filter(lane => !taken.has(lane))
    const lane = kind === 'king' ? (lanes - 1) / 2 : lanesLeft.length > 0 ? pick(lanesLeft) : kind === 'gold' ? Math.floor(random() * lanes) : null
    if (lane === null) return null
    const bug: Bug = { id: (ids += 1), kind: load.length < 2 && kind === 'twin' ? 'walker' : kind, lane, words: load, at: 0, state: 'comes', since: 0, dazed: 0 }
    night.bugs.push(bug)
    for (const word of load) seen[word] = night.time
    if (kind === 'king') reign = Math.min(KING.most, Math.max(KING.least, (lately.length > 0 ? lately.reduce((sum, one) => sum + one, 0) / lately.length : KING.most) * load.length * KING.spare))
    tell(kind === 'king' ? { kind: 'king', bug } : { kind: 'comes', bug })
    return bug
  }

  /** How many should be on the way now: more and more of them, with a breather now and then. */
  function wanted(): number {
    const far = Math.min(1, night.time / night.length), [from, to] = pace.many
    const swell = 1 - SWELL.deep * (0.5 + 0.5 * Math.cos((far * SWELL.times + 0.42) * Math.PI * 2)) * Math.min(1, far * 4)
    return Math.max(2, Math.min(lanes, met() - 1, (from + (to - from) * far) * swell * crowd * Math.sqrt(night.tempo)))
  }
  /** Something else than a walker comes along once one has got used to those, one kind after the other. */
  function kindNow(): BugKind {
    const far = night.time / night.length, chance = random()
    if (far > 0.6 && chance < 0.24) return 'twin'
    if (far > 0.28 && chance < 0.42) return 'runner'
    return 'walker'
  }

  function calls(): void {
    if (game !== 'slingshot') return
    const { call } = night
    const near = there().filter(bug => open(bug).length > 0 && (bug.kind === 'gold' || bug.at > (bug.kind === 'king' ? 0.1 : 0.03)))
    if (call) {
      if (near.some(bug => bug.id === call.bug && open(bug).includes(call.word))) return
      night.call = null
    }
    // With only one word there is nothing to choose, so it waits for the next one unless that beetle is close.
    if (near.length === 0 || (near.reduce((sum, bug) => sum + open(bug).length, 0) < 2 && near[0].at < 0.45 && night.phase === 'night')) return
    const nearest = near.reduce((one, other) => other.at > one.at ? other : one)
    const bug = near.find(({ kind }) => kind === 'gold') ?? (nearest.at > 0.62 || random() < 0.6 ? nearest : pick(near))
    const others = open(bug).filter(word => word !== lastCalled), word = pick(others.length > 0 ? others : open(bug))
    lastCalled = word
    night.call = { word, bug: bug.id, since: 0, times: 1, helped: false, misses: 0 }
    tell({ kind: 'called', word, again: false })
  }

  function feels(right: boolean): void {
    const took = night.call ? night.call.since : sinceHit
    const change = !right ? -0.08 : took < pace.ideal ? 0.04 : took > pace.ideal * 1.7 ? -0.035 : 0.01
    night.tempo = Math.min(tempos[1], Math.max(tempos[0], night.tempo + change * begins))
  }

  function strike(bug: Bug, word: number): void {
    feels(true); rights += 1
    lately = [...lately, working].slice(-LATELY); working = 0
    night.chain += 1; night.longest = Math.max(night.longest, night.chain)
    wrong[word] = Math.max(0, wrong[word] - 1); seen[word] = night.time; sinceHit = 0
    if (night.call?.word === word) night.call = null
    const last = open(bug).length === 1
    tell({ kind: 'hit', bug, word, chain: night.chain, last })
    flying.push({ bug, word, in: FLIES })
    if (last) become(bug, 'struck')
    else if (bug.kind !== 'king') bug.dazed = Math.max(bug.dazed, FLIES + 0.25)
  }

  function free(bug: Bug): void {
    const worth = bug.kind === 'gold' ? GOLD_WORTH : bug.kind === 'king' ? GOLD_WORTH + 2 : 1
    become(bug, 'free')
    night.freed += worth; night.swarm = Math.min(SWARM, night.swarm + 1)
    tell({ kind: 'freed', bug, worth })
    if (bug.kind === 'king') dawn()
  }

  function dawn(): void {
    night.phase = 'dawn'; night.call = null; quiet = 1.8
    for (const bug of there()) become(bug, 'flees')
    tell({ kind: 'dawn' })
  }

  /** It is at the bed. A few butterflies carry it off if there are enough of them, and otherwise it eats. */
  function arrives(bug: Bug): void {
    bug.at = 1
    if (bug.kind === 'king') { night.leaves = night.leaves.map(left => Math.max(0, left - 1)); tell({ kind: 'bites', bug, left: 0 }); become(bug, 'full'); dawn(); return }
    if (night.swarm >= CARRY) { night.swarm -= CARRY; become(bug, 'carried'); tell({ kind: 'saved', bug }); return }
    become(bug, 'eats')
  }

  function moves(bug: Bug, seconds: number): void {
    bug.since += seconds
    if (bug.dazed > 0) { bug.dazed -= seconds; return }
    if (bug.state === 'comes') {
      const walk = bug.kind === 'gold' ? GOLD_CROSSES : bug.kind === 'king' ? reign : pace.walk * (bug.kind === 'runner' ? 0.68 : bug.kind === 'twin' ? 1.25 : 1) / night.tempo
      bug.at += seconds / walk
      if (bug.at < 1) return
      if (bug.kind === 'gold') { become(bug, 'flees'); return }
      arrives(bug)
    } else if (bug.state === 'eats') {
      const had = bites.get(bug.id) ?? 0
      if (night.leaves[bug.lane] === 0) { become(bug, 'full'); return }
      if (bug.since < FIRST_BITE + BITE * had) return
      bites.set(bug.id, had + 1)
      night.leaves[bug.lane] -= 1; night.tempo = Math.max(tempos[0], night.tempo - 0.05)
      tell({ kind: 'bites', bug, left: night.leaves[bug.lane] })
      if (night.leaves[bug.lane] === 0) become(bug, 'full')
    }
  }

  /** After so long they are out of sight. */
  const STAYS: Partial<Record<Bug['state'], number>> = { free: 2.6, carried: 2, full: 3, flees: 1.6 }

  return {
    night,
    step(seconds, slowly = 1) {
      if (night.phase === 'over') return told()
      night.time += seconds; sinceHit += seconds; quiet -= seconds; night.reloads = Math.max(0, night.reloads - seconds)
      if (game === 'slingshot' ? night.call : there().length > 0) working += seconds
      for (const one of flying) one.in -= seconds
      const come = flying.filter(one => one.in <= 0)
      flying = flying.filter(one => one.in > 0)
      for (const { bug, word } of come) {
        bug.words = bug.words.filter(other => other !== word)
        tell({ kind: 'off', bug, word })
        if (bug.words.length === 0) free(bug)
      }
      for (const bug of night.bugs) moves(bug, bug.state === 'comes' || bug.state === 'eats' ? seconds * slowly : seconds)
      night.bugs = night.bugs.filter(({ state, since }) => since < (STAYS[state] ?? Infinity))
      if (night.phase === 'dawn') { if (quiet <= 0) { night.phase = 'over'; tell({ kind: 'over' }) } return told() }
      if (night.phase === 'night') {
        if (night.time >= night.length) { if (there().length === 0 || night.time > night.length + 6) { night.phase = 'king'; quiet = 0.9 } } else if (quiet <= 0 && there().filter(({ kind }) => kind !== 'gold').length < Math.round(wanted())) {
          const gold = !golden && night.time > night.length * 0.45
          if (gold) golden = true
          if (send(gold ? 'gold' : kindNow())) quiet = pace.gap * (0.8 + random() * 0.5) / Math.sqrt(night.tempo)
        }
      } else if (quiet <= 0 && !night.bugs.some(({ kind }) => kind === 'king')) { if (!send('king')) dawn() }
      if (night.call) {
        const { call } = night
        call.since += seconds
        if (call.since > AGAIN * call.times) { call.times += 1; tell({ kind: 'called', word: call.word, again: true }) }
        if (call.since > HINT) call.helped = true
      }
      calls()
      return told()
    },
    shoot(id, word) {
      const bug = there().find(one => one.id === id), { call } = night
      if (!bug || !call || night.reloads > 0 || !open(bug).includes(word)) return told()
      if (word === call.word) { strike(bug, word); calls(); return told() }
      feels(false)
      night.chain = 0; wrong[call.word] += 1; bug.dazed = DAZED * 0.4
      night.reloads = RELOADS + LONGER * call.misses; call.misses += 1
      if (call.misses >= TELLS) call.helped = true
      tell({ kind: 'bounced', bug, word })
      return told()
    },
    said(word) {
      const bug = there().filter(one => open(one).includes(word)).sort((one, other) => other.at - one.at)[0]
      if (bug) strike(bug, word)
      return told()
    },
    help(word) {
      if (night.call?.word === word) night.call.helped = true
      wrong[word] += 1
    },
  }
}
