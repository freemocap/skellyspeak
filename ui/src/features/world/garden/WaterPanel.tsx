import { useCallback, useEffect, useMemo, useState } from 'react'
import { ErrorNotice } from '../../../components/feedback/ErrorNotice'
import { Resizable } from '../../../components/layout/Resizable'
import { useI18n } from '../../../components/localization/i18n'
import { useClipPreview } from '../../../components/media/useClipPreview'
import { HelpSwitches } from '../../../components/reading/HelpSwitches'
import type { LookingUp } from '../../../components/reading/looking-up'
import type { GardenPlantView } from '../../../generated/contracts'
import { errorMessage } from '../../../platform/diagnostics/error-details'
import type { Presence } from '../going'
import { DuringChoices, SpeedChoice } from '../gym/GymChoices'
import { AgainKey, GymRecorder } from '../gym/GymRecorder'
import { Match } from '../gym/Match'
import type { Room } from '../gym/room'
import { Score } from '../gym/Score'
import { useDuet } from '../gym/useDuet'
import { useLoaded } from '../gym/useLoaded'
import type { useLook } from '../gym/useLook'
import type { useSay } from '../lines/useSay'
import type { useTakes } from '../gym/useTakes'
import { HeardInstead } from '../lines/HeardInstead'
import { LineBlock } from '../lines/Line'
import type { useAbout } from '../lines/useAbout'
import { Portrait } from '../Portrait'
import { Steps } from './PlantCard'
import type { useWater } from './useWater'

const nothing = () => {}

/** What a line of the gym is to those who say it aloud. A plant is one as well, once it has a card. */
export const lineOf = (plant: GardenPlantView) => ({ ...plant, itemId: plant.itemId ?? '', meaning: plant.gloss, rested: false, fresh: plant.isNew, best: null, held: 0, hardness: 0 })

/** The plant that is being watered: what it means and who has said it, its word for whoever asks for it, and both voices one under the
 * other. */
export function WaterPanel({ water, room, present, takes, look, voice, about }: {
  water: ReturnType<typeof useWater>
  room: Pick<Room, 'village' | 'active' | 'language' | 'help' | 'choices' | 'sounds' | 'loudness'>
  present: Presence
  takes: ReturnType<typeof useTakes>
  look: ReturnType<typeof useLook>
  voice: ReturnType<typeof useSay>
  about: ReturnType<typeof useAbout>
}) {
  const tr = useI18n()
  const { village, active, language, help, choices, sounds, loudness } = room, { mic } = takes, { pot } = water
  const line = useMemo(() => pot && lineOf(pot.plant), [pot?.plant]) // eslint-disable-line react-hooks/exhaustive-deps
  const learner = pot?.turn === 'learner', looks = pot?.turn === 'look', said = pot?.came ? pot.take?.recordingId ?? null : null
  const [fault, setFault] = useState<unknown>(null)
  const target = useLoaded(line?.itemId ?? null, () => sounds.targetOf(line!)), take = useLoaded(line && said ? `${line.itemId}/${said}` : null, () => sounds.takeOf(line!.itemId, said!))
  const clip = useClipPreview(line?.itemId ?? null, mic.listeningStatus)
  const quiet = !mic.recording && !mic.starting && !mic.transcribing && active && voice.speaking === null
  const duet = useDuet({ target: target.value?.audio ?? null, take: take.value?.audio ?? null, ...loudness, enabled: quiet, onError: setFault })
  const { stay } = look
  useEffect(() => { if (duet.playing) stay() }, [duet.playing, stay])
  const hides = useCallback(() => learner && pot.hidden, [learner, pot?.hidden])
  /** Whoever reads the card of a word is not taken away from it. */
  const lookingUp = useMemo((): LookingUp => ({ word: nothing, translation: nothing, allWords: nothing, units: nothing, reads: open => { present.reads(open); if (open) stay() } }), [present, stay])
  if (!pot || !line) return null
  const { plant, came } = pot, play = voice.of(line)
  const onHear = () => { if (learner) { water.help(); takes.close(); void voice.say(line).then(takes.resume) } else play.onToggle() }
  return <Resizable id="garden-water" label={tr('Resize panel')} min={250} className="gym-panel world-frame">
    <article className="gym-card" aria-label={plant.who ? tr('{name} from {place}', { name: plant.who.romanizedName ?? plant.who.name, place: plant.who.town }) : tr('Plant {number}', { number: pot.nth + 1 })}>
      {plant.who ? <Portrait look={plant.who.look} id={plant.who.npcId} speaking={voice.speaking !== null} close scale={2} /> : <span />}
      <div className="gym-words" data-hides={learner && pot.hidden ? 'all' : undefined}>
        <small className="gym-who"><Steps step={pot.step} grew={pot.grew} /></small>
        <LineBlock line={line} about={about.of(line)} shown={{ ...help.shown, meanings: true }} language={language} voice={{ ...play, disabled: mic.transcribing || pot.turn === 'voice', onToggle: onHear }} lookingUp={lookingUp} onAskAgain={() => about.ask(line)}
          covered={hides} onUncover={water.help} uncovers={tr('Show it')} outcomes={came?.words} status={pot.unheard !== null && <p className="gym-unheard" role="status"><HeardInstead text={pot.unheard} language={language} varietyId={plant.varietyId} /></p>} />
      </div>
      <div className="gym-card-end">{came && <Score score={came.score} best={came.best} />}</div>
    </article>
    <Match line={line} target={hides() ? null : target.value?.seen ?? null} targetNote={<p role="status">{hides() ? tr('Hidden until you say it') : target.failure ? errorMessage(target.failure) : tr('Loading…')}</p>} take={take.value?.seen ?? null} recordingId={said ?? undefined} clip={clip.preview}
      outcomes={came?.words ?? []} covered={hides} direction={language.direction} duet={duet} enabled={quiet} measures names={{ target: plant.who ? plant.who.romanizedName ?? plant.who.name : tr('Voice'), take: tr('You') }} hint={<p>{learner ? tr('Your voice comes here') : ''}</p>} />
    {[fault, clip.failure, take.failure, learner ? mic.failure : null].filter(error => error != null).slice(0, 1).map((error, nth) => <ErrorNotice as="p" key={nth} error={error} onRetry={error === mic.failure ? takes.press : undefined}>{errorMessage(error)}</ErrorNotice>)}
    <GymRecorder takes={takes} mode={choices.mode} onMode={choices.onMode} turn={learner} settings={<DuringChoices choices={choices} languageId={village.languageId} />} onGoOn={() => { voice.stop(); look.choose('on') }} keys={<>
      <HelpSwitches {...help} /><SpeedChoice languageId={village.languageId} />
      {learner && <button type="button" className="world-button" onClick={takes.skip}>{tr('Skip')}</button>}
      {looks && <AgainKey onPress={() => { voice.stop(); look.choose('again') }} />}
      {!learner && <button type="button" className="world-button primary gym-next" data-soon={look.soon !== null ? '' : undefined} style={look.soon !== null ? { animationDuration: `${look.soon}ms` } : undefined} onClick={() => { voice.stop(); look.choose('on') }}>{tr('Next')}</button>}
    </>} />
  </Resizable>
}
