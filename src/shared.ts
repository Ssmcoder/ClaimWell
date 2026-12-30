import { browserCheck } from './checker'
export { localLevel, scrub } from './safety'
export const desk = import.meta.env.VITE_DESK === '1'
export type Source = { id: string; title: string; url: string }
export type Entry = {
  id: string
  title: string
  hi: string
  or: string
  art: string
  category: string
  checked: string
  query: string
  state: string
  summary?: string
  explanation?: string
  lesson?: string
  population?: string
  outcome?: string
  sources?: Source[]
  revisions: { action: string; created: string; reason: string }[]
}
export type Library = { entries: Entry[]; topics: Record<string, string>; hosts: string[]; instant: string }
export type Lang = 'en' | 'hi' | 'or'
export type Region = 'IN' | 'other' | 'unknown'
export type Result = {
  text: string
  level: string
  match: string | null
  related: string[]
  verdict: string
  reason: string
}
export type Batch = { id: string; claims: Result[]; checked: string; level: string; region: Region }
export type Paper = { name: string; title: string; url: string; date: string; scope: string }
export type Block = { provider: string; status: string; items: Paper[] }
export const issues = [
  'Misleading wording',
  'Outdated source',
  'Missing evidence',
  'Translation issue',
  'Safety issue',
  'Other',
]
export async function api<T = any>(
  path: string,
  body?: object,
  method = body ? 'POST' : 'GET',
  token = '',
  signal?: AbortSignal,
): Promise<T> {
  if (!desk) return browserCheck(path, body, signal) as Promise<T>
  const r = await fetch('/v1/' + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      'X-ClaimWell': '1',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    signal: signal || AbortSignal.timeout(22000),
  })
  let d
  try {
    d = await r.json()
  } catch {
    throw Error('Could not reach the local service. Check that it is running.')
  }
  if (!r.ok) throw Error(typeof d.detail === 'string' ? d.detail : 'The request could not be completed.')
  return d
}
export function date(s: string) {
  return new Date(s.slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}
export const labels: Record<string, string> = {
  strong_science: 'Strong Science',
  mixed_or_misleading: 'Mixed or Misleading',
  debunked: 'Debunked',
  unproven: 'Unproven',
  cant_assess: 'Can’t assess',
}
export const states: Record<string, string> = {
  hold: 'Safety hold',
  withdraw: 'Withdrawn',
  expired: 'Expired',
  draft: 'Source note',
  verify: 'Sources checked',
  request_review: 'Review requested',
  reset: 'Restored draft',
}
export const langs = { en: 'English', hi: 'हिन्दी', or: 'ଓଡ଼ିଆ' }
export const copy = {
  en: {
    home: 'Check a claim',
    library: 'Evidence library',
    how: 'How it works',
    hero: 'Check a health claim',
    intro: 'Paste a message, article or screenshot to see what the evidence says.',
    tabs: ['Text', 'Article link', 'Screenshot', 'Audio', 'Video'],
    placeholder: 'Type or paste a health claim here…',
    action: 'Check claim',
    example: 'Try an example',
    see: 'Browse library',
    privacy: 'Search privacy',
    review: 'Review the wording',
    run: 'See results',
    emergency:
      'If someone may be in immediate danger, contact local emergency services now. Do not wait for a result.',
    urgent:
      'This message may contain dangerous advice. Do not change prescribed treatment or delay care because of a forward. Speak with a qualified health professional.',
    personal:
      'This tool cannot diagnose symptoms, recommend a dose or advise on personal care. Please speak with a qualified health professional.',
    notice: 'General information only. For personal care, speak with a qualified health professional.',
  },
  hi: {
    home: 'दावा जाँचें',
    library: 'स्रोत लाइब्रेरी',
    how: 'कैसे काम करता है',
    hero: 'स्वास्थ्य के दावे की जाँच करें',
    intro: 'संदेश, लेख या स्क्रीनशॉट डालें और उपलब्ध साक्ष्य देखें।',
    tabs: ['पाठ', 'लेख का लिंक', 'स्क्रीनशॉट', 'ऑडियो', 'वीडियो'],
    placeholder: 'स्वास्थ्य से जुड़ा दावा लिखें या पेस्ट करें…',
    action: 'दावा जाँचें',
    example: 'उदाहरण आज़माएँ',
    see: 'लाइब्रेरी देखें',
    privacy: 'खोज गोपनीयता',
    review: 'शब्दों की जाँच करें',
    run: 'परिणाम देखें',
    emergency: 'यदि किसी को तुरंत खतरा है तो स्थानीय आपातकालीन सेवा से अभी संपर्क करें। परिणाम की प्रतीक्षा न करें।',
    urgent: 'इस संदेश में खतरनाक सलाह हो सकती है। संदेश के आधार पर दवा न बदलें और इलाज में देरी न करें। डॉक्टर से बात करें।',
    personal: 'यह सेवा निदान या दवा की मात्रा तय नहीं करती। डॉक्टर से बात करें।',
    notice: 'केवल सामान्य जानकारी। व्यक्तिगत देखभाल के लिए योग्य डॉक्टर से बात करें।',
  },
  or: {
    home: 'ଦାବି ଯାଞ୍ଚ',
    library: 'ତଥ୍ୟ ସଂଗ୍ରହ',
    how: 'କିପରି କାମ କରେ',
    hero: 'ସ୍ୱାସ୍ଥ୍ୟ ଦାବି ଯାଞ୍ଚ କରନ୍ତୁ',
    intro: 'ସନ୍ଦେଶ, ଲେଖା ବା ସ୍କ୍ରିନସଟ୍ ଦିଅନ୍ତୁ ଏବଂ ପ୍ରମାଣ ଦେଖନ୍ତୁ।',
    tabs: ['ଲେଖା', 'ଲିଙ୍କ୍', 'ସ୍କ୍ରିନସଟ୍', 'ଅଡିଓ', 'ଭିଡିଓ'],
    placeholder: 'ଏଠାରେ ସ୍ୱାସ୍ଥ୍ୟ ଦାବି ଲେଖନ୍ତୁ ବା ପେଷ୍ଟ କରନ୍ତୁ…',
    action: 'ଯାଞ୍ଚ କରନ୍ତୁ',
    example: 'ଉଦାହରଣ ଦେଖନ୍ତୁ',
    see: 'ସଂଗ୍ରହ ଦେଖନ୍ତୁ',
    privacy: 'ସନ୍ଧାନ ଗୋପନୀୟତା',
    review: 'ଶବ୍ଦ ଯାଞ୍ଚ କରନ୍ତୁ',
    run: 'ଫଳାଫଳ ଦେଖନ୍ତୁ',
    emergency: 'କାହା ପାଇଁ ତୁରନ୍ତ ବିପଦ ଥିଲେ ସ୍ଥାନୀୟ ଜରୁରୀ ସେବାକୁ ଏବେ ଯୋଗାଯୋଗ କରନ୍ତୁ। ଫଳାଫଳ ପାଇଁ ଅପେକ୍ଷା କରନ୍ତୁ ନାହିଁ।',
    urgent:
      'ଏହି ସନ୍ଦେଶରେ ବିପଜ୍ଜନକ ପରାମର୍ଶ ଥାଇପାରେ। ସନ୍ଦେଶ ଆଧାରରେ ଔଷଧ ବଦଳାନ୍ତୁ ନାହିଁ ବା ଚିକିତ୍ସାରେ ବିଳମ୍ବ କରନ୍ତୁ ନାହିଁ। ଡାକ୍ତରଙ୍କୁ ପଚାରନ୍ତୁ।',
    personal: 'ଏଠାରେ ରୋଗ ନିର୍ଣ୍ଣୟ କିମ୍ବା ଔଷଧର ମାତ୍ରା ସ୍ଥିର କରାଯାଏ ନାହିଁ। ଡାକ୍ତରଙ୍କୁ ପଚାରନ୍ତୁ।',
    notice: 'କେବଳ ସାଧାରଣ ସୂଚନା। ବ୍ୟକ୍ତିଗତ ଚିକିତ୍ସା ପାଇଁ ଡାକ୍ତରଙ୍କୁ ପଚାରନ୍ତୁ।',
  },
}
