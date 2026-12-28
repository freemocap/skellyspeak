import { Slider } from '../../../components/controls/Slider'
import { useI18n } from '../../../components/localization/i18n'
import { useSettingsStore } from '../../../state/settings/settings'
import { useWorldSoundStore } from '../../../state/settings/world-sound'

/** How loud everything is, in three sliders. Moving one is heard at once and kept. Voices and
 * sound effects are the app's own volumes, the same ones the settings show. */
export function WorldVolumes() {
  const tr = useI18n()
  const { music, setMusic } = useWorldSoundStore()
  const { settings, setVolume } = useSettingsStore()
  const sliders: [string, string, number, (value: number) => void][] = [
    ['music', tr('Music'), music, setMusic],
    ...settings ? [
      ['voice', tr('Voice'), settings.voice_volume, (value: number) => setVolume('voice_volume', value)],
      ['effects', tr('Sound effects'), settings.effects_volume, (value: number) => setVolume('effects_volume', value)],
    ] as [string, string, number, (value: number) => void][] : [],
  ]
  return <>{sliders.map(([id, label, value, set]) =>
    <label key={id} className="world-volume">
      <span>{label}</span>
      <Slider min={0} max={100} value={value} onTurn={set} />
      <output>{value}%</output>
    </label>)}</>
}
