import { useEffect, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Live } from './Live'
import { Safety, SourceNote } from './Evidence'
import { useLanguage } from './i18n'
import { canonical } from './checker'
import { analyze } from './analysis'
import type { Library, Result, Region } from './shared'
import { Answer, LibraryAnswer, prepared, type Analysis } from './Answer'
import shapes from './shapes.json'

// Exact, dated propositions only. Never infer a verdict from neighboring topics.
const phrases = new Map<string, string>()
for (const [id, note] of Object.entries(prepared))
  for (const phrase of note.phrases || []) phrases.set(canonical(phrase), id)
for (const { id, slots } of shapes)
  if (prepared[id]) phrases.set(canonical(slots.map((s) => s[0]).join(' ')), id)

type Props = {
  exclude?: string
  consent: boolean
  result: Result
  region: Region
  lib: Library
  saved: string[]
  save: (s: string) => void
  reload: () => void
}

export function exactNote(r: Result, lib: Library, now = Date.now()) {
  const id = r.match || phrases.get(canonical(r.text))
  if (!id || r.level === 'emergency') return
  const note = lib.entries.find((e) => e.id === id)
  if (note && ['hold', 'withdraw', 'expired'].includes(note.state)) return
  const checked = prepared[id]?.checked || note?.checked
  const age = checked ? (now - Date.parse(checked)) / 86400000 : Infinity
  if (age >= 0 && age < 90) return { id, note }
}

export function Resolution({ consent, exclude, result, lib, saved, save, reload, region }: Props) {
  const { tr, l, w } = useLanguage()
  const [data, show] = useState<Analysis>()
  const [error, fail] = useState('')
  const [attempt, retry] = useState(0)
  const exact = exactNote(result, lib)
  const run = !exact && consent && result.level !== 'emergency'
  useEffect(() => {
    if (!run) return
    const controller = new AbortController()
    fail('')
    analyze(result.text, controller.signal, exclude)
      .then((answer) => {
        if (!controller.signal.aborted) show(answer)
      })
      .catch((e) => {
        if (!controller.signal.aborted) fail(e.message || 'unavailable')
      })
    return () => controller.abort()
  }, [result.text, run, attempt, exclude])
  if (result.level === 'emergency' || error === 'emergency')
    return <Safety level="emergency" region={region} lang={l} />
  if (exact)
    return (
      <>
        <LibraryAnswer {...exact} />
        <details>
          <summary>{tr('More detail and tools', 'अधिक जानकारी और साधन', 'ଅଧିକ ବିବରଣୀ ଓ ସାଧନ')}</summary>
          {exact.note ? (
            <SourceNote entry={exact.note} lib={lib} saved={saved} save={save} reload={reload} compact />
          ) : (
            <Live claim={result.text} risk={result.level} suggested={prepared[exact.id].q} />
          )}
        </details>
      </>
    )
  if (!consent) return null
  if (error)
    return (
      <div role="alert" className="error">
        {w('Analysis unavailable, try again')}{' '}
        <button className="link" onClick={() => retry(attempt + 1)}>
          {tr('Retry', 'फिर से कोशिश करें', 'ପୁଣି ଚେଷ୍ଟା')}
        </button>
      </div>
    )
  if (!data)
    return (
      <p role="status">
        <LoaderCircle className="spin" /> {w('Checking the wording and sources…')}
      </p>
    )
  return <Answer data={data} />
}
