import { parse } from 'yaml'
import type { DrillItemView, DrillStorageView, PracticeSet, PracticeSetSummary } from '../../src/generated/contracts'

/** Practice for the previews, in memory: every language's own phrases, and nothing recorded yet. */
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

/** With `cards`, the first phrases of the beginner's set have been taken into Practice already. */
export function createPracticeStandIn({ cards = false }: { cards?: boolean } = {}): { answer: (command: string, args: unknown) => unknown } {
  const items = (language: string): DrillItemView[] => cards ? phrasesOf(language, null).beginner.map((text, nth) => ({
    id: `${language}-${nth}`, source: { kind: 'own' }, text, language, variety: banks.get(language)!.defaults.variety, explanation: 'english', explanationVariety: 'english-us',
    createdAt: ADDED, attemptCount: 0, bestMatchRatio: null, lastAttemptAt: null, attempts: [],
  })) : []
  return {
    answer(command, args) {
      const { language, variety = null, itemId } = (args ?? {}) as { language: string; variety?: string | null; itemId: string }
      switch (command) {
        case 'get_practice_sets': return Object.entries(phrasesOf(language, variety)).map(([set, phrases]): PracticeSetSummary => ({ set: set as PracticeSet, count: phrases.length, sample: phrases[0] }))
        case 'get_drill_items': return items(language)
        case 'get_last_drill_item': return cards ? `${language}-0` : null
        case 'start_drill_session': return 'session'
        case 'enter_drill_visit': return `visit-${itemId}`
        case 'end_drill_session': case 'leave_drill_visit': case 'get_cached_reading_audio': return null
        case 'drill_attempts': return { attempts: [], nextCursor: null }
        case 'get_drill_storage': return { limitMb: 512, recordingBytes: 0, pendingRemovalBytes: 0 } satisfies DrillStorageView
        default: return undefined
      }
    },
  }
}
