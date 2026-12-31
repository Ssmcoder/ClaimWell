import { sources } from './sourced'
import { Answer } from './Answer'
import { decision, type Ref, type Signal } from './verdict'
import { directScope, statement } from './scope'
import { TopicVideo } from './Videos'
import { useRef, useState, useEffect } from 'react'
import { Globe2, Search, ArrowUpRight, LoaderCircle, BookOpen, Sparkles, ChevronDown } from 'lucide-react'
import { external, keywords, catalog } from './checker'
import { useLanguage } from './i18n'
import { compute } from './compute'
import type { Entry } from './shared'

type RecordType = 'review' | 'guideline' | 'trial' | 'observational' | 'other'
type Paper = {
  corrected?: boolean
  inspected?: boolean
  signals?: Signal[]
  lead?: string
  pmcid?: string
  sourcePmc?: boolean
  title: string
  pmid: string
  url: string
  doi: string
  journal: string
  year: string
  passage: string
  author: string
  license: string
  providers: string[]
  type: RecordType
}
type Packet = {
  references?: Ref[]
  guidance?: { signals?: Signal[]; title: string; url: string; passage: string; overlap: number }[]
  records: Paper[]
  checked: string
  providers: Record<string, string>
}
type Comparison = { id: string; relation: 'same' | 'opposite' | 'unclear'; relevance: number }
const newTab = { target: '_blank', rel: 'noopener noreferrer' }
export function compare(p: Paper, claim: string, similarity: number, scores: number[]): Comparison {
  const eligible = directScope(claim, keywords(claim), p.passage, p.type, similarity)
  const [against, forIt] = scores
  return {
    id: p.pmid,
    relevance: similarity,
    relation: eligible && forIt >= 0.86 ? 'same' : eligible && against >= 0.86 ? 'opposite' : 'unclear',
  }
}
export function Live({
  claim = '',
  note,
  risk = 'low',
  suggested = '',
  grounded = false,
  answerId = '',
  automatic = false,
  result = false,
  related = '',
}: {
  claim?: string
  note?: Entry
  risk?: string
  suggested?: string
  grounded?: boolean
  answerId?: string
  automatic?: boolean
  result?: boolean
  related?: string
}) {
  const { tr, l, date, w } = useLanguage()
  const [q, edit] = useState(() => suggested || note?.query || keywords(claim)),
    [packet, show] = useState<Packet>(),
    [busy, work] = useState(automatic ? 'search' : ''),
    [err, fail] = useState(''),
    [comparisons, set] = useState<Comparison[]>([]),
    [count, more] = useState(4),
    [filter, choose] = useState('all'),
    [recent, sort] = useState(false)
  const [auto, enable] = useState(false)
  const [mb, download] = useState(0)
  const current = useRef(new AbortController())
  const relatedCtrl = useRef(new AbortController())
  const stop = () => {
    current.current.abort()
    work('')
  }
  const [expanded, expand] = useState<Ref[]>([])
  useEffect(() => {
    if (automatic && q.trim().length >= 2 && navigator.onLine) void run()
    else if (automatic) {
      work('')
      fail(navigator.onLine ? 'invalid' : 'offline')
    }
    return () => {
      current.current.abort()
      relatedCtrl.current.abort()
    }
  }, [automatic])
  const papers = packet?.records || []
  const equivalent = sources[answerId]?.phrases[0] || claim
  const original = note
    ? catalog.find((x) => x.id === note.id)?.aliases[0] || note.title
    : statement(equivalent)
  const usable = (papers: Paper[]) =>
    papers.filter(
      (p) =>
        !p.corrected &&
        p.passage &&
        p.passage.length >= 48 &&
        !/\b(protocol|in vitro|mice|rats|murine|animal model|cell lines?)\b/i.test(p.title + ' ' + p.passage),
    )
  const records = usable(papers)
  const canRead =
    !/\?$/.test(original.trim()) &&
    original.length >= 8 &&
    original.length <= 360 &&
    /^[\x20-\x7e’“”]+$/.test(original)
  const recordTypes = {
    all: tr('All study types', 'सभी अध्ययन', 'ସବୁ ଅଧ୍ୟୟନ'),
    review: tr(
      'Systematic review or meta-analysis',
      'व्यवस्थित समीक्षा या मेटा-विश्लेषण',
      'ବ୍ୟବସ୍ଥିତ ସମୀକ୍ଷା ବା ମେଟା ବିଶ୍ଳେଷଣ',
    ),
    guideline: tr('Guideline', 'दिशानिर्देश', 'ନିର୍ଦ୍ଦେଶାବଳୀ'),
    trial: tr('Randomized trial', 'यादृच्छिक परीक्षण', 'ଯାଦୃଚ୍ଛିକ ପରୀକ୍ଷଣ'),
    observational: tr('Observational study', 'अवलोकन अध्ययन', 'ପର୍ଯ୍ୟବେକ୍ଷଣ ଅଧ୍ୟୟନ'),
    other: tr('Other publication', 'अन्य प्रकाशन', 'ଅନ୍ୟ ପ୍ରକାଶନ'),
  }
  const reasons = {
    review: tr(
      'Combines multiple studies. Check differences in the groups and how consistently results agree.',
      'कई अध्ययनों का सार। समूहों के अंतर और नतीजों की समानता जाँचें।',
      'ଅନେକ ଅଧ୍ୟୟନର ସାର। ଗୋଷ୍ଠୀର ତଫାତ ଓ ଫଳର ମେଳ ଦେଖନ୍ତୁ।',
    ),
    guideline: tr(
      'Check who issued this guidance, when it was updated and who it applies to.',
      'जारीकर्ता, तारीख और लक्षित समूह जाँचें।',
      'ପ୍ରକାଶକ, ତାରିଖ ଓ ଲକ୍ଷ୍ୟ ଗୋଷ୍ଠୀ ଦେଖନ୍ତୁ।',
    ),
    trial: tr(
      'Compare both groups, the amount tested, follow-up time and side effects.',
      'दोनों समूह, मात्रा, अवधि और दुष्प्रभाव देखें।',
      'ଉଭୟ ଗୋଷ୍ଠୀ, ମାତ୍ରା, ଅବଧି ଓ ପାର୍ଶ୍ୱପ୍ରଭାବ ଦେଖନ୍ତୁ।',
    ),
    observational: tr(
      'A link may reflect other differences between groups. It cannot establish cause on its own.',
      'समूहों के अन्य अंतर भी असर डाल सकते हैं। सिर्फ़ संबंध से कारण तय नहीं होता।',
      'ଗୋଷ୍ଠୀର ଅନ୍ୟ ତଫାତର ପ୍ରଭାବ ଥାଇପାରେ। କେବଳ ସମ୍ପର୍କରୁ କାରଣ ଜଣାଯାଏ ନାହିଁ।',
    ),
    other: tr(
      'Check the design in the original. Lab results and study plans cannot establish a benefit in humans.',
      'मूल अध्ययन देखें। प्रयोगशाला और अध्ययन योजना से लोगों में लाभ सिद्ध नहीं होता।',
      'ମୂଳ ଅଧ୍ୟୟନ ଦେଖନ୍ତୁ। ପରୀକ୍ଷାଗାର ଓ ଯୋଜନାରୁ ମଣିଷଙ୍କ ଲାଭ ପ୍ରମାଣିତ ହୁଏ ନାହିଁ।',
    ),
  }
  function reset() {
    relatedCtrl.current.abort()
    expand([])
    show(undefined)
    set([])
    fail('')
    more(4)
    choose('all')
    sort(false)
  }
  async function run() {
    stop()
    reset()
    if (!navigator.onLine) {
      fail('offline')
      return
    }
    if (q.trim().length < 2) {
      fail('invalid')
      return
    }
    const ctrl = (current.current = new AbortController())
    work('search')
    try {
      const data = await external({ terms: q.trim() }, ctrl.signal)
      if (!Array.isArray(data?.records) || !data.providers) throw Error()
      expand([])
      if (
        related &&
        automatic &&
        !data.records.some((p: Paper) => p.signals?.length) &&
        !grounded &&
        related.toLowerCase() !== q.trim().toLowerCase() &&
        !data.guidance?.some((r: { passage?: string }) => r.passage) &&
        !ctrl.signal.aborted
      ) {
        // Related references cannot affect this verdict. Load them independently.
        relatedCtrl.current.abort()
        const relCtrl = (relatedCtrl.current = new AbortController())
        void external({ terms: related }, relCtrl.signal)
          .then((other) => {
            if (!relCtrl.signal.aborted)
              expand(
                [...(other.references || []), ...(other.guidance || []), ...(other.records || [])].slice(
                  0,
                  4,
                ),
              )
          })
          .catch(() => {})
      }
      if (ctrl.signal.aborted) return
      if (!ctrl.signal.aborted) {
        show(data)
        const next = usable(data.records)
        if (auto && canRead && risk === 'low' && next.length) await analyze(next)
      }
    } catch (e: any) {
      if (!ctrl.signal.aborted) fail(!navigator.onLine ? 'offline' : e.message || 'unavailable')
    } finally {
      if (!ctrl.signal.aborted) work('')
    }
  }
  async function analyze(selected = records) {
    stop()
    fail('')
    set([])
    sort(false)
    choose('all')
    more(6)
    const ctrl = (current.current = new AbortController())
    try {
      work('rank')
      download(0)
      const response = await compute(
        { texts: [original, ...selected.map((r) => r.title + '. ' + r.passage)], limit: 6 },
        ctrl.signal,
        download,
      )
      const matches = response.matches as { i: number; score: number }[]
      if (ctrl.signal.aborted) return
      work('read')
      download(0)
      const { scores } = await compute(
        { pairs: matches.map((m) => ({ claim: original, text: selected[m.i].passage })) },
        ctrl.signal,
        download,
      )
      if (!ctrl.signal.aborted)
        set(matches.map((m, i) => compare(selected[m.i], original, m.score, scores[i])))
    } catch {
      if (!ctrl.signal.aborted) fail('model')
    } finally {
      if (!ctrl.signal.aborted) work('')
    }
  }
  const shown = papers.filter((p) => filter === 'all' || p.type === filter)
  const score = (p: Paper) => comparisons.find((c) => c.id === p.pmid)?.relevance ?? -2
  if (recent) shown.sort((a, b) => Number(b.year) - Number(a.year))
  else if (comparisons.length) shown.sort((a, b) => score(b) - score(a))
  const reviews = papers.filter((p) => p.type === 'review' || p.type === 'guideline').length
  const match = comparisons.filter((x) => x.relation === 'same').length,
    against = comparisons.filter((x) => x.relation === 'opposite').length
  const relation = {
    same: tr('Possibly consistent', 'संभवतः सहमत', 'ସମ୍ଭବତଃ ସହମତ'),
    opposite: tr('Possible contradiction', 'संभवतः विरोध', 'ସମ୍ଭାବ୍ୟ ବିରୋଧ'),
    unclear: tr('Unclear or indirect', 'अस्पष्ट या अप्रत्यक्ष', 'ଅସ୍ପଷ୍ଟ ବା ପରୋକ୍ଷ'),
  }
  const reading =
    match && against
      ? tr(
          'The excerpts point in different directions. Compare the groups, follow-up periods and outcomes before drawing a conclusion.',
          'अंश अलग-अलग संकेत देते हैं। निष्कर्ष से पहले समूह, अवधि और परिणाम मिलाएँ।',
          'ଅଂଶର ସଙ୍କେତ ଅଲଗା। ନିଷ୍କର୍ଷ ପୂର୍ବରୁ ଗୋଷ୍ଠୀ, ଅବଧି ଓ ଫଳ ମିଳାନ୍ତୁ।',
        )
      : match >= 2
        ? tr(
            'Several excerpts use wording consistent with the claim. Check the linked studies for overlapping samples and missing qualifications.',
            'कई अंश दावे से मेल खाते हैं। मूल शोध में देखें कि लोग वही तो नहीं थे या शर्तें छूटी तो नहीं।',
            'ଅନେକ ଅଂଶ ଦାବି ସହ ମିଶୁଛି। ମୂଳ ଅଧ୍ୟୟନରେ ସମାନ ନମୁନା ବା ଛାଡ଼ିଥିବା ସର୍ତ୍ତ ଦେଖନ୍ତୁ।',
          )
        : against >= 2
          ? tr(
              'Several excerpts challenge the claim. Read the original results to check whether they tested the same outcome.',
              'कई अंश दावे के विपरीत हैं। देखें कि मूल शोध का परिणाम वही था या नहीं।',
              'ଅନେକ ଅଂଶ ଦାବି ବିରୋଧରେ ଅଛି। ମୂଳ ଗବେଷଣାରେ ସେହି ଫଳ ମପାଗଲା କି ଦେଖନ୍ତୁ।',
            )
          : tr(
              'Too little direct agreement to draw a conclusion. Try specifying a population and a measurable outcome.',
              'निष्कर्ष के लिए सीधा मेल अपर्याप्त है। समूह और मापने योग्य परिणाम स्पष्ट करें।',
              'ନିଷ୍କର୍ଷ ପାଇଁ ସିଧାସଳଖ ମେଳ କମ୍। ଗୋଷ୍ଠୀ ଓ ମାପିବା ଯୋଗ୍ୟ ଫଳ ସ୍ପଷ୍ଟ କରନ୍ତୁ।',
            )
  const guides = packet?.guidance ?? []
  const extra = packet?.references || []
  const scanned =
    papers.some((r) => r.inspected || r.passage) ||
    guides.some((g) => g.passage) ||
    extra.some((r) => r.inspected)
  const available = !!packet && Object.values(packet.providers).some((v) => v !== 'unavailable')
  const incomplete =
    !!packet && Object.values(packet.providers).some((v) => v === 'unavailable' || v === 'snapshot')
  const usableFeed = packet?.providers?.PubMed === 'ok' || packet?.providers?.['Europe PMC'] === 'ok'
  const sorted = [...papers].sort((a, b) => Number(b.year) - Number(a.year))
  const summary = decision(equivalent, q, sorted, [...guides, ...extra], risk === 'low')
  const errText =
    err === 'offline'
      ? tr(
          'You are offline. Connect to check current research.',
          'आप ऑफ़लाइन हैं। नए शोध के लिए इंटरनेट से जुड़ें।',
          'ଆପଣ ଅଫଲାଇନ ଅଛନ୍ତି। ନୂଆ ଗବେଷଣା ପାଇଁ ଇଣ୍ଟରନେଟ ସହ ଯୋଡ଼ନ୍ତୁ।',
        )
      : err === 'model'
        ? tr(
            'Local model could not run. You can still read every paper.',
            'स्थानीय मॉडल नहीं चला। सभी शोध फिर भी पढ़ सकते हैं।',
            'ସ୍ଥାନୀୟ ମଡେଲ ଚାଲିଲା ନାହିଁ। ସବୁ ଗବେଷଣା ପଢ଼ିପାରିବେ।',
          )
        : err === 'invalid'
          ? tr(
              'Use up to 12 general English keywords. Remove personal words, punctuation and search operators.',
              '12 तक सामान्य अंग्रेज़ी शब्द दें। निजी जानकारी, विराम चिह्न और खोज ऑपरेटर हटाएँ।',
              '୧୨ଟି ପର୍ଯ୍ୟନ୍ତ ସାଧାରଣ ଇଂରାଜୀ ଶବ୍ଦ ଦିଅନ୍ତୁ। ନିଜ ତଥ୍ୟ, ବିରାମ ଚିହ୍ନ ଓ ସର୍ଚ୍ଚ ଅପରେଟର ହଟାନ୍ତୁ।',
            )
          : err === 'limit'
            ? tr(
                'Search limit reached. Try again in a minute.',
                'एक मिनट बाद फिर कोशिश करें।',
                'ଏକ ମିନିଟ୍ ପରେ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।',
              )
            : tr(
                'Search unavailable. Try again later.',
                'खोज उपलब्ध नहीं। बाद में प्रयास करें।',
                'ଖୋଜା ଉପଲବ୍ଧ ନାହିଁ। ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।',
              )
  return (
    <section className={'live ' + (result ? '' : 'research')}>
      {result && (
        <Answer
          id={answerId}
          note={note}
          loading={busy === 'search'}
          checked={packet?.checked}
          scanned={scanned}
          partial={incomplete}
          off={!automatic}
          failed={
            automatic &&
            busy !== 'search' &&
            (!available ||
              (!usableFeed && packet?.providers?.PubMed === 'unavailable' && !guides.some((g) => g.passage)))
          }
          summary={summary}
          refresh={q ? run : undefined}
        />
      )}
      {result && !note && <TopicVideo terms={q} />}
      {(!result || packet || err) && (
        <details className="papers" open={!result || undefined}>
          <summary>
            <BookOpen />
            {result
              ? tr('Evidence and sources', 'प्रमाण और स्रोत', 'ପ୍ରମାଣ ଓ ସୂତ୍ର')
              : tr('Explore research', 'शोध खोजें', 'ଗବେଷଣା ଦେଖନ୍ତୁ')}
          </summary>
          {!result && (
            <>
              <p>
                {tr(
                  'Only enter general terms. The search uses public medical and journal indexes.',
                  'केवल सामान्य शब्द लिखें। खोज सार्वजनिक चिकित्सा और शोध सूचियों में होगी।',
                  'କେବଳ ସାଧାରଣ ଶବ୍ଦ ଦିଅନ୍ତୁ। ସର୍ବସାଧାରଣ ଚିକିତ୍ସା ଓ ଗବେଷଣା ସୂଚୀରେ ଖୋଜାଯିବ।',
                )}
              </p>
              {!note && <TopicVideo terms={q} />}
              {claim && canRead && risk === 'low' && (
                <label className="includeAI">
                  <input
                    type="checkbox"
                    checked={auto}
                    disabled={!!busy}
                    onChange={(e) => enable(e.target.checked)}
                  />
                  <span>
                    {tr(
                      'Include on-device AI comparison',
                      'डिवाइस पर एआई तुलना भी करें',
                      'ଏହି ଯନ୍ତ୍ରରେ ଏଆଇ ତୁଳନା କରନ୍ତୁ',
                    )}
                    <small>
                      {tr(
                        'Up to 6 eligible passages · around 150 MB the first time',
                        '6 तक योग्य अंश · पहली बार करीब 150 MB',
                        '୬ଟି ପର୍ଯ୍ୟନ୍ତ ଯୋଗ୍ୟ ଅଂଶ · ପ୍ରଥମେ ପ୍ରାୟ ୧୫୦ MB',
                      )}
                    </small>
                  </span>
                </label>
              )}
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!busy && q.trim()) run()
                }}
              >
                <input
                  className="terms"
                  aria-label={tr('Research keywords', 'खोज शब्द', 'ଖୋଜା ଶବ୍ଦ')}
                  placeholder={tr('e.g. ginger nausea', 'जैसे ginger nausea', 'ଯେପରି ginger nausea')}
                  value={q}
                  autoComplete="off"
                  spellCheck="false"
                  maxLength={90}
                  onChange={(e) => {
                    reset()
                    edit(e.target.value)
                  }}
                  disabled={!!busy}
                />
                {busy ? (
                  <button key="stop" type="button" onClick={stop}>
                    <LoaderCircle className="spin" />
                    {w('Cancel')}
                  </button>
                ) : (
                  <button key="submit" type="submit" disabled={q.trim().length < 2} className="primary">
                    <Search />
                    {tr('Search studies', 'शोध खोजें', 'ଗବେଷଣା ଖୋଜନ୍ତୁ')}
                  </button>
                )}
              </form>
            </>
          )}
          {result && (
            <small>
              {tr('Keywords', 'खोज शब्द', 'ଖୋଜ ଶବ୍ଦ')} · {q}
            </small>
          )}
          {busy && (!result || busy !== 'search') && (
            <p role="status">
              {busy === 'search'
                ? tr('Checking publication records…', 'प्रकाशन जाँच रहे हैं…', 'ପ୍ରକାଶନ ଯାଞ୍ଚ ହେଉଛି…')
                : busy === 'rank'
                  ? 'MiniLM · ' + tr('Finding relevant passages…', 'अंश खोज रहे हैं…', 'ଅଂଶ ଖୋଜାଯାଉଛି…')
                  : 'DeBERTa · ' + tr('Comparing passages…', 'अंशों की तुलना…', 'ଅଂଶ ତୁଳନା ହେଉଛି…')}{' '}
              {busy !== 'search' && mb > 0 && <b>{mb} MB</b>}
            </p>
          )}
          {err && (
            <p role="alert" className="error">
              {errText}
            </p>
          )}
          {packet && (
            <>
              <div className="provider" role="status">
                {Object.entries(packet.providers).map(([provider, state]) => (
                  <span key={provider} className={state === 'ok' ? 'ok' : 'gap'}>
                    {provider} ·{' '}
                    {state === 'ok'
                      ? tr('Connected', 'जुड़ा', 'ସଂଯୁକ୍ତ')
                      : state === 'empty'
                        ? tr('No records', 'कुछ नहीं मिला', 'କିଛି ମିଳିଲା ନାହିଁ')
                        : state === 'snapshot'
                          ? tr('Saved index', 'सहेजी हुई सूची', 'ସଞ୍ଚିତ ସୂଚୀ')
                          : tr('Unavailable', 'अनुपलब्ध', 'ଅନୁପଲବ୍ଧ')}
                  </span>
                ))}
                <small>{date(packet.checked)}</small>
              </div>
              <p>
                {tr(
                  'We check recent and relevant records and read available abstracts. Paywalled results, missing papers and late corrections can change the answer. Related pages below are background only.',
                  'हम हाल के और प्रासंगिक शोध तथा उपलब्ध सार देखते हैं। कुछ नतीजे और सुधार छूट सकते हैं। नीचे दिए पृष्ठ केवल संदर्भ हैं।',
                  'ଆମେ ସଦ୍ୟ ଓ ପ୍ରାସଙ୍ଗିକ ଗବେଷଣା ଏବଂ ଉପଲବ୍ଧ ସାରାଂଶ ଦେଖୁ। କିଛି ସଂଶୋଧନ ବା ଫଳ ଛାଡ଼ି ହୋଇପାରେ। ତଳର ପୃଷ୍ଠାଗୁଡ଼ିକ କେବଳ ସନ୍ଦର୍ଭ।',
                )}
              </p>
              {!!extra.length && (
                <div className="guidance">
                  <h4>
                    {tr(
                      'Indian and international references',
                      'भारतीय और अंतरराष्ट्रीय स्रोत',
                      'ଭାରତୀୟ ଓ ଆନ୍ତର୍ଜାତିକ ସୂତ୍ର',
                    )}
                  </h4>
                  {extra.map((r) => (
                    <a className="pubLink" {...newTab} href={r.url} key={r.url} lang="en">
                      {r.source} · {r.title}
                      <ArrowUpRight />
                    </a>
                  ))}
                </div>
              )}
              {!!expanded.length && (
                <div className="guidance">
                  <h4>
                    {tr('Related topic', 'संबंधित विषय', 'ସମ୍ବନ୍ଧିତ ବିଷୟ')} · {related}
                  </h4>
                  {expanded.map((r) => (
                    <a className="pubLink" {...newTab} href={r.url} key={r.url} lang="en">
                      {r.title}
                      <ArrowUpRight />
                    </a>
                  ))}
                </div>
              )}
              {!!guides.length && (
                <div className="guidance">
                  <h4>
                    {tr('Public health guidance', 'जन स्वास्थ्य के स्रोत', 'ଜନସ୍ୱାସ୍ଥ୍ୟ ସୂତ୍ର')} · MedlinePlus.gov
                  </h4>
                  {guides.map((x) => (
                    <div key={x.url}>
                      <a {...newTab} className="pubLink" lang="en" href={x.url}>
                        {x.title}
                        <ArrowUpRight />
                      </a>
                      {x.passage && (
                        <details open={l === 'en'}>
                          <summary>{tr('Original excerpt', 'मूल अंग्रेज़ी अंश', 'ମୂଳ ଇଂରାଜୀ ଅଂଶ')}</summary>
                          <blockquote lang="en">{x.passage}</blockquote>
                        </details>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {!!papers.length && (
                <>
                  <div className="digest">
                    <h4>
                      {papers.length} {tr('unique records', 'अलग प्रकाशन', 'ଭିନ୍ନ ପ୍ରକାଶନ')} · {reviews}{' '}
                      {tr('reviews or guidelines', 'समीक्षाएँ या दिशानिर्देश', 'ସମୀକ୍ଷା ବା ନିର୍ଦ୍ଦେଶାବଳୀ')}
                    </h4>
                    <p>
                      {tr(
                        'Study counts cannot settle a claim. Check the population and outcome, read the whole paper and check for updates on PubMed.',
                        'सिर्फ़ संख्या से निष्कर्ष न निकालें। समूह और परिणाम जाँचें, पूरा शोध पढ़ें और PubMed पर नए सुधार देखें।',
                        'କେବଳ ସଂଖ୍ୟାରୁ ନିଷ୍କର୍ଷ ନିଅନ୍ତୁ ନାହିଁ। ଗୋଷ୍ଠୀ ଓ ଫଳ ଦେଖନ୍ତୁ, ପୂରା ଗବେଷଣା ପଢ଼ନ୍ତୁ ଓ PubMed ରେ ସଂଶୋଧନ ଦେଖନ୍ତୁ।',
                      )}
                    </p>
                    {claim &&
                      canRead &&
                      records.length > 0 &&
                      risk === 'low' &&
                      !comparisons.length &&
                      !busy && (
                        <>
                          <button className="soft" disabled={!!busy} onClick={() => analyze()}>
                            <Sparkles />
                            {tr('Compare passages with AI', 'एआई से अंश मिलाएँ', 'ଏଆଇ ସହ ଅଂଶ ମିଳାନ୍ତୁ')}
                          </button>
                          <small>
                            MiniLM + DeBERTa ·{' '}
                            {tr(
                              'On device, English only, up to 6 open extracts. First use downloads about 150 MB.',
                              'इसी डिवाइस पर 6 तक खुले अंग्रेज़ी अंश। पहली बार लगभग 150 MB डाउनलोड।',
                              'ଏହି ଯନ୍ତ୍ରରେ ୬ଟି ଯାଏଁ ଖୋଲା ଇଂରାଜୀ ଅଂଶ। ପ୍ରଥମ ଥର ପ୍ରାୟ ୧୫୦ MB ଡାଉନଲୋଡ୍।',
                            )}
                          </small>
                        </>
                      )}
                    {!!comparisons.length && (
                      <div className="comparison" role="status">
                        <strong>
                          {tr('AI reading of selected passages', 'चुने अंशों की एआई तुलना', 'ବଛା ଅଂଶର ଏଆଇ ତୁଳନା')}
                        </strong>
                        {(grounded || note) && <p>{reading}</p>}
                        <details>
                          <summary>{tr('Compared statement', 'तुलना का कथन', 'ତୁଳନାର ବାକ୍ୟ')}</summary>
                          <p lang="en">“{original}”</p>
                        </details>
                        {relation.same} · {match}
                        <br />
                        {relation.opposite} · {against}
                        <br />
                        {relation.unclear} · {comparisons.length - match - against}
                        <small>
                          {tr(
                            'These labels compare wording. One sentence can omit limits, harms or the comparator. No clinical verdict follows.',
                            'ये संकेत शब्दों की तुलना करते हैं। एक वाक्य में सीमाएँ, नुकसान या तुलना छूट सकती है। चिकित्सकीय निष्कर्ष नहीं निकाला जा सकता।',
                            'ଏହା ଶବ୍ଦର ତୁଳନା। ଗୋଟିଏ ବାକ୍ୟରେ ସୀମା, କ୍ଷତି ବା ତୁଳନା ଛାଡ଼ି ହୋଇପାରେ। ଡାକ୍ତରୀ ନିଷ୍କର୍ଷ ହୁଏ ନାହିଁ।',
                          )}
                        </small>
                      </div>
                    )}
                  </div>
                  <div className="between filters">
                    <select
                      aria-label={recordTypes.all}
                      value={filter}
                      onChange={(e) => {
                        choose(e.target.value)
                        more(4)
                      }}
                    >
                      {Object.entries(recordTypes)
                        .filter(([k]) => k === 'all' || papers.some((p) => p.type === k))
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                    <button aria-pressed={recent} onClick={() => sort(!recent)}>
                      {tr('Newest first', 'नवीनतम पहले', 'ନୂଆ ଆଗେ')}
                      <ChevronDown />
                    </button>
                  </div>
                  {shown.slice(0, count).map((p) => {
                    const ai = comparisons.find((c) => c.id === p.pmid)
                    const detail = (
                      <>
                        <a className="studyTitle" lang="en" href={p.url} {...newTab}>
                          {p.title}
                          <ArrowUpRight />
                        </a>
                        <small>
                          {p.journal} · {p.providers.join(' + ')}
                        </small>
                        {p.passage && (
                          <>
                            <blockquote lang="en">{p.passage}</blockquote>
                            <small>
                              {p.author} ·{' '}
                              {p.sourcePmc ? (
                                <a
                                  href={'https://pmc.ncbi.nlm.nih.gov/articles/' + p.pmcid + '/'}
                                  {...newTab}
                                >
                                  PubMed Central
                                </a>
                              ) : (
                                <a href={'https://europepmc.org/article/MED/' + p.pmid} {...newTab}>
                                  Europe PMC
                                </a>
                              )}{' '}
                              ·{' '}
                              <a
                                href={
                                  p.license.startsWith('cc by')
                                    ? 'https://creativecommons.org/licenses/by/' +
                                      (p.license.endsWith('3.0') ? '3.0' : '4.0') +
                                      '/'
                                    : 'https://creativecommons.org/publicdomain/zero/1.0/'
                                }
                                {...newTab}
                              >
                                {p.license.toUpperCase()}
                              </a>
                            </small>
                          </>
                        )}
                      </>
                    )
                    return (
                      <article key={p.pmid} className="record">
                        {p.corrected && (
                          <strong className="warning">
                            {tr(
                              'Correction published. Check PubMed before using this paper.',
                              'सुधार प्रकाशित हुआ है। इस शोध का उपयोग करने से पहले PubMed जाँचें।',
                              'ସଂଶୋଧନ ପ୍ରକାଶିତ। ଏହି ଗବେଷଣା ବ୍ୟବହାର ପୂର୍ବରୁ PubMed ଦେଖନ୍ତୁ।',
                            )}
                          </strong>
                        )}
                        <div className="between">
                          <b>
                            {p.year} · {recordTypes[p.type]}
                          </b>
                          {ai && <span className="pill">{relation[ai.relation]}</span>}
                        </div>
                        {l === 'en' ? (
                          detail
                        ) : (
                          <details>
                            <summary>
                              {tr('Original publication', 'मूल अंग्रेज़ी प्रकाशन देखें', 'ମୂଳ ଇଂରାଜୀ ପ୍ରକାଶନ ଦେଖନ୍ତୁ')}
                            </summary>
                            {detail}
                          </details>
                        )}
                        <p>{reasons[p.type]}</p>
                        <div className="row ids">
                          <a href={p.url} {...newTab}>
                            PMID {p.pmid}
                            <ArrowUpRight />
                          </a>
                          {p.doi && (
                            <a {...newTab} href={'https://doi.org/' + p.doi}>
                              DOI {p.doi}
                              <ArrowUpRight />
                            </a>
                          )}
                        </div>
                      </article>
                    )
                  })}
                  {count < shown.length && (
                    <button className="soft" onClick={() => more(count + 5)}>
                      {tr('Show more studies', 'और शोध देखें', 'ଆଉ ଗବେଷଣା ଦେଖନ୍ତୁ')} ({shown.length - count})
                    </button>
                  )}
                </>
              )}
              <details>
                <summary>
                  <BookOpen />
                  {tr('Check other sources', 'अन्य स्रोत जाँचें', 'ଅନ୍ୟ ସୂତ୍ର ଦେଖନ୍ତୁ')}
                </summary>
                <p>
                  {tr(
                    'Trial listings describe research plans. Medicine labels explain approved uses and warnings. Each link sends the same search terms to its publisher.',
                    'परीक्षण सूची में शोध योजना है। दवा लेबल में स्वीकृत उपयोग और चेतावनी हैं। लिंक खोलने पर वही शब्द साइट को जाते हैं।',
                    'ପରୀକ୍ଷଣ ତାଲିକାରେ ଯୋଜନା ଅଛି। ଔଷଧ ଲେବେଲରେ ଅନୁମୋଦିତ ବ୍ୟବହାର ଓ ଚେତାବନୀ ଅଛି। ଲିଙ୍କ୍ ଖୋଲିଲେ ସେହି ଶବ୍ଦ ସାଇଟ୍‌କୁ ଯାଏ।',
                  )}
                </p>
                <div className="row ids">
                  {[
                    ['ClinicalTrials.gov', 'https://clinicaltrials.gov/search?term='],
                    ['DailyMed', 'https://dailymed.nlm.nih.gov/dailymed/search.cfm?query='],
                    ['Cochrane', 'https://www.cochrane.org/search/site/'],
                    ['PubMed', 'https://pubmed.ncbi.nlm.nih.gov/?term='],
                  ].map(([name, url]) => (
                    <a key={name} {...newTab} href={url + encodeURIComponent(q.trim())}>
                      {name}
                      <ArrowUpRight />
                    </a>
                  ))}
                </div>
              </details>
            </>
          )}
        </details>
      )}
    </section>
  )
}
