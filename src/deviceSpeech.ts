import type { Lang } from './shared'
import type { Events, VoiceIssue } from './listen'
import { appendPhrase } from './dictation'

interface Recognition {
  lang: string
  processLocally: boolean
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  abort(): void
  onstart: null | (() => void)
  onend: null | (() => void)
  onerror: null | ((event: { error: string }) => void)
  onresult: null | ((event: { results: SpeechRecognitionResultList }) => void)
}
interface Engine {
  new(): Recognition
  available?(options: { langs: string[]; processLocally: true }): Promise<string>
}
const installed = new Map<Lang, { Engine: Engine; locale: string }>()

function browserEngine() {
  const browser = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}
export function canChooseSpeech(lang: Lang) {
  return !installed.has(lang) && !!browserEngine() && navigator.onLine !== false
}
export async function findLocalSpeech(lang: Lang) {
  const Engine = browserEngine()
  if (!Engine?.available || !('processLocally' in Engine.prototype)) return
  const locales = lang === 'en' ? ['en-IN', 'en-US'] : [lang + '-IN']
  try {
    for (const locale of locales) {
      if (await Engine.available({ langs: [locale], processLocally: true }) === 'available') {
        installed.set(lang, { Engine, locale })
        return
      }
    }
  } catch { /* No permission to query installed languages. Use the bundled model. */ }
}

export function deviceSpeech(lang: Lang, draft: string, events: Events, allowProvider: boolean) {
  const local = installed.get(lang)
  const Engine = local?.Engine ?? (allowProvider ? browserEngine() : undefined)
  if (!Engine) return
  let engine: Recognition
  try {
    engine = new Engine()
    if (local) {
      engine.processLocally = true
      if (engine.processLocally !== true) return
    }
    engine.lang = local?.locale ?? lang + '-IN'
    engine.continuous = true
    engine.interimResults = true
  } catch {
    installed.delete(lang)
    return
  }
  let stable = draft, preview = draft, closed = false, stopping = false
  let deadline: number, silence: number
  function finish(issue: VoiceIssue, abort = true) {
    if (closed) return
    closed = true
    clearTimeout(deadline)
    clearTimeout(silence)
    engine.onstart = engine.onresult = engine.onend = engine.onerror = null
    if (abort) {
      try { engine.abort() } catch {}
      if (stable !== preview) events.text(stable)
    }
    events.done(issue)
  }
  function stop() {
    if (closed || stopping) return
    stopping = true
    events.phase('finishing')
    clearTimeout(deadline)
    clearTimeout(silence)
    deadline = window.setTimeout(() => finish('timeout'), 8000)
    try { engine.stop() } catch { finish('device') }
  }
  function resetSilence() {
    clearTimeout(silence)
    if (!stopping) silence = window.setTimeout(stop, 10000)
  }
  engine.onstart = () => {
    if (closed || stopping) return
    clearTimeout(deadline)
    deadline = window.setTimeout(stop, 60000)
    resetSilence()
    events.phase('listening')
  }
  engine.onresult = ({ results }) => {
    if (closed) return
    resetSilence()
    // Results are cumulative. Interim words can be revised, including negations.
    let next = draft
    for (let i = 0; i < results.length; i++) {
      const updated = appendPhrase(next, results[i][0]?.transcript || '')
      if (updated === null) return finish('limit')
      next = updated
      if (results[i].isFinal) stable = next
    }
    preview = next
    events.text(next)
  }
  engine.onend = () => finish(preview === draft ? 'quiet' : 'review', false)
  engine.onerror = ({ error }) => {
    if (error === 'not-allowed') return finish('permission')
    if (error === 'no-speech') return finish(stable === draft ? 'quiet' : 'review')
    installed.delete(lang)
    finish('provider')
  }
  events.phase('starting')
  deadline = window.setTimeout(() => finish('timeout'), 45000)
  try {
    engine.start()
    return { stop, cancel: () => finish('') }
  } catch {
    clearTimeout(deadline)
    installed.delete(lang)
    engine.onstart = engine.onresult = engine.onend = engine.onerror = null
    try { engine.abort() } catch {}
    return
  }
}
