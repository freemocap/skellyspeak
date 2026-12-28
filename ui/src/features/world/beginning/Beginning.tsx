import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languageFor } from '../../../platform/ipc/tauri'
import { nativeError } from '../../../platform/ipc/workspace'
import { useOnboardingStore, type Wish } from '../../../state/settings/onboarding'
import { useWorldStore } from '../../../state/world/world'
import { Passage, type PassageHandle } from '../Passage'
import { SavesPanel } from '../SavesPanel'
import { useWorldSound } from '../sound/useWorldSound'
import { Trouble } from '../Trouble'
import { Opening } from './Opening'

const wish = (id: string | undefined): Wish[] => { const language = id ? languageFor(id) : null; return language ? [{ language: language.code, variety: language.defaultVariety }] : [] }

/** What somebody new sees first, and whoever asks for it again: who sends them, how the brambles came, why the learner
 * can do something about them, and which languages they would like. */
export function Beginning({ clock }: { clock?: () => Date }) {
  const tr = useI18n()
  const { catalog, error: unread, load } = useWorldStore()
  const { busy, finish, speak, preferences, retelling } = useOnboardingStore()
  /** What did not work, and how to try exactly that again. */
  const [trouble, setTrouble] = useState<{ message: string; again: () => void } | null>(null)
  const [savesOpen, setSavesOpen] = useState(false)
  // A scene that cannot be drawn is a fault of ours: the page boundary reports it.
  const [broken, setBroken] = useState<{ error: unknown } | null>(null)
  if (broken) throw broken.error
  const [now] = useState(() => (clock ?? (() => new Date()))())
  const passage = useRef<PassageHandle>(null)
  /** On the way down, and not to be sent anywhere again. */
  const going = useRef(false)
  const parted = useRef(Promise.resolve())
  useEffect(() => { void load() }, [load])
  useWorldSound({ active: true, catalog, village: null, now, water: 0, talking: false })

  const ready = useCallback(() => { parted.current = passage.current?.clear() ?? Promise.resolve() }, [])
  const failed = useCallback((reason: unknown) => setBroken({ error: reason }), [])
  const run = useCallback(async (work: () => Promise<void>) => {
    setTrouble(null)
    try { await work() } catch (reason) { setTrouble({ message: nativeError(reason), again: () => void run(work) }) }
  }, [])
  /** The world goes dark for a moment, and is a map when it comes back, or whatever it was before they asked again. */
  const leave = useCallback(async (chosen: readonly string[]) => {
    if (going.current) return
    going.current = true
    // Whoever is quicker than that is not ignored.
    await parted.current
    playEffect({ kind: 'clouds' })
    await passage.current?.cover({ name: retelling ? 'SkellySpeak' : tr('World map'), language: null })
    await run(async () => {
      const open = catalog?.regions.open_languages ?? []
      const [instead] = wish(open.find(entry => entry !== tr.locale) ?? open[0])
      if (!instead) throw new Error('There is nowhere to go from here.')
      await finish(instead, chosen.flatMap(id => wish(id)))
    })
  }, [catalog, retelling, tr, finish, run])

  const pressed = (event: MouseEvent) => { if ((event.target as Element).closest('.world-button')) playEffect({ kind: 'press' }) }
  return <div className="world-page beginning" onClickCapture={pressed}>
    <Opening again={retelling} busy={busy || !catalog} catalog={catalog} favorites={preferences?.myLanguages ?? []} onLocale={locale => void run(() => speak(locale))} onReady={ready} onFailed={failed} onDone={chosen => void leave(chosen)} onSkip={() => void leave([])} onSaves={() => setSavesOpen(true)} />
    {savesOpen && <SavesPanel onClose={() => setSavesOpen(false)} />}
    <Passage ref={passage} first={{ name: 'SkellySpeak', language: null }} />
    {unread ? <Trouble onRetry={() => void load()}>{unread}</Trouble> : trouble && <Trouble onRetry={trouble.again}>{trouble.message}</Trouble>}
  </div>
}
