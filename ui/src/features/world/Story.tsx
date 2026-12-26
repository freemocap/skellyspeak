import { useI18n } from '../../components/localization/i18n'

/** The rule everything here follows from, in three lines. */
export function Story() {
  const tr = useI18n()
  return <div className="story">
    <p>{tr('Babel brambles grow wherever people stop understanding each other.')}</p>
    <p>{tr('They let go wherever somebody is understood in a language that is not their own.')}</p>
    <p>{tr('Everybody here is stuck behind them. You are a skeleton: the brambles find nothing to hold on to.')}</p>
  </div>
}
