import data from './sourced.json' with { type: 'json' }

export const sources: Record<string, (typeof data)[keyof typeof data]> = data

// Use equivalents only inside a whole proposition. Preserve quantifiers, dose,
// polarity, order, treatment form, population and outcome. No fuzzy fallback here.
function simplify(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200c\u200d]/gu, '')
    .replace(/[०-९୦-୯]/gu, (c) => String((c.charCodeAt(0) - 0x966) % 256))
    .replace(/[?!।.。]+$/u, '')
    .trim()
    .replace(/^(?:is it true that|i heard that|क्या यह सच है कि|क्या|ଏହା ସତ କି|କଣ|କ'ଣ)\s+/u, '')
    .replace(/\s+କି$/u, '')
    .replace(/[-‐‑]/g, ' ')
    .replace(/\bfenugreek\b/g, 'methi')
    .replace(/\b(?:liquorice|licorice)(?: root)?\b/g, 'mulethi')
    .replace(/\b(?:tinospora cordifolia|guduchi)\b/g, 'giloy')
    .replace(/\b(?:ispaghula|psyllium)(?: husk)?\b/g, 'isabgol')
    .replace(/\b(?:gur|gud)\b/g, 'jaggery')
    .replace(/\bchai\b/g, 'tea')
    .replace(/\b(?:bacopa monnieri|bacopa)\b/g, 'brahmi')
    .replace(/\bholy basil\b/g, 'tulsi')
    .replace(/\bindian gooseberry\b/g, 'amla')
    .replace(/\b(?:tuberculosis|t\.b\.)\b/g, 'tb')
    .replace(/\b(?:bp|hypertension)\b/g, 'high blood pressure')
    .replace(/\b(?:anaemia|anemia)\b/g, 'anaemia')
    .replace(/\b(?:diarrhea|diarrhoea)\b/g, 'diarrhoea')
    .replace(/\b(?:mucormycosis|black fungus)\b/g, 'black fungus')
    .replace(/\b(?:areca nut|betel nut)\b/g, 'supari')
    .replace(/\bglycemic\b/g, 'glycaemic')
    .replace(/\bgoiter\b/g, 'goitre')
    .replace(/\b(?:blood glucose|blood sugar)\b/g, 'blood sugar')
    .replace(/\b(?:during|in) pregnancy\b/g, 'in pregnancy')
    .replace(/\b(?:b 12|b twelve)\b/g, 'b12')
    .replace(/ଗୁଡୁଚି|ଗୁଡ଼ୁଚି/gu, 'ଗିଲୋୟ')
    .replace(/गुडूची|गिलोइ/gu, 'गिलोय')
    .replace(/ଅଶ୍ଵ/gu, 'ଅଶ୍ୱ')
    .replace(/\s+/g, ' ')
    .trim()
}

const variants: Record<string, string[]> = {
  in001: ['Is ashwagandha safe during pregnancy', 'गर्भावस्था में अश्वगंधा सुरक्षित है', 'ଗର୍ଭାବସ୍ଥାରେ ଅଶ୍ୱଗନ୍ଧା ସୁରକ୍ଷିତ'],
  in002: [
    'Can ashwagandha damage the liver',
    'Ashwagandha can cause liver injury',
    'अश्वगंधा से लिवर को नुकसान हो सकता है',
    'ଅଶ୍ୱଗନ୍ଧା ଯକୃତକୁ କ୍ଷତି କରିପାରେ',
  ],
  in003: ['Does methi lower blood sugar in type 2 diabetes'],
  in007: ['Do garlic supplements increase the risk of bleeding'],
  in009: ['Does ginger prevent travel sickness'],
  in021: ['Is it safe to swallow tea tree oil'],
  in025: ['Does yoga help chronic low back pain'],
  in029: ['Are all Ayurvedic remedies free of heavy metals'],
  in031: [
    'Giloy is linked to liver injury',
    'Can giloy harm the liver',
    'Can giloy cause liver injury',
    'गिलोय से लिवर को नुकसान हो सकता है',
    'ଗିଲୋୟ ଯକୃତକୁ କ୍ଷତି କରିପାରେ',
  ],
  in032: ['Is it safe for children to drink neem oil'],
  in033: ['Does triphala mouthwash reduce plaque'],
  in038: [
    'Does isabgol help with constipation',
    'Isabgol relieves constipation',
    'इसबगोल कब्ज में मदद करता है',
    'ଇସବଗୋଲ କୋଷ୍ଠକାଠିନ୍ୟ କମାଏ',
  ],
  in039: ['Is it safe to swallow eucalyptus oil'],
  in041: ['Is pulmonary TB airborne'],
  in042: ['Can you catch TB from sharing a plate', 'Does TB spread through sharing food'],
  in050: ['Is there a hepatitis C vaccine', 'Is there a vaccine for hepatitis C'],
  in056: ['Is leprosy curable'],
  in057: ['Can epilepsy spread from person to person'],
  in063: ['Does cool running water help a fresh thermal burn'],
  in091: ['Is tobacco free supari safe from cancer'],
  in098: ['Does drinking tea with meals reduce iron absorption'],
}
const lookup = new Map<string, string>()
for (const [id, note] of Object.entries(sources)) {
  const en = note.phrases[0]
  const question = en.replace(/^(.+?) (is|are|can|may|has been) (.+)$/, (_, subject, aux, predicate) =>
    aux === 'has been' ? 'has ' + subject + ' been ' + predicate : aux + ' ' + subject + ' ' + predicate,
  )
  const does = en.replace(
    /^(.+?) (causes|prevents|reduces|improves|spreads|helps|increases|raises|lowers|needs|contains) (.+)$/,
    (_, subject, verb, predicate) => 'does ' + subject + ' ' + verb.slice(0, -1) + ' ' + predicate,
  )
  for (const phrase of [...note.phrases, ...(variants[id] || []), question, does]) {
    const key = simplify(phrase)
    if (lookup.has(key) && lookup.get(key) !== id) throw Error('Ambiguous evidence translation')
    lookup.set(key, id)
  }
}
export function sourcedId(text: string) {
  return lookup.get(simplify(text.trim())) || ''
}
