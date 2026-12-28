import { InfoTip } from '../../../components/controls/InfoTip'
import { useI18n } from '../../../components/localization/i18n'

export function AssessmentInfo() {
  const tr = useI18n()
  return <InfoTip>
    <strong>{tr('Jev Choice')}</strong><br />
    {tr('Jev is an AI that finds which skills a message uses.')}<br /><br />
    {tr('Mistakes and help do not lower your XP.')}
  </InfoTip>
}
