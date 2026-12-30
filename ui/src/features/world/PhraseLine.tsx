import type { MessagePlay } from '../../components/reading/MessageTools'
import type { Shown } from '../../domain/conversation/answer-ways'
import type { PhrasebookLine } from '../../generated/contracts'
import type { LanguageInfo } from '../../platform/ipc/tauri'
import { LineRow } from './lines/Line'

/** Whoever comes upon one of these wants to know how it sounds and what it means. */
const ALL: Shown = { meanings: true, sounds: true }

/** A line that came with the language: a greeting, or what people here call a thing. It says itself how it is read and what it means,
 * so nothing has to be asked for. */
export function PhraseLine({ line, meaning = null, language, varietyId, shown = ALL, voice }: {
  line: Pick<PhrasebookLine, 'text' | 'romanized'>
  meaning?: string | null
  language: LanguageInfo
  varietyId: string
  shown?: Shown
  /** Who says it. Without this it is read aloud, and with null it cannot be heard. */
  voice?: MessagePlay | null
}) {
  return <LineRow line={{ text: line.text, varietyId }} about={{ romanized: line.romanized, meaning }} shown={shown} language={language} voice={voice} />
}
