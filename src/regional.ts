// Restrict the scope of prepared explanations. Unknown wording still goes to the research reader.
const terms: [RegExp, string][] = [
  [/पपीत|अमृतभंडा|ଅମୃତଭଣ୍ଡା|ଅମୃତଭଣ୍ଡ|ପପାୟା|ପପିତା|papita|amrutabhanda/u, 'papaya'],
  [/पत्त|पर्ण|पत्र|ପତ୍ର|ପତର|patte|patta/u, 'leaf'],
  [/प्लेटलेट|ପ୍ଲେଟଲେଟ|ପ୍ଲେଟ୍‌ଲେଟ୍/u, 'platelets'],
  [/डेंग[ूु]|ଡେଙ୍ଗୁ|ଡେଙ୍ଗୀ|dengu\b/u, 'dengue'],
  [/करेल|କଲରା|କରେଲା|karela|kalar[ao]\b/u, 'bitter melon'],
  [/शुगर|मधुमेह|डायबिटीज|ମଧୁମେହ|ଡାଇବେଟିସ|ସୁଗାର|madhumeh/u, 'diabetes'],
  [/गोमूत्र|गौमूत्र|गाय का मूत्र|ଗୋମୂତ୍ର|ଗୋ ମୂତ୍ର|gomutra|gaumutra/u, 'cow urine'],
  [/कैंसर|कर्क|କର୍କଟ|କ୍ୟାନସର/u, 'cancer'],
  [/ଓଆରଏସ|ଓଆର୍ଏସ୍|ओआरएस|ओ आर एस/u, 'oral rehydration salts'],
  [/दस्त|दस्‍त|ଝାଡ଼ା|ଝାଡା|ଡାଇରିଆ/u, 'diarrhoea'],
  [/निर्जलीकरण|पानी की कमी|ଜଳଶୂନ୍ୟତା|ଜଳାଭାବ/u, 'dehydration'],
  [/अश्वगंधा|ଅଶ୍ୱଗନ୍ଧା|ଅଶ୍ଵଗନ୍ଧା/u, 'ashwagandha'],
  [/तनाव|ଚାପ|tanaav/u, 'stress'],
  [/चिंता|चिन्ता|ଉଦ୍ବେଗ|ଚିନ୍ତା/u, 'anxiety'],
  [/योग|ଯୋଗ/u, 'yoga'],
  [/आंवला|आँवला|ଅଁଳା/u, 'amla'],
  [/हल्दी|ହଳଦୀ|haldi/u, 'turmeric'],
  [/मेथी|ମେଥି/u, 'fenugreek'],
  [/नीम|ନିମ୍ବ/u, 'neem'],
  [/तुलसी|ତୁଳସୀ/u, 'holy basil'],
  [/गिलोय|गुडूची|ଗିଲୋୟ|ଗୁଡୁଚି|ଗୁଡ଼ୁଚି/u, 'Tinospora cordifolia'],
  [/आयुर्वेद|ଆୟୁର୍ବେଦ/u, 'ayurveda'],
  [/कोलेस्ट्रॉल|କୋଲେଷ୍ଟେରଲ/u, 'cholesterol'],
  [/थायरॉइड|ଥାଇରଏଡ/u, 'thyroid'],
  [/दमा|अस्थमा|ଆଜମା/u, 'asthma'],
  [/मलेरिया|ମ୍ୟାଲେରିଆ/u, 'malaria'],
  [/हृदय|ହୃଦୟ/u, 'heart'],
  [/कब्ज|କୋଷ୍ଠକାଠିନ୍ୟ/u, 'constipation'],
]
export function glossary(text: string) {
  return terms.filter(([p]) => p.test(text.toLowerCase())).map((x) => x[1])
}
export function regional(raw: string) {
  const s = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[।?!.,]/gu, '')
    .trim()
  if (
    s.length > 120 ||
    /[\d%]|नहीं|नही|न \S|नकली|सिर्फ|बिना|नुकसान|नुक़सान|गर्भ|बच्च|हमेशा|नसों|नाहीं|ନାହିଁ|ନୁହେଁ|ନାହି|ଶିଶୁ|ଗର୍ଭ|କେବଳ|କ୍ଷତି|(?:^| )(?:no|not|never|only|every|all|always|permanently|instant\w*|kids?|children|infants?|pregnan\w*|without|doesnt|nahi|nahin|nhi|cant|cannot|and|or|but|instead|guaranteed|completely)\b/u.test(
      s,
    )
  )
    return ''
  if (/[ऀ-ॿ଀-୿]/u.test(s)) {
    if (/और|[+]|କିମ୍ବା|ଏବଂ|[a-z]{2}/u.test(s)) return ''
    const t = glossary(s).join(' ')
    if (t === 'papaya leaf platelets dengue' && /बढ़|बढ|ବଢ/u.test(s)) return 'platelet'
    if (/ठीक|इलाज|जड़ से|खत्म|ଭଲ|ସାରି|ସୁସ୍ଥ|ଠିକ/u.test(s)) {
      if (t === 'papaya leaf dengue') return 'dengue'
      if (t === 'bitter melon diabetes') return 'karela'
      if (t === 'cow urine cancer') return 'cow'
    }
    if (/कम|घट|କମ|रोक|ରୋକ/u.test(s)) {
      if (t === 'ashwagandha stress') return 'ashwagandha'
      if (t === 'anxiety yoga') return 'yoga'
      if (/^oral rehydration salts (?:diarrhoea )?dehydration$/.test(t)) return 'ors'
    }
    return ''
  }
  const p = s
    .replace(/^(?:is it true that |people say |i heard that )/, '')
    .replace(/^(?:can|do|does|will|is) /, '')
    .replace(/\b(?:drinking|taking|eating|using)\s+/g, '')
    .replace(/\s+(?:can|will|may|helps? to)\s+(?=\w+(?:s)? )/g, ' ')
    .replace(/\s+/g, ' ')
  if (
    /^papaya (?:leaf|leaves)(?: (?:juice|extract|tea))? (?:cures?|treats?|heals?|is a cure for|a cure for) dengue(?: fever)?$/.test(
      p,
    )
  )
    return 'dengue'
  if (
    /^papaya (?:leaf|leaves)(?: (?:juice|extract))? (?:increases?|raises?|improves?|boosts?) (?:the )?platelets?(?: counts?)? (?:in|during|with|for) dengue(?: fever)?$/.test(
      p,
    )
  )
    return 'platelet'
  if (
    /^(?:karela|bitter (?:melon|gourd)|momordica charantia)(?: juice)? (?:cures?|reverses?|heals?|eliminates?|is a cure for|a cure for) diabetes$/.test(
      p,
    )
  )
    return 'karela'
  if (/^(?:cow urine|go(?:u)?mutra|gaumutra) (?:cures?|treats?|heals?|a cure for) cancer$/.test(p))
    return 'cow'
  if (
    /^(?:ors|oral rehydration (?:solution|salts)) (?:helps? (?:to )?)?(?:prevent|reduce|treat|manage|relieve|stop|correct|help with)s? dehydration(?: (?:from|in|during|due to|caused by) diarrh[oe]+a)?$/.test(
      p,
    )
  )
    return 'ors'
  if (
    /^ashwagandha(?: extract)? (?:helps? with|relieves?|eases?|reduces?|lowers?|good for|effective for) stress$/.test(
      p,
    )
  )
    return 'ashwagandha'
  if (
    /^yoga (?:helps? with|eases?|relieves?|reduces?|lowers?|good for|effective for) anxiety(?: symptoms)?$/.test(
      p,
    )
  )
    return 'yoga'
  return ''
}
