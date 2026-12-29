import { useI18n } from '../../components/localization/i18n'

/** The rule everything here follows from, in three lines. */
export function Story() {
  const tr = useI18n()
  return <div className="story">
    <p>{tr('Babel brambles grow where people stop understanding each other.')}</p>
    <p>{tr('Talk with locals to clear towns and link SkellyNet.')}</p>
    <p>{tr('You are a skeleton. They cannot hold you.')}</p>
  </div>
}
