import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { voiceSpeed } from '../../../domain/language/voice-speed'
import { openOverlay } from '../../../domain/input/back'
import { useI18n } from '../../../components/localization/i18n'
import type { GymView, VillageView, WorldCatalog, WorldSnapshot } from '../../../generated/contracts'
import { playEffect } from '../../../platform/audio/world/world-sound'
import { noteFault } from '../../../platform/diagnostics/faults'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { addGymEquipment, getGym } from '../../../platform/ipc/gym'
import { languageFor } from '../../../platform/ipc/tauri'
import { useLineHelpStore, useShownHelp } from '../../../state/settings/line-help'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldStore } from '../../../state/world/world'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useChallenge } from '../lines/Difficulty'
import { BarRoom } from './BarRoom'
import { useChoices } from './choices'
import { RingRoom } from './RingRoom'
import type { Room } from './room'
import { useSounds } from '../lines/useSounds'

/** Inside the gym: at the bar, at the bag or at the speed bag, whichever somebody has chosen. */
export function GymScreen({ village, catalog, snapshot, active, onClose }: {
  village: VillageView
  catalog: WorldCatalog
  snapshot: WorldSnapshot
  active: boolean
  onClose: () => void
}) {
  const tr = useI18n()
  const screen = useRef<HTMLElement>(null)
  const settings = useSettingsStore(state => state.settings), policy = catalog.behavioralShaping.gym
  const choices = useChoices(policy)
  const { station } = choices
  const language = languageFor(village.languageId, village.varietyId)
  if (!language) throw new Error(`${village.name} speaks a language this app no longer has.`)
  const letters = language.romanization !== null, shown = useShownHelp({ meanings: station !== 'bag', sounds: letters }), onShow = useLineHelpStore(state => state.show)
  const explanation = settings?.native_language ?? 'english', explanationVariety = settings?.native_variety ?? null
  const scope = useMemo(() => ({ language: village.languageId, variety: village.varietyId, explanation, explanationVariety }), [village.languageId, village.varietyId, explanation, explanationVariety])
  const sounds = useSounds({ village, explanation, explanationVariety })
  const loudness = { rate: voiceSpeed(settings, village.languageId), volume: (settings?.master_volume ?? 100) * (settings?.voice_volume ?? 100) / 10000 }

  const [view, setView] = useState<GymView | null>(null)
  const [trouble, setTrouble] = useState<{ error: unknown; retry: () => void } | null>(null)
  const look = useCallback(() => { setTrouble(null); getGym(village.id).then(setView, (error: unknown) => { noteFault('Gym', error); setTrouble({ error, retry: look }) }) }, [village.id])
  useEffect(look, [look])
  const [adding, setAdding] = useState(false)
  const [challenge, onChallenge] = useChallenge(station, village.languageId)
  const add = useCallback(() => {
    setAdding(true); setTrouble(null)
    let added: GymView | null = null
    useWorldStore.getState().elsewhere(async id => { const done = await addGymEquipment(id, { villageId: village.id, station }); added = done.gym; return done })
      .then(() => { setView(added); playEffect({ kind: 'thud' }) }, (error: unknown) => { noteFault('Gym', error); setTrouble({ error, retry: add }) }).finally(() => setAdding(false))
  }, [station, village.id])

  const out = useRef(() => {})
  const onLeave = useCallback(() => { playEffect({ kind: 'door' }); onClose() }, [onClose])
  useEffect(() => openOverlay(() => out.current()), [])
  useEffect(() => { screen.current?.focus({ preventScroll: true }) }, [])
  const space = useRef<(() => void) | null>(null)
  const onSpace = useCallback((act: () => void) => { space.current = act; return () => { if (space.current === act) space.current = null } }, [])
  useEffect(() => {
    if (!active) return
    const press = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || (event.target as Element | null)?.closest?.('button, input, textarea, select, dialog, [role="button"], [role="slider"]')) return
      event.preventDefault()
      space.current?.()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [active])

  const room: Room = {
    village, snapshot, active, language, help: { shown, onShow, letters }, scope, choices, challenge: { value: challenge, onChange: onChallenge }, policy, view, onView: setView, sounds, loudness, host: screen, onSpace,
    onLeave, onOut: useCallback((leave: () => void) => { out.current = leave }, []),
    hall: { view, policy, station, onStation: choices.onStation, coins: snapshot.coinBalance, adding, onAdd: add },
  }
  return <section ref={screen} className="gym" role="dialog" aria-modal="true" aria-label={tr('Gym')} tabIndex={-1} data-station={station}>
    {station === 'bar' ? <BarRoom room={room} /> : <RingRoom key={station} room={room} station={station} />}
    {trouble && <div className="gym-trouble world-frame"><ErrorNotice error={trouble.error} dismissible={false} onRetry={trouble.retry}>{errorMessage(trouble.error)}</ErrorNotice></div>}
  </section>
}
