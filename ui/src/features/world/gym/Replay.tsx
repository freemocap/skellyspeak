import { useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import type { GymLineView } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { Match } from './Match'
import type { Room } from './room'
import type { Lifted } from './useBar'
import { useDuet } from './useDuet'
import { useLoaded } from './useLoaded'

const NONE = () => false

/** A take of the round that is over, once more under the voice it was held against. */
export function Replay({ line, lifted, room: { sounds, loudness, active, language } }: { line: GymLineView; lifted: Lifted; room: Pick<Room, 'sounds' | 'loudness' | 'active' | 'language'> }) {
  const tr = useI18n()
  const [fault, setFault] = useState<unknown>(null)
  const target = useLoaded(line.itemId, () => sounds.targetOf(line)), take = useLoaded(lifted.recordingId, () => sounds.takeOf(line.itemId, lifted.recordingId))
  const duet = useDuet({ target: target.value?.audio ?? null, take: take.value?.audio ?? null, ...loudness, enabled: active, onError: setFault })
  const failure = fault ?? target.failure ?? take.failure
  return <div className="gym-replay">
    <Match line={line} target={target.value?.seen ?? null} targetNote={<p role="status">{target.waiting ? tr('Loading…') : ''}</p>} take={take.value?.seen ?? null} recordingId={lifted.recordingId} clip={null}
      outcomes={lifted.words} covered={NONE} direction={language.direction} duet={duet} enabled={active} names={{ target: line.who ? line.who.romanizedName ?? line.who.name : tr('Voice'), take: tr('You') }}
      hint={<p role="status">{take.waiting ? tr('Loading…') : tr("This attempt's recording was not kept.")}</p>} />
    {failure != null && <ErrorNotice as="p" error={failure}>{errorMessage(failure)}</ErrorNotice>}
  </div>
}
