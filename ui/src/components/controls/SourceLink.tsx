import { REPOSITORY, sourceOf } from '../../domain/links'
import { openExternalLink } from '../../platform/ipc/external-link'
import { useI18n } from '../localization/i18n'

/** To the code behind whatever it stands next to: nothing about this app is a secret. `path` is where that is
 * in the repository. */
export function SourceLink({ path, children }: { path?: string; children?: string }) {
  const tr = useI18n()
  return <button type="button" className="md-term source-link" title={path ?? REPOSITORY} onClick={() => void openExternalLink(path ? sourceOf(path) : REPOSITORY)}>{children ?? tr('See the code')}</button>
}
