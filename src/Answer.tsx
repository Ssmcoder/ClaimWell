import { BookOpen, ArrowUpRight, CheckCircle2, HelpCircle, XCircle } from 'lucide-react'
import { useLanguage } from './i18n'
import type { Entry } from './shared'
import notes from './notes.json'
import briefs from './briefs.json'
import { sources } from './sourced'
import india from './india.json'

type Brief = {
  source: string
  url: string
  checked: string
  answers: string[]
  phrases?: string[]
  verdict?: string
  more?: string
  q: string
}
export const prepared: Record<string, Brief> = { ...briefs, ...india, ...sources }
const labels: Record<string, string> = {
  'vitamin-c': 'mixed',
  antibiotics: 'false',
  walking: 'true',
  honey: 'false',
  turmeric: 'unproven',
  handwashing: 'true',
  sleep: 'true',
  detox: 'unproven',
  hydration: 'true',
  sun: 'true',
  salt: 'true',
  ginger: 'limited',
  cinnamon: 'unproven',
  garlic: 'limited',
  vaccines: 'false',
  creatine: 'true',
  vinegar: 'unproven',
  melatonin: 'limited',
  peppermint: 'limited',
  flu: 'false',
  smoking: 'true',
}
export function verdictLabels(tr: (en: string, hi: string, or: string) => string): Record<string, string> {
  return {
    true: tr('True', 'सही', 'ସତ'),
    false: tr('False', 'गलत', 'ଭୁଲ'),
    mixed: tr('Misleading as stated', 'दावा भ्रामक है', 'ଦାବିଟି ଭ୍ରମାତ୍ମକ'),
    mostly_true: tr('Mostly true', 'काफ़ी हद तक सही', 'ଅଧିକାଂଶ ସତ'),
    mostly_false: tr('Mostly false', 'काफ़ी हद तक गलत', 'ଅଧିକାଂଶ ଭୁଲ'),
    support: tr('Likely true', 'संभवतः सही', 'ସମ୍ଭବତଃ ସତ'),
    against: tr('Likely false', 'संभवतः गलत', 'ସମ୍ଭବତଃ ଭୁଲ'),
    limited: tr('Possible, with limits', 'संभव है, पर सीमाएँ हैं', 'ସମ୍ଭବ, କିନ୍ତୁ ସୀମା ଅଛି'),
    unproven: tr('Not proven', 'साबित नहीं हुआ', 'ପ୍ରମାଣିତ ନୁହେଁ'),
    unclear: tr('Uncertain', 'अभी स्पष्ट नहीं', 'ଏବେ ସ୍ପଷ୍ଟ ନୁହେଁ'),
    conflict: tr('Evidence is mixed', 'प्रमाण अलग-अलग हैं', 'ପ୍ରମାଣ ଭିନ୍ନ ଭିନ୍ନ'),
    unavailable: tr('Unable to verify', 'पुष्टि नहीं हो सकी', 'ଯାଞ୍ଚ ହୋଇପାରିଲା ନାହିଁ'),
  }
}

export type Analysis = {
  verdict: 'true' | 'mostly_true' | 'mixed' | 'mostly_false' | 'false' | 'unproven' | 'not_medical'
  confidence: 'high' | 'moderate' | 'low'
  basis: 'retrieved_evidence' | 'general_knowledge' | 'none'
  short_answer: string
  explanation: string
  what_to_do: string
  warning: string
  source_ids: number[]
  sources: { id: number; title: string; url: string }[]
}

function Links({ links }: { links: { title: string; url: string }[] }) {
  return (
    <div className="sourceStrip">
      {links.map((r) => (
        <a key={r.url} href={r.url} target="_blank" rel="noopener noreferrer">
          <BookOpen /> {r.title} <ArrowUpRight />
        </a>
      ))}
    </div>
  )
}

export function LibraryAnswer({ id, note }: { id: string; note?: Entry }) {
  const { tr, l, date } = useLanguage()
  const idx = l === 'en' ? 0 : l === 'hi' ? 1 : 2
  const b = prepared[id]
  const verdict = b?.verdict || labels[id]
  const local = (i: number, en?: string) =>
    idx === 0 ? en : (notes as Record<string, string[][]>)[id]?.[i]?.[idx - 1] || en
  const links = b
    ? [{ url: b.url, title: b.source }, ...(b.more ? [{ url: b.more, title: new URL(b.more).hostname }] : [])]
    : note?.sources || []
  return (
    <div className="answerWrap">
      <section className={'answerBox ' + verdict}>
        <h2>{verdictLabels(tr)[verdict]}</h2>
        <p className="finding">{b?.answers[idx] || local(0, note?.summary)}</p>
        {note && <p>{local(1, note.explanation)}</p>}
        <small>
          {tr('Source note', 'स्रोत नोट', 'ସୂତ୍ର ଟିପ୍ପଣୀ')} · {date(b?.checked || note!.checked)}
        </small>
      </section>
      <Links links={links} />
    </div>
  )
}

export function Answer({ data }: { data: Analysis }) {
  const { tr } = useLanguage()
  if (data.verdict === 'not_medical')
    return (
      <p>
        {tr(
          'This claim is not medically associated.',
          'यह दावा स्वास्थ्य से संबंधित नहीं है।',
          'ଏହି ଦାବି ସ୍ୱାସ୍ଥ୍ୟ ସମ୍ବନ୍ଧୀୟ ନୁହେଁ।',
        )}
      </p>
    )
  const confidence = {
    high: tr('High', 'उच्च', 'ଉଚ୍ଚ'),
    moderate: tr('Moderate', 'मध्यम', 'ମଧ୍ୟମ'),
    low: tr('Low', 'कम', 'କମ୍'),
  }
  const Icon = data.verdict.endsWith('true')
    ? CheckCircle2
    : data.verdict.endsWith('false')
      ? XCircle
      : HelpCircle
  return (
    <div className="answerWrap">
      {data.warning && (
        <div role="alert" className="warning danger">
          {data.warning}
        </div>
      )}
      <section className={'answerBox ' + data.verdict}>
        <div className="between">
          <h2>
            <Icon />{' '}
            {data.verdict === 'mixed' ? tr('Mixed', 'मिश्रित', 'ମିଶ୍ରିତ') : verdictLabels(tr)[data.verdict]}
          </h2>
          <span className="pill">
            {tr('Confidence', 'विश्वास', 'ଭରସା')} · {confidence[data.confidence]}
          </span>
        </div>
        <p className="finding">{data.short_answer}</p>
        <p>{data.explanation}</p>
        <p>
          <strong>{tr('What to do', 'क्या करें', 'କଣ କରିବେ')}</strong>
          <br />
          {data.what_to_do}
        </p>
        <small>
          {tr(
            'AI-generated, not reviewed by a doctor',
            'एआई से बना उत्तर, डॉक्टर ने नहीं जाँचा',
            'ଏଆଇ ଉତ୍ତର, ଡାକ୍ତର ସମୀକ୍ଷା କରିନାହାନ୍ତି',
          )}
        </small>
      </section>
      {data.basis === 'general_knowledge' ? (
        <p className="muted">
          {tr(
            'No study was retrieved for this answer',
            'इस उत्तर के लिए कोई अध्ययन नहीं मिला',
            'ଏହି ଉତ୍ତର ପାଇଁ କୌଣସି ଅଧ୍ୟୟନ ମିଳିଲା ନାହିଁ',
          )}
        </p>
      ) : (
        <Links links={data.sources} />
      )}
    </div>
  )
}
