import { voiceSpeeds } from '../../domain/language/voice-speed'

/** How fast one language is played. */
export function VoiceSpeed({ label, speed, disabled = false, className = 'field', onChange }: { label: string; speed: number; disabled?: boolean; className?: string; onChange: (speed: number) => void }) {
  return <select className={className} aria-label={label} value={speed} disabled={disabled} onChange={event => onChange(Number(event.target.value))}>
    {voiceSpeeds(speed).map(step => <option key={step} value={step}>{step}×</option>)}
  </select>
}
