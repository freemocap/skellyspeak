import { useEffect, useState } from 'react'
import type { ReadingScope } from '../../../components/reading/ReadingContext'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import type { VillageView } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { useLineHelpStore, useShownHelp } from '../../../state/settings/line-help'
import { useSettingsStore } from '../../../state/settings/settings'
import { useSay } from '../lines/useSay'
import { useSounds } from '../lines/useSounds'
import { useAbout, type Known } from '../lines/useAbout'
import type { Lines } from './goods'

/** Everything in the café that is there to read, as lines like any other: what they mean and how they are read, asked for once for those
 * that are in sight and as far as the switches for that say so, and a voice for each. The pictures say what most of them mean, so
 * by itself only the letters stand with them. */
export function useLines({ village, language, scope, active, inSight }: {
  village: VillageView
  language: LanguageInfo
  scope: ReadingScope
  /** The café is in front, and may be heard. */
  active: boolean
  inSight: readonly Known[]
}): Lines & { /** Why one of them could not be read aloud. */ unread: unknown } {
  const settings = useSettingsStore(state => state.settings)
  const letters = language.romanization !== null, shown = useShownHelp({ meanings: false, sounds: letters }), onShow = useLineHelpStore(state => state.show)
  const about = useAbout(inSight, scope, { meanings: shown.meanings, sounds: letters && shown.sounds })
  const [unread, setUnread] = useState<unknown>(null)
  const sounds = useSounds({ village, explanation: scope.explanation, explanationVariety: scope.explanationVariety ?? null })
  const loudness = { rate: voiceSpeed(settings, village.languageId), volume: (settings?.master_volume ?? 100) * (settings?.voice_volume ?? 100) / 10000 }
  const voice = useSay({ sounds, loudness, onError: setUnread }), { stop } = voice
  useEffect(() => { if (!active) stop() }, [active, stop])
  return { language, varietyId: village.varietyId, about: about.of, help: { shown, onShow, letters }, voice: line => voice.of({ ...line, who: null }), unread }
}
