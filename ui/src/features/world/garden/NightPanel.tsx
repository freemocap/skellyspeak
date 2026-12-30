import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { useI18n } from '../../../components/localization/i18n'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import { Resizable } from '../../../components/layout/Resizable'
import type { GardenPlantView, GardenRoundView } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { SpeedChoice } from '../gym/GymChoices'
import { GymRecorder } from '../gym/GymRecorder'
import type { Room } from '../gym/room'
import { LineRow } from '../lines/Line'
import { HeardInstead } from '../lines/HeardInstead'
import type { AboutOf } from '../lines/useAbout'
import { Glyph } from '../PixelArt'
import type { useNight } from './useNight'

const NOTHING = { meanings: false, sounds: false }

/** Under the picture with the slingshot: the word that is called, to be heard once more, and its name for whoever wants to read it. */
export function CallPanel({ round, night, about, language, help, speaking, languageId }: { round: GardenRoundView; night: ReturnType<typeof useNight>; about: AboutOf; language: LanguageInfo; help: Room['help']; /** The word is heard now. */ speaking: boolean; languageId: string }) {
  const tr = useI18n(), { view: { called }, named } = night
  const plant: GardenPlantView | null = called ? round.plants[called.word] : null, reads = called !== null && (named.has(called.word) || called.helped)
  return <div className="garden-call world-frame one-row">
    <button type="button" className="world-button garden-again" disabled={!plant} data-speaking={speaking ? '' : undefined} aria-label={tr('Hear it again')} title={tr('Hear it again')} onClick={night.again}><Glyph name="voice" /><span>{tr('Hear it again')}</span></button>
    <span className="garden-called" role="status">{plant && (reads ? <LineRow key={called!.word} line={plant} about={about({ ...plant, meaning: plant.gloss })} shown={help.shown} language={language} voice={null} /> : <span className="line-word" data-covered="" aria-label={tr('A word is called')} />)}</span>
    <button type="button" className="world-button" disabled={!plant || reads} onClick={() => night.help()}><Glyph name="book" /><span>{tr('Show it')}</span></button>
    <SpeedChoice languageId={languageId} />
    <HelpSwitches {...help} />
  </div>
}

/** Under the picture with the megaphone: the recorder, and what was understood last. */
export function ShoutPanel({ round, night, about, language, help }: { round: GardenRoundView; night: ReturnType<typeof useNight>; about: AboutOf; language: LanguageInfo; help: Room['help'] }) {
  const tr = useI18n(), { shouted, flow } = night
  return <Resizable id="garden-shout" label={tr('Resize panel')} min={170} className="gym-panel garden-shout world-frame">
    <ol className="garden-shouted" aria-label={tr('What you said')}>{shouted.map(({ recordingId, text, word, over }) => <li key={recordingId} data-band={!over ? undefined : word === null ? 'poor' : 'well'}>
      {!over ? <span className="garden-hearing" aria-hidden="true">…</span> : word === null ? <HeardInstead text={text} language={language} varietyId={round.plants[0].varietyId} /> : <LineRow line={round.plants[word]} about={about({ ...round.plants[word], meaning: round.plants[word].gloss })} shown={NOTHING} language={language} voice={null} />}
    </li>)}</ol>
    {!flow.mic.recording && flow.mic.failure != null && <ErrorNotice as="p" error={flow.mic.failure}>{errorMessage(flow.mic.failure)}</ErrorNotice>}
    <GymRecorder takes={{ mic: flow.mic, press: () => night.pause(true) }} mode="tap" onMode={() => {}} turn={false} holds={!night.paused} onGoOn={() => night.pause(!night.paused)} keys={<HelpSwitches {...help} />} />
  </Resizable>
}
