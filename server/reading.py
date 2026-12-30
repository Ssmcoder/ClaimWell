"""Small, conservative relation extractor. Never return restricted abstract text."""
import re

ACTIONS={
    'down':r'reduc(?:e[sd]?|ing)|lower(?:s|ed|ing)?|decreas(?:e[sd]?|ing)|reliev(?:e[sd]?|ing)|alleviat(?:e[sd]?|ing)',
    'up':r'rais(?:e[sd]?|ing)|increas(?:e[sd]?|ing)|elevat(?:e[sd]?|ing)',
    'better':r'improv(?:e[sd]?|ing)|enhanc(?:e[sd]?|ing)',
    'prevent':r'prevent(?:s|ed|ing)?',
    'cause':r'caus(?:e[sd]?|ing)',
}
VERB=re.compile(r'\b('+'|'.join('(?P<'+k+'>'+v+')' for k,v in ACTIONS.items())+r')\b')
HEDGE=re.compile(r'\b(?:unclear|may|might|could|possible|can|low certainty|low quality|potential(?:ly)?|uncertain|insufficient|weak|suggest\w*|limited|inadequate|mixed|inconclusive|inconsistent|preliminary|modest|heterogene\w*|quality of evidence was low|further|cautio\w*)\b')
BAD=re.compile(r'\b(?:in vitro|mice|cells?|rat|rats|animals?|protocol|pilot|editorial|case report|preclinical|murine|animal model|preprint|in silico|withdrawn|correction|retract\w*|erratum|systematic review protocol)\b')
NARROW=re.compile(r'\b(?:pregnan\w*|postpartum|breastfeed\w*|women|men|older|elderly|postmenopausal|athletes?|boys|girls|patients?|children|child|youth|pediatric|paediatric|adolescent\w*|infants?|chemotherapy|postoperative|preoperative|hospitalized|subjects? with|adults? with|among|hypertensive|smokers?|diabetic|chronic|subgroup|overweight|obese|deficien\w*|high dose|low dose|with a history)\b')
def normalize(text):
    return ' '.join(re.sub('[^a-z0-9 ]',' ',text.casefold()).split())

def findings(abstract,title,q):
    """Recognize a result only when subject, direction and endpoint are adjacent.
    Search terms are in submitted order. Reject population and intervention drift.
    """
    full=normalize(title+' '+abstract)
    if not abstract or BAD.search(full) or len(q)>94:return []
    scoped=bool(NARROW.search(full))
    terms=normalize(q).split()
    if not 2<=len(terms)<=7:return []
    found=[]
    for s in re.split(r'(?<=[.!?])\s+|[\n;]',abstract):
        if not s.endswith('.') or len(s)>480:continue
        line=normalize(s)
        if re.search(r'\b(?:combined|combination|alongside|together with|added to|adjunct|versus|animals?|unlike|instead of|contrary|assess\w* whether|hypothes\w*)\b',line):continue
        # Negative or null results do not prove the reverse effect.
        if re.search(r'\b(?:did not|does not|no significant|no evidence|was not|could not|failed to|didn t|doesn t)\b',line):
            for cut in range(1,len(terms)):
                if ' '.join(terms[:cut]) in line and ' '.join(terms[cut:]) in line:
                    for verb in VERB.finditer(line):
                        found.append({'split':cut,'effect':next(k for k in ACTIONS if verb[k]),'strength':'null'})
            continue
        # A narrowly directed result with a qualification may justify "possible".
        # Keep uncertainty and never promote this path to a true/false verdict.
        if not re.search(r'\b(?:without|no|never|not|neither|or|only|and|nor|cannot|unlikely|insufficient|caused|combined|combination|induced|adjunct|protocol|objective|aim\w*|unknown|if|whether|possible risk|failed|lack|unrelated|risk|association|associated|unclear|conflicting|prevented|didn|doesn|vs|reduction of|inadequate|adverse)\b',line) and '+' not in s:
            for cut in range(1,len(terms)):
                start=re.escape(' '.join(terms[:cut]))
                end=re.escape(' '.join(terms[cut:]))
                form=re.search(r'(?:^|(?:evidence |found |suggest(?:s|ing)? |conclusion[s]? |showed |demonstrated |indicate[s]? |reported )(?:that )?)(?:daily |regular )?'+start+r' (?:supplementation |intake |training |use |interventions? )?(?:may |might |could |can |appears to |is likely to |probably |potentially |significantly |help[s]? |to |modestly |effectively |slightly |be moderately more effective than a control intervention for )*(?P<verb>'+VERB.pattern+r') (?:the |severity of |symptoms of |levels of |mean |subjective |perceived |self reported |systolic |diastolic )*'+end+r'(?:$| (?:symptoms?|levels?|score[s]?|in |at |after |by |compared |quality|among |sbp|dbp|duration|outcomes?|more |than |significantly|md |with |compared to |when ))',line[:560])
                if form and not re.search(r'\b(?:insufficient|no evidence|inconclusive|unclear|no significant|further trials are necessary|not significant)\b',full):
                    found.append({'split':cut,'effect':next(k for k in ACTIONS if form[k]),'strength':'limited'})
        if re.search(r'\b(?:versus|vs|or|and|but|although|however|except|combination|plus|combined|added|including|adjunct|whether|aim\w*|investigat\w*|hypothes\w*|objective|background|design|methods|without|non|fail\w*|not only|harm\w*|lack\w*|risk of|associated|would|unlikely|unable|neither|nor|possibly|question|previous\w*|revers\w*|controvers\w*)\b',line) or '+' in s:continue
        matches=list(VERB.finditer(line))
        if len(matches)!=1:continue
        m=matches[0]
        before=line[:m.start()].strip()
        after=line[m.end():].strip()
        for split in range(1,len(terms)):
            subject=' '.join(terms[:split])
            endpoint=' '.join(terms[split:])
            left=re.fullmatch(r'(?:(?:results|we|the|this|review|analysis|findings|conclusion|conclusions|showed|found|that|demonstrated|pooled|evidence|suggests|indicate|use|of|daily|regular|an|a|systematic|meta) )*'+re.escape(subject)+r'(?: (?:intake|supplementation|consumption|can|may|could|might|did|do|does|not|significantly|also|has|have|effectively|substantially|markedly|modestly|consistently))*',before)
            if not left or not re.fullmatch(r'(?:the |average |mean )?'+re.escape(endpoint)+r'(?: (?:scores?|levels?|in adults|compared (?:with|to) placebo|significantly|in healthy adults))*',after):
                # Limited matches can inform an explanation, never an affirmative result.
                if not re.fullmatch(r'.*\b'+re.escape(subject)+r' (?:\w+ ){0,3}(?:(?:may|can|could|might|significantly|help|to) )*',before+' '):continue
                if not re.match(r'^(?:(?:the|symptoms of|levels of|perceived|mean|self reported|systolic|diastolic|severity of) )*'+re.escape(endpoint)+r'\b',after):continue
                if re.search(r'\b(?:no|not|little|fails?|prevent|against|induced|related|associated|unrelated|side|adverse|risk|negative)\b',line):continue
                found.append({'split':split,'effect':next(k for k in ACTIONS if m[k]),'strength':'limited'})
                continue
            effect=next(k for k in ACTIONS if m[k])
            quality='limited' if scoped or HEDGE.search(full) or ' not ' in ' '+before+' ' or re.search(r'\b(?:no|not|didn t|doesn t)\b',full) else 'direct'
            if ' not ' in ' '+before+' ' or re.search(r'\bno\b',before):continue
            found.append({'split':split,'effect':effect,'strength':quality})
    return sorted(found,key=lambda x:0 if x['strength']=='null' else 1 if x['strength']=='direct' else 2)[:6]
