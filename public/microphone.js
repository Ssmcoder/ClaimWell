// Worklet runs at the device's native sample rate. Send mono samples and never
// connect the microphone back to the speakers. No encoded recording is created.
class Microphone extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(Math.round(sampleRate / 25))
    this.used = 0
  }
  process(inputs) {
    const mono = inputs[0][0]
    if (!mono) return true
    for (const value of mono) {
      this.buffer[this.used++] = value
      if (this.used === this.buffer.length) {
        const frame = this.buffer
        this.buffer = new Float32Array(frame.length)
        this.used = 0
        this.port.postMessage(frame, [frame.buffer])
      }
    }
    return true
  }
}
registerProcessor('claimwell-mic', Microphone)
