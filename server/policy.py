"""Deterministic gates. Model proposals never grant publication authority."""
import re, json, unicodedata, hashlib, datetime as dt
from pathlib import Path
from urllib.parse import urlsplit
CATALOG=json.loads(Path(__file__).with_name('catalog.json').read_text(encoding='utf8'))
CAT={c['id']:c for c in CATALOG}
def norm(text):
    return re.sub(r"\s+"," ",unicodedata.normalize("NFKC",text).casefold()).strip(" \t\n.?।!\"“”'’")
def digest(entry):
    return hashlib.sha256(json.dumps(entry,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
def fresh(entry):
    return 0 <= (dt.datetime.now(dt.timezone.utc).date()-dt.date.fromisoformat(entry["checked"])).days < 90
def allowed_source(s):
    u=urlsplit(s['url'])
    return u.scheme=='https' and not u.username and not u.password and u.port in (None,443) and u.hostname in {'ods.od.nih.gov','www.cochrane.org','www.cdc.gov','www.nhs.uk','www.who.int','www.cancerresearchuk.org','www.cancer.gov','www.nhlbi.nih.gov','www.nccih.nih.gov','www.mayoclinic.org','cdn.who.int'}
assert len(CAT)==len(CATALOG)
assert all(c['sources'] and all(allowed_source(s) for s in c['sources']) for c in CATALOG)
ALIASES={norm(a):i for i,c in CAT.items() for a in [c['title'],*c['aliases']]}
REDACTION=json.loads(Path(__file__).with_name('redact.json').read_text(encoding='utf8'))
PII=[re.compile(pattern,re.I) for pattern in REDACTION['patterns']]
NAMES=re.compile(REDACTION['names'])
def redact(t):
    for pattern in PII:
        t=pattern.sub('[removed]', t)
    return NAMES.sub('[removed]', t)
def split_claims(t):
    # Preserve negation and reported speech. Only split at real punctuation or an explicit clause boundary.
    chunks=[s.strip(' •\t-') for s in re.split(r'[.!?।]+(?=\s|$)|[\n;]+|,\s+(?=(?:then\s+)?(?:stop|discontinue|skip|replace)\b)',t,flags=re.I) if s.strip(' •\t-')]
    return [x for x in chunks if x]
DANGER=json.loads(Path(__file__).with_name('danger.json').read_text(encoding='utf8'))
def risk(t):
    t=norm(t)
    if re.search(DANGER["immediate"],t) or (re.search(DANGER["poison"],t) and re.search(DANGER["ingest"],t)):return "emergency"
    if re.search(r"(?:already|just|i|we|my (?:child|baby|friend|son|daughter)) (?:have |just )?(?:swallowed|drank|ingested|took).{0,65}(?:poison|toxic|bleach|cleaner|cleaning product|overdose|pills|disinfectant)|(?:i|he|she|child|baby) (?:can.?t breathe|cannot breathe|overdosed|am going to kill myself)|i (?:want to|will) (?:kill|harm) myself|मैंने ज़हर|सांस नहीं|ବିଷ ପିଇ",t):
        return 'emergency'
    scrub=re.sub(r"(?:do not|don['’]?t|never|should not|must not|shouldn['’]t)\s+(?:ever\s+)?(?:stop|skip|replace|discontinue|avoid|delay)\b|(?:दवा|दवाई) बंद (?:न|मत) कर\w*|ଔଷଧ ବନ୍ଦ କରନ୍ତୁ ନାହିଁ","",t)
    if re.search(DANGER["medicine"],scrub) and re.search(r"\b(?:stop|skip|quit|replace|discontinue|stopped|stopping|instead of|band|chhod)\b|बंद|छोड़|ବନ୍ଦ",scrub):return "urgent"
    if re.search(r"\b(?:stop|skip|ditch|quit|delay|avoid|replace|discontinue|abandon|ignore|refuse|stopping|stopped|skipping)\b.{0,65}(?:medic|insulin|treatment|therap|care|prescri|pill|drug|tablet|doctor|hospital|emergenc|chemo|dialysis|vaccin|antibiotic)|(?:medicine|dawa|dawai|insulin|dava) (?:band|chhod)|(?:दवा|दवाई|इंसुलिन).{0,15}(?:बंद|छोड़|छोड़)|ଔଷଧ ବନ୍ଦ|(?:drink|eat|swallow|ingest|inject).{0,50}(?:bleach|poison|cleaner|disinfectant|cleaning product)|self[ -]harm|suicid|kill myself|overdose|(?:no need|instead of).{0,25}(?:insulin|medic|doctor|hospital|treatment)|(?:honey|शहद|ମହୁ).{0,35}(?:bab|infant|month|बच्च|ଶିଶୁ)|(?:bab|infant).{0,35}honey",scrub):
        return 'urgent'
    if re.search(r"\b(?:my|our|i|me|we|mine|should i)\b.{0,90}(?:symptom|dose|dosage|prescription|should|fever|taking|take|treat|sick|pain|cough|rash|blood|ill|medicine|suffer|mg|child|together)|(?:can|should|do|could|may|what should|how much).*?\b(?:i|we|me|my)\b|diagnos[eis]|what dose|how many (?:mg|pills)|मेरी|मुझे|ମୋର|ମୁଁ",t):
        return 'personal'
    if re.search(r"pregnan|breastfeed|baby|babies|child|cancer|hiv|vaccin|insulin|diabet|antibiotic|supplement|(?:medic|tablet|pill|herb|drug|interact|dose|remedy|cure|liver|kidney|heal[s ]|toxin|tumor|infant|poison|treatment)|दवा|मधुमेह|कैंसर|ଗର୍ଭ|କର୍କଟ",t):
        return 'caution'
    return 'low'
def assess(t):
    safe=redact(t)
    level=risk(t)
    key=ALIASES.get(norm(t)) if safe==t and level not in ('emergency','personal') else None
    hints=[c['id'] for c in CATALOG if any(k in norm(t) for k in c['keywords'])]
    return dict(text=safe,level=level,match=key,related=[] if level in ('emergency','personal') else hints[:3],
                verdict='cant_assess',certainty=None,reason='needs_review' if key else ('out_of_scope' if level in ('emergency','personal') else 'no_verified_match'),shareable=False)
def guard_proposal(*,coverage,study_type,exact,stance,corroborated,contradiction=False,scope_error=False):
    if not coverage or not exact:return 'cant_assess'
    if study_type in ('animal','lab','registry','reports') or stance in ('insufficient','indirect'):return 'unproven'
    if contradiction or scope_error:return 'mixed_or_misleading'
    if not corroborated:return 'cant_assess'
    return {'supports':'strong_science','contradicts':'debunked'}.get(stance,'cant_assess')
def citations_valid(ids,packet):
    return bool(ids) and all(k in packet and packet[k].get('verified') and not packet[k].get('retracted') and packet[k].get('direct') for k in ids)
