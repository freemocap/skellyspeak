import { useI18n } from '../../../components/localization/i18n'
import type { RoomRole } from '../../../domain/world/interior'
import { aloud } from '../../../domain/world/phrasebook'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Listen, SpokenHere } from '../FirstWords'
import { Glyph } from '../PixelArt'

/** What a room is good for besides whoever is in it, next to the way out: the shop's shelves, the
 * first words of the language, the café's counter to work behind, and everywhere what the building could become. */
export function RoomBar({ role, place, onOut, onMore, onServe }: { role: RoomRole; place: string; onOut: () => void; onMore: () => void; onServe?: () => void }) {
  const tr = useI18n()
  const more = role === 'shop' ? { glyph: 'bag', text: tr('See the shelves') } as const : role === 'welcome' ? { glyph: 'book', text: tr('First words') } as const : { glyph: 'hammer', text: tr('Next improvement') } as const
  return <nav className="room-bar" aria-label={place}>
    <button type="button" className="world-button" onClick={onOut}><Glyph name="home" />{tr('Go out')}</button>
    <strong className="world-chip">{place}</strong>
    {onServe && <button type="button" className="world-button primary" onClick={onServe}>{tr('Serve guests')}</button>}
    <button type="button" className="world-button" onClick={onMore}><Glyph name={more.glyph} />{more.text}</button>
  </nav>
}

/** Something the learner has walked up to: what people here call it, how that sounds, and what it means. */
export function ThingCard({ word, language, varietyId }: { word: { text: string; romanized: string | null; meaning: string }; language: LanguageInfo; varietyId: string }) {
  return <div className="world-chip thing-card" role="status">
    <SpokenHere language={language.code} variety={varietyId}><Listen text={aloud(word.text)} /></SpokenHere>
    <strong lang={language.languageTag} dir={language.direction}>{word.text}</strong>
    <span>{[word.romanized, word.meaning].filter(Boolean).join(' \u00b7 ')}</span>
  </div>
}
