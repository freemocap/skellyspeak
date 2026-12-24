import { useI18n } from '../../../components/localization/i18n'
import { useWorldSoundStore } from '../../../state/settings/world-sound'

/** How loud the village is, in two sliders. Moving one is heard at once and kept. */
export function WorldVolumes() {
  const tr = useI18n()
  const { music, sounds, setMusic, setSounds } = useWorldSoundStore()
  return <>{([['music', tr('Music'), music, setMusic], ['sounds', tr('Footsteps and surroundings'), sounds, setSounds]] as const).map(([id, label, value, set]) =>
    <label key={id} className="world-volume">
      <span>{label}</span>
      <input type="range" min="0" max="100" step="1" value={value} onChange={event => set(Number(event.target.value))} />
      <output>{value}%</output>
    </label>)}</>
}
