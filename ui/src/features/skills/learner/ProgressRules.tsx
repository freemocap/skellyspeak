import { useI18n } from '../../../components/localization/i18n'

/** What earns XP and what a level is, one fact in a line. */
export function ProgressRules() {
  const tr = useI18n()
  return <details className="practice-rules"><summary>{tr('How XP works')}</summary>
    <ul>
      <li>{tr('1 XP for each skill in a message')}</li>
      <li>{tr('A changed retry: 1 effort XP for each skill in it')}</li>
      <li>{tr('Levels come at 1, 2, 3, 5, 8… points.')}</li>
      <li>{tr('Your level is your weakest skill.')}</li>
      <li>{tr('Editing or deleting a message can lower your XP.')}</li>
    </ul>
  </details>
}
