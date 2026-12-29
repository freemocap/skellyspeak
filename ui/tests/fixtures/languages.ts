import { parse } from 'yaml'
import type { Language } from '../../src/generated/contracts'

/// Test and preview fixtures only: the bundled languages, read down to what a
/// screen shows. Rust resolves and validates the full documents.
const sources = import.meta.glob<string>('../../../content/languages/*/*-language.yaml', { query: '?raw', import: 'default', eager: true })
const RIGHT_TO_LEFT = new Set(['arabic', 'urdu'])

interface Source {
  identity: { id: string; name: string; native_name: string }
  integrations: { language_tag: string }
  defaults: { variety: string; scalars?: { font_scale?: number } }
  varieties: { id: string; name: string; description: string }[]
  conversation: { greeting: { text: string; romanizations?: Record<string, string> }; default_partner: { name: string; romanizedName?: string; vibe?: string[] } }
}

export const bundledLanguages: Language[] = Object.entries(sources).filter(([path]) => !path.includes('TEMPLATE')).map(([, source]) => {
  const { identity, integrations, defaults, varieties, conversation } = parse(source) as Source
  const shared = {
    direction: RIGHT_TO_LEFT.has(identity.id) ? 'rtl' : 'ltr', fontScale: defaults.scalars?.font_scale ?? 1,
    romanization: Object.keys(conversation.greeting.romanizations ?? {})[0] ?? null, transcriptionLanguage: integrations.language_tag,
  }
  return {
    ...shared, id: identity.id, name: identity.name, nativeName: identity.native_name, languageTag: integrations.language_tag, defaultVariety: defaults.variety,
    greeting: { text: conversation.greeting.text, romanized: Object.values(conversation.greeting.romanizations ?? {})[0] ?? null },
    partner: { name: conversation.default_partner.name, romanizedName: conversation.default_partner.romanizedName ?? null, vibe: conversation.default_partner.vibe ?? [] },
    support: { level: 'full', hears: 'well', hearsWith: 'whisper-large-v3', heard: [], speaksWith: 'eleven_v4_turbo', writes: 'listed' },
    varieties: varieties.map(variety => ({ ...shared, id: variety.id, name: variety.name, description: variety.description })),
  } as unknown as Language
})
