import { useI18n } from '../../../components/localization/i18n'
import { translatedScene } from '../../../domain/localization'
import { propPicture } from '../art/interiors'
import { PixelArt } from '../PixelArt'
import { calledIn } from '../residents'
import { useHeldTalk } from './useTalk'

/** What the talk is about, as its first line. It goes out of sight with everything else that has been said. */
export function TalkScene({ whole }: {
  /** The room is out of sight, and so is what they are talking about. */
  whole: boolean
}) {
  const tr = useI18n()
  const talk = useHeldTalk()
  if (!talk) return null
  const { village, host, phrases, about, shows } = talk
  return <p className="talk-scene">
    {whole && shows.map(id => {
      const word = phrases?.things[id]
      const called = word && [word.text, word.romanized, tr(word.meaning)].filter(Boolean).join(' · ')
      return <span key={id} className="talk-thing" role="img" aria-label={called} title={called}><PixelArt art={propPicture(id)} scale={1} /></span>
    })}
    <span>{translatedScene(tr.locale, about, { name: calledIn(village.languageId, host, tr.locale) })}</span>
  </p>
}
