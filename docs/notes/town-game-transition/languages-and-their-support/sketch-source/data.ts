import file from '../languages.json'

export type Level = 'full' | 'partial' | 'text' | 'unsupported'
export interface Language {
  code: string; name: string; own: string; names: Record<string, string>; level: Level
  /** Errors in 100 words, as the provider publishes them. */
  hears: { state: 'good' | 'rough' | 'unknown' | 'none'; error?: number; by?: 'whisper' | 'scribe' }
  speaks: 'v4' | 'v3' | null
  /** How many of 100 sentences were understood, how close to a human's the written ones were, and how many there were. */
  writes: { state: 'listed' | 'taught' | 'tested' | 'failed' | 'untested'; understood?: number; writes?: number; n?: number; close?: boolean }
  speakers: [number, number | null] | null; family: string[]; kin: string[]; script: string[]
  facts: Record<string, string | number | string[]>
  grammar: [string, number, number, string] | null
  wikidata: string; glottolog: string | null; wikipedia: Record<string, string>; homes: [number, number, number, number][]
  app?: { greeting: string; romanized: string | null; varieties: string[]; examples: [string, string, string][]; villages: boolean }
  speaks_only?: string
}
export const DATA = file as unknown as { made: string; land_share: Record<Level, number>; map: { width: number; height: number; north: number; runs: string }; languages: Language[] }
export const LANGUAGES = DATA.languages
export const BY_CODE = new Map(LANGUAGES.map(one => [one.code, one]))
export const LEVELS: readonly { id: Level; name: string; means: string }[] = [
  { id: 'full', name: 'Full support', means: 'It hears you, and people there talk.' },
  { id: 'partial', name: 'Partial support', means: 'People there talk. You type, build or pick.' },
  { id: 'text', name: 'Text only', means: 'You write to each other.' },
  { id: 'unsupported', name: 'Unsupported', means: 'People greet you in it and go on in another language.' },
]
export const levelOf = (id: Level) => LEVELS.find(level => level.id === id)!
export const people = (one: Language) => one.speakers?.[0] ?? 0
/** First how far it is supported, then what the app has written for it, then how many people speak it. */
export const bySupport = (a: Language, b: Language) => LEVELS.findIndex(l => l.id === a.level) - LEVELS.findIndex(l => l.id === b.level) || Number(Boolean(b.app)) - Number(Boolean(a.app)) || people(b) - people(a) || a.name.localeCompare(b.name)
