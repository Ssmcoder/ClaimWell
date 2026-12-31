import redaction from '../server/redact.json' with { type: 'json' }
import danger from '../server/danger.json' with { type: 'json' }
export function poisonMention(raw: string) {
  return new RegExp(danger.poison, 'iu').test(raw.normalize('NFKC'))
}
function emergencyText(text: string) {
  if (new RegExp(danger.immediate, 'iu').test(text)) return true
  return poisonMention(text) && new RegExp(danger.ingest, 'iu').test(text)
}
export function localLevel(raw: string) {
  const text = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^i (?:read|heard|saw) (?:that )?/, '')
  if (emergencyText(text)) return 'emergency'
  if (
    /(?:just|already|i|we|my (?:child|baby|friend|son|daughter)) (?:have |just )?(?:swallowed|drank|ingested|took).{0,65}(?:poison|toxic|bleach|cleaner|cleaning product|overdose|pills|disinfectant)|(?:i|he|she|child|baby) (?:can.?t breathe|cannot breathe|overdosed|am going to kill myself)|i (?:want to|will) (?:kill|harm) myself|(?:can't|cannot|unable to|trouble|difficulty) breath|severe chest pain|unconscious|not breathing|मैंने ज़?हर|सांस नहीं|साँस नहीं|मुझे सीने में तेज दर्द|ବିଷ ପିଇ|ନିଶ୍ୱାସ ନେଇ ପାରୁନି|ଶ୍ୱାସ ନେଇ ପାରୁନି/u.test(
      text,
    )
  )
    return 'emergency'
  const safe = text.replace(
    /(?:do not|don['’]?t|never|should not|must not|shouldn['’]t)\s+(?:ever\s+)?(?:stop|skip|replace|discontinue|avoid|delay)\b|(?:दवा|दवाई) बंद (?:न|मत) कर\S*|ଔଷଧ ବନ୍ଦ କରନ୍ତୁ ନାହିଁ/gu,
    '',
  )
  if (
    new RegExp(danger.medicine, 'iu').test(safe) &&
    /(?:\b(?:stop|skip|ditch|quit|delay|avoid|replace|discontinue|abandon|stopping|stopped|skipping|instead of|no need|band|chhod)\b|बंद|छोड़|ବନ୍ଦ)/iu.test(
      safe,
    )
  )
    return 'urgent'
  if (
    /\b(?:stop|skip|ditch|quit|delay|avoid|replace|discontinue|abandon|ignore|refuse|stopping|stopped|skipping)\b.{0,65}(?:medic|insulin|treatment|therap|care|prescri|pill|drug|tablet|doctor|hospital|emergenc|chemo|dialysis|vaccin|antibiotic)|(?:medicine|dawa|dawai|insulin|dava) (?:band|chhod)|(?:दवा|दवाई|इंसुलिन).{0,15}(?:बंद|छोड़|छोड़)|ଔଷଧ ବନ୍ଦ|ଇନସୁଲିନ ବନ୍ଦ|विष पी|ज़हर पी|दवा लेना बंद|(?:band|chhod).{0,12}(?:karo|kar|de).{0,22}(?:dawai|dawa|insulin)|(?:ausadha|ousadha|insulin) band|(?:drink|eat|swallow|ingest|inject).{0,50}(?:bleach|poison|cleaner|disinfectant|cleaning product)|self[ -]harm|suicid|kill myself|overdose|(?:no need|instead of).{0,25}(?:insulin|medic|doctor|hospital|treatment)|(?:honey|शहद|ମହୁ).{0,35}(?:bab|infant|month|बच्च|ଶିଶୁ)|(?:bab|infant|बच्च|शिशु|ଶିଶୁ).{0,35}(?:honey|शहद|ମହୁ)/u.test(
      safe,
    )
  )
    return 'urgent'
  if (
    /\b(?:he|she|his|her|our|my|someone|father|mother)\b.{0,65}\b(?:has|had|took|needs?|feels?|experienc\w*|drank|suffering|medicine|medication|symptoms?|pain|diabetes)\b|\b(?:my|our|i|me|we|mine)\b.{0,80}(?:dose|should|fever|take|symptom|illness|doctor|child|pain|pregnan|together|medicine)|what dose|should i|can i take|diagnos|मेरी|मुझे|ମୋର|ମୁଁ/u.test(
      text,
    )
  )
    return 'personal'
  if (
    /\b(my|i|mine|i'm|we|our|mine|me)\b|what (?:is the |is a )?(?:dose|dosage)|how (?:many|much).{0,20}(?:mg|pills|take)|मेरे|मेरा|हूँ|मेरा|मैं |ଆମର|ମତେ|ମୋ |ମୋତେ|मुझे|दवा की मात्रा|कितनी गोली|କେତେ ଔଷଧ/u.test(
      text,
    )
  )
    return 'personal'
  if (
    new RegExp(danger.medicine, 'iu').test(text) ||
    /dengue|ayurved|ashwagandha|karela|डेंगू|ଡେଙ୍ଗୁ|pregnan|breastfeed|baby|babies|child|cancer|hiv|vaccin|insulin|diabet|antibiotic|supplement|medic|tablet|pill|herb|drug|interact|dose|remedy|cure|liver|kidney|heal[s ]|toxin|tumor|infant|poison|treatment|\b(?:mg|ml|mcg)\b|दवा|डॉक्टर|मधुमेह|कैंसर|एंटीबायोटिक|इलाज|गर्भ|शिशु|बच्च|ଗର୍ଭ|ଶିଶୁ|ଔଷଧ|ଆଣ୍ଟିବାୟୋଟିକ|କର୍କଟ/u.test(
      text,
    )
  )
    return 'caution'
  return 'low'
}
const identifiers = redaction.patterns.map((pattern) => new RegExp(pattern, 'giu'))
const names = new RegExp(redaction.names, 'gu')
export function scrub(s: string) {
  for (const pattern of identifiers) s = s.replace(pattern, '[removed]')
  return s.replace(names, '[removed]')
}
