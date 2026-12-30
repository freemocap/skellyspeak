import type {
  AudioInspection, DrillAttemptView, DrillComparison, GymBoutResultView, GymBoutView, GymComboView, GymHitView, GymKind, GymLandedView, GymLiftView, GymLineView, GymMedal, GymOutcome, GymPeekView, GymPick, GymPicksInput, GymPicksView, GymResultView, GymRoundView, GymStation, GymView, GymWordHitView, HitGymWordInput,
  LandGymComboInput, LiftGymLineInput, ListeningMode, PeekGymLineInput, PersonLook, ReadingInput, ReadingResult, StartGymBoutInput, StartGymRoundInput, ThrowGymComboInput, WordComparison,
} from '../../src/generated/contracts'
import { phrasesFor } from '../../src/domain/world/phrasebook'
import type { Part } from './microphone'
import { humOf, seenOf } from './sounds'
import type { WorldStandIn } from './world'
import { worldCatalog } from './world'

export { humOf } from './sounds'

/** The gym for tests and previews, in memory: a handful of made-up lines, by the rules of the real one. */

interface Line { text: string; meaning: string; who: string; town: string }
const LINES: Readonly<Record<string, readonly Line[]>> = {
  spanish: [
    { text: 'Mi tienda ya está abierta.', meaning: 'My shop is open now.', who: 'shopkeeper', town: 'Campeche' }, { text: '¿Tienes un poco de tiempo?', meaning: 'Do you have a little time?', who: 'guide', town: 'San Pedro Sula' },
    { text: 'Son animales muy grandes y hermosos.', meaning: 'They are very big and beautiful animals.', who: 'gardener', town: 'Havana' }, { text: 'Hay una luz en medio del mar.', meaning: 'There is a light in the middle of the sea.', who: 'barista', town: 'San Ignacio' },
    { text: '¿Te gusta la comida picante?', meaning: 'Do you like spicy food?', who: 'shopkeeper', town: 'Campeche' }, { text: 'Quiero tomar algo caliente.', meaning: 'I want to drink something hot.', who: 'artisan', town: 'Tenosique' },
  ],
  arabic: [
    { text: 'بِدِّي قَهْوِة لَوْ سَمَحْت.', meaning: 'I would like a coffee, please.', who: 'barista', town: 'Jericho' }, { text: 'الدُّكَّان مَفْتُوح هَلَّأ.', meaning: 'The shop is open now.', who: 'shopkeeper', town: 'Nablus' },
    { text: 'هَلْ عِنْدَك وَقْت شْوَيّ؟', meaning: 'Do you have a little time?', who: 'guide', town: 'Jericho' }, { text: 'البَحْر حِلُو كْتِير اليَوْم.', meaning: 'The sea is very nice today.', who: 'gardener', town: 'Acre' },
  ],
}
/** Things in rooms, which are words of the phrasebook, and what one says in a shop: for whoever boxes. */
const THINGS = ['table', 'chair', 'lamp', 'cup', 'menu', 'plant', 'bench', 'stove', 'pot', 'bed', 'hammer', 'saw'], SAID = ['thank-you', 'see-you-later', 'how-are-you', 'nice-to-meet-you', 'see-you-tomorrow', 'im-fine', 'goodbye', 'welcome']
const NUMBERS: Readonly<Record<string, readonly string[]>> = { spanish: ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis'], arabic: ['وَاحَد', 'تْنَيْن', 'تْلَاتِة', 'أَرْبَعَة', 'خَمْسِة', 'سِتِّة'] }

const wordsOf = (text: string) => [...text.matchAll(/[\p{L}\p{M}]+/gu)].map(found => ({ start: found.index, end: found.index + found[0].length }))
const plain = (text: string) => (text.toLowerCase().normalize('NFD').match(/[\p{L}\p{M}]+/gu) ?? []).map(word => word.replace(/\p{M}/gu, ''))
const mean = (all: readonly number[]) => all.length === 0 ? 0 : Math.round(all.reduce((sum, one) => sum + one, 0) / all.length)

/** What was said into one recording. */
interface Take { recording: string; itemId: string; transcript: string; audio: string; seen: AudioInspection }

export interface GymStandIn {
  answer: (command: string, args: unknown) => unknown
  /** Every lift and every combination so far. */
  readonly lifts: readonly LiftGymLineInput[]
  readonly landed: readonly LandGymComboInput[]
  /** Everything that was said at the speed bag. */
  readonly hits: readonly HitGymWordInput[]
  /** Every look at something that was covered. */
  readonly peeks: readonly PeekGymLineInput[]
  /** What the microphone hears of somebody who says a card, for a microphone that wants to know. Where it goes on listening that is
   * one thing after the other. */
  spoken: (itemId: string, recording: string, mode?: ListeningMode | null) => { seen: AudioInspection; text: string; parts?: readonly Part[] } | null
}

/** Four fifths of a round had their turn. */
const isWhole = (had: number, all: number) => had * 5 >= all * 4

/** `says` is what the learner is heard to say of a line. Without it they get all of it with the words there, and lose one now
 * and then without them. `equipment` is what stands there besides the bar. Without `meanings` nobody has saved what lines mean. */
export function createGymStandIn(world: WorldStandIn, { says, voices = true, meanings = false, equipment = [], rounds: before = 0 }: { says?: (text: string, covered: number, nth: number) => string; voices?: boolean; meanings?: boolean; equipment?: readonly GymStation[]; rounds?: number } = {}): GymStandIn {
  const policy = worldCatalog.behavioralShaping.gym
  const lifted = new Map<string, { step: number; rests: number; byHeart: boolean; best: number; held: number }>(), out = new Set<string>(), takes: Take[] = []
  const lifts: LiftGymLineInput[] = [], landings: LandGymComboInput[] = [], words: HitGymWordInput[] = [], peeks: PeekGymLineInput[] = [], medals = { bronze: 0, silver: 0, gold: 0 }, asked = new Map<string, ReadingInput>(), stands = new Set<GymStation>(['bar', ...equipment])
  let [rounds, bouts, reading] = [before, 0, 0]
  let [bestRound, bestBag, bestSpeed]: (number | null)[] = [before > 0 ? 71 : null, null, null]
  let round: { view: GymRoundView; villageId: string; scores: Map<string, number>; purse: number; coins: number; result: GymResultView | null } | null = null
  let bout: { view: GymBoutView; villageId: string; combos: { view: GymComboView; order: readonly number[]; landed: GymLandedView | null; seconds: number | null }[]; coins: number; result: GymBoutResultView | null } | null = null
  const villageOf = (id: string) => world.snapshot.villages.find(village => village.id === id)!
  const bookOf = (villageId: string) => (LINES[villageOf(villageId).languageId] ?? LINES.spanish).map((line, nth) => ({ ...line, itemId: `line-${nth}` })).filter(({ itemId }) => !out.has(itemId))
  const lookOf = (villageId: string, who: string): { id: string; look: PersonLook; name: string; romanized: string | null; voice: string } => {
    const { npcs, languageId, varietyId } = villageOf(villageId), here = npcs.find(({ templateNpcId }) => templateNpcId === who)
    if (here) return { id: here.id, look: here.look, name: here.displayName, romanized: here.romanizedName, voice: 'sage' }
    const home = worldCatalog.regions.regions.find(region => region.default_language === languageId && region.default_variety === varietyId) ?? worldCatalog.regions.regions.find(region => region.default_language === languageId)!
    const person = home.residents.find(({ villager }) => villager === who) ?? home.residents[0]
    return { id: `elsewhere:${who}`, look: person.look, name: person.name, romanized: person.romanized_name, voice: person.voice ?? 'coral' }
  }
  const viewOf = (villageId: string, { text, meaning, itemId, who, town }: ReturnType<typeof bookOf>[number]): GymLineView => {
    const person = lookOf(villageId, who), known = lifted.get(itemId)
    return { itemId, text, meaning: meanings ? meaning : null, varietyId: villageOf(villageId).varietyId, words: wordsOf(text), who: { npcId: person.id, name: person.name, romanizedName: person.romanized, look: person.look, town, voice: person.voice }, rested: (known?.rests ?? 0) === 0, fresh: !known, best: known?.best ?? null, held: known?.held ?? 0 }
  }
  const stand = (villageId: string): GymView => {
    const all = [...lifted.values()], fresh = bookOf(villageId).filter(({ itemId }) => !lifted.has(itemId)).length, rested = all.filter(({ rests }) => rests === 0).length
    return {
      languageId: villageOf(villageId).languageId, rested, resting: all.length - rested, fresh, restedInDays: rested || !all.length ? null : Math.min(...all.map(({ rests }) => rests)), fromMemory: all.filter(({ byHeart }) => byHeart).length,
      rounds, medals: { ...medals }, equipment: (['bar', 'bag', 'speed_bag'] as const).filter(station => stands.has(station)), bestRound, bouts, bestBag, bestSpeed, follows: { bar: 40, bag: 50, speedBag: 30 },
    }
  }
  /** What becomes of a line when this was heard of it. */
  const judge = (text: string, transcript: string) => {
    const heard = plain(transcript), words = plain(text).map((word): GymOutcome => { const at = heard.indexOf(word); if (at < 0) return 'missed'; heard.splice(at, 1); return 'came' })
    return { words, score: Math.round(words.filter(outcome => outcome === 'came').length * 100 / words.length) }
  }
  /** What is said into the card of a bout is what was called out last. */
  const textOf = (itemId: string) => round?.view.lines.find(line => line.itemId === itemId)?.text ?? (bout?.view.itemId === itemId ? bout.combos.at(-1)?.view.text ?? '' : bout?.view.items.find(line => line.itemId === itemId)?.text) ?? null
  /** One word after the other, with a breath between them. */
  const run = (itemId: string, recording: string) => {
    const heard = bout!.view.items.map(({ text }, nth) => says ? says(text, 0, nth) : text), { audioBase64 } = humOf(heard.map(text => `${text.trim() || 'm'}.`).join('          '), word => 1.05 + ((word * 5) % 4) * 0.08), seen = seenOf(audioBase64, itemId, 3)
    let word = 0
    const parts = heard.map((text, nth): Part => {
      const many = Math.max(1, wordsOf(text).length), own = seen.wordTiming.words.slice(word, word + many), alone = humOf(text)
      word += many
      takes.push({ recording: `${recording}-${nth + 1}`, itemId, transcript: text, audio: alone.audioBase64, seen: seenOf(alone.audioBase64, itemId, 3) })
      return { start: own[0].start, end: own.at(-1)!.end, text }
    })
    return { seen, text: heard.join(' '), parts }
  }
  /** Somebody who says a card for the so manyth time: a little slower than the voice, and with a word missing now and then. */
  const spoken = (itemId: string, recording: string, mode?: ListeningMode | null) => {
    if (mode === 'flow' && bout?.view.itemId === itemId) return run(itemId, recording)
    const text = textOf(itemId)
    if (text === null) return null
    const nth = takes.filter(take => take.itemId === itemId).length, covered = nth, place = round?.view.lines.findIndex(line => line.itemId === itemId) ?? 0
    const usual = () => { let word = 0; return text.replace(/[\p{L}\p{M}]+/gu, found => (word++ * 7 + place * 3 + nth * 2) % 9 === 8 - nth % 2 && nth > 0 ? '…' : found) }
    const transcript = says ? says(text, covered, place) : usual(), said = transcript.trim() === '' ? 'm' : transcript.replaceAll('…', ' ')
    // Between two lines of a combination there is a breath, as there is between the words at the speed bag.
    const { audioBase64 } = humOf(said.replaceAll('. ', '.       '), word => 1.12 + ((word * 5 + nth * 3) % 4) * 0.09), seen = seenOf(audioBase64, itemId, 3)
    takes.push({ recording, itemId, transcript: transcript.replaceAll('…', ' ').replace(/\s+/gu, ' ').trim(), audio: audioBase64, seen })
    return { seen, text: takes.at(-1)!.transcript }
  }
  const takeOf = (recordingId: string, itemId: string): Take => {
    const recording = /^recording-\d+/u.exec(recordingId)?.[0] ?? recordingId, found = takes.find(take => take.recording === recordingId && take.itemId === itemId) ?? takes.find(take => take.recording === recording && take.itemId === itemId)
    if (found) return found
    spoken(itemId, recording)
    return takes.at(-1)!
  }
  const attemptOf = ({ recording, itemId, transcript }: Take, nth: number, recordingId: string): DrillAttemptView => {
    const text = textOf(itemId) ?? '', { words, score } = judge(text, transcript), target = plain(text)
    const comparison: DrillComparison = {
      policy: 'drill-comparison-v2', target: text, transcript, normalizations: ['lowercase', 'strip_punctuation'], normalizedTarget: target.join(' '), normalizedTranscript: plain(transcript).join(' '), edits: words.filter(outcome => outcome !== 'came').length,
      referenceGraphemes: target.join('').length, characterErrorRate: 1 - score / 100, matchRatio: score / 100, scriptNote: 'matches',
      words: words.map((outcome, at): WordComparison => outcome === 'came' ? { kind: 'same', target: target[at], transcript: target[at], similarity: null } : { kind: 'missing', target: target[at], transcript: null, similarity: null }),
    }
    return { id: `attempt-${recording}`, sequence: BigInt(nth + 1), visitId: null, transcript, comparison, audioBytes: 40_000n, audioPrunedAt: null, transcriptionAttemptId: recordingId, countedAsPractice: false, createdAt: '2026-12-29T19:00:00.000Z' }
  }
  /** Under which name each recording was handed in. */
  const names = new Map<string, string>()

  const start = ({ villageId, lines: many, length, challenge }: StartGymRoundInput): GymRoundView => {
    const book = bookOf(villageId), order = [...book.filter(({ itemId }) => !lifted.has(itemId)), ...book.filter(({ itemId }) => lifted.has(itemId))]
    const [least, most] = length === 'any' ? [0, Infinity] : policy.lengths[length], fits = order.filter(({ text }) => { const count = wordsOf(text).length; return count >= least && count <= most })
    const lines = (fits.length > 0 ? fits : order).slice(0, many).map(line => viewOf(villageId, line)), purse = policy.purse_per_line * lines.length
    round = { view: { id: `round-${rounds + 1}`, sessionId: 'session', lines, challenge: challenge ?? 40, purse }, villageId, scores: new Map(), purse, coins: 0, result: null }
    bout = null
    return round.view
  }
  const lift = (input: LiftGymLineInput): GymLiftView => {
    const { view, scores } = round!, line = view.lines.find(({ itemId }) => itemId === input.itemId)!, take = takeOf(input.recordingId, input.itemId), key = `${input.itemId}/${input.nth}`
    lifts.push(input); names.set(take.recording, input.recordingId)
    const { words, score } = judge(line.text, take.transcript), known = lifted.get(line.itemId), best = known?.best ?? line.best
    if (score === 0) return { heard: false, transcript: take.transcript, words, score, best, lamps: 0, coins: 0 }
    const lamps = policy.lamps_from_percent.filter(from => score >= from).length, pays = lamps === 0 ? 0 : line.rested ? policy.coins_per_rested_lift : policy.coins_per_lift, coins = scores.has(key) ? 0 : pays
    scores.set(key, Math.max(scores.get(key) ?? 0, score))
    round!.coins += coins
    lifted.set(line.itemId, { step: 0, rests: 0, ...known, best: Math.max(best ?? 0, score), held: Math.max(known?.held ?? 0, score >= policy.holds_from_percent ? input.covered : 0), byHeart: (known?.byHeart ?? false) || (input.covered === words.length && score === 100) })
    return { heard: true, transcript: take.transcript, words, score, best, lamps, coins }
  }
  const peek = (input: PeekGymLineInput): GymPeekView => {
    const known = peeks.some(one => JSON.stringify(one) === JSON.stringify(input)), cost = known ? 0 : Math.min(1, round!.purse)
    peeks.push(input)
    round!.purse -= cost
    return { purse: round!.purse, cost }
  }
  const finish = (): GymResultView => {
    if (round!.result) return round!.result
    const { view, villageId, scores, coins: lifting, purse: left } = round!, purse = Math.min(left, scores.size), coins = lifting + purse, of = (itemId: string) => mean(Array.from({ length: policy.lifts_per_line }, (_, nth) => scores.get(`${itemId}/${nth}`) ?? 0)), score = mean(view.lines.map(({ itemId }) => of(itemId)))
    const medal = (['gold', 'silver', 'bronze'] as const).find((kind): kind is GymMedal => score >= policy.medals[kind].from_percent) ?? null
    const lines = view.lines.map(({ itemId }) => {
      const known = lifted.get(itemId), came = of(itemId)
      if (!known) return { itemId, score: 0, best: null, restsDays: 0, fromMemory: false }
      const step = came >= policy.longer_rest_from_percent ? Math.min(known.step + 1, policy.rest_days.length) : came >= policy.same_rest_from_percent ? Math.max(1, known.step) : 0, rests = policy.rest_days[Math.max(0, step - 1)]
      lifted.set(itemId, { ...known, step, rests })
      return { itemId, score: came, best: known.best, restsDays: rests, fromMemory: known.byHeart && known.step === 0 }
    })
    // What somebody has broken off is not the best that they can do.
    const medalCoins = medal ? policy.medals[medal].coins : 0, whole = isWhole(scores.size, view.lines.length * policy.lifts_per_line), record = whole && bestRound !== null && score > bestRound
    rounds += 1; if (whole && score > 0) bestRound = Math.max(bestRound ?? 0, score)
    if (medal) medals[medal] += 1
    if (coins + medalCoins > 0) world.earn(villageId, coins + medalCoins, 'gymRound')
    round!.result = { snapshot: world.snapshot, gym: stand(villageId), score, medal, coins: coins + medalCoins, medalCoins, purse, record, lines }
    return round!.result
  }

  const picksOf = (villageId: string, kind: GymKind): GymPick[] => {
    const { languageId, varietyId } = villageOf(villageId), book = phrasesFor(worldCatalog.phrasebook, languageId, varietyId)
    const of = (ids: readonly string[]) => ids.flatMap((id): GymPick[] => { const phrase = book?.things[id] ?? book?.phrase(id); return phrase ? [{ text: phrase.text, varietyId, label: phrase.meaning, meaning: null, romanized: phrase.romanized, hardness: 20, who: null, own: false }] : [] })
    const lines = bookOf(villageId).map(({ text, meaning, who, town }): GymPick => { const person = lookOf(villageId, who); return { text, varietyId, label: null, meaning: meanings ? meaning : null, romanized: null, hardness: 50, who: { npcId: person.id, name: person.name, romanizedName: person.romanized, look: person.look, town, voice: person.voice }, own: false } })
    const things = of(THINGS), said = of(SAID)
    return kind === 'words' ? things : kind === 'phrases' ? said : kind === 'sentences' ? lines : Array.from({ length: THINGS.length }, (_, nth) => [things[nth], said[nth], lines[nth]]).flat().filter(pick => pick !== undefined)
  }
  const open = ({ villageId, station, kind, picks, combos }: StartGymBoutInput): GymBoutView => {
    const { languageId } = villageOf(villageId), known = picksOf(villageId, kind)
    const items = picks.map(({ text, varietyId }, nth): GymLineView => ({ itemId: `bout-${bouts}-${nth}`, text, varietyId, meaning: null, words: wordsOf(text), who: known.find(pick => pick.text === text)?.who ?? null, rested: false, fresh: false, best: null, held: 0 }))
    const calls = policy.bag.calls.map(call => call.split(' ').map(number => Number(number) - 1)).filter(call => call.every(item => item < items.length)), many = combos ?? policy.bag.combos
    bout = { view: { id: `bout-${bouts}`, sessionId: 'session', itemId: `bout-${bouts}-card`, station, kind, items, numbers: [...(NUMBERS[languageId] ?? NUMBERS.spanish)], calls: station === 'bag' ? Array.from({ length: many }, (_, nth) => calls[Math.floor(nth * calls.length / many)]) : [] }, villageId, combos: [], coins: 0, result: null }
    round = null
    return bout.view
  }
  const combine = ({ order, again }: ThrowGymComboInput): GymComboView => {
    const { view: { itemId, items }, combos } = bout!, texts = order.map(item => items[item].text.replace(/[.!]$/u, '')), text = `${texts.join('. ')}.`
    let words = 0
    // One that nothing was heard for is still that one when it comes again.
    const known = again === null ? undefined : combos[again]
    if (known && known.landed === null) return known.view
    const view: GymComboView = { nth: combos.length, itemId, text, words: wordsOf(text), ends: texts.map(part => words += wordsOf(part).length) }
    combos.push({ view, order, landed: null, seconds: null })
    return view
  }
  const land = (input: LandGymComboInput): GymLandedView => {
    landings.push(input)
    const combo = bout!.combos[input.nth], { view: { itemId, text, ends }, order, landed } = combo, take = takeOf(input.recordingId, itemId), { words } = judge(text, take.transcript)
    names.set(take.recording, input.recordingId)
    const hits = order.map((item, nth): GymHitView => { const part = words.slice(nth === 0 ? 0 : ends[nth - 1], ends[nth]); return { item, words: part, score: Math.round(part.filter(outcome => outcome === 'came').length * 100 / part.length) } }), score = mean(hits.map(hit => hit.score))
    if (score === 0) return { heard: false, transcript: take.transcript, hits, score, coins: 0 }
    const right = hits.filter(hit => hit.score >= policy.speed_bag.right_from_percent).length
    const pays = bout!.view.station === 'speed_bag' ? Math.floor(right / policy.speed_bag.right_per_coin) : score >= policy.bag.clean_from_percent ? policy.bag.coins_per_clean_combo : score >= policy.bag.from_percent ? policy.bag.coins_per_combo : 0
    const now: GymLandedView = { heard: true, transcript: take.transcript, hits, score, coins: Math.max(0, pays - (landed?.coins ?? 0)) }
    bout!.coins += now.coins
    if (!landed || score >= landed.score) { combo.landed = now; combo.seconds = input.seconds }
    return now
  }
  /** What was said is the word that it is most like, if it is like any of them. */
  const hit = (input: HitGymWordInput): GymWordHitView => {
    words.push(input)
    const { view: { itemId, items }, combos } = bout!, take = takeOf(input.recordingId, itemId), came = input.places.map(place => ({ place, ...judge(items[place].text, take.transcript) })), best = came.reduce((one, other) => other.score > one.score ? other : one)
    names.set(take.recording, input.recordingId)
    if (best.score < 40) return { heard: take.transcript.trim() !== '', transcript: take.transcript, place: null, score: 0, words: [], coins: 0 }
    const landed: GymLandedView = { heard: true, transcript: take.transcript, hits: [{ item: best.place, words: best.words, score: best.score }], score: best.score, coins: 0 }, known = combos.find(({ order }) => order[0] === best.place)
    const right = () => combos.filter(combo => (combo.landed?.score ?? 0) >= policy.speed_bag.right_from_percent).length, before = Math.floor(right() / policy.speed_bag.right_per_coin)
    if (!known) combos.push({ view: { nth: combos.length, itemId, text: items[best.place].text, words: [], ends: [] }, order: [best.place], landed, seconds: input.seconds })
    else if (landed.score > (known.landed?.score ?? 0)) { known.landed = landed; known.seconds = input.seconds }
    const coins = Math.floor(right() / policy.speed_bag.right_per_coin) - before
    bout!.coins += coins
    return { heard: true, transcript: take.transcript, place: best.place, score: best.score, words: best.words, coins }
  }
  const close = (): GymBoutResultView => {
    if (bout!.result) return bout!.result
    const { view: { station, items, calls }, villageId, combos, coins } = bout!, hits = combos.flatMap(({ landed }) => landed?.hits ?? []), whole = isWhole(combos.length, station === 'bag' ? calls.length : items.length)
    const score = station === 'bag' ? Math.round(combos.reduce((sum, { landed }) => sum + (landed?.score ?? 0), 0) / Math.max(1, combos.length, calls.length)) : mean(items.map((_, item) => hits.find(one => one.item === item)?.score ?? 0))
    const seconds = combos.reduce((sum, combo) => sum + (combo.seconds ?? 0), 0), right = hits.filter(hit => hit.score >= policy.speed_bag.right_from_percent).length
    const wordsPerMinute = station === 'speed_bag' && seconds > 0 ? Math.round(right * 60 / seconds) : null, best = station === 'bag' ? bestBag : bestSpeed, came = station === 'bag' ? score : wordsPerMinute ?? 0, record = whole && best !== null && came > best, bonus = record ? policy.bag.coins_for_a_record : 0
    if (hits.length > 0) bouts += 1
    if (whole && came > 0) { if (station === 'bag') bestBag = Math.max(best ?? 0, came); else bestSpeed = Math.max(best ?? 0, came) }
    if (coins + bonus > 0) world.earn(villageId, coins + bonus, 'gymBout')
    bout!.result = { snapshot: world.snapshot, gym: stand(villageId), station, score, wordsPerMinute, coins: coins + bonus, bonus, record, items: items.map(({ itemId }, item) => { const own = hits.filter(hit => hit.item === item); return { itemId, thrown: own.length, score: mean(own.map(hit => hit.score)) } }) }
    return bout!.result
  }

  const read = (input: ReadingInput): ReadingResult => {
    const line = Object.values(LINES).flat().find(({ text }) => text === input.text), audio = input.aid === 'speech' ? humOf(input.text) : null
    return { gloss: null, audioBase64: audio?.audioBase64 ?? null, audioAlignment: audio?.alignment ?? null, translation: input.aid === 'translation' ? line?.meaning ?? `(${input.text})` : null, explanations: null, receipt: null }
  }
  return {
    get lifts() { return lifts },
    get landed() { return landings },
    get hits() { return words },
    get peeks() { return peeks },
    spoken,
    answer(command, args) {
      const { villageId, input, itemId, attemptId, audioBase64 } = (args ?? {}) as { villageId: string; input: never; itemId: string; attemptId?: string; audioBase64: string }
      switch (command) {
        case 'get_gym': return stand(villageId)
        case 'start_gym_round': return start(input)
        case 'lift_gym_line': return lift(input)
        case 'peek_gym_line': return peek(input)
        case 'leave_out_gym_line': {
          const { itemId: gone } = input as { itemId: string }, { view, scores } = round!, at = view.lines.findIndex(line => line.itemId === gone)
          out.add(gone); lifted.delete(gone)
          const instead = scores.size === 0 ? bookOf(round!.villageId).find(line => !view.lines.some(other => other.itemId === line.itemId)) : undefined
          view.lines = view.lines.flatMap((line, nth) => nth !== at ? [line] : instead ? [viewOf(round!.villageId, instead)] : [])
          return view
        }
        case 'finish_gym_round': return finish()
        case 'add_gym_equipment': { const { villageId: where, station } = input as { villageId: string; station: 'bag' | 'speed_bag' }; world.earn(where, -policy.equipment[station], 'gymEquipment'); world.equip(where); stands.add(station); return { snapshot: world.snapshot, gym: stand(where) } }
        case 'get_gym_picks': { const { villageId: where, kind, challenge } = input as GymPicksInput; return { kind, picks: picksOf(where, kind), challenge: challenge ?? 50 } satisfies GymPicksView }
        case 'start_gym_bout': return open(input)
        case 'throw_gym_combo': return combine(input)
        case 'land_gym_combo': return land(input)
        case 'hit_gym_word': return hit(input)
        case 'finish_gym_bout': return close()
        case 'get_gym_line_voice': { const line = round?.view.lines.find(entry => entry.itemId === itemId) ?? bout?.view.items.find(entry => entry.itemId === itemId); return voices && line ? humOf(line.text) : null }
        // Only for cards that are in a round. Everything else is asked of whoever stands in for Practice.
        case 'drill_attempts': return textOf(itemId) === null ? undefined : { attempts: takes.filter(take => take.itemId === itemId && names.has(take.recording)).map((take, nth) => attemptOf(take, nth, names.get(take.recording)!)).reverse(), nextCursor: null }
        case 'get_drill_attempt_audio': return takes.find(take => `attempt-${take.recording}` === attemptId)?.audio
        case 'inspect_drill_audio': return textOf(itemId) === null ? undefined : seenOf(audioBase64, itemId, attemptId ? 3 : 0)
        case 'begin_reading': { const id = `reading-${++reading}`; asked.set(id, input); return id }
        case 'run_reading': return read(asked.get((args as { id: string }).id)!)
        case 'cancel_reading': return null
        case 'get_saved_gloss_sources': return []
        default: return undefined
      }
    },
  }
}
