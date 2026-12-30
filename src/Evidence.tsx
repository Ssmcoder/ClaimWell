import { useLanguage } from './i18n'
import { desk } from './shared'
import { catalog, title, external } from './checker'
import { prepared, verdictLabels } from './Answer'
import { Live } from './Live'
import notes from './notes.json'
import { CirclePlay } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ShieldAlert,
  TriangleAlert,
  Volume2,
  Pause,
  Play,
  Square,
  Bookmark,
  BookOpen,
  Clock3,
  Lightbulb,
  Search,
  LoaderCircle,
  ExternalLink,
  History,
  Flag,
  Printer,
  Copy,
  Globe2,
  Check,
  ChevronRight,
} from 'lucide-react'
import {
  api,
  date,
  states,
  copy,
  issues,
  labels,
  type Library,
  type Lang,
  type Region,
  type Entry,
  type Block,
} from './shared'
import { Art } from './Art'
import { Training } from './Training'
import { compute } from './Media'

export function Safety({
  level,
  region,
  lang,
  poisoning = false,
}: {
  poisoning?: boolean
  level: string
  region: Region
  lang: Lang
}) {
  const { tr } = useLanguage()
  const t = copy[lang],
    danger = level === 'emergency',
    personal = level === 'personal',
    critical = level === 'urgent'
  if (level === 'low' || !level) return null
  return (
    <div className={'warning ' + (danger || critical ? 'danger' : '')} role="alert">
      <ShieldAlert />
      <div>
        <b>
          {danger
            ? tr('Immediate help', 'तुरंत मदद', 'ତୁରନ୍ତ ସହାୟତା')
            : personal
              ? tr('Personal care question', 'निजी चिकित्सा प्रश्न', 'ବ୍ୟକ୍ତିଗତ ଚିକିତ୍ସା ପ୍ରଶ୍ନ')
              : critical
                ? tr('Urgent safety warning', 'गंभीर चेतावनी', 'ଜରୁରୀ ଚେତାବନୀ')
                : tr('Use caution', 'सावधान रहें', 'ସତର୍କ ରୁହନ୍ତୁ')}
        </b>
        <p>
          {danger
            ? t.emergency
            : personal
              ? t.personal
              : critical
                ? t.urgent
                : tr(
                    'Check with a clinician or pharmacist before acting.',
                    'कदम उठाने से पहले डॉक्टर या फार्मासिस्ट से पूछें।',
                    'କିଛି କରିବା ପୂର୍ବରୁ ଡାକ୍ତର ବା ଫାର୍ମାସିଷ୍ଟଙ୍କୁ ପଚାରନ୍ତୁ।',
                  )}
        </p>
        {(danger || critical) && (
          <p>
            {region !== 'other' ? (
              <a href="tel:112">{tr('Emergency in India', 'भारत में आपातकाल', 'ଭାରତରେ ଜରୁରୀ ସେବା')} · 112</a>
            ) : (
              tr(
                'For immediate danger, call local emergency services.',
                'तुरंत खतरे में स्थानीय आपातकालीन सेवा बुलाएँ।',
                'ତୁରନ୍ତ ବିପଦରେ ସ୍ଥାନୀୟ ଜରୁରୀ ସେବା ଡାକନ୍ତୁ।',
              )
            )}
          </p>
        )}
        {danger && poisoning && region !== 'other' && (
          <p>
            <a href="tel:1800116117">
              {tr(
                'India · AIIMS National Poisons Information Centre',
                'भारत · एम्स राष्ट्रीय विष सूचना केंद्र',
                'ଭାରତ · ଏମ୍ସ ଜାତୀୟ ବିଷ ସୂଚନା କେନ୍ଦ୍ର',
              )}{' '}
              · 1800 116 117
            </a>
          </p>
        )}
      </div>
    </div>
  )
}
export function Speak({ text }: { text: string }) {
  const { l, tr } = useLanguage()
  const [state, change] = useState(''),
    [speed, set] = useState(1)
  useEffect(() => () => window.speechSynthesis?.cancel(), [text])
  function read() {
    const synth = window.speechSynthesis
    if (state === 'playing') {
      synth.pause()
      change('paused')
      return
    }
    if (state === 'paused') {
      synth.resume()
      change('playing')
      return
    }
    const voice = synth?.getVoices().find((v) => v.localService && v.lang.startsWith(l))
    if (!voice) {
      change('missing')
      return
    }
    synth.cancel()
    const s = new SpeechSynthesisUtterance(text)
    s.lang = voice.lang
    s.voice = voice
    s.rate = speed
    s.onend = () => change('')
    s.onerror = () => change('')
    synth.speak(s)
    change('playing')
  }
  return (
    <div className="row speak">
      <button onClick={read}>
        {state === 'playing' ? (
          <>
            <Pause />
            {tr('Pause', 'रोकें', 'ବିରାମ')}
          </>
        ) : state === 'paused' ? (
          <>
            <Play />
            {tr('Resume', 'जारी रखें', 'ଚାଲୁ କରନ୍ତୁ')}
          </>
        ) : (
          <>
            <Volume2 />
            {tr('Listen', 'सुनें', 'ଶୁଣନ୍ତୁ')}
          </>
        )}
      </button>
      {['paused', 'playing'].includes(state) ? (
        <button
          onClick={() => {
            speechSynthesis.cancel()
            change('')
          }}
        >
          <Square />
          {tr('Stop', 'बंद करें', 'ବନ୍ଦ କରନ୍ତୁ')}
        </button>
      ) : (
        <select
          aria-label={tr('Speech speed', 'आवाज़ की गति', 'ସ୍ୱର ଗତି')}
          value={speed}
          onChange={(e) => set(+e.target.value)}
        >
          {[0.75, 1, 1.25, 1.5].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      )}
      {state === 'missing' && (
        <small>
          {tr(
            'No offline voice for this language.',
            'इस भाषा की ऑफ़लाइन आवाज़ नहीं मिली।',
            'ଏହି ଭାଷାର ଅଫଲାଇନ୍ ସ୍ୱର ମିଳିଲା ନାହିଁ।',
          )}
        </small>
      )}
    </div>
  )
}
export function Report({ subject, onDone }: { subject: string; onDone: () => void }) {
  const [issue, set] = useState(issues[0]),
    [code, store] = useState(''),
    [error, err] = useState('')
  const { tr } = useLanguage()
  const [topic, area] = useState(subject === 'general' ? 'checker' : 'library'),
    [kind, selectKind] = useState('source'),
    [posting, post] = useState(false)
  if (!desk)
    return (
      <details className="report">
        <summary>
          <Flag />
          {tr('Suggest a correction', 'सुधार सुझाएँ', 'ସୁଧାର ଜଣାନ୍ତୁ')}
        </summary>
        <p>
          {tr(
            'Only the two categories below go into a temporary maintenance log. Your message and results are excluded.',
            'केवल नीचे की दो श्रेणियाँ अस्थायी रखरखाव लॉग में जाती हैं। आपका संदेश और नतीजे नहीं जाते।',
            'କେବଳ ତଳର ଦୁଇଟି ବର୍ଗ ଅସ୍ଥାୟୀ ରକ୍ଷଣାବେକ୍ଷଣ ଲଗରେ ରହିବ। ଆପଣଙ୍କ ବାର୍ତ୍ତା ଓ ଫଳ ପଠାଯାଏନି।',
          )}
        </p>
        {code ? (
          <p role="status">
            {tr('Report received', 'रिपोर्ट मिली', 'ରିପୋର୍ଟ ମିଳିଲା')} · {code}
          </p>
        ) : (
          <form
            className="row correction"
            onSubmit={async (ev) => {
              ev.preventDefault()
              post(true)
              err('')
              try {
                store((await external({ topic, issue: kind })).receipt)
              } catch {
                err('retry')
              } finally {
                post(false)
              }
            }}
          >
            <select
              aria-label={tr('Area', 'भाग', 'ବିଭାଗ')}
              value={topic}
              onChange={(e) => area(e.target.value)}
            >
              {Object.entries({
                checker: tr('Claim check', 'दावे की जाँच', 'ଦାବି ଯାଞ୍ଚ'),
                research: tr('Research', 'शोध', 'ଗବେଷଣା'),
                india: tr('India and Ayurveda', 'भारत और आयुर्वेद', 'ଭାରତ ଓ ଆୟୁର୍ବେଦ'),
                library: tr('Library', 'पुस्तकालय', 'ପାଠାଗାର'),
                media: tr('Media', 'मीडिया', 'ମିଡିଆ'),
              }).map(([id, v]) => (
                <option key={id} value={id}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label={tr('Issue', 'समस्या', 'ସମସ୍ୟା')}
              value={kind}
              onChange={(e) => selectKind(e.target.value)}
            >
              {Object.entries({
                source: tr('Outdated source', 'पुराना स्रोत', 'ପୁରୁଣା ସୂତ୍ର'),
                wording: tr('Misleading wording', 'भ्रामक शब्द', 'ଭ୍ରମାତ୍ମକ ଶବ୍ଦ'),
                translation: tr('Translation', 'अनुवाद', 'ଅନୁବାଦ'),
                safety: tr('Safety', 'सुरक्षा', 'ସୁରକ୍ଷା'),
                missing: tr('Missing evidence', 'प्रमाण की कमी', 'ପ୍ରମାଣର ଅଭାବ'),
              }).map(([id, v]) => (
                <option key={id} value={id}>
                  {v}
                </option>
              ))}
            </select>
            <button className="soft" disabled={posting}>
              {tr('Send report', 'रिपोर्ट भेजें', 'ରିପୋର୍ଟ ପଠାନ୍ତୁ')}
            </button>
          </form>
        )}
        {error && (
          <p role="alert">
            {tr('Not sent. Try again later.', 'नहीं भेजा गया। फिर प्रयास करें।', 'ପଠାଗଲା ନାହିଁ। ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।')}
          </p>
        )}
      </details>
    )
  async function report() {
    try {
      store((await api('reports', { subject, issue })).receipt)
      onDone()
    } catch (e: any) {
      err(e.message)
    }
  }
  return (
    <details className="report">
      <summary>
        <Flag /> Report an error
      </summary>
      {code ? (
        <p role="status">
          Report saved on this computer. Receipt <code>{code}</code>. Look it up under How it works.
        </p>
      ) : (
        <>
          <p>Only a category and topic ID are saved locally for 30 days. No personal message is attached.</p>
          <div className="row">
            <select aria-label="Issue" value={issue} onChange={(e) => set(e.target.value)}>
              {issues.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button className="soft" onClick={report}>
              Submit report
            </button>
          </div>
        </>
      )}
      {error && <p>{error}</p>}
    </details>
  )
}
const clips: Record<string, string> = {
  'vitamin-c':
    'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-minute-can-vitamin-c-keep-the-common-cold-away/',
  antibiotics: 'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-minute-cold-flu-superbug/',
  walking:
    'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-minute-walking-is-a-step-toward-heart-health/',
  sleep:
    'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-minute-lack-of-sleep-worsens-health-issues/',
  handwashing: 'https://www.cdc.gov/food-safety/communication-resources/always-wash-your-hands.html',
  sun: 'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-minute-sun-safety-during-spring-break/',
  hydration: 'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-minute-filler-up-to-how-much/',
  detox: 'https://newsnetwork.mayoclinic.org/discussion/mayo-clinic-minute-problem-with-fad-diets/',
}
export function useLabels() {
  const { tr, w } = useLanguage()
  return {
    strong_science: tr('Supported', 'साक्ष्य से समर्थित', 'ପ୍ରମାଣ ସମର୍ଥିତ'),
    mixed_or_misleading: tr('Misleading as stated', 'इस रूप में भ्रामक', 'ଏଭଳି କହିବା ଭ୍ରମାତ୍ମକ'),
    unproven: tr('Unproven', 'अप्रमाणित', 'ଅପ୍ରମାଣିତ'),
    debunked: tr('Contradicted', 'साक्ष्य के विपरीत', 'ପ୍ରମାଣର ବିପରୀତ'),
    cant_assess: w('Can’t assess'),
  } as Record<string, string>
}
export function SourceNote({
  entry: e,
  lib,
  saved,
  save,
  reload,
  compact = false,
}: {
  entry: Entry
  lib: Library
  saved: string[]
  save: (s: string) => void
  reload: () => void
  compact?: boolean
}) {
  const { tr, l, date } = useLanguage()
  const labels = useLabels()
  const [item, pick] = useState(-1)
  const [short, set] = useState(false),
    [copied, mark] = useState(''),
    [qr, draw] = useState('')
  const source = e.sources?.[0],
    entry = catalog.find((x) => x.id === e.id)
  const translated = (notes as Record<string, string[][]>)[e.id]
  const local = (index: number, s?: string) =>
    l === 'en' ? s : translated?.[index]?.[l === 'hi' ? 0 : 1] || s
  const summary = local(0, e.summary),
    reason = local(1, e.explanation)
  const stale = Date.now() - Date.parse(e.checked) > 90 * 86400000
  const hold = ['honey', 'turmeric', 'antibiotics'].includes(e.id) || stale || desk
  const video = clips[e.id]
  const questions = [
    tr('Who was studied?', 'किस पर शोध हुआ?', 'କାହା ଉପରେ ଅଧ୍ୟୟନ ହେଲା?'),
    tr('What was measured?', 'क्या मापा गया?', 'କଣ ମପାଗଲା?'),
    tr('What should I check?', 'क्या जाँचें?', 'କଣ ଯାଞ୍ଚ କରିବି?'),
  ]
  const caution = tr(
    'Educational summary · Clinical review pending',
    'शैक्षिक सार · चिकित्सकीय समीक्षा बाकी',
    'ଶିକ୍ଷା ପାଇଁ ସାର · ଡାକ୍ତରୀ ସମୀକ୍ଷା ବାକି',
  )
  const favorite = saved.includes(e.id)
  const action = favorite
    ? tr('Remove bookmark', 'बुकमार्क हटाएँ', 'ବୁକମାର୍କ ହଟାନ୍ତୁ')
    : tr('Save topic', 'विषय सहेजें', 'ବିଷୟ ସଞ୍ଚୟ କରନ୍ତୁ')
  async function code() {
    if (qr) {
      draw('')
      return
    }
    if (!source) return
    try {
      const q = await import('qrcode')
      draw(await q.toDataURL(source.url, { margin: 2, width: 192 }))
    } catch {
      mark(source.url)
    }
  }
  async function reply() {
    if (!source) return
    const message =
      tr(
        'Could we check this source together? ',
        'क्या हम इस स्रोत को साथ में देख सकते हैं? ',
        'ଏହି ସୂତ୍ରଟି ଏକାଠି ଦେଖିବା କି? ',
      ) +
      local(5, source.title) +
      ' — ' +
      source.url
    try {
      await navigator.clipboard.writeText(message)
      mark('ok')
    } catch {
      mark(message)
    }
  }
  return (
    <div className="note">
      <div className="between noteHeader">
        <span className="pill">
          <BookOpen />
          {tr('Evidence note', 'साक्ष्य सार', 'ପ୍ରମାଣର ସାର')}
        </span>
        <button
          className={'icon ' + (favorite ? 'active' : '')}
          onClick={() => save(e.id)}
          aria-label={action}
          title={action}
        >
          <Bookmark fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      <h2>{title(e, l)}</h2>
      {!e.summary || stale ? (
        <div className="warning">
          <TriangleAlert />
          {tr(
            'This summary needs a source update. Check the original publications.',
            'इस सार को अपडेट करना है। मूल प्रकाशन देखें।',
            'ଏହି ସାରର ନବୀକରଣ ଦରକାର। ମୂଳ ପ୍ରକାଶନ ଦେଖନ୍ତୁ।',
          )}
        </div>
      ) : (
        <>
          <div className={'assessment ' + (hold ? 'hold' : entry?.proposal)}>
            <b>
              {hold
                ? tr('Clinical review required', 'चिकित्सकीय समीक्षा ज़रूरी', 'ଡାକ୍ତରୀ ସମୀକ୍ଷା ଦରକାର')
                : labels[entry?.proposal || 'cant_assess']}
            </b>
            <p className="finding">{summary}</p>
          </div>
          {!short && (
            <>
              <h4>{tr('Why this matters', 'यह क्यों अहम है', 'ଏହା କାହିଁକି ଜରୁରୀ')}</h4>
              <p>{reason}</p>
            </>
          )}
          <div className="between">
            <button className="link" onClick={() => set(!short)}>
              {short ? tr('More detail', 'विस्तार से', 'ବିସ୍ତାରରେ') : tr('Short version', 'संक्षेप में', 'ସଂକ୍ଷେପରେ')}
            </button>
            <Speak key={l} text={caution + '. ' + summary + ' ' + (!short ? reason : '') + copy[l].notice} />
          </div>
          <div className="meta">
            <Clock3 />
            {tr('Sources checked', 'स्रोत जाँचे गए', 'ସୂତ୍ର ଯାଞ୍ଚ')} · {date(e.checked)}
          </div>
          <p className="muted">{caution}</p>
          <div className="ask">
            <div className="row">
              {questions.map((q, i) => (
                <button key={q} aria-pressed={i === item} onClick={() => pick(item === i ? -1 : i)}>
                  {q}
                </button>
              ))}
            </div>
            {item >= 0 && (
              <p className="explain">
                <Lightbulb />
                {local(item + 2, [e.population, e.outcome, e.lesson][item])}
              </p>
            )}
          </div>
          <div className="references">
            <h3>{tr('Original sources', 'मूल स्रोत', 'ମୂଳ ସୂତ୍ର')}</h3>
            {e.sources?.map((s, i) => (
              <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer">
                <span>{i + 1}</span>
                <div>
                  {local(5 + i, s.title)}
                  <small>{new URL(s.url).hostname.replace('www.', '')}</small>
                </div>
                <ArrowUpRight />
              </a>
            ))}
          </div>
          {video && (
            <a href={video} className="clip" target="_blank" rel="noopener noreferrer">
              <CirclePlay />
              <div>
                <b>{tr('Watch the medical explainer', 'चिकित्सा वीडियो देखें', 'ଡାକ୍ତରୀ ଭିଡିଓ ଦେଖନ୍ତୁ')}</b>
                <small>
                  {video.includes('cdc.gov') ? 'CDC' : 'Mayo Clinic'} ·{' '}
                  {tr('English · Related background', 'अंग्रेज़ी · संबंधित जानकारी', 'ଇଂରାଜୀ · ସମ୍ବନ୍ଧିତ ତଥ୍ୟ')}
                </small>
              </div>
              <ArrowUpRight />
            </a>
          )}
          <div className="row tools">
            <button onClick={reply}>
              <Copy />
              {tr('Copy a source reply', 'स्रोत वाला जवाब कॉपी करें', 'ସୂତ୍ର ସହ ଉତ୍ତର ନକଲ କରନ୍ତୁ')}
            </button>
            <button onClick={code}>{tr('Source QR', 'स्रोत क्यूआर', 'ସୂତ୍ର କ୍ୟୁଆର୍')}</button>
            <button onClick={() => window.print()}>
              <Printer />
              {tr('Print', 'प्रिंट', 'ପ୍ରିଣ୍ଟ')}
            </button>
          </div>
          {copied && (
            <small role="status">
              {copied === 'ok' ? tr('Source copied', 'स्रोत कॉपी हुआ', 'ସୂତ୍ର ନକଲ ହେଲା') : copied}
            </small>
          )}
          {qr && (
            <div>
              <img src={qr} alt={tr('QR for first reference', 'पहले स्रोत का क्यूआर', 'ପ୍ରଥମ ସୂତ୍ର କ୍ୟୁଆର୍')} />
            </div>
          )}
          <small>
            {tr(
              'Sharing includes the source link only.',
              'केवल स्रोत लिंक साझा होता है।',
              'କେବଳ ସୂତ୍ର ଲିଙ୍କ୍ ପଠାଯାଏ।',
            )}
          </small>
        </>
      )}
      {desk && !!e.revisions.length && (
        <details>
          <summary>Revision history</summary>
          {e.revisions.map((h, i) => (
            <p key={i}>
              {date(h.created)} · {states[h.action] || h.action} · {h.reason}
            </p>
          ))}
        </details>
      )}
      {!compact && (
        <>
          <Report subject={e.id} onDone={reload} />
          {e.id !== 'honey' && <Live note={e} claim={e.title} risk={hold ? 'caution' : 'low'} />}
        </>
      )}
    </div>
  )
}
export function Examples({ list, select, lang }: { list: Entry[]; select: (e: Entry) => void; lang: Lang }) {
  return (
    <div className="examples">
      {list.map((e) => (
        <button className="sample" key={e.id} onClick={() => select(e)}>
          <Art name={e.art} />
          <span>{lang === 'en' ? e.title : e[lang]}</span>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
}
export function LibraryView({
  lib,
  saved,
  lang,
  choose,
}: {
  lib: Library
  saved: string[]
  lang: Lang
  choose: (s: string) => void
}) {
  const { tr, l } = useLanguage()
  const cats: Record<string, string> = {
    All: tr('All', 'सभी', 'ସବୁ'),
    Saved: tr('Saved', 'सहेजे', 'ସଞ୍ଚିତ'),
    Nutrition: tr('Nutrition', 'पोषण', 'ପୋଷଣ'),
    Medicines: tr('Medicines', 'दवाएँ', 'ଔଷଧ'),
    Family: tr('Family', 'परिवार', 'ପରିବାର'),
    'Everyday health': tr('Everyday health', 'दैनिक स्वास्थ्य', 'ଦୈନିକ ସ୍ୱାସ୍ଥ୍ୟ'),
  }
  const search = tr('Search topics or keywords', 'विषय या शब्द खोजें', 'ବିଷୟ ବା ଶବ୍ଦ ଖୋଜନ୍ତୁ')
  const [category, pick] = useState('All'),
    [term, type] = useState(''),
    [similar, find] = useState<string[]>([]),
    [busy, set] = useState(false),
    [error, err] = useState('')
  const req = useRef(new AbortController())
  useEffect(() => () => req.current.abort(), [])
  async function semantic() {
    const ctrl = (req.current = new AbortController())
    set(true)
    err('')
    try {
      const out = await compute(
        { texts: [term, ...lib.entries.map((x) => x.title + ' ' + x.query)] },
        ctrl.signal,
      )
      if (!ctrl.signal.aborted) find(out.matches.map((m: any) => lib.entries[m.i].id))
    } catch {
      if (!ctrl.signal.aborted) err('Local similarity search unavailable. Try keywords.')
    } finally {
      if (!ctrl.signal.aborted) set(false)
    }
  }
  const labels = verdictLabels(tr)
  const supplemental = Object.entries(prepared).filter(
    ([id, n]) =>
      Date.now() - Date.parse(n.checked) < 90 * 86400000 &&
      category === 'All' &&
      !similar.length &&
      [id, n.q, ...(n.phrases || []), ...n.answers]
        .join(' ')
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  )
  const list = lib.entries.filter(
    (e) =>
      (category === 'All' || category === e.category || (category === 'Saved' && saved.includes(e.id))) &&
      (similar.length
        ? similar.includes(e.id)
        : [
            e.title,
            e.category,
            e.hi,
            e.or,
            e.query,
            e.summary,
            cats[e.category],
            ...((notes as Record<string, string[][]>)[e.id]?.flat() ?? []),
          ]
            .join(' ')
            .toLowerCase()
            .includes(term.trim().toLowerCase())),
  )
  if (similar.length) list.sort((a, b) => similar.indexOf(a.id) - similar.indexOf(b.id))
  return (
    <section>
      <h1>{copy[lang].library}</h1>
      <p>
        {tr(
          'Browse explanations and original sources. Clinical review is pending.',
          'विवरण और मूल स्रोत देखें। चिकित्सकीय समीक्षा बाकी है।',
          'ବିବରଣୀ ଓ ମୂଳ ସୂତ୍ର ଦେଖନ୍ତୁ। ଡାକ୍ତରୀ ସମୀକ୍ଷା ବାକି।',
        )}
      </p>
      <div className="searchbox">
        <Search />
        <input
          aria-label={search}
          type="search"
          placeholder={search}
          value={term}
          onChange={(e) => {
            req.current.abort()
            set(false)
            type(e.target.value)
            find([])
            err('')
          }}
        />
        <button disabled={busy || !term.trim()} onClick={semantic} className="soft">
          {busy ? '…' : tr('Find similar', 'मिलते विषय', 'ସମାନ ବିଷୟ')}
        </button>
      </div>
      <div className="row chips">
        {['All', ...new Set(lib.entries.map((e) => e.category)), 'Saved'].map((c) => (
          <button key={c} onClick={() => pick(c)} aria-pressed={category === c}>
            {cats[c]}
          </button>
        ))}
      </div>
      {error && (
        <p>
          {tr(
            'Local model unavailable. Try keywords.',
            'मॉडल उपलब्ध नहीं। शब्द खोजें।',
            'ମଡେଲ ଉପଲବ୍ଧ ନାହିଁ। ଶବ୍ଦ ଖୋଜନ୍ତୁ।',
          )}
        </p>
      )}
      {similar.length > 0 && (
        <p>
          {tr(
            'Related topics from an English model. Check the exact wording.',
            'अंग्रेज़ी मॉडल के सुझाए विषय। सही शब्द जाँचें।',
            'ଇଂରାଜୀ ମଡେଲର ପ୍ରସ୍ତାବିତ ବିଷୟ। ଠିକ୍ ଶବ୍ଦ ଦେଖନ୍ତୁ।',
          )}{' '}
          <button className="link" onClick={() => find([])}>
            {tr('Use exact words', 'सटीक शब्द', 'ଠିକ୍ ଶବ୍ଦ')}
          </button>
        </p>
      )}
      <Examples list={list} select={(e) => choose(e.id)} lang={lang} />
      {list.length === 0 && !supplemental.length && (
        <p>
          {category === 'Saved'
            ? tr('Save a topic with the bookmark icon.', 'बुकमार्क से विषय सहेजें।', 'ବୁକମାର୍କ ଦ୍ୱାରା ବିଷୟ ସଞ୍ଚୟ କରନ୍ତୁ।')
            : tr(
                'No match. Try different words.',
                'मिलान नहीं मिला। अन्य शब्द आज़माएँ।',
                'ମେଳ ନାହିଁ। ଅନ୍ୟ ଶବ୍ଦ ଦିଅନ୍ତୁ।',
              )}
        </p>
      )}
      {!desk && supplemental.length > 0 && (
        <div className="otherNotes">
          <h2>{tr('More quick answers', 'और छोटे उत्तर', 'ଆହୁରି ସଂକ୍ଷିପ୍ତ ଉତ୍ତର')}</h2>
          {supplemental.map(([id, n]) => (
            <details key={id}>
              <summary>
                {n.phrases
                  ? labels[n.verdict || 'unclear'] +
                    ' · “' +
                    n.phrases[l === 'en' ? 0 : l === 'hi' ? 1 : 2] +
                    '”'
                  : n.answers[l === 'en' ? 0 : l === 'hi' ? 1 : 2].split(/[.।]/u)[0]}
              </summary>
              <p>{n.answers[l === 'en' ? 0 : l === 'hi' ? 1 : 2]}</p>
              <a className="pubLink" href={n.url} target="_blank" rel="noopener noreferrer">
                {n.source} · {date(n.checked)} <ArrowUpRight />
              </a>
              {n.more && (
                <a className="pubLink" href={n.more} target="_blank" rel="noopener noreferrer">
                  {new URL(n.more).hostname} <ArrowUpRight />
                </a>
              )}
            </details>
          ))}
        </div>
      )}
      <Live />
    </section>
  )
}
export function Method() {
  const { l, tr, w } = useLanguage()
  const [code, type] = useState(''),
    [status, set] = useState(''),
    [choice, select] = useState(0)
  const steps = [
    [
      tr('Review the wording', 'कथन जाँचें', 'ବାକ୍ୟ ଦେଖନ୍ତୁ'),
      tr(
        'Select up to five statements. Check names, numbers and words like “not”. A warning can appear before you submit. Safety checks can miss hazards.',
        'पाँच तक कथन चुनें। नाम, संख्या और “नहीं” जैसे शब्द जाँचें। पहले ही चेतावनी दिख सकती है। कुछ खतरे छूट सकते हैं।',
        'ପାଞ୍ଚଟି ପର୍ଯ୍ୟନ୍ତ ବାକ୍ୟ ବାଛନ୍ତୁ। ନାମ, ସଂଖ୍ୟା ଓ “ନାହିଁ” ଭଳି ଶବ୍ଦ ଦେଖନ୍ତୁ। ଆଗୁଆ ଚେତାବନୀ ଆସିପାରେ। କିଛି ବିପଦ ଜଣା ନ ପଡ଼ିପାରେ।',
      ),
    ],
    [
      tr('Read the evidence', 'साक्ष्य पढ़ें', 'ପ୍ରମାଣ ପଢ଼ନ୍ତୁ'),
      tr(
        'Exact matches can show an educational assessment from dated sources. Similar topics are suggestions. High-risk questions need professional review. No clinician is on call here.',
        'सटीक मिलान में दिनांकित स्रोतों का शैक्षिक सार मिलता है। मिलते विषय सुझाव हैं। अधिक जोखिम पर विशेषज्ञ समीक्षा चाहिए। यहाँ डॉक्टर उपलब्ध नहीं हैं।',
        'ଠିକ୍ ମେଳରେ ତାରିଖ ସହ ସୂତ୍ରର ଶିକ୍ଷାମୂଳକ ସାର ମିଳେ। ସମାନ ବିଷୟ ପ୍ରସ୍ତାବ ମାତ୍ର। ବିପଦରେ ବିଶେଷଜ୍ଞ ସମୀକ୍ଷା ଦରକାର। ଏଠାରେ ଡାକ୍ତର ଉପଲବ୍ଧ ନାହାନ୍ତି।',
      ),
    ],
    [
      tr('Check the study', 'शोध जाँचें', 'ଗବେଷଣା ଦେଖନ୍ତୁ'),
      tr(
        'Search for the same group, treatment and outcome. PubMed and Europe PMC records are merged by identifier. Flags for corrections or retractions can be incomplete.',
        'वही समूह, उपाय और परिणाम खोजें। PubMed और Europe PMC के प्रकाशन पहचान से मिलाए जाते हैं। सुधार या वापस लिए गए लेख छूट सकते हैं।',
        'ସେହି ଗୋଷ୍ଠୀ, ଉପାୟ ଓ ଫଳ ଖୋଜନ୍ତୁ। PubMed ଓ Europe PMC ର ପ୍ରକାଶନ ପରିଚୟ ଦ୍ୱାରା ମିଶେ। ସଂଶୋଧନ ବା ପ୍ରତ୍ୟାହାର ଛାଡ଼ି ହୋଇପାରେ।',
      ),
    ],
    [
      tr('Use AI carefully', 'एआई सावधानी से इस्तेमाल करें', 'ଏଆଇ ସତର୍କତାରେ ବ୍ୟବହାର କରନ୍ତୁ'),
      tr(
        'Tesseract reads images. Whisper transcribes speech. MiniLM ranks text and DeBERTa compares open extracts. Models and translations can be wrong. Always check originals.',
        'Tesseract तस्वीर और Whisper आवाज़ पढ़ते हैं। MiniLM अंश चुनता है और DeBERTa उनकी तुलना करता है। मॉडल और अनुवाद गलत हो सकते हैं। मूल स्रोत जाँचें।',
        'Tesseract ଛବି ଓ Whisper ସ୍ୱର ପଢ଼େ। MiniLM ଅଂଶ ବାଛେ ଓ DeBERTa ତୁଳନା କରେ। ମଡେଲ ଓ ଅନୁବାଦ ଭୁଲ ହୋଇପାରେ। ମୂଳ ସୂତ୍ର ଦେଖନ୍ତୁ।',
      ),
    ],
  ]
  return (
    <section className="story">
      <h1>{copy[l].how}</h1>
      {steps.map(([head, detail], i) => (
        <div className="step" key={i}>
          <b>{i + 1}</b>
          <div>
            <h3>{head}</h3>
            <p>{detail}</p>
          </div>
        </div>
      ))}
      <Training />
      <div className="research">
        <h3>
          <Lightbulb />
          {tr('Quick quiz', 'छोटा सवाल', 'ଛୋଟ ପ୍ରଶ୍ନ')}
        </h3>
        <p>
          {tr(
            'A headline claims a drink prevents colds. A trial found fewer days of symptoms. What did it measure?',
            'खबर में दावा है कि पेय जुकाम रोकता है। शोध में लक्षण कम दिन रहे। क्या मापा गया?',
            'ଖବର ଅନୁସାରେ ପାନୀୟ ଥଣ୍ଡା ରୋକେ। ଅଧ୍ୟୟନରେ ଲକ୍ଷଣ କମ୍ ଦିନ ରହିଲା। କଣ ମପାଗଲା?',
          )}
        </p>
        <div className="row">
          {[tr('Prevention', 'रोकथाम', 'ପ୍ରତିରୋଧ'), tr('Duration', 'अवधि', 'ଅବଧି')].map((a, i) => (
            <button className="soft" key={i} onClick={() => select(i + 1)}>
              {a}
            </button>
          ))}
        </div>
        {choice !== 0 && (
          <p role="status">
            {choice === 2
              ? tr('Correct.', 'सही।', 'ଠିକ୍।')
              : tr('Try again.', 'फिर कोशिश करें।', 'ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।')}{' '}
            {tr('Fewer days means shorter duration.', 'कम दिन का अर्थ छोटी अवधि है।', 'କମ୍ ଦିନ ଅର୍ଥ କମ୍ ଅବଧି।')}
          </p>
        )}
      </div>
      <h2>{w('Your privacy')}</h2>
      <p>
        {w(
          'Your messages and files are processed on this device. Remove private details. Results clear after 30 minutes or when you delete them. Language and saved topics stay in this browser.',
        )}
      </p>
      <p>
        {w(
          'Only approved search terms and requested article links go through our host. Publishers and hosting services may log requests. No accounts, ads or paid AI calls.',
        )}
      </p>
      <Report subject="general" onDone={() => {}} />
      {desk && (
        <>
          <h3>Track a local report</h3>
          <div className="row">
            <input
              aria-label="Report receipt"
              placeholder="20-character receipt"
              maxLength={20}
              value={code}
              onChange={(e) => type(e.target.value)}
            />
            <button
              className="soft"
              onClick={async () => {
                try {
                  set((await api('receipt', { receipt: code })).status)
                } catch {
                  set('No matching receipt.')
                }
              }}
            >
              Check status
            </button>
          </div>
          <p role="status">{status}</p>
        </>
      )}
    </section>
  )
}
