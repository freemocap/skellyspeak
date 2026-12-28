import { ToolbarIcon, type ToolbarIconName } from '../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../components/localization/i18n'
import type { Shown } from '../../../state/settings/line-help'

/** The help with everything that somebody can say, to be turned on and off. It has one place for all the ways to
 * answer, and is always there. */
export function HelpSwitches({ shown, onShow, letters }: {
  shown: Shown
  onShow: (change: Partial<Shown>) => void
  /** The language is written in other letters than Latin ones. */
  letters: boolean
}) {
  const tr = useI18n()
  const one = (icon: ToolbarIconName, name: string, about: string, on: boolean, onPress: () => void) =>
    <button type="button" aria-pressed={on} aria-label={name} title={about} onClick={onPress}><ToolbarIcon name={icon} size={16} /><span>{name}</span></button>
  return <div className="help-switches" role="group" aria-label={tr('Help')}>
    {one('translate', tr('Meanings'), tr('Show meanings'), shown.meanings, () => onShow({ meanings: !shown.meanings }))}
    {letters && one('pronunciation', tr('Letters'), tr('Show Latin letters'), shown.sounds, () => onShow({ sounds: !shown.sounds }))}
  </div>
}
