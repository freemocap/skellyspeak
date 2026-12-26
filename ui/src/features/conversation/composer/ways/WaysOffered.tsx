import { ToolbarIcon } from '../../../../components/controls/ToolbarIcon'
import { useI18n } from '../../../../components/localization/i18n'
import { WAYS } from '../../../../domain/conversation/answer-ways'
import { useAnswerWaysStore } from '../../../../state/settings/answer-ways'
import { WAY_NAMES } from './names'

/** Which ways to answer are at hand. With two of them the key goes back and forth, and with one there is
 * no key. The last one cannot be taken away. */
export function WaysOffered() {
  const tr = useI18n()
  const { hidden, offer } = useAnswerWaysStore()
  return <div className="answer-offer" role="group" aria-label={tr('Ways to answer')}>
    {WAYS.map(way => {
      const offered = !hidden.includes(way), { name, about, icon } = WAY_NAMES[way]
      return <button key={way} type="button" aria-pressed={offered} title={tr(about)} disabled={offered && hidden.length === WAYS.length - 1} onClick={() => offer(way, !offered)}>
        <ToolbarIcon name={icon} size={15} />{tr(name)}</button>
    })}
  </div>
}
