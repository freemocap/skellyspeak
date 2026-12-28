import { AskCoachContext } from '../components/learning/AskCoachButton'
import { useNavigationStore } from '../state/navigation/navigation'
import { ReadAloudSlotContext, ReadingScopeContext, type ReadingScope } from '../components/reading/ReadingContext'
import { useIsMobile } from '../components/layout/useIsMobile'
import { useAiTrayStore } from '../state/navigation/ai-tray'
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react'
import { clearInspectionResources } from '../platform/audio/inspection-resource'
import { voiceSpeed } from '../domain/language/voice-speed'
import type { Settings } from '../types'
import { ReadingHelp } from '../components/reading/ReadingHelp'
import { ReadingProvider } from '../components/reading/TargetText'
import { readSelection, readingActivity } from '../platform/ipc/reading'
import { readSavedGloss } from '../platform/ipc/saved-reading'
import { speakSelection } from '../platform/audio/reading-speech'
import { languages } from '../platform/ipc/tauri'
import type { ReadingServices } from '../components/reading/ReadingContext'

const ask = (question: string) => {
  useNavigationStore.getState().draftReadingQuestion(question)
  // Preserve unsaved settings: defer navigation until the settings dialog closes.
  if (!useNavigationStore.getState().settingsBusy) useNavigationStore.getState().openConversation('panel')
}

export function ReadingTools({ settings, defaultScope, onAsk, children }: { settings: Settings | null; defaultScope?: ReadingScope; onAsk?: ((question: string) => void) | null; children: ReactNode }) {
  useLayoutEffect(() => { clearInspectionResources(); return clearInspectionResources }, [settings?.scope?.sessionId])
  const playback = useRef(settings); playback.current = settings
  const services = useMemo<ReadingServices>(() => ({
    read: readSelection, saved: readSavedGloss, activity: readingActivity,
    // Reading tools show the receipt, never the audio it came with.
    speak: (input, signal, onPlayback, source) => speakSelection(input, signal, onPlayback,
      voiceSpeed(playback.current, input.language), (playback.current?.master_volume ?? 100) * (playback.current?.voice_volume ?? 100) / 10000,
      { followSource: source })
      .then(result => result.receipt),
  }), [])
  // On a phone, read-aloud status rises in the page's slot above its recording
  // panel, the AI tray's, instead of floating over the recorder.
  const traySlot = useAiTrayStore(state => state.slot)
  const readAloudSlot = useIsMobile() ? traySlot : null
  const reading = <ReadAloudSlotContext value={readAloudSlot}><ReadingHelp key={settings?.scope?.sessionId ?? "startup"} services={services} languages={settings || defaultScope ? languages() : []}>{children}</ReadingHelp></ReadAloudSlotContext>
  return <AskCoachContext value={onAsk === undefined ? ask : onAsk}><ReadingProvider settings={settings}>{defaultScope ? <ReadingScopeContext value={defaultScope}>{reading}</ReadingScopeContext> : reading}</ReadingProvider></AskCoachContext>
}
