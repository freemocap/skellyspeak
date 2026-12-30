import type {
  DrillAttemptView, DrillComparison, FinishGardenRoundInput, GardenHeardView, GardenPlantInput, GardenPlantView, GardenResultView, GardenRoundView, GardenView, GardenWateredView, GymOutcome, HearGardenWordInput, ListeningMode, NoteGardenCallInput,
  StartGardenRoundInput, WaterGardenPlantInput, AudioInspection,
} from '../../src/generated/contracts'
import { phrasesFor } from '../../src/domain/world/phrasebook'
import type { Part } from './microphone'
import { humOf, seenOf } from './sounds'
import { worldCatalog, type WorldStandIn } from './world'

/** The garden for tests and previews, in memory: words of the phrasebook and a few that somebody has said, by the rules of the real one. */

const THINGS = ['lamp', 'table', 'cat', 'key', 'cup', 'book', 'window', 'chair', 'bed', 'plant', 'hammer', 'pot', 'bell', 'menu', 'stove', 'bench', 'map', 'picture', 'pastry', 'saw']
/** Words out of talks, which have a meaning and no picture. */
const SAID: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  spanish: [['tormenta', 'storm'], ['camino', 'road'], ['abierto', 'open'], ['fresco', 'cool'], ['mañana', 'tomorrow'], ['ruido', 'noise']],
  arabic: [['بَحْر', 'sea'], ['مَفْتُوح', 'open'], ['بُكْرَا', 'tomorrow'], ['طَرِيق', 'road'], ['صَوْت', 'voice']],
}
const FLOWER = 4
const wordsOf = (text: string) => [...text.matchAll(/[\p{L}\p{M}]+/gu)].map(found => ({ start: found.index, end: found.index + found[0].length }))
const plain = (text: string) => (text.toLowerCase().normalize('NFD').match(/[\p{L}\p{M}]+/gu) ?? []).map(word => word.replace(/\p{M}/gu, ''))

export interface GardenStandIn {
  answer: (command: string, args: unknown) => unknown
  /** Every call that was answered at the slingshot, every word that was heard, and every plant that was watered. */
  readonly calls: readonly NoteGardenCallInput[]
  readonly heard: readonly HearGardenWordInput[]
  readonly watered: readonly WaterGardenPlantInput[]
  /** Everything that grows there by now. */
  plants: () => readonly GardenPlantView[]
  spoken: (itemId: string, recording: string, mode?: ListeningMode | null) => { seen: AudioInspection; text: string; parts?: readonly Part[] } | null
}

/** `grown` is how far everything has grown on the average, from 0 to 4. `errs` says for which nth word that is said nobody can tell what
 * it was. */
export function createGardenStandIn(world: WorldStandIn, { grown = 1.6, many = 12, errs = nth => nth % 6 === 4, rounds: before = 0 }: { grown?: number; many?: number; errs?: (nth: number) => boolean; rounds?: number } = {}): GardenStandIn {
  const policy = worldCatalog.behavioralShaping.garden
  const calls: NoteGardenCallInput[] = [], heard: HearGardenWordInput[] = [], watered: WaterGardenPlantInput[] = []
  const takes: { recording: string; itemId: string; text: string; audio: string; seen: AudioInspection }[] = [], names = new Map<string, string>()
  let [rounds, plants, villageId]: [number, GardenPlantView[] | null, string] = [before, null, '']
  const bests = { slingshot: before > 0 ? 21 : null, megaphone: null } as GardenView['bests']
  /** `came` is how much of a word came across, of a hundred. Help does not make it wrong, but nothing grows with it. */
  interface Find { plant: number; right: boolean; helped: boolean; came: number }
  let round: { view: GardenRoundView; finds: Find[]; coins: number; result: GardenResultView | null } | null = null

  const book = (village: string): GardenPlantView[] => {
    if (plants && villageId === village) return plants
    villageId = village
    const { languageId, varietyId, npcs } = world.snapshot.villages.find(({ id }) => id === village)!, phrases = phrasesFor(worldCatalog.phrasebook, languageId, varietyId), who = npcs.filter(({ visits }) => visits > 0)
    const things = THINGS.flatMap(id => { const found = phrases?.things[id]; return found ? [{ text: found.text, label: found.meaning, gloss: null, thing: `thing:${id}` }] : [] })
    const said = (SAID[languageId] ?? SAID.spanish).map(([text, gloss]) => ({ text, label: null, gloss, thing: null }))
    plants = Array.from({ length: Math.max(things.length, said.length) }, (_, nth) => [said[nth], things[nth]]).flat().filter(one => one !== undefined).slice(0, many).map((one, nth): GardenPlantView => {
      const step = Math.max(0, Math.min(FLOWER, Math.round(grown + ((nth * 7) % 5 - 2) * 0.9))), speaker = one.gloss !== null ? who[nth % Math.max(1, who.length)] : undefined
      return { id: nth + 1, itemId: null, ...one, words: wordsOf(one.text), varietyId, who: speaker ? { npcId: speaker.id, name: speaker.displayName, romanizedName: speaker.romanizedName, look: speaker.look, town: world.snapshot.villages.find(({ id }) => id === village)!.name, voice: 'sage' } : null, step, dueInDays: step === 0 ? 0 : nth % 3, lookedUp: nth % 4 === 0, isNew: step === 0 }
    })
    return plants
  }
  const stand = (village: string): GardenView => { const all = book(village); return { languageId: world.snapshot.villages.find(({ id }) => id === village)!.languageId, plants: [...all].sort((one, other) => other.step - one.step), due: all.filter(({ dueInDays, isNew }) => dueInDays === 0 && !isNew).length, flowers: all.filter(({ step }) => step === FLOWER).length, words: 23, bests: { ...bests }, rounds, follows: { slingshot: 40, megaphone: 30, watering: 30 } } }
  const note = (plant: number, right: boolean, helped: boolean, came = right ? 100 : 0) => { round!.finds.push({ plant, right, helped, came }) }
  const textOf = (itemId: string) => round?.view.plants.find(plant => plant.itemId === itemId)?.text ?? null

  const start = ({ villageId: village, game, challenge }: StartGardenRoundInput): GardenRoundView => {
    const { words, new: news } = policy.rounds[game], sorted = [...book(village)].sort((one, other) => one.dueInDays - other.dueInDays || one.step - other.step), few = new Set(sorted.filter(({ isNew }) => isNew).slice(0, news))
    const all = sorted.filter(plant => !plant.isNew || few.has(plant)).slice(0, words)
    round = { view: { id: `garden-round-${rounds + 1}`, sessionId: 'session', itemId: game === 'megaphone' ? 'garden-card' : null, game, challenge: challenge ?? 40, plants: all.map(plant => ({ ...plant, itemId: game === 'watering' ? `plant-${plant.id}` : null })) }, finds: [], coins: 0, result: null }
    return round.view
  }
  const hear = (input: HearGardenWordInput): GardenHeardView => {
    const nth = heard.length, plant = round!.view.plants.find(({ id }) => id === input.there[0])
    heard.push(input)
    if (!plant) return { heard: true, transcript: 'hola', plant: null, score: 0 }
    if (errs(nth)) return { heard: true, transcript: 'no sé', plant: null, score: 0 }
    note(plant.id, true, input.helped.includes(plant.id))
    return { heard: true, transcript: plant.text, plant: plant.id, score: 100 }
  }
  const water = (input: WaterGardenPlantInput): GardenWateredView => {
    const plant = round!.view.plants.find(({ id }) => id === input.plant)!, recording = /^recording-\d+/u.exec(input.recordingId)?.[0] ?? input.recordingId, take = takes.find(one => one.recording === recording && one.itemId === plant.itemId)
    watered.push(input); names.set(recording, input.recordingId)
    const said = plain(take?.text ?? plant.text), words = plain(plant.text).map((word): GymOutcome => said.includes(word) ? 'came' : 'missed'), score = Math.round(words.filter(word => word === 'came').length * 100 / words.length)
    if (score === 0) return { heard: false, transcript: take?.text ?? '', words, score, best: null, coins: 0, grows: false }
    const right = score >= policy.right_from_percent, before = round!.finds.find(find => find.plant === plant.id), knew = (before !== undefined && before.right && !before.helped) || (right && !input.helped)
    const coins = right && !before?.right ? policy.coins.per_watered : 0
    if (before) Object.assign(before, { right: before.right || right, helped: !knew, came: Math.max(before.came, score) }); else note(plant.id, right, input.helped, score)
    round!.coins += coins
    return { heard: true, transcript: take?.text ?? plant.text, words, score, best: plant.step > 1 ? 80 : null, coins, grows: knew && plant.dueInDays === 0 && plant.step < FLOWER }
  }
  const finish = ({ freed, chain, eaten }: FinishGardenRoundInput): GardenResultView => {
    if (round!.result) return round!.result
    const { view: { game, plants: there }, finds } = round!
    let { coins } = round!
    const results = there.map(({ id }) => {
      const plant = plants!.find(one => one.id === id)!, mine = finds.filter(find => find.plant === id), good = mine.filter(({ right }) => right).length, bad = mine.length - good, last = mine.at(-1)
      const grew = last !== undefined && last.right && !last.helped && good >= bad && !eaten.includes(id) && plant.dueInDays === 0 && plant.step < FLOWER
      if (good + bad > 0) plant.isNew = false
      if (grew) { plant.step += 1; plant.dueInDays = policy.rest_days[plant.step] ?? 16; coins += policy.coins.grown }
      return { id, right: good, wrong: bad, grew, step: plant.step }
    })
    if (game !== 'watering') coins += Math.floor(freed / policy.coins.freed_per_coin[game])
    const best = game === 'watering' ? null : bests[game], record = best !== null && freed > best, all = finds.length + eaten.length
    if (record) coins += policy.coins.record
    if (game !== 'watering') bests[game] = Math.max(best ?? 0, freed)
    rounds += 1
    if (coins > 0) world.earn(villageId, coins, 'gardenRound')
    round!.result = { snapshot: world.snapshot, garden: stand(villageId), plants: results, score: all === 0 ? 0 : Math.round(finds.reduce((sum, { came }) => sum + came, 0) / all), freed, chain, coins, record }
    return round!.result
  }
  /** Through the megaphone one word is said after the other, for as long as the night lasts. */
  const run = (itemId: string, recording: string) => {
    const all = Array.from({ length: 4 }, () => round!.view.plants.map(({ text }) => text)).flat(), { audioBase64 } = humOf(all.map(text => `${text}.`).join('                  '), word => 1.05 + ((word * 5) % 4) * 0.08), seen = seenOf(audioBase64, itemId, 3)
    let word = 0
    const parts = all.map((text): Part => { const count = Math.max(1, wordsOf(text).length), own = seen.wordTiming.words.slice(word, word + count); word += count; return { start: own[0].start, end: own.at(-1)!.end, text } })
    takes.push({ recording, itemId, text: '', audio: audioBase64, seen })
    return { seen, text: all.join(' '), parts }
  }
  const spoken: GardenStandIn['spoken'] = (itemId, recording, mode) => {
    if (mode === 'flow' && itemId === 'garden-card' && round) return run(itemId, recording)
    const text = textOf(itemId)
    if (text === null) return null
    const { audioBase64 } = humOf(text, word => 1.12 + (word % 4) * 0.09), seen = seenOf(audioBase64, itemId, 3)
    takes.push({ recording, itemId, text, audio: audioBase64, seen })
    return { seen, text }
  }
  const attemptOf = ({ recording, itemId, text: transcript }: typeof takes[number], nth: number, recordingId: string): DrillAttemptView => {
    const target = textOf(itemId) ?? '', words = plain(target)
    const comparison: DrillComparison = { policy: 'drill-comparison-v2', target, transcript, normalizations: ['lowercase', 'strip_punctuation'], normalizedTarget: words.join(' '), normalizedTranscript: plain(transcript).join(' '), edits: 0, referenceGraphemes: words.join('').length, characterErrorRate: 0, matchRatio: 1, scriptNote: 'matches', words: words.map(word => ({ kind: 'same', target: word, transcript: word, similarity: null })) }
    return { id: `attempt-${recording}`, sequence: BigInt(nth + 1), visitId: null, transcript, comparison, audioBytes: 40_000n, audioPrunedAt: null, transcriptionAttemptId: recordingId, countedAsPractice: false, createdAt: '2026-12-30T09:00:00.000Z' }
  }
  const pick = ({ villageId: village, plant: id }: GardenPlantInput) => { const plant = book(village).find(one => one.id === id)!; plant.step = 3; plant.dueInDays = 8; world.earn(village, policy.coins.flower, 'gardenFlower'); return { snapshot: world.snapshot, garden: stand(village), coins: policy.coins.flower } }

  return {
    calls, heard, watered, spoken, plants: () => plants ?? [],
    answer(command, args) {
      const { villageId: village, input, itemId, attemptId, audioBase64 } = (args ?? {}) as { villageId: string; input: never; itemId: string; attemptId?: string; audioBase64: string }
      switch (command) {
        case 'get_garden': return stand(village)
        case 'start_garden_round': return start(input)
        case 'note_garden_call': { const one = input as NoteGardenCallInput; calls.push(one); note(one.plant, one.taken === one.plant, one.helped); return null }
        case 'hear_garden_word': return hear(input)
        case 'water_garden_plant': return water(input)
        case 'finish_garden_round': return finish(input)
        case 'pick_garden_flower': return pick(input)
        case 'leave_out_garden_plant': { const one = input as GardenPlantInput; plants = book(one.villageId).filter(({ id }) => id !== one.plant); return stand(one.villageId) }
        case 'drop_garden_seed': return true
        case 'drill_attempts': return textOf(itemId) === null ? undefined : { attempts: takes.filter(take => take.itemId === itemId && names.has(take.recording)).map((take, nth) => attemptOf(take, nth, names.get(take.recording)!)).reverse(), nextCursor: null }
        case 'get_drill_attempt_audio': return takes.find(take => `attempt-${take.recording}` === attemptId)?.audio
        case 'inspect_drill_audio': return textOf(itemId) === null ? undefined : seenOf(audioBase64, itemId, attemptId ? 3 : 0)
        case 'get_gym_line_voice': return textOf(itemId) === null ? undefined : null
        default: return undefined
      }
    },
  }
}
