import { useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'
import type { PaceCount, PaceEvent } from '../../../generated/contracts'
import { LEVEL_WORDS } from './words'

const AT_FIRST = 8

/** Every talk with how it went, and every step from one level to another, the newest first. */
export function PaceHistory({ events }: { events: readonly PaceEvent[] }) {
  const tr = useI18n()
  const [all, setAll] = useState(false)
  const visible = events.filter(event => event.kind === 'talk' || event.side === 'understanding')
  if (visible.length === 0) return <p className="world-note">{tr('Nothing yet')}</p>
  const day = (at: string) => <small><bdi>{tr.date(new Date(at), { dateStyle: 'short', timeStyle: 'short' })}</bdi></small>
  const went = ({ good, helped, hard }: PaceCount) => [
    good > 0 && tr('{count} good', { count: good }), helped > 0 && tr('{count} with help', { count: helped }), hard > 0 && tr('{count} went wrong', { count: hard }),
  ].filter(Boolean).join(', ')
  return <>
    <ol className="pace-moves">{visible.slice(0, all ? undefined : AT_FIRST).map((event, index) => event.kind === 'step'
      ? <li key={`${event.at}-${event.side}-${event.from}-${event.to}-${index}`} data-way={event.to > event.from ? 'up' : 'down'}>
        <p><span className="pace-arrow" aria-hidden="true">{event.to > event.from ? '▲' : '▼'}</span><strong>{tr(LEVEL_WORDS[event.to].name)}</strong>
          <span>{event.chosen ? tr('Your choice') : event.to > event.from ? tr('Good talks') : tr('Hard talks')}</span>{day(event.at)}</p></li>
      : <li key={event.conversationId}>
        <p><strong>{event.with === null ? tr('A talk') : <OwnName dir="auto">{event.with}</OwnName>}</strong>{day(event.at)}</p>
        {went(event.understanding) && <ul><li>{went(event.understanding)}</li></ul>}</li>)}
    </ol>
    {visible.length > AT_FIRST && !all && <button type="button" className="world-link" onClick={() => setAll(true)}>{tr('Show all')}</button>}
  </>
}
