import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { translatedName } from '../../../domain/localization'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { languageFor } from '../../../platform/ipc/tauri'
import { nativeError } from '../../../platform/ipc/workspace'
import { useOnboardingStore } from '../../../state/settings/onboarding'
import { useWorldStore } from '../../../state/world/world'
import { Passage, type Heading, type PassageHandle } from '../Passage'
import { useWorldSound } from '../sound/useWorldSound'
import { Trouble } from '../Trouble'
import { homeRegion, homeVillage, morningAt } from './home'
import { HomeScene } from './HomeScene'
import { Opening } from './Opening'

/** What somebody new goes through before the map: how the brambles came, and why the learner is the
 * one who can do something about them. It asks nothing of them but the language of the app, which is
 * the device's to begin with. */
export function Beginning({ clock }: { clock?: () => Date }) {
  const tr = useI18n()
  const { catalog, error: unread, load } = useWorldStore()
  const { busy, finish, speak } = useOnboardingStore()
  const [act, setAct] = useState<'opening' | 'home'>('opening')
  /** What did not work, and how to try exactly that again. */
  const [trouble, setTrouble] = useState<{ message: string; again: () => void } | null>(null)
  // A scene that cannot be drawn is a fault of ours: the page boundary reports it.
  const [broken, setBroken] = useState<{ error: unknown } | null>(null)
  if (broken) throw broken.error
  const [now] = useState(() => (clock ?? (() => new Date()))())
  const passage = useRef<PassageHandle>(null)
  /** On the way to something else, and not to be sent anywhere again. */
  const going = useRef(false)
  const parted = useRef(Promise.resolve())
  useEffect(() => { void load() }, [load])

  const home = useMemo(() => {
    if (!catalog) return null
    const region = homeRegion(catalog, tr.locale)
    return { village: homeVillage(catalog, region), morning: morningAt(region, now) }
  }, [catalog, tr.locale, now])
  useWorldSound({ active: true, catalog, village: act === 'home' ? home?.village ?? null : null, now: home?.morning ?? now, water: 0, talking: false, quiet: true })

  const ready = useCallback(() => { going.current = false; parted.current = passage.current?.clear() ?? Promise.resolve() }, [])
  const failed = useCallback((reason: unknown) => setBroken({ error: reason }), [])
  const run = useCallback(async (work: () => Promise<void>) => {
    setTrouble(null)
    try { await work() } catch (reason) { setTrouble({ message: nativeError(reason), again: () => void run(work) }) }
  }, [])
  const end = useCallback(async () => {
    const open = catalog?.regions.open_languages ?? []
    const language = languageFor(open.find(entry => entry !== tr.locale) ?? open[0])
    if (!language) throw new Error('There is nowhere to go from here.')
    await finish({ language: language.code, variety: language.defaultVariety })
  }, [catalog, tr.locale, finish])
  /** Clouds close over what there was, and part over what comes next once that is drawn. */
  const travel = useCallback(async (to: Heading, next: () => void | Promise<void>) => {
    if (going.current) return
    going.current = true
    // Whoever is quicker than the clouds is not ignored.
    await parted.current
    playEffect({ kind: 'clouds' })
    await passage.current?.cover(to)
    await next()
  }, [])
  const goHome = () => { if (home) void travel({ name: translatedName(tr.locale, home.village.name), language: null, night: false }, () => setAct('home')) }
  const leave = useCallback(() => void travel({ name: tr('World map'), language: null, night: false }, () => run(end)), [travel, run, end, tr])

  const pressed = (event: MouseEvent) => { if ((event.target as Element).closest('.world-button')) playEffect({ kind: 'press' }) }
  return <div className="world-page beginning" onClickCapture={pressed}>
    {act === 'opening' && <Opening busy={busy || !home} onLocale={locale => void run(() => speak(locale))} onReady={ready} onFailed={failed} onDone={goHome} onSkip={leave} />}
    {act === 'home' && home && catalog && <HomeScene catalog={catalog} village={home.village} now={home.morning} onReady={ready} onFailed={failed} onLeave={leave} onSkip={leave} />}
    <Passage ref={passage} first={{ name: 'SkellySpeak', language: null, night: true }} />
    {unread ? <Trouble onRetry={() => void load()}>{unread}</Trouble> : trouble && <Trouble onRetry={trouble.again}>{trouble.message}</Trouble>}
  </div>
}
