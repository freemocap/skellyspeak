import type { ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { MessagePlay } from '../../../components/reading/MessageTools'
import type { Shown } from '../../../domain/conversation/answer-ways'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { LineRow } from './Line'
import type { AboutOf, Known } from './useAbout'

/** Lines of a game in a list, before it begins or after it: each can be heard, and each of its words opens. With `close` they stand
 * one beside the other. */
export function LineList<L extends Known>({ lines, onMore, label, about, shown, language, voice, close = false, lead, children }: {
  lines: readonly L[]
  /** There are more of them (useFew.ts). */
  onMore?: () => void
  label: string
  about: AboutOf
  shown: Shown
  language: LanguageInfo
  voice: (line: L) => MessagePlay | null
  close?: boolean
  /** What stands before a line, and after it. */
  lead?: (line: L, nth: number) => ReactNode
  children?: (line: L, nth: number) => ReactNode
}) {
  const tr = useI18n()
  return <><ul className="line-list" aria-label={label} data-close={close ? '' : undefined}>{lines.map((line, nth) => <li key={`${nth} ${line.text}`}>
    {lead?.(line, nth)}<LineRow line={line} about={about(line)} shown={shown} language={language} voice={voice(line)} />{children?.(line, nth)}
  </li>)}</ul>{onMore && <button type="button" className="world-link" onClick={onMore}>{tr('More')}</button>}</>
}
