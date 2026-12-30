import { publicTerms, sensitive } from './terms'
import { sources, sourcedId } from './sourced'
import { glossary, regional } from './regional'
import indian from './india.json'
import raw from '../server/catalog.json'
import { localLevel, scrub } from './safety'
import type { Entry, Lang, Library } from './shared'
export const catalog = raw.map((e) => ({
  ...e,
  state: 'draft',
  revisions: [],
  query: e.id === 'vitamin-c' ? 'vitamin C common cold' : e.query,
}))
export const library: Library = {
  entries: catalog,
  topics: Object.fromEntries(catalog.map((e) => [e.id, e.query])),
  instant: '',
  hosts: [
    'www.cdc.gov',
    'www.who.int',
    'www.nhs.uk',
    'www.icmr.gov.in',
    'www.nin.res.in',
    'ods.od.nih.gov',
    'www.nccih.nih.gov',
    'www.cancer.gov',
    'www.nhlbi.nih.gov',
    'medlineplus.gov',
    'www.cancerresearchuk.org',
  ],
}
export function title(e: Entry, l: Lang) {
  return l === 'en' ? e.title : e[l]
}
export const canonical = (v: string) =>
  v
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^[“"‘]+|[.!?।”"’]+$/gu, '')
    .trim()
const forms: Record<string, string[]> = {
  'vitamin-c': [
    'Can vitamin C prevent colds',
    'Vitamin C prevents a cold',
    'Does vitamin C prevent a cold',
    'विटामिन सी जुकाम रोकता है',
    'ଭିଟାମିନ ସି ଥଣ୍ଡା ରୋକେ',
  ],
  antibiotics: [
    'Do antibiotics cure colds',
    'Can antibiotics cure a cold',
    'Do antibiotics cure a cold',
    'Do antibiotics work for a cold',
    'Antibiotics can cure colds',
    'एंटीबायोटिक जुकाम ठीक करते हैं',
    'ଆଣ୍ଟିବାୟୋଟିକ୍ ଥଣ୍ଡା ଭଲ କରେ',
  ],
  walking: ['Walking is good for the heart', 'पैदल चलना दिल के लिए अच्छा है', 'ଚାଲିବା ହୃଦୟ ପାଇଁ ଭଲ'],
  turmeric: ['Can turmeric cure cancer in humans', 'हल्दी कैंसर ठीक करती है', 'ହଳଦୀ କର୍କଟ ରୋଗ ଭଲ କରେ'],
}
export function assess(text: string) {
  const clean = scrub(text),
    s = canonical(clean),
    level = localLevel(text),
    blocked = level === 'personal' || level === 'emergency'
  const found =
    !blocked && clean === text
      ? catalog.find((e) =>
          [e.title, e.hi, e.or, ...e.aliases, ...(forms[e.id] || [])].some((x) => canonical(x) === s),
        )
      : undefined
  const related = blocked
    ? []
    : catalog
        .filter((e) => e.keywords.some((x) => s.includes(canonical(x))))
        .map((e) => e.id)
        .slice(0, 3)
  return {
    text: clean,
    level,
    match: found?.id || null,
    related,
    verdict: 'cant_assess',
    reason: blocked ? 'out_of_scope' : found ? 'needs_review' : 'no_verified_match',
  }
}
export function statements(t: string) {
  return t
    .split(/(?<=[.!?।])\s+|[\r\n;]+|,\s+(?=(?:then\s+)?(?:stop|discontinue|skip|replace)\b)/iu)
    .map((x) => x.trim().replace(/^[•-]\s+/, ''))
    .filter(Boolean)
}
export async function external(
  body: { terms: string } | { url: string } | { topic: string; issue: string },
  signal?: AbortSignal,
) {
  if ('terms' in body && !publicTerms(body.terms)) throw Error('invalid')
  const r = await fetch('/api/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-ClaimWell': '1' },
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(32000)]) : AbortSignal.timeout(32000),
    body: JSON.stringify({ ...body, confirm: true }),
  })
  if (!r.ok) throw Error(r.status === 429 ? 'limit' : r.status === 400 ? 'invalid' : 'unavailable')
  return r.json()
}
export async function browserCheck(path: string, body: any, signal?: AbortSignal) {
  if (path === 'library') return library
  if (path === 'articles') return external({ url: body.url }, signal)
  if (path === 'intake') {
    const text = scrub(body.text).slice(0, 16000),
      claims = statements(text)
    if (claims.length > 80) throw Error('shorter')
    return { text, claims, count: claims.length, level: localLevel(text) }
  }
  if (path === 'checks') {
    const claims = body.claims.map(assess)
    const levels = [localLevel(body.text), ...claims.map((c: { level: string }) => c.level)]
    return {
      claims,
      id: 'local',
      checked: new Date().toISOString(),
      level: ['emergency', 'urgent', 'personal', 'caution', 'low'].find((x) => levels.includes(x)),
      region: body.region,
    }
  }
  if (path === 'session' || path === 'checks/local') return {}
  throw Error('unavailable')
}
// Suggestions contain only public terms from the glossary or visible, editable English words.
// The confirmation screen previews exactly what will leave the device.
const words: [RegExp, string][] = [
  [/मेथी|ମେଥି/u, 'fenugreek'],
  [/गिलोय|गुडूची|ଗିଲୋୟ|ଗୁଡ଼ୁଚି/u, 'Tinospora cordifolia'],
  [/नीम|ନିମ୍ବ/u, 'neem'],
  [/तुलसी|ତୁଳସୀ/u, 'holy basil'],
  [/आँवला|आंवला|ଅଁଳା/u, 'amla'],
  [/त्रिफला|ତ୍ରିଫଳା/u, 'triphala'],
  [/ब्राह्मी|ବ୍ରାହ୍ମୀ/u, 'Bacopa monnieri'],
  [/इसबगोल|ଇସବଗୋଲ/u, 'psyllium'],
  [/मुलेठी|ଯଷ୍ଟିମଧୁ/u, 'licorice'],
  [/लीवर|लिवर|यकृत|ଯକୃତ/u, 'liver'],
  [/गर्भावस्था|ଗର୍ଭାବସ୍ଥା/u, 'pregnancy'],
  [/टीबी|तपेदिक|ଯକ୍ଷ୍ମା|ଟିବି/u, 'tuberculosis'],
  [/मलेरिया|ମ୍ୟାଲେରିଆ/u, 'malaria'],
  [/अदरक|ଅଦା/u, 'ginger'],
  [/मतली|उल्टी|ବାନ୍ତି/u, 'nausea'],
  [/नमक|ଲୁଣ/u, 'salt'],
  [/ब्लड प्रेशर|रक्तचाप|ରକ୍ତଚାପ/u, 'blood pressure'],
  [/मधुमेह|शुगर|ମଧୁମେହ/u, 'diabetes'],
  [/नींबू|ଲେମ୍ବୁ/u, 'lemon'],
  [/वज़?न|ଓଜନ/u, 'weight'],
  [/पानी|ପାଣି/u, 'water'],
  [/बुखार|ଜ୍ୱର/u, 'fever'],
  [/खांसी|ଖାସ|କାଶ/u, 'cough'],
  [/चाय|ଚା /u, 'tea'],
  [/दूध|କ୍ଷୀର/u, 'milk'],
  [/हृदय|दिल|ହୃଦୟ/u, 'heart'],
  [/लहसुन|ରସୁଣ/u, 'garlic'],
  [/दर्द|ଯନ୍ତ୍ରଣା/u, 'pain'],
  [/दालचीनी|ଡାଲଚିନି/u, 'cinnamon'],
  [/उपवास|ଉପବାସ/u, 'fasting'],
]
export function keywords(claim: string) {
  const a = assess(claim)
  if (
    a.reason === 'out_of_scope' ||
    a.text.includes('[removed]') ||
    sensitive(
      claim
        .replace(/^(?:I (?:heard|saw|read) (?:that )?|is it true that )/i, '')
        .replace(/\b(?:or|not|you)\b/gi, ' '),
    ) ||
    /[@/\\]/.test(claim)
  )
    return ''
  const e = catalog.find((x) => x.id === a.match)
  if (e) return publicTerms(e.query)
  if (['emergency', 'personal', 'urgent'].includes(a.level)) return ''
  const ref = sourcedId(claim)
  if (ref) return publicTerms(sources[ref].q)
  const id = regional(claim)
  if (id) return publicTerms((indian as Record<string, { q: string }>)[id].q)
  const terms = (
    claim
      .replace(/\b(?:karela|bitter gourd)\b/gi, 'bitter melon')
      .replace(/\b(?:haldi|haridra)\b/gi, 'turmeric')
      .replace(/\b(?:gomutra|gaumutra)\b/gi, 'cow urine')
      .replace(/\b(?:bp)\b/gi, 'blood pressure')
      .replace(/\bors\b/gi, 'oral rehydration salts')
      .replace(/\b(?:leaves)\b/gi, 'leaf')
      .replace(
        /\b(?:i (?:heard|read|saw) (?:that )?|is it true that |people say |(?:really|actually|every day) )/gi,
        '',
      )
      .match(
        /[a-zA-Z]+[0-9]*(?:-[a-zA-Z0-9]+)?|\b[0-9]{1,4}(?=\s*(?:iu|mg|mcg|ug|ml|units?|grams?|g|kcal)\b)/gi,
      ) || []
  ).filter(
    (w) =>
      !/^(a|an|the|namely|address|home|mother|school|regular|daily|use|using|helpful|effective|decreases?|relieves?|reverses?|regularly|drinks?|treating|do|does|is|are|will|for|of|in|to|at|can|should|could|helps?|treats?|cures?|prevent[s]?|reduce[s]?|cause[s]?|and|or|it|if|from|with|no|not|how|why|really|all|that|true|you|your|this|on|very|by|as|may|taking|drinking|eating|every|day|always|never|people|without|improves?|affects?|lowers?|increases?|boosts?|raises?|eases?|benefits?|safe|good|bad)$/i.test(
        w,
      ),
  )
  if (/[ऀ-ॿ଀-୿]/u.test(claim)) {
    terms.push(...glossary(claim), ...words.filter(([re]) => re.test(claim)).map((x) => x[1]))
    if (!terms.length) for (const id of a.related) terms.push(catalog.find((x) => x.id === id)!.keywords[0])
  }
  return publicTerms(
    [...new Set(terms.join(' ').toLowerCase().split(/\s+/))].slice(0, 9).join(' ').slice(0, 90),
  )
}
