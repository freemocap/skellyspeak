import { useI18n } from '../../../components/localization/i18n'

/** How far a visit has got: one mark for each reply, up to the goodbye. */
export function Replies({ said, whole }: { said: number; whole: number }) {
  const tr = useI18n()
  return <span className="visit-replies" role="img" aria-label={tr('Replies on this visit: {done} of {total}', { done: Math.min(said, whole), total: whole })}>
    {Array.from({ length: whole }, (_, index) => <span key={index} data-said={index < said ? '' : undefined} />)}
  </span>
}
