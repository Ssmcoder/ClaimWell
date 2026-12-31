import type { Lang } from './shared'

// Shruti's Hindi pack also has a dedicated English decoder tag.
export const packFor = (language: Lang) => (language === 'or' ? 'or' : 'hi')

export function appendPhrase(draft: string, phrase: string) {
  const words = phrase.trim()
  if (!words) return draft
  const next = draft + (draft && !/\s$/.test(draft) ? ' ' : '') + words
  // Never truncate medicine names or quantities at the character limit.
  return next.length <= 16000 ? next : null
}

// Each input is 40 ms of mono speech. Retain a little silence before the
// first syllable, finalize on pauses, and bound continuous speech in memory.
export class Phrases {
  private frames: Float32Array[] = []
  private voiced = 0
  private quiet = 0
  private noise = 0.0008
  private measured = 0
  push(frame: Float32Array) {
    let energy = 0
    for (const sample of frame) energy += sample * sample
    const rms = Math.sqrt(energy / frame.length)
    // Estimate the room floor from quiet frames, without treating ordinary
    // speech at microphone start as the noise baseline.
    if (this.measured++ < 8 && rms < 0.012) this.noise = Math.max(this.noise, rms)
    if (rms >= Math.max(0.0015, Math.min(0.025, this.noise * 2.5))) {
      this.voiced++
      this.quiet = 0
    } else {
      this.quiet++
      this.noise = this.noise * 0.94 + rms * 0.06
    }
    this.frames.push(frame)
    if (!this.voiced && this.frames.length > 6) this.frames.shift()
    if (this.frames.length >= 100 || (this.voiced && this.quiet >= 18)) return this.finish()
  }
  get silent() {
    return this.quiet >= 750
  }
  finish() {
    const frames = this.frames
    const heard = this.voiced >= 3
    this.frames = []
    this.voiced = 0
    if (!heard) return
    const out = new Float32Array(frames.length * frames[0].length)
    frames.forEach((f, i) => out.set(f, i * f.length))
    return out
  }
}

// Offline rendering applies the browser's anti-aliasing filter before downsampling.
export async function to16k(input: Float32Array<ArrayBuffer>, rate: number) {
  if (rate === 16000) return input
  const render = new OfflineAudioContext(1, Math.round((input.length * 16000) / rate), 16000)
  const source = render.createBufferSource()
  const buffer = render.createBuffer(1, input.length, rate)
  buffer.copyToChannel(input, 0)
  source.buffer = buffer
  source.connect(render.destination)
  source.start()
  return new Float32Array((await render.startRendering()).getChannelData(0))
}
