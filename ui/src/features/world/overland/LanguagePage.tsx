import { MeasuredBy } from '../../../components/controls/MeasuredBy'
import { SourceLink } from '../../../components/controls/SourceLink'
import { useI18n } from '../../../components/localization/i18n'
import { heardShare } from '../../../domain/language/language-support'
import { SERVICES } from '../../../domain/links'
import { articleOn, nameIn, taughtBy, type MapLanguage } from '../../../domain/world/languages'
import type { LanguageSupport, TownRange } from '../../../generated/contracts'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { Glyph } from '../PixelArt'
import { GameSigns } from '../RangeFold'
import type { Standing } from './Atlas'
import { Differences } from './Differences'

/** One language of the map. First of all it says whether the app supports it: what we have built for it, and then
 * how well the services behind the app know it, in the figures of those who measured it. */
export function LanguagePage({ one, standing, instead, from, kin, cities, onCity, onLook, onChat }: {
  one: MapLanguage
  standing: Standing
  instead: string | null
  /** The language somebody reads the app in: what is the same there is not remarkable. */
  from: MapLanguage | undefined
  kin: readonly MapLanguage[]
  cities: readonly { id: string; name: string; range: TownRange | null }[]
  onCity: (id: string) => void
  onLook: (code: string) => void
  onChat: () => void
}) {
  const tr = useI18n()
  const id = taughtBy(one.code)
  const built: readonly [string, boolean][] = [[tr('Towns where people speak it'), standing === 'villages'], [tr('Chat and practice'), standing !== 'map'], [tr('Grammar guide'), standing !== 'map']]
  return <article className="atlas-page">
    <section className="atlas-support" data-standing={standing} aria-label={tr('In SkellySpeak')}>
      <p><Glyph name={standing === 'villages' ? 'bloom' : 'lock'} scale={3} /><strong>{standing === 'villages' ? tr('Supported') : tr('Not supported yet')}</strong></p>
      <ul>{built.map(([what, done]) => <li key={what} data-done={done ? '' : undefined}><i aria-hidden="true" /><span>{what}</span><span className="sr-only">{done ? tr('Yes') : tr('Not yet')}</span></li>)}</ul>
      {standing !== 'villages' && instead && <p className="world-note">{tr('For now its towns speak {language} with you.', { language: instead })}</p>}
      {standing === 'chat' && <button type="button" className="world-button" onClick={onChat}>{tr('Chat in this language')}</button>}
    </section>

    <Ability support={one.support} />

    {cities.length > 0 && <section><h3>{tr('Towns')}</h3><ul className="atlas-cities">{cities.map(({ id, name, range }) => <li key={id}><button type="button" className="world-button" onClick={() => onCity(id)}>{name}<GameSigns range={range} /></button></li>)}</ul></section>}
    <Differences one={one} from={from} />
    <section><h3>{tr('At a glance')}</h3><dl>
      {one.speakers && <div><dt>{tr('Speakers')}</dt><dd>{tr.number(one.speakers, { notation: 'compact', maximumSignificantDigits: 2 })}</dd></div>}
      {kin.length > 0 && <div><dt>{tr('Closest relatives')}</dt><dd className="atlas-kin">{kin.map(other => <button key={other.code} type="button" className="md-term" title={nameIn(other, tr.locale)} onClick={() => onLook(other.code)}>{other.own}</button>)}</dd></div>}
    </dl></section>
    <button type="button" className="world-button" onClick={() => void openExternalLink(articleOn(one, tr.locale))}>{tr('Wikipedia')}</button>
    <p className="atlas-source">{id
      ? <SourceLink path={`content/languages/${id}`}>{tr('Source files')}</SourceLink>
      : <SourceLink path="content/languages/__TARGET_LANGUAGE_TEMPLATE">{tr('How to add it')}</SourceLink>}</p>
  </article>
}

const SQUARES = 10

/** Hearing, speaking and writing: what others have published about the services that the app asks, each with the page it
 * is from. What somebody else has measured comes before what the maker says. */
function Ability({ support: { hears, heard, speaksWith, writes } }: { support: LanguageSupport }) {
  const tr = useI18n()
  const [first] = heard
  const listed = (yes: boolean) => <b className="atlas-figure">{yes ? tr('Yes') : tr('Not listed')}</b>
  const shown = first ? heardShare(tr, first) : { counted: tr('Understands speech'), share: hears === 'no' ? tr('Not listed') : tr('Not known') }
  return <section className="atlas-ability"><h3>{tr('AI support')}</h3>
    <ul>
      <li data-can={first ? hears : 'no'}>
        <span className="atlas-by"><strong>{shown.counted}</strong>{!first && <By models={['whisper-large-v3', 'scribe_v2']} />}</span><b className="atlas-figure">{shown.share}</b>
        {first && <Meter of={100 - first.wrong} />}
        {heard.map(figure => <p key={figure.by} className="atlas-by">
          <span>{figure.independent ? tr('Independent test') : tr('Maker’s own figure')}</span><MeasuredBy name={figure.by} />{figure !== first && <span>{heardShare(tr, figure).share}</span>}
        </p>)}
      </li>
      <li data-can={speaksWith ? 'well' : 'no'}><span className="atlas-by"><strong>{tr('Speaks')}</strong><By models={speaksWith ? [speaksWith] : ['eleven_v4_turbo', 'eleven_v3']} /></span>{listed(speaksWith !== null)}</li>
      <li data-can={writes === 'listed' ? 'well' : 'no'}><span className="atlas-by"><strong>{tr('Reads and writes')}</strong><By models={['gemini']} /></span>{listed(writes === 'listed')}</li>
    </ul>
  </section>
}

/** The makers' own lists. */
const By = ({ models }: { models: readonly string[] }) => models.map(model => <MeasuredBy key={model} {...SERVICES[model]} />)

/** A figure out of a hundred, in ten squares. */
const Meter = ({ of }: { of: number }) => <span className="atlas-meter" aria-hidden="true">{Array.from({ length: SQUARES }, (_, nth) => <i key={nth} data-on={of >= (nth + 0.5) * (100 / SQUARES) ? '' : undefined} />)}</span>
