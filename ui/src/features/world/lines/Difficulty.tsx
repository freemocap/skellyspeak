import { useCallback, useId, useState } from 'react'
import { Slider } from '../../../components/controls/Slider'
import { useI18n } from '../../../components/localization/i18n'

/** How hard somebody has set a game for a language, or null as long as it follows them. It stays on this device, as everything does
 * that is chosen for a game. */
export function useChallenge(game: string, languageId: string): [number | null, (value: number | null) => void] {
  const key = `skellyspeak_challenge:${game}:${languageId}`
  const read = () => { const kept = localStorage.getItem(key); return kept === null || !Number.isFinite(Number(kept)) ? null : Number(kept) }
  const [held, setHeld] = useState(() => ({ key, value: read() }))
  const value = held.key === key ? held.value : read()
  const choose = useCallback((next: number | null) => {
    if (next === null) localStorage.removeItem(key); else localStorage.setItem(key, String(next))
    setHeld({ key, value: next })
  }, [key])
  return [value, choose]
}

/** How hard a game is. By itself that follows how it went the last times, and the slider shows where it is by now. Whoever moves it
 * has it stay there, until they press the key beside it again. */
export function Difficulty({ value, follows, least = 0, most = 100, step = 10, onChange }: {
  /** Where somebody has set it, or null for as long as it follows them. */
  value: number | null
  /** Where it is by itself, as soon as that is known. */
  follows: number | null
  least?: number
  most?: number
  step?: number
  onChange: (value: number | null) => void
}) {
  const tr = useI18n(), id = useId()
  /** Where a hand has it, until that lets go. */
  const [turned, setTurned] = useState<number | null>(null)
  const now = turned ?? value ?? follows ?? least
  return <div className="gym-choice line-difficulty">
    <label htmlFor={id}>{tr('Difficulty')}</label>
    <span className="difficulty-row">
      <small aria-hidden="true">{tr('Easy')}</small>
      <Slider id={id} min={least} max={most} step={step} value={now} disabled={value === null && follows === null} aria-label={tr('Difficulty')} onTurn={setTurned} onSettle={to => { setTurned(null); onChange(to) }} />
      <small aria-hidden="true">{tr('Hard')}</small>
      <button type="button" className="world-button difficulty-follows" aria-pressed={value === null} title={tr(value === null ? 'Follows how it goes' : 'Stays where you set it')} onClick={() => onChange(value === null ? now : null)}>{tr('Adaptive')}</button>
    </span>
  </div>
}
