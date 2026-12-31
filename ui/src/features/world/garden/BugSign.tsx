import { useCallback, type RefObject } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { GardenPlantView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import type { Sprite } from '../art/pixels'
import { LineRow } from '../lines/Line'
import type { About } from '../lines/useAbout'
import { PixelArt } from '../PixelArt'
import type { GardenStage } from './stage'
import type { Carried } from './useNight'

/** What one beetle carries: the picture of something, and what it means. Its name stands under that for a while, for whoever meets it
 * for the first time or wants to know it. The picture moves it along; nothing else may move it. */
export function BugSign({ carried: { bug, word, kind }, plant, meaning, about, art, named, sounds, given, stage, language, onPress }: {
  carried: Carried
  plant: GardenPlantView
  meaning: string
  about: About
  art: Sprite | null
  /** Its name can be read now. */
  named: boolean
  /** Show romanization under the name when it is shown. */
  sounds: boolean
  /** It is the one that is wanted, and gives itself away. */
  given: boolean
  stage: RefObject<GardenStage | null>
  language: LanguageInfo
  onPress: () => void
}) {
  const tr = useI18n()
  const place = useCallback((element: HTMLDivElement | null) => stage.current?.tag(bug, word, element), [stage, bug, word])
  return <div ref={place} className="bug-sign" data-kind={kind} data-given={given ? '' : undefined}>
    <button type="button" className="bug-sign-key" onPointerDown={event => { event.preventDefault(); onPress() }} onClick={event => { if (event.detail === 0) onPress() }} aria-label={meaning}>
      {art && <PixelArt art={art} scale={2} />}<span dir="auto">{meaning}</span>
    </button>
    {named && <span className="bug-sign-name"><span className="sr-only">{tr('This is its name')}</span><LineRow line={plant} about={about} shown={{ meanings: false, sounds }} language={language} voice={null} /></span>}
  </div>
}
