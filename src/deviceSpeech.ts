import type { Lang } from './shared'
import type { Events, VoiceIssue } from './listen'
import { appendPhrase } from './dictation.ts'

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
  new (): Recognition
  available?(options: { langs: string[]; processLocally: true }): Promise<string>
}
const installed = new Map<Lang, { Engine: Engine; locale: string }>()

function browserEngine() {
  const browser = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine }
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition
}
export async function findLocalSpeech(lang: Lang) {
  const Engine = browserEngine()
  if (!Engine?.available || !('processLocally' in Engine.prototype)) return
  const locales = [lang + '-IN']
  try {
    for (const locale of locales) {
      if ((await Engine.available({ langs: [locale], processLocally: true })) === 'available') {
        installed.set(lang, { Engine, locale })
        return
      }
    }
  } catch {
    /* No permission to query installed languages. Use the bundled model. */
  }
}

// The API supplies a cumulative list for each start. Rebuild just that turn from
// its snapshot so a revision replaces the preview, even on a mobile browser.
export function deviceSpeech(lang: Lang, draft: string, events: Events, allowProvider: boolean) {
  const local = !allowProvider ? installed.get(lang) : undefined
  const Engine = local?.Engine ?? (allowProvider && navigator.onLine !== false ? browserEngine() : undefined)
  if (!Engine) return
  let engine: Recognition
  try {
    engine = new Engine()
    if (local) {
      engine.processLocally = true
      if (!engine.processLocally) return
    }
    engine.lang = lang + '-IN'
    engine.continuous = true
    engine.interimResults = true
  } catch {
    return
  }

  let base = draft,
    preview = draft,
    stable = draft
  let closed = false,
    stopping = false,
    restarting = false
  let silence: number | undefined, restart: number | undefined, deadline: number | undefined
  let startup: number | undefined
  // Some browsers expose the API but never emit start, result or error.
  // Repeated early end events must not extend the startup deadline.
  function begin() {
    startup ??= window.setTimeout(() => finish('provider'), 6000)
    engine.start()
  }
  function started() {
    clearTimeout(startup)
    startup = undefined
  }
  const outcome = () => (preview === draft ? 'quiet' : 'review')
  function finish(issue: VoiceIssue) {
    if (closed) return
    closed = true
    started()
    clearTimeout(silence)
    clearTimeout(restart)
    clearTimeout(deadline)
    engine.onstart = engine.onend = engine.onerror = engine.onresult = null
    try {
      engine.abort()
    } catch {}
    if ((!issue || issue === 'limit') && stable !== preview) events.text(stable)
    events.done(issue)
  }
  function stop() {
    if (closed || stopping) return
    stopping = true
    started()
    clearTimeout(silence)
    if (restarting) return finish(outcome())
    events.phase('finishing')
    deadline = window.setTimeout(() => finish(outcome()), 3000)
    try {
      engine.stop()
    } catch {
      finish(outcome())
    }
  }
  function resetSilence() {
    clearTimeout(silence)
    if (!stopping) silence = window.setTimeout(stop, 30000)
  }
  function resume() {
    if (closed || restarting) return
    if (stopping) return finish(outcome())
    restarting = true
    // Keep the last visible phrase even when the engine ended without a final event.
    base = stable = preview
    restart = window.setTimeout(() => {
      if (closed || stopping) return
      restarting = false
      try {
        begin()
      } catch {
        finish('provider')
      }
    }, 300)
  }
  engine.onstart = () => {
    started()
    if (!closed && !stopping) events.phase('listening')
  }
  engine.onresult = ({ results }) => {
    if (closed || restarting) return
    if (startup !== undefined) {
      started()
      if (!stopping) events.phase('listening')
    }
    let next = base
    for (let i = 0; i < results.length; i++) {
      const updated = appendPhrase(next, results[i][0]?.transcript || '')
      if (updated === null) return finish('limit')
      next = updated
      if (results[i].isFinal) stable = next
    }
    if (next !== preview) {
      resetSilence()
      preview = next
      events.text(next)
    }
  }
  engine.onend = resume
  engine.onerror = ({ error }) => {
    if (stopping) return finish(outcome())
    if (error === 'not-allowed') return finish('permission')
    if (error === 'audio-capture') return finish('device')
    if (error === 'no-speech') return resume()
    installed.delete(lang)
    finish('provider')
  }
  events.phase('starting')
  resetSilence()
  try {
    begin()
  } catch {
    started()
    clearTimeout(silence)
    engine.onstart = engine.onresult = engine.onend = engine.onerror = null
    return
  }
  return { stop, cancel: () => finish('') }
}
