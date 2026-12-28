import { useMemo } from 'react'
import { InfoTip } from '../../../components/controls/InfoTip'
import { useI18n } from '../../../components/localization/i18n'
import { drawnOn, type Standing } from '../../../domain/world/pace'
import type { PaceView, PacingSide, TalkView } from '../../../generated/contracts'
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

/** How hard talks are right now, as a sign: the stairs with the little skeleton on them. It says more to whoever points at
 * it, and opens the whole screen when it is pressed. */
export function PaceGauge({ pace, talk = null }: {
  pace: PaceView
  /** The talk that is going on. It stays where it began. */
  talk?: Pick<TalkView, 'level' | 'asks'> | null
}) {
  const tr = useI18n()
  const next = useNext()
  const show = usePaceStore(state => state.show)
  const sides = drawnOn(pace, talk)
  const { count, step, laid, enough } = sides.understanding
  const art = useMemo(() => gauge({ count, step, laid, enough, now: step }), [count, step, laid, enough])
  const level = tr(STEP_WORDS.understanding[step].name), asks = tr(STEP_WORDS.speaking[sides.speaking.step].name)
  return <InfoTip label={`${tr('Difficulty')}: ${level}`} onPress={() => show(pace)}
    trigger={<span className="pace-gauge"><PixelArt art={art} /><span>{level}</span></span>}>
    <strong className="sign-title">{tr('Difficulty')}: {level}</strong>
    <span className="sign-towards">{pace.follows && <Meter share={laid} />}<span>{next('understanding', sides.understanding, pace.follows)}</span></span>
    <span>{tr(TITLES.speaking)}: {asks}</span>
  </InfoTip>
}
