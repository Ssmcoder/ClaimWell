import { BookOpen, ArrowUpRight, LoaderCircle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react'
import { useLanguage } from './i18n'
import type { Summary } from './verdict'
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
    support: tr('Likely true', 'संभवतः सही', 'ସମ୍ଭବତଃ ସତ'),
    against: tr('Likely false', 'संभवतः गलत', 'ସମ୍ଭବତଃ ଭୁଲ'),
    limited: tr('Possible, with limits', 'संभव है, पर सीमाएँ हैं', 'ସମ୍ଭବ, କିନ୍ତୁ ସୀମା ଅଛି'),
    unproven: tr('Not proven', 'साबित नहीं हुआ', 'ପ୍ରମାଣିତ ନୁହେଁ'),
    unclear: tr('Uncertain', 'अभी स्पष्ट नहीं', 'ଏବେ ସ୍ପଷ୍ଟ ନୁହେଁ'),
    conflict: tr('Evidence is mixed', 'प्रमाण अलग-अलग हैं', 'ପ୍ରମାଣ ଭିନ୍ନ ଭିନ୍ନ'),
    unavailable: tr('Unable to verify', 'पुष्टि नहीं हो सकी', 'ଯାଞ୍ଚ ହୋଇପାରିଲା ନାହିଁ'),
  }
}

type Props = {
  note?: Entry
  id: string
  checked?: string
  loading: boolean
  failed: boolean
  off: boolean
  summary: Summary
  scanned: boolean
  partial: boolean
  refresh?: () => void
}
export function Answer({
  note,
  id,
  checked,
  loading,
  failed,
  off,
  summary,
  scanned,
  partial,
  refresh,
}: Props) {
  const { tr, l, date } = useLanguage()
  const idx = l === 'en' ? 0 : l === 'hi' ? 1 : 2
  const b = prepared[id]
  const used = b?.checked || note?.checked
  const age = used ? (Date.now() - Date.parse(used)) / 86400000 : Infinity
  const current = age >= -1 && age < 90
  const titles = verdictLabels(tr)
  const problem = off || failed
  const prior = b?.verdict || labels[id]
  const recentConflict =
    summary.key === 'mixed' ||
    (current &&
      ((prior === 'true' && summary.key === 'against') || (prior === 'false' && summary.key === 'support')))
  const fixed = current && !recentConflict
  const verdict = recentConflict ? 'conflict' : fixed ? prior : problem ? 'unavailable' : summary.key
  const direct = verdict === 'support' || verdict === 'against'
  const causes: Record<string, string> = {
    single: tr(
      'The available finding needs independent confirmation. One result may not hold up in other groups.',
      'इस नतीजे की स्वतंत्र पुष्टि चाहिए। दूसरे समूहों में असर अलग हो सकता है।',
      'ଏହି ଫଳର ସ୍ୱାଧୀନ ଯାଞ୍ଚ ଦରକାର। ଅନ୍ୟ ଗୋଷ୍ଠୀରେ ଫଳ ଭିନ୍ନ ହୋଇପାରେ।',
    ),
    weak: tr(
      'The results may depend on who was studied and how the outcome was measured. We cannot say how large the effect would be for an individual.',
      'कुछ नतीजे दावे के पक्ष में हैं, पर वे खास समूहों तक सीमित हो सकते हैं। पुष्टि के लिए प्रमाण कम हैं।',
      'କେତେକ ଫଳ ଦାବି ସପକ୍ଷରେ ଅଛି। ଏହା ନିର୍ଦ୍ଦିଷ୍ଟ ଗୋଷ୍ଠୀ ପାଇଁ ହୋଇପାରେ। ନିଶ୍ଚିତ ପ୍ରମାଣ କମ୍।',
    ),
    cure: tr(
      'The available evidence does not establish a cure. Improving a symptom or a test result does not show that a disease has gone away.',
      'उपलब्ध प्रमाण से रोग ठीक होना सिद्ध नहीं होता। लक्षण या जाँच में सुधार से रोग खत्म होना साबित नहीं होता।',
      'ଉପଲବ୍ଧ ପ୍ରମାଣରୁ ରୋଗ ଭଲ ହେବା ସିଦ୍ଧ ହୁଏ ନାହିଁ। ଲକ୍ଷଣ ବା ପରୀକ୍ଷାରେ ଉନ୍ନତି ହେବା ଯଥେଷ୍ଟ ନୁହେଁ।',
    ),
    complex: tr(
      'The sources cannot safely settle this exact wording. Conditions, quantities or a change in wording can change the answer.',
      'इस दावे के ठीक इन्हीं शब्दों की पुष्टि नहीं हो सकी। शर्त या मात्रा बदलने पर उत्तर बदल सकता है।',
      'ଏହି ନିର୍ଦ୍ଦିଷ୍ଟ ଦାବିର ନିଶ୍ଚିତ ଉତ୍ତର ମିଳିନି। ସର୍ତ୍ତ ବା ପରିମାଣ ବଦଳିଲେ ଉତ୍ତର ବଦଳିପାରେ।',
    ),
    scope: scanned
      ? tr(
          'The findings we could read did not clearly establish this exact effect in the people concerned. The claim remains unverified.',
          'उपलब्ध नतीजों से संबंधित लोगों में यही असर साबित नहीं हुआ। दावा अभी अपुष्ट है।',
          'ମିଳିଥିବା ଫଳରୁ ସମ୍ପୃକ୍ତ ଲୋକଙ୍କ ଉପରେ ଠିକ୍ ଏହି ପ୍ରଭାବ ସ୍ପଷ୍ଟ ହୋଇନି। ଦାବିଟି ଅପ୍ରମାଣିତ।',
        )
      : tr(
          'We could not find usable results for this exact question. A missing study cannot prove a claim false.',
          'इस प्रश्न का उपयोगी नतीजा नहीं मिला। अध्ययन न मिलने से दावा गलत साबित नहीं होता।',
          'ଏହି ପ୍ରଶ୍ନ ପାଇଁ ଉପଯୋଗୀ ଫଳ ମିଳିନି। ପ୍ରମାଣ ନ ମିଳିବା ଦାବିକୁ ଭୁଲ ପ୍ରମାଣ କରେନି।',
        ),
  }
  const local = (i: number, en?: string) =>
    idx === 0 ? en : (notes as Record<string, string[][]>)[id]?.[i]?.[idx - 1] || en
  const reasoning = fixed
    ? b?.answers[idx] || local(0, note?.summary)
    : recentConflict
      ? tr(
          'Relevant findings disagree about the effect. A definite yes or no could mislead you.',
          'नतीजों में मतभेद है। पक्का हाँ या नहीं कहना भ्रामक होगा।',
          'ଫଳାଫଳ ଭିନ୍ନ। ନିଶ୍ଚିତ ହଁ ବା ନା କହିବା ଭ୍ରମାତ୍ମକ ହେବ।',
        )
      : problem
        ? tr(
            'New evidence could not be checked. This does not establish whether the claim is true.',
            'नए प्रमाण की जाँच नहीं हो सकी। इससे दावे की सच्चाई तय नहीं होती।',
            'ନୂଆ ପ୍ରମାଣ ଯାଞ୍ଚ ହୋଇପାରିଲା ନାହିଁ। ଦାବିର ସତ୍ୟତା ଜଣାପଡ଼ିନି।',
          )
        : direct
          ? verdict === 'support'
            ? tr(
                'Recent research summaries describe the same effect. How much it helps or harms can vary from person to person.',
                'हाल के शोध सार इसी प्रभाव की बात करते हैं। असर हर व्यक्ति में अलग हो सकता है।',
                'ସାମ୍ପ୍ରତିକ ଗବେଷଣା ସାରାଂଶ ଏହି ପ୍ରଭାବ ଦର୍ଶାଏ। ବ୍ୟକ୍ତି ଅନୁସାରେ ପ୍ରଭାବ ଭିନ୍ନ ହୋଇପାରେ।',
              )
            : tr(
                'Recent reviews report a change in the opposite direction to the claim.',
                'हाल की समीक्षाएँ उलटी दिशा में बदलाव बताती हैं।',
                'ନୂଆ ସମୀକ୍ଷା ଦାବିର ବିପରୀତ ପରିବର୍ତ୍ତନ ଦର୍ଶାଏ।',
              )
          : causes[summary.reason] || causes.scope
  const base = fixed
    ? b
      ? [
          { url: b.url, title: b.source },
          ...(b.more ? [{ url: b.more, title: new URL(b.more).hostname }] : []),
        ]
      : note?.sources?.map((s) => ({ url: s.url, title: new URL(s.url).hostname.replace(/^www\./, '') })) ||
        []
    : summary.links
  const refs = fixed
    ? [...base, ...summary.links.filter((r) => !base.some((b) => b.url === r.url))].slice(0, 4)
    : base
  const Icon =
    verdict === 'true' || verdict === 'support'
      ? CheckCircle2
      : verdict === 'false' || verdict === 'against'
        ? XCircle
        : HelpCircle
  const status = loading
    ? tr('Checking current evidence…', 'नए प्रमाण जाँच रहे हैं…', 'ନୂଆ ପ୍ରମାଣ ଯାଞ୍ଚ ଚାଲିଛି…')
    : off
      ? tr('Local check only', 'केवल स्थानीय जाँच', 'କେବଳ ସ୍ଥାନୀୟ ଯାଞ୍ଚ')
      : failed
        ? tr('Live update unavailable', 'नई जानकारी उपलब्ध नहीं', 'ନୂଆ ତଥ୍ୟ ମିଳିନି')
        : partial
          ? tr('Some sources unavailable', 'कुछ स्रोत उपलब्ध नहीं', 'କିଛି ସୂତ୍ର ମିଳିନି')
          : tr('Research checked', 'शोध जाँचा गया', 'ଗବେଷଣା ଯାଞ୍ଚ ହେଲା')
  return (
    <div className="answerWrap" aria-live="polite" aria-busy={loading}>
      {loading ? (
        <div role="status" className="row progress">
          <LoaderCircle className="spin" />
          {status}
        </div>
      ) : (
        <>
          <section className={'answerBox ' + verdict}>
            <h2>
              <Icon />
              {titles[verdict]}
            </h2>
            {!fixed && summary.explanation && !problem && !recentConflict && (
              <p className="finding">{summary.explanation[idx]}</p>
            )}
            <p className={!fixed && summary.explanation ? '' : 'finding'}>{reasoning}</p>
            {fixed && note && <p>{local(1, note.explanation)}</p>}
            {!fixed && !direct && (
              <small>
                {tr(
                  'Keep prescribed care in place. Ask a clinician before making a treatment decision.',
                  'निर्धारित इलाज जारी रखें। इलाज का फ़ैसला लेने से पहले डॉक्टर से पूछें।',
                  'ନିର୍ଦ୍ଧାରିତ ଚିକିତ୍ସା ଜାରି ରଖନ୍ତୁ। ଚିକିତ୍ସା ବିଷୟରେ ଡାକ୍ତରଙ୍କୁ ପଚାରନ୍ତୁ।',
                )}
              </small>
            )}
          </section>
          <div className="sourceStrip">
            {refs.map((r) => (
              <a key={r.url} href={r.url} target="_blank" rel="noopener noreferrer">
                <BookOpen />
                {r.title}
                <ArrowUpRight />
              </a>
            ))}
            {fixed && used && (
              <small>
                {tr('Source note', 'स्रोत नोट', 'ସୂତ୍ର ଟିପ୍ପଣୀ')} · {date(used)}
              </small>
            )}
          </div>
          <div className="row statusline">
            {loading && <LoaderCircle className="spin" />}
            <small>
              {status}
              {checked
                ? ' · ' +
                  date(checked) +
                  ' ' +
                  new Date(checked).toLocaleTimeString(l === 'en' ? 'en-GB' : l + '-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : ''}
            </small>
            {failed && refresh && (
              <button className="link" onClick={refresh}>
                {tr('Retry', 'फिर से कोशिश करें', 'ପୁଣି ଚେଷ୍ଟା')}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
