import { appendPhrase, packFor, Phrases, to16k } from './dictation'
import type { Lang } from './shared'

export type VoiceState = 'idle' | 'starting' | 'listening' | 'finishing'
export type VoiceIssue =
  | 'missing'
  | 'permission'
  | 'device'
  | 'unsupported'
  | 'quiet'
  | 'runtime'
  | 'provider'
  | 'limit'
  | 'download'
  | 'integrity'
  | 'timeout'
  | 'review'
  | ''
export type Events = {
  phase: (value: VoiceState) => void
  progress: (mb: number | null) => void
  text: (value: string) => void
  done: (issue: VoiceIssue) => void
}

// Park only a completely drained decoder. Cancelling, switching packs,
// leaving the page or timing out discards the worker and any queued speech.
let idle: { worker: Worker; pack: string; timeout: number } | undefined
function dispose() {
  if (!idle) return
  clearTimeout(idle.timeout)
  idle.worker.terminate()
  idle = undefined
}
function acquire(lang: Lang) {
  if (idle?.pack === packFor(lang)) {
    const { worker, timeout } = idle
    clearTimeout(timeout)
    idle = undefined
    return worker
  }
  dispose()
  return new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module' })
}
function park(worker: Worker, lang: Lang) {
  worker.onmessage = worker.onerror = worker.onmessageerror = null
  dispose()
  idle = { worker, pack: packFor(lang), timeout: window.setTimeout(dispose, 120000) }
}
window.addEventListener('pagehide', dispose)

export function listen(language: Lang, draft: string, events: Events) {
  const phrases = new Phrases()
  let closed = false,
    listening = false,
    finishing = false
  let context: AudioContext | undefined, stream: MediaStream | undefined
  let mic: AudioWorkletNode | undefined, worker: Worker | undefined
  let clock: number,
    pending = Promise.resolve(),
    queued = 0
  let current = draft

  function releaseMic() {
    listening = false
    clearTimeout(clock)
    stream?.getTracks().forEach((t) => t.stop())
    mic?.port.close()
    mic?.disconnect()
    if (context) void context.close().catch(() => {})
    context = undefined
  }
  function close(issue: VoiceIssue = '') {
    if (closed) return
    closed = true
    releaseMic()
    if (issue === 'review' && worker) park(worker, language)
    else worker?.terminate()
    events.done(issue)
  }
  function send(phrase?: Float32Array<ArrayBuffer>) {
    if (!phrase || !context) return
    const rate = context.sampleRate
    if (queued >= 15) return close('timeout')
    queued++
    pending = pending
      .then(async () => {
        if (closed) return
        const samples = await to16k(phrase, rate)
        if (!closed) worker?.postMessage({ samples }, [samples.buffer])
      })
      .catch(() => close('runtime'))
  }
  function resetWait() {
    if (!finishing) return
    clearTimeout(clock)
    clock = window.setTimeout(() => close('timeout'), 150000)
  }
  function stop() {
    if (closed || finishing) return
    if (!listening) return close()
    finishing = true
    send(phrases.finish())
    if (closed) return
    releaseMic()
    if (!queued && current === draft) return close('quiet')
    events.phase('finishing')
    resetWait()
    void pending.then(() => {
      if (!closed) worker?.postMessage({ end: true })
    })
  }
  async function start() {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      !window.AudioContext ||
      !window.AudioWorkletNode ||
      !window.Worker ||
      !window.WebAssembly ||
      !window.crypto?.subtle
    )
      return close('unsupported')
    try {
      context = new AudioContext()
      if (!context.audioWorklet) return close('unsupported')
      const resume = context.resume()
      const module = context.audioWorklet.addModule('/microphone.js')
      const request = navigator.mediaDevices
        .getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
          video: false,
        })
        .then((source) => {
          if (closed) source.getTracks().forEach((t) => t.stop())
          else stream = source
        })
      clock = window.setTimeout(() => close('timeout'), 45000)
      await Promise.all([resume, module, request])
      if (closed || !stream) return
      const track = stream.getAudioTracks()[0]
      if (!track || track.readyState !== 'live') return close('device')
      track.addEventListener('ended', stop, { once: true })
      worker = acquire(language)
      worker.onerror = worker.onmessageerror = () => close('runtime')
      worker.onmessage = ({ data }) => {
        if (closed) return
        if (data.error) return close(data.error)
        resetWait()
        if (typeof data.download === 'number') return events.progress(data.download)
        if (data.ready) return events.progress(null)
        if (data.finished) return close(current === draft ? 'quiet' : 'review')
        if (typeof data.text === 'string') {
          queued--
          const next = appendPhrase(current, data.text)
          if (next === null) return close('limit')
          if (current !== next) {
            current = next
            events.text(next)
          }
        }
      }
      worker.postMessage({ lang: language })
      mic = new AudioWorkletNode(context, 'claimwell-mic', {
        channelCount: 1,
        channelCountMode: 'explicit',
        numberOfOutputs: 0,
      })
      mic.onprocessorerror = () => close('device')
      mic.port.onmessage = ({ data }) => {
        if (!listening) return
        send(phrases.push(data))
        if (phrases.silent) stop()
        else if (listening) {
          clearTimeout(clock)
          clock = window.setTimeout(stop, 30000)
        }
      }
      context.createMediaStreamSource(stream).connect(mic)
      listening = true
      clearTimeout(clock)
      clock = window.setTimeout(stop, 30000)
      events.phase('listening')
    } catch (err) {
      const name = (err as Error).name
      close(name === 'NotAllowedError' || name === 'SecurityError' ? 'permission' : 'device')
    }
  }
  events.phase('starting')
  void start()
  return { stop, cancel: () => close() }
}
