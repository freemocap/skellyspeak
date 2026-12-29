import { FIGURES_BY } from '../../domain/links'
import { openExternalLink } from '../../platform/ipc/external-link'

/** Whoever measured or listed something, and their page. It stands right beside what it is the source of. */
export function MeasuredBy({ name, page }: { name: string; page?: string }) {
  return <button type="button" className="md-term" onClick={() => void openExternalLink(page ?? FIGURES_BY[name])}>{name}</button>
}
