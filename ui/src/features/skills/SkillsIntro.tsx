import { DetailDialog } from '../../components/dialogs/DetailDialog'
import { useI18n } from '../../components/localization/i18n'

/** How points and levels work, opened from the page's "How skills work" button. */
export function SkillsIntro({ onClose }: { onClose: () => void }) {
  const tr = useI18n()
  return <DetailDialog title={tr('How skills work')} className="skills-intro" onClose={onClose}>
    <h2>{tr('How skills work')}</h2>
    <ul>
      <li>{tr('Use a skill well in a reply: it gets a point.')}</li>
      <li>{tr('Levels come at 1, 2, 3, 5, 8… points.')}</li>
      <li>{tr('Your level is your weakest skill.')}</li>
      <li>{tr('The gold ring is the next level.')}</li>
      <li>{tr('Open a skill for its guide and your best replies.')}</li>
    </ul>
  </DetailDialog>
}
