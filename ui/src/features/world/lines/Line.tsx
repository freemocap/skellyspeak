import type { ReactNode } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { LineToSay } from '../../../components/reading/LineToSay'
import type { LookingUp } from '../../../components/reading/looking-up'
import { MessageToSay } from '../../../components/reading/MessageToSay'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { GymWord } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { SpokenHere } from '../FirstWords'
import { MarkedWords, type Marks } from './MarkedWords'
import type { About, Known } from './useAbout'

/** A line in a game is a line like everywhere in the app. Each of its words opens, it can be heard, and what it means and how it is
 * read stand with it as far as the switches for that say so. */
interface Drawn extends Marks {
  line: Known & { words?: readonly GymWord[] }
  about?: Pick<About, 'meaning' | 'romanized'> & Partial<About>
  shown: Shown
  language: LanguageInfo
  /** Who says it. Without this it is read aloud, and with null it cannot be heard. */
  voice?: MessagePlay | null
}
const NO_WORDS: readonly GymWord[] = []

function Marked({ line, language, children, ...marks }: Marks & Pick<Drawn, 'line' | 'language'> & { children: ReactNode }) {
  return <SpokenHere language={language.code} variety={line.varietyId}><MarkedWords line={{ text: line.text, words: line.words ?? NO_WORDS }} {...marks}>{children}</MarkedWords></SpokenHere>
}

/** One line among others: its voice, its words, and beside them what it means. */
export function LineRow({ line, about, shown, language, voice, ...marks }: Drawn) {
  return <Marked line={line} language={language} {...marks}>
    <LineToSay text={line.text} voice={voice} about={{ romanized: about?.romanized ?? null, meaning: about?.meaning ?? '' }} shown={shown} lang={language.languageTag} dir={language.direction} />
  </Marked>
}

/** One line by itself, as the message it is, with everything that can be done with one in a thin row under it. */
export function LineBlock({ line, about, shown, language, voice, lookingUp, status, onAskAgain, children, ...marks }: Drawn & {
  lookingUp?: LookingUp
  /** What else there is to know about it. */
  status?: ReactNode
  onAskAgain?: () => void
  /** What else can be done with it, at the end of its tools. */
  children?: ReactNode
}) {
  // What cannot be read must not be given away by anything else that stands with it.
  const hides = line.words?.some((_, nth) => marks.covered?.(nth)) ?? false
  return <Marked line={line} language={language} {...marks}>
    <MessageToSay by="bot" text={line.text} segments={about?.segments} about={about?.meaning || about?.romanized ? { romanized: hides ? null : about.romanized, meaning: about.meaning ?? '' } : undefined} shown={shown} rtl={language.direction === 'rtl'}
      voice={voice} lookingUp={lookingUp} explains={!hides}
      status={<>{about?.failed != null && <ErrorNotice as="p" error={about.failed} dismissible={false} onRetry={onAskAgain && (async () => onAskAgain())}>{errorMessage(about.failed)}</ErrorNotice>}{status}</>}>{children}</MessageToSay>
  </Marked>
}
