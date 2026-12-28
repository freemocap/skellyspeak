import { useI18n } from '../../../components/localization/i18n'
import type { PaceOffer, PaceView } from '../../../generated/contracts'
import { usePaceStore } from '../../../state/world/pace'
import { STEP_WORDS } from './words'

/** A single non-punitive post-talk chip offering to ease difficulty after a dense talk or strained warmup. */
export function PaceOfferChip({ pace, offer }: { pace: PaceView; offer: PaceOffer }) {
  const tr = useI18n()
  const { busy, steer } = usePaceStore()
  const spoken = { languageId: pace.languageId, varietyId: pace.varietyId }
  const nextName = tr(STEP_WORDS[offer.side][offer.to].name)
  const currentName = tr(STEP_WORDS[offer.side][offer.from].name)
  const note = offer.warmup
    ? tr('Stay at {step} while warming up?', { step: nextName })
    : offer.side === 'speaking'
      ? tr('Try shorter answers next time?')
      : tr('That talk had many new words.')
  const acceptLabel = offer.warmup ? tr('Stay at {step}', { step: nextName }) : tr('Try {step}', { step: nextName })
  const keepLabel = offer.warmup ? tr('Back to {step}', { step: currentName }) : tr('Keep {step}', { step: currentName })

  return <div className="pace-offer town-goal" role="region" aria-label={tr('Difficulty')}>
    <span className="pace-offer-note">{note}</span>
    <span className="pace-offer-actions">
      <button type="button" className="world-button primary" disabled={busy}
        onClick={() => void steer(spoken, { kind: 'place', side: offer.side, step: offer.to, ...(offer.warmup ? { finding: true } : {}) })}>
        {acceptLabel}
      </button>
      <button type="button" className="world-button" disabled={busy}
        onClick={() => void steer(spoken, { kind: 'place', side: offer.side, step: offer.from })}>
        {keepLabel}
      </button>
    </span>
  </div>
}
