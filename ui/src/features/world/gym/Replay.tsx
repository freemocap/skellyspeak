import { useEffect, useRef, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import type { GymOutcome, GymWord } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import { Match } from './Match'
import type { Room } from './room'
import { useDuet } from './useDuet'
import { useLoaded } from './useLoaded'
import type { Sounded } from '../lines/useSounds'

const NONE = () => false

/** A take of a round that is over, once more under the voice it was held against. */
export function Replay({ line, recordingId, outcomes, target: aloud, take: own, name, room: { loudness, active, language } }: {
  line: { text: string; words: readonly GymWord[] }
  recordingId: string
  outcomes: readonly GymOutcome[]
  /** The voice to come near to, and what was said. */
  target: () => Promise<Sounded>
  take: () => Promise<Sounded | null>
  /** Whose voice it is. */
  name?: string
  room: Pick<Room, 'loudness' | 'active' | 'language'>
}) {
  const tr = useI18n()
  const [fault, setFault] = useState<unknown>(null)
  const target = useLoaded(line.text, aloud), take = useLoaded(recordingId, own)
  const duet = useDuet({ target: target.value?.audio ?? null, take: take.value?.audio ?? null, ...loudness, enabled: active, onError: setFault })
  const failure = fault ?? target.failure ?? take.failure
  /** It stands under everything that was said, and whoever has asked for it sees it. */
  const place = useRef<HTMLDivElement>(null)
  useEffect(() => { place.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }) }, [])
  return <div ref={place} className="gym-replay">
    <Match line={line} target={target.value?.seen ?? null} targetNote={<p role="status">{target.waiting ? tr('Loading…') : ''}</p>} take={take.value?.seen ?? null} recordingId={recordingId} clip={null}
      outcomes={outcomes} covered={NONE} direction={language.direction} duet={duet} enabled={active} names={{ target: name ?? tr('Voice'), take: tr('You') }}
      hint={<p role="status">{take.waiting ? tr('Loading…') : tr("This attempt's recording was not kept.")}</p>} />
    {failure != null && <ErrorNotice as="p" error={failure}>{errorMessage(failure)}</ErrorNotice>}
  </div>
}
