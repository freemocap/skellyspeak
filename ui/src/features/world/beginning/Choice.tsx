import type { CSSProperties } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { OwnName } from '../../../components/localization/OwnName'

/** A language somebody may choose, by what its speakers call it and by its name in the language of the app. */
export interface Offer { id: string; own: string; name: string; tag: string; direction: 'ltr' | 'rtl' }

/** Which languages the learner would like to speak: first the few that have villages, and the others for
 * whoever asks for more. */
export function Choice({ ready, others, chosen, ink, onToggle }: {
  ready: readonly Offer[]
  /** Nothing until somebody asks for them. */
  others: readonly Offer[]
  chosen: readonly string[]
  /** The color each of the chosen ones glows in on the globe. */
  ink: (id: string) => string | undefined
  onToggle: (id: string) => void
}) {
  const tr = useI18n()
  const list = (offers: readonly Offer[]) => <ul className="choice-list">{offers.map(({ id, own, name, tag, direction }) => <li key={id}>
    <button type="button" className="world-button" aria-pressed={chosen.includes(id)} style={{ '--tongue': ink(id) } as CSSProperties} onClick={() => onToggle(id)}>
      <i aria-hidden="true" /><strong><OwnName lang={tag} dir={direction}>{own}</OwnName></strong>{name !== own && <small>{name}</small>}
    </button>
  </li>)}</ul>
  return <div className="opening-choice">
    {list(ready)}
    {others.length > 0 && <><p>{tr('Chat only, no villages yet')}</p>{list(others)}</>}
  </div>
}
