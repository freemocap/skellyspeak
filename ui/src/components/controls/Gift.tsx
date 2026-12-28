import type { ReactNode } from 'react'
import { FOUNDATION, FOUNDATION_NAME, FUND } from '../../domain/links'
import { openExternalLink } from '../../platform/ipc/external-link'
import { useI18n } from '../localization/i18n'
import { SourceLink } from './SourceLink'

/** Whose work this is, that it costs nothing, where all of it can be read, and how to give something back. */
export function Gift({ children }: { children?: ReactNode }) {
  const tr = useI18n()
  return <p className="gift">
    <span><span className="gift-heart" aria-hidden="true">♥</span> {tr('A gift from the')} <button type="button" className="md-term" onClick={() => void openExternalLink(FOUNDATION)}>{FOUNDATION_NAME}</button></span>
    <SourceLink>GitHub</SourceLink>
    <button type="button" className="md-term" onClick={() => void openExternalLink(FUND)}>{tr('Donate')}</button>
    {children}
  </p>
}
