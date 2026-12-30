import { parse } from 'yaml'
import type { DrillAttemptView, DrillItemView, DrillStorageView, PracticeSet, PracticeSetSummary, WordComparison } from '../../src/generated/contracts'
import { comparedParts } from '../../src/domain/reading/text-part'
import { humOf, seenOf } from './sounds'

/** Practice for the previews, in memory: every language's own phrases, and nothing recorded yet unless that is asked for. */
type Phrases = Record<PracticeSet, string[]>
interface Source { identity: { id: string }; defaults: { variety: string }; practice: { sets: Phrases; varieties: Record<string, Phrases> } }

const sources = import.meta.glob<string>('../../../content/languages/*/*-language.yaml', { query: '?raw', import: 'default', eager: true })
const banks = new Map(Object.entries(sources).filter(([path]) => !path.includes('TEMPLATE')).map(([, source]) => {
  const language = parse(source) as Source
  return [language.identity.id, language] as const
}))
const phrasesOf = (language: string, variety: string | null): Phrases => {
  const { defaults, practice } = banks.get(language)!
  return practice.varieties[variety ?? defaults.variety] ?? practice.sets
}
const ADDED = '2026-12-01T09:00:00.000Z'
/** Words as the core compares them. */
const plain = (word: string) => word.normalize('NFD').replace(/[\p{M}\p{P}]/gu, '').normalize('NFC').toLowerCase()

/** One attempt at a phrase after the other: now and then a word is something else, or is not there, and one was not to be understood. */
function attemptAt(itemId: string, target: string, nth: number): DrillAttemptView {
  const said = comparedParts(target).map(({ start, end }, word) => {
    const wanted = target.slice(start, end), missing = (nth + word) % 7 === 5, other = (nth + word) % 4 === 1
    return { wanted, heard: missing ? null : other ? `${[...wanted].slice(0, -1).join('')}a` : wanted }
  })
  const words = said.map(({ wanted, heard }): WordComparison => ({ kind: heard === null ? 'missing' : heard === wanted ? 'same' : 'substituted', target: plain(wanted), transcript: heard && plain(heard), similarity: heard === null || heard === wanted ? null : 0.8 }))
  const transcript = said.flatMap(({ heard }) => heard ?? []).join(' '), exact = words.filter(({ kind }) => kind === 'same').length / words.length, accepted = nth !== 3
  return {
    id: `${itemId}-attempt-${nth}`, sequence: BigInt(nth + 1), visitId: null, transcript, audioBytes: 40_000n, audioPrunedAt: null, transcriptionAttemptId: `${itemId}-take-${nth}`, countedAsPractice: nth % 2 === 0, createdAt: ADDED,
    comparison: {
      policy: 'drill-comparison-v2', target, transcript, normalizations: ['lowercase', 'strip_unicode_marks', 'strip_punctuation'], normalizedTarget: plain(target), normalizedTranscript: plain(transcript), edits: 1, referenceGraphemes: 12,
      characterErrorRate: 1 - exact, matchRatio: accepted ? exact : null, words, scriptNote: 'matches',
      reliability: { policy: 1, accepted, confidence: 0.9, minimumConfidence: 0.6, speechSeconds: 1.2, noSpeechProbability: 0.01, source: 'words', reason: accepted ? 'clear' : 'unclear' },
    },
  }
}

/** With `cards`, the first phrases of the beginner's set have been taken into Practice already, and the first of them has been said
 * as often as `takes` says. */
export function createPracticeStandIn({ cards = false, takes = 0 }: { cards?: boolean; takes?: number } = {}): { answer: (command: string, args: unknown) => unknown } {
  const items = (language: string): DrillItemView[] => cards ? phrasesOf(language, null).beginner.map((text, nth) => ({
    id: `${language}-${nth}`, source: { kind: 'own' }, text, language, variety: banks.get(language)!.defaults.variety, explanation: 'english', explanationVariety: 'english-us',
    createdAt: ADDED, attemptCount: 0, bestMatchRatio: null, lastAttemptAt: null, attempts: [],
  })) : []
  const attempts = (itemId: string) => {
    const said = items(itemId.slice(0, itemId.lastIndexOf('-'))).findIndex(({ id }) => id === itemId)
    return said === 0 ? Array.from({ length: takes }, (_, nth) => attemptAt(itemId, phrasesOf(itemId.slice(0, itemId.lastIndexOf('-')), null).beginner[0]!, nth)).reverse() : []
  }
  const audioOf = (attemptId: string) => { const [itemId] = attemptId.split('-attempt-'); return humOf(attempts(itemId!).find(({ id }) => id === attemptId)!.transcript).audioBase64 }
  return {
    answer(command, args) {
      const { language, variety = null, itemId, attemptId, audioBase64 } = (args ?? {}) as { language: string; variety?: string | null; itemId: string; attemptId: string; audioBase64: string }
      switch (command) {
        case 'get_practice_sets': return Object.entries(phrasesOf(language, variety)).map(([set, phrases]): PracticeSetSummary => ({ set: set as PracticeSet, count: phrases.length, sample: phrases[0] }))
        case 'get_drill_items': return items(language)
        case 'get_last_drill_item': return cards ? `${language}-0` : null
        case 'start_drill_session': return 'session'
        case 'enter_drill_visit': return `visit-${itemId}`
        case 'end_drill_session': case 'leave_drill_visit': case 'get_cached_reading_audio': return null
        case 'drill_attempts': return { attempts: cards ? attempts(itemId) : [], nextCursor: null }
        case 'get_drill_attempt_audio': return audioOf(attemptId)
        case 'inspect_drill_audio': return takes > 0 ? seenOf(audioBase64, itemId) : undefined
        case 'get_drill_storage': return { limitMb: 512, recordingBytes: 0, pendingRemovalBytes: 0 } satisfies DrillStorageView
        default: return undefined
      }
    },
  }
}
