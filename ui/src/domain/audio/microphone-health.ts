/** Signal observations, never speech recognition or a microphone quality score.
 * Quiet input is advisory; absent samples indicate a capture delivery failure.
 * Thresholds are conservative initial values requiring device validation. */
export type MicrophoneSignal = 'waiting' | 'sound' | 'quiet' | 'stalled'
export interface MicrophoneHealth { signal: MicrophoneSignal; level: number; detected: boolean }
export class MicrophoneMonitor {
  private readonly began: number
  private lastSamples: number
  private lastSound: number
  private detected = false
  private level = 0
  constructor(began: number) { this.began = began; this.lastSamples = began; this.lastSound = began }
  /** Whether any batch has carried sound above the floor since the start. */
  get heard(): boolean { return this.detected }
  /** Milliseconds since the monitor began. */
  elapsed(now: number): number { return now - this.began }
  update(samples: ArrayLike<number>, now: number): MicrophoneHealth {
    if (samples.length) {
      this.lastSamples = now
      let power = 0
      for (let nth = 0; nth < samples.length; nth += 1) power += samples[nth]! ** 2
      const rms = Math.sqrt(power / samples.length)
      this.level = Math.max(0, Math.min(1, (20 * Math.log10(Math.max(rms, 1e-6)) + 60) / 60))
      if (rms > 0.001) { this.lastSound = now; this.detected = true }
    } else if (now - this.lastSamples > 500) this.level = 0
    return {
      signal: now - this.lastSamples >= 3000 ? 'stalled'
        : now - this.lastSound >= 4000 ? 'quiet'
        : this.detected ? 'sound' : 'waiting',
      level: this.level, detected: this.detected,
    }
  }
}
