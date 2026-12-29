/** The core takes at most so many samples at once, whatever their rate. */
const MOST = 8192

export type PcmSink = (samples: Float32Array, sampleRate: number, sequence: number) => Promise<void>

/** Coalesce worklet frames while IPC is occupied. One request at a time preserves
 * native sequencing, but one delayed acknowledgement must not strand a separate
 * round trip for every tiny frame already waiting behind it. So many seconds of
 * sound may wait (`patience`): whoever listens along has to keep up, while a
 * recording is only put down and may come late. */
export class PcmDelivery {
  private chunks: Float32Array[] = []
  private pending = 0
  private sequence = 0
  private stopped = false
  private failure: unknown
  private delivery: Promise<void> | null = null
  constructor(private rate: number, private push: PcmSink, private fail: (error: unknown) => void, private patience = 2) {}

  enqueue(samples: Float32Array) {
    if (this.stopped) return
    this.pending += samples.length
    if (this.pending > this.rate * this.patience) {
      const error = Object.assign(new Error('Microphone audio delivery fell behind. Listening stopped.'), {
        diagnostics: { stage: 'browser_pcm_delivery', sampleRate: this.rate, pendingSamples: this.pending, pendingSeconds: this.pending / this.rate, submittedBatches: this.sequence },
      })
      this.failure = error; this.cancel(); this.fail(error); return
    }
    this.chunks.push(samples)
    this.start()
  }

  private start() {
    if (this.delivery || this.stopped || !this.chunks.length) return
    this.delivery = this.drain().catch(error => { this.failure = error; this.cancel(); this.fail(error) }).finally(() => {
      this.delivery = null
      this.start()
    })
  }

  private async drain() {
    while (!this.stopped && this.chunks.length) {
      const batch = new Float32Array(Math.min(MOST, this.pending))
      let filled = 0
      while (this.chunks.length && filled < batch.length) {
        const chunk = this.chunks[0]!
        const count = Math.min(chunk.length, batch.length - filled)
        batch.set(chunk.subarray(0, count), filled)
        filled += count
        if (count === chunk.length) this.chunks.shift()
        else this.chunks[0] = chunk.subarray(count)
      }
      await this.push(batch, this.rate, this.sequence++)
      this.pending -= batch.length
    }
  }

  async finish() {
    while (this.delivery) await this.delivery
    if (this.failure !== undefined) throw this.failure
  }
  cancel() { this.stopped = true; this.chunks = [] }
}
