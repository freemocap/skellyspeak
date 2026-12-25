import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { TalkMoment } from '../../../domain/world/talk'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { Coins } from '../Counters'
import { Glyph } from '../PixelArt'

/** How long it is quiet, after their goodbye has been read or heard, before the learner walks away. */
export const PARTING_MS = 4200

/** The learner has said goodbye: their own words, what they are worth, and a moment to stay after
 * all. The talk then ends by itself, once whoever they talked with has finished speaking. */
export function Leaving({ words, coins, doing, language, onLeave }: { words: string; coins: number; doing: TalkMoment['doing']; language: LanguageInfo | null; onLeave: () => void }) {
  const tr = useI18n()
  const [staying, setStaying] = useState(false)
  const leave = useRef(onLeave)
  leave.current = onLeave
  const waits = doing !== null || staying
  useEffect(() => playEffect({ kind: 'bloom' }), [])
  useEffect(() => {
    if (waits) return
    const timer = setTimeout(() => leave.current(), PARTING_MS)
    return () => clearTimeout(timer)
  }, [waits])
  return <div className="talk-aside talk-leaving" role="status">
    <span className="talk-said"><Glyph name="home" /><strong lang={language?.languageTag} dir={language?.direction}>{words}</strong>{coins > 0 && <Coins amount={coins} signed />}</span>
    {staying
      ? <button type="button" className="world-button" onClick={onLeave}>{tr('Leave')}</button>
      : <button type="button" className="world-button" onClick={() => setStaying(true)}>{tr('Stay a little longer')}</button>}
    {!waits && <span className="talk-parting" aria-hidden="true" style={{ animationDuration: `${PARTING_MS}ms` }} />}
  </div>
}
