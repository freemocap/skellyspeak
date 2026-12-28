import { InfoTip } from '../../../components/controls/InfoTip'
import { SourceLink } from '../../../components/controls/SourceLink'
import { useI18n } from '../../../components/localization/i18n'
import { FIGURES_BY } from '../../../domain/links'
import { articleOn, nameIn, taughtBy, type MapLanguage } from '../../../domain/world/languages'
import { openExternalLink } from '../../../platform/ipc/external-link'
import { Glyph } from '../PixelArt'
import type { Standing } from './Atlas'
import { Differences } from './Differences'

/** One language of the map. First of all it says whether the app supports it: what we have built for it, and then
 * how well the services behind the app know it, in the figures of those who make them. */
export function LanguagePage({ one, standing, instead, from, kin, cities, onCity, onLook, onChat }: {
  one: MapLanguage
  standing: Standing
  instead: string | null
  /** The language somebody reads the app in: what is the same there is not remarkable. */
  from: MapLanguage | undefined
  kin: readonly MapLanguage[]
  cities: readonly { id: string; name: string }[]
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

    <Ability one={one} />

    {cities.length > 0 && <section><h3>{tr('Towns')}</h3><ul className="atlas-cities">{cities.map(({ id, name }) => <li key={id}><button type="button" className="world-button" onClick={() => onCity(id)}>{name}</button></li>)}</ul></section>}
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

type Maker = keyof typeof FIGURES_BY

/** Who says so, right beside it: what was measured or listed, and the page of whoever published it. */
function Cited({ name, by, children }: { name: string; by: readonly Maker[]; children: string }) {
  const tr = useI18n()
  return <InfoTip label={tr('Source: {name}', { name })}><span className="layers-about">
    <span>{children}</span>
    <span>{by.map(maker => <button key={maker} type="button" className="md-term" onClick={() => void openExternalLink(FIGURES_BY[maker])}>{maker}</button>)}</span>
  </span></InfoTip>
}

/** Hearing, speaking and writing. Only what the makers of the services have published stands here, each time with the
 * page it is from. What we have tried out ourselves is no source. */
function Ability({ one: { hears, speaks, writes } }: { one: MapLanguage }) {
  const tr = useI18n()
  const right = hears ? 100 - hears.wrong : 0
  const share = tr.number(right / 100, { style: 'percent', maximumFractionDigits: 0 })
  const [hearing, speaking, writing] = [tr('Understands speech'), tr('Speaks'), tr('Reads and writes')]
  return <section className="atlas-ability"><h3>{tr('AI support')}</h3>
    <ul>
      <li data-can={hears && hears.wrong <= 25 ? 'well' : hears ? 'poorly' : 'no'}>
        <strong>{hearing}</strong><span className="atlas-figure"><b>{hears ? hears.most ? tr('{share} or more', { share }) : share : tr('Not listed')}</b>
          <Cited name={hearing} by={hears ? [hears.by] : ['OpenAI Whisper large v3', 'ElevenLabs Scribe v2']}>{hears ? tr('Words understood, measured with native speakers. Learners get lower scores.') : tr('No published figure for this language')}</Cited></span>
        {hears && <Meter of={right} />}
      </li>
      <li data-can={speaks ? 'well' : 'no'}><strong>{speaking}</strong><span className="atlas-figure"><b>{speaks ? tr('Yes') : tr('Not listed')}</b>
        <Cited name={speaking} by={speaks ? [speaks] : ['ElevenLabs v4', 'ElevenLabs v3']}>{tr('Languages of these voices')}</Cited></span></li>
      <li data-can={writes ? 'well' : 'no'}><strong>{writing}</strong><span className="atlas-figure"><b>{writes ? tr('Yes') : tr('Not listed')}</b>
        <Cited name={writing} by={['Google Gemini']}>{tr('Languages of the model that writes what villagers say')}</Cited></span></li>
    </ul>
  </section>
}

/** A figure out of a hundred, in ten squares. */
const Meter = ({ of }: { of: number }) => <span className="atlas-meter" aria-hidden="true">{Array.from({ length: SQUARES }, (_, nth) => <i key={nth} data-on={of >= (nth + 0.5) * (100 / SQUARES) ? '' : undefined} />)}</span>
