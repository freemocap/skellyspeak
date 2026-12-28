import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { InfoTip } from '../../../components/controls/InfoTip'
import { SegmentedChoice } from '../../../components/controls/SegmentedChoice'
import { supportsPopover } from '../../../components/controls/popover-support'
import { useI18n } from '../../../components/localization/i18n'
import { drawnOn, STEPS, type Standing } from '../../../domain/world/pace'
import { DIFFICULTY_LEVELS, type PaceView, type PacingSide, type TalkView } from '../../../generated/contracts'
import { usePaceStore } from '../../../state/world/pace'
import { gauge } from '../art/stairs'
import { Meter } from '../Counters'
import { PixelArt } from '../PixelArt'
import { STEP_WORDS, TITLES } from './words'

/** What comes next on one side, in words. */
export function useNext(): (side: PacingSide, standing: Standing, follows: boolean) => string {
  const tr = useI18n()
  return (side, { count, step, next, laid, enough }, follows) => !follows ? tr('Fixed')
    : next !== step ? tr('Next talk: {step}', { step: tr(STEP_WORDS[side][next].name) })
    : step + 1 >= count ? tr('Highest level')
    : tr('Good talks: {done} of {total}', { done: tr.number(Math.round(laid * enough)), total: tr.number(enough) })
}

/** How hard talks are right now, as a sign: the stairs with the little skeleton on them.
 * Outside a talk it opens the full Difficulty screen. Inside a talk (`quick`), pressing it opens
 * a compact quick popover for one-tap Simpler / Richer calibration without leaving the conversation. */
export function PaceGauge({ pace, talk = null, quick = false }: {
  pace: PaceView
  /** The talk that is going on. It stays where it began unless adjusted directly. */
  talk?: Pick<TalkView, 'level' | 'asks'> | null
  /** Open the compact in-talk quick adjuster instead of jumping straight to the full Difficulty dialog. */
  quick?: boolean
}) {
  const tr = useI18n()
  const next = useNext()
  const { show, steer, busy } = usePaceStore()
  const sides = drawnOn(pace, talk)
  const { count, step, laid, enough } = sides.understanding
  const art = useMemo(() => gauge({ count, step, laid, enough, now: step }), [count, step, laid, enough])
  const level = tr(STEP_WORDS.understanding[step].name), asks = tr(STEP_WORDS.speaking[sides.speaking.step].name)

  if (!quick) {
    return <InfoTip label={`${tr('Difficulty')}: ${level}`} onPress={() => show(pace)}
      trigger={<span className="pace-gauge"><PixelArt art={art} /><span>{level}</span></span>}>
      <strong className="sign-title">{tr('Difficulty')}: {level}</strong>
      <span className="sign-towards">{pace.follows && <Meter share={laid} />}<span>{next('understanding', sides.understanding, pace.follows)}</span></span>
      <span>{tr(TITLES.speaking)}: {asks}</span>
    </InfoTip>
  }

  return <QuickPaceGauge pace={pace} sides={sides} art={art} level={level} asks={asks} busy={busy} onSteer={steer} onDetails={() => show(pace)} />
}

function QuickPaceGauge({ pace, sides, art, level, asks, busy, onSteer, onDetails }: {
  pace: PaceView
  sides: Record<PacingSide, Standing>
  art: ReturnType<typeof gauge>
  level: string
  asks: string
  busy: boolean
  onSteer: ReturnType<typeof usePaceStore.getState>['steer']
  onDetails: () => void
}) {
  const tr = useI18n()
  const nativePopover = supportsPopover()
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const shown = useRef(false)
  const id = useId()
  const { step } = sides.understanding
  const spoken = { languageId: pace.languageId, varietyId: pace.varietyId }

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node) && !panel.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  useLayoutEffect(() => {
    const element = panel.current
    if (!open || !element) { shown.current = false; return }
    const rect = anchor.current!.getBoundingClientRect()
    if (nativePopover) element.showPopover()
    shown.current = true
    const width = element.getBoundingClientRect().width
    element.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`
    const height = element.getBoundingClientRect().height
    element.style.top = `${Math.max(8, rect.bottom + height + 8 > window.innerHeight ? rect.top - height - 4 : rect.bottom + 4)}px`
    return () => { if (shown.current && nativePopover && element.matches(':popover-open')) element.hidePopover(); shown.current = false }
  }, [open, nativePopover, level, pace.follows])

  const nudge = (delta: -1 | 1) => {
    const target = Math.max(0, Math.min(STEPS.understanding - 1, step + delta))
    if (target === step) return
    void onSteer(spoken, pace.follows ? { kind: 'place', side: 'understanding', step: target } : { kind: 'stay', level: DIFFICULTY_LEVELS[target] })
  }

  const popover = <div ref={panel} id={id} className="info-tip-content pace-quick" role="dialog" aria-label={tr('Difficulty')} popover={nativePopover ? 'manual' : undefined}>
    <strong className="sign-title">{tr('Difficulty')}: {level}</strong>
    <span className="pace-quick-sub">{tr(TITLES.speaking)}: {asks}</span>
    <div className="pace-quick-steps">
      <button type="button" className="world-button" disabled={busy || step <= 0} onClick={() => nudge(-1)}>{tr('Simpler')}</button>
      <button type="button" className="world-button" disabled={busy || step + 1 >= STEPS.understanding} onClick={() => nudge(1)}>{tr('Richer')}</button>
    </div>
    <SegmentedChoice label={tr('Difficulty')} value={pace.follows ? 'follow' : 'stay'} disabled={busy}
      options={[['follow', tr('Adaptive')], ['stay', tr('Fixed')]]}
      onChange={way => void onSteer(spoken, way === 'follow' ? { kind: 'follow' } : { kind: 'stay', level: DIFFICULTY_LEVELS[step] })} />
    <button type="button" className="world-link pace-quick-more" onClick={() => { setOpen(false); onDetails() }}>{tr('Details')}</button>
  </div>

  return <span className="info-tip on-sign">
    <button ref={anchor} type="button" aria-label={`${tr('Difficulty')}: ${level}`} aria-controls={open ? id : undefined} aria-expanded={open}
      onClick={() => setOpen(was => !was)}>
      <span className="pace-gauge"><PixelArt art={art} /><span>{level}</span></span>
    </button>
    {open && (nativePopover ? popover : createPortal(popover, anchor.current?.closest('dialog[open]') ?? document.body))}
  </span>
}
