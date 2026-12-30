import { describe, expect, it } from 'vitest'
import { sequence } from '../../../domain/world/noise'
import { CARRY, LEAVES, RELOADS, startNight, type Game, type NightEvent, type Playing } from './night'

const start = (game: Game = 'slingshot', { lanes = 5, words = 8, hard = 0.4, seed = 1 } = {}): Playing => startNight({ game, lanes, words, hard, random: sequence(seed) })
/** Goes on until something has happened, or for so many seconds. */
function until(playing: Playing, wanted: (event: NightEvent) => boolean, seconds = 200, each: (events: readonly NightEvent[]) => void = () => {}): NightEvent | undefined {
  for (let gone = 0; gone < seconds; gone += 1 / 30) { const events = playing.step(1 / 30); each(events); const found = events.find(wanted); if (found) return found }
  return undefined
}
const open = ({ night }: Playing) => night.bugs.filter(({ state }) => state === 'comes' || state === 'eats')
/** Somebody who always knows it. */
const shootsRight = (playing: Playing) => { const { call } = playing.night; return call ? playing.shoot(call.bug, call.word) : [] }

describe('at the slingshot', () => {
  it('calls a word soon, and always one that somebody carries', () => {
    const playing = start()
    expect(until(playing, ({ kind }) => kind === 'called', 6)).toBeDefined()
    for (let nth = 0; nth < 20; nth += 1) {
      until(playing, () => playing.night.call !== null, 20)
      const { call } = playing.night
      expect(playing.night.bugs.find(({ id }) => id === call!.bug)!.words).toContain(call!.word)
      shootsRight(playing)
      playing.step(1 / 30)
    }
  })

  it('has everything bounce off that carries something else, and that one come nearer all the same', () => {
    const playing = start()
    until(playing, () => playing.night.call !== null && open(playing).length > 1, 20)
    const { call } = playing.night, other = open(playing).find(({ id }) => id !== call!.bug)!
    const [event] = playing.shoot(other.id, other.words[0])
    expect(event).toMatchObject({ kind: 'bounced', word: other.words[0] })
    expect(playing.night).toMatchObject({ chain: 0, freed: 0 })
    expect(playing.night.call).toBe(call)
    until(playing, () => playing.night.reloads === 0, 5)
    expect(shootsRight(playing)[0]).toMatchObject({ kind: 'hit', chain: 1, last: true })
    // It is free once the water has come there, and is a butterfly then.
    expect(until(playing, ({ kind }) => kind === 'freed', 2)).toBeDefined()
    expect(playing.night).toMatchObject({ freed: 1, swarm: 1 })
  })

  it('takes time for another stone after one that went astray, and more of it each time, so that shooting at everything is of no use', () => {
    const playing = start(), took: number[] = []
    until(playing, () => playing.night.call !== null && open(playing).length > 1, 20)
    const { call } = playing.night, others = () => open(playing).find(({ id, words }) => id !== call!.bug && words.length > 0)!
    for (let nth = 0; nth < 3; nth += 1) {
      expect(playing.shoot(others().id, others().words[0])).toMatchObject([{ kind: 'bounced' }])
      expect(shootsRight(playing)).toEqual([])
      took.push(playing.night.reloads)
      until(playing, () => playing.night.reloads === 0, 6)
    }
    expect(took[0]).toBeCloseTo(RELOADS)
    expect(took[2]).toBeGreaterThan(took[1])
    // Whoever has been wrong twice is shown who has it.
    expect(call!.helped).toBe(true)
    const wild = start('slingshot', { seed: 6 }), random = sequence(9)
    until(wild, ({ kind }) => kind === 'over', 300, () => { const all = open(wild).flatMap(({ id, words }) => words.map(word => [id, word] as const)); if (all.length > 0 && wild.night.reloads === 0) wild.shoot(...all[Math.floor(random() * all.length)]) })
    const careful = start('slingshot', { seed: 6 })
    until(careful, ({ kind }) => kind === 'over', 300, () => { const { call } = careful.night; if (call && call.since > 1.6) shootsRight(careful) })
    expect(wild.night.freed).toBeLessThan(careful.night.freed * 0.75)
  })

  it('says a word again to whoever does not know it, and then shows who has it', () => {
    const playing = start(), said: boolean[] = []
    until(playing, ({ kind }) => kind === 'called', 10)
    const { call } = playing.night
    until(playing, () => playing.night.call !== call || call!.helped, 30, events => { for (const event of events) if (event.kind === 'called') said.push(event.again) })
    expect(call!.helped).toBe(true)
    expect(said).toContain(true)
  })

  it('begins with a few words, and brings another one each time that those were known', () => {
    const met = (right: boolean) => { const playing = start('slingshot', { seed: 3 }), words = new Set<number>(); until(playing, ({ kind }) => kind === 'dawn', 25, events => { for (const event of events) if (event.kind === 'comes') event.bug.words.forEach(word => words.add(word)); if (right) shootsRight(playing) }); return words.size }
    expect(met(false)).toBe(3)
    expect(met(true)).toBeGreaterThan(5)
  })
})

describe('through the megaphone', () => {
  it('hits whoever is nearest of those that carry the word', () => {
    const playing = start('megaphone')
    until(playing, () => open(playing).length > 0, 10)
    const [bug] = open(playing), [word] = bug.words
    expect(playing.night.call).toBeNull()
    expect(playing.said(word)[0]).toMatchObject({ kind: 'hit', word, bug: { id: bug.id } })
    // Saying it into the empty garden does nothing.
    expect(playing.said(99)).toEqual([])
  })

  it('has them come more slowly while somebody speaks', () => {
    const [quick, slow] = [start('megaphone'), start('megaphone')]
    for (const playing of [quick, slow]) until(playing, () => open(playing).length > 0, 10)
    const from = open(quick)[0].at
    for (let nth = 0; nth < 60; nth += 1) { quick.step(1 / 30); slow.step(1 / 30, 0.3) }
    expect(open(slow)[0].at - from).toBeLessThan((open(quick)[0].at - from) * 0.5)
  })
})

describe('the whole night', () => {
  it('lets beetles eat where nobody does anything, and nothing worse than that', () => {
    const playing = start(), kinds = new Set<string>()
    until(playing, ({ kind }) => kind === 'over', 200, events => { for (const { kind } of events) kinds.add(kind) })
    expect(kinds).toContain('bites')
    expect(playing.night.phase).toBe('over')
    expect(playing.night.leaves.every(left => left >= 0 && left <= LEAVES)).toBe(true)
  })

  it('has butterflies carry one off for whoever has freed enough of them', () => {
    const playing = start('slingshot', { seed: 5 })
    until(playing, () => playing.night.swarm >= CARRY, 60, () => { shootsRight(playing) })
    // From now on nobody does anything any more.
    expect(until(playing, ({ kind }) => kind === 'saved' || kind === 'bites', 40)).toMatchObject({ kind: 'saved' })
  })

  it('ends with a king for whom one has to know several words, and then it is day', () => {
    for (const seed of [1, 2, 3]) {
      const playing = start('slingshot', { seed })
      const king = until(playing, ({ kind }) => kind === 'king', 200, () => { shootsRight(playing) })
      expect(king).toBeDefined()
      expect((king as Extract<NightEvent, { kind: 'king' }>).bug.words.length).toBeGreaterThan(3)
      expect(until(playing, ({ kind }) => kind === 'dawn', 60, () => { shootsRight(playing) })).toBeDefined()
      expect(playing.night.longest).toBeGreaterThan(20)
      expect(until(playing, ({ kind }) => kind === 'over', 10)).toBeDefined()
    }
  })

  it('is close with the king, for whoever is quick and for whoever is not', () => {
    for (const takes of [0.5, 2.5]) {
      const playing = start('slingshot', { seed: 4 }), plays = () => { const { call } = playing.night; if (call && call.since >= takes) shootsRight(playing) }
      until(playing, ({ kind }) => kind === 'king', 200, plays)
      let far = 0
      until(playing, ({ kind }) => kind === 'dawn', 60, () => { far = Math.max(far, ...playing.night.bugs.filter(({ kind }) => kind === 'king').map(({ at }) => at)); plays() })
      expect(far, `${takes} s for each`).toBeGreaterThan(0.4)
      expect(far).toBeLessThan(1)
    }
  })

  it('never has two words there together that sound alike, as long as there are others', () => {
    // Every even word sounds like the one after it.
    const alike = (one: number, other: number) => one >> 1 === other >> 1, playing = startNight({ game: 'megaphone', lanes: 5, words: 8, hard: 0.6, alike, random: sequence(2) })
    let [together, met] = [0, 0]
    until(playing, ({ kind }) => kind === 'king', 200, events => {
      if (!events.some(({ kind }) => kind === 'comes')) return
      const there = open(playing).flatMap(({ words }) => words)
      met += 1; together += there.some((word, nth) => there.slice(nth + 1).some(other => alike(word, other))) ? 1 : 0
      const [nearest] = open(playing).sort((one, other) => other.at - one.at); if (nearest && there.length > 1) playing.said(nearest.words[0])
    })
    expect(met).toBeGreaterThan(8)
    expect(together).toBeLessThan(met * 0.35)
  })

  it('goes faster for whoever is quick, and slower for whoever is not', () => {
    const tempo = (right: boolean) => { const playing = start(); until(playing, ({ kind }) => kind === 'king', 200, () => { const { call } = playing.night; if (!call || call.since < (right ? 0.5 : 3)) return; const other = open(playing).find(({ id }) => id !== call.bug); if (right || !other) shootsRight(playing); else playing.shoot(other.id, other.words[0]) }); return playing.night.tempo }
    expect(tempo(true)).toBeGreaterThan(1.2)
    expect(tempo(false)).toBeLessThan(0.75)
  })

  it('stays as calm as somebody wants it, and is never calm for whoever wants it hard', () => {
    const tempo = (hard: number, takes: number) => { const playing = start('slingshot', { hard }); until(playing, ({ kind }) => kind === 'king', 200, () => { const { call } = playing.night; if (call && call.since >= takes) shootsRight(playing) }); return playing.night.tempo }
    expect(tempo(0, 0.4)).toBeLessThanOrEqual(1.05)
    expect(tempo(1, 6)).toBeGreaterThanOrEqual(1)
  })
})
