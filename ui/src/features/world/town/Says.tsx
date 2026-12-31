import type { PhrasebookLine } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { PhraseLine } from '../PhraseLine'
import { SpokenLine } from '../SpokenLine'

/** How it is read and what it means stands under it from the beginning, so it is not there twice. */
const WORDS = { meanings: false, sounds: false }

/** What somebody says whom the learner stands in front of: one letter after the other, in a murmur of their own, and then a line like
 * any other, which can be heard and whose words open. */
export function Says({ line, meaning = null, language, varietyId, voice, onSpoken }: {
  line: Pick<PhrasebookLine, 'text' | 'romanized'>
  meaning?: string | null
  language: LanguageInfo
  varietyId: string
  /** How high they speak, in Hz. */
  voice: number
  onSpoken: () => void
}) {
  return <>
    <SpokenLine text={line.text} language={language.languageTag} direction={language.direction} voice={voice} onSpoken={onSpoken}>
      <PhraseLine line={line} language={language} varietyId={varietyId} shown={WORDS} />
    </SpokenLine>
    {(line.romanized || meaning) && <span className="line-aids">
      {line.romanized && <small className="line-roman" dir="auto">{line.romanized}</small>}
      {meaning && <small className="line-meaning" dir="auto">{meaning}</small>}
    </span>}
  </>
}
