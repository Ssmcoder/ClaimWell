// A high model score on its own cannot make an excerpt directly relevant.
// Require the endpoint, intervention and subject in the actual quoted text.
function roots(s:string){return s.toLowerCase().match(/[a-z]{3,}/g)?.map(w=>w.replace(/(ing|ed|s)$/,''))||[]}
export function directScope(claim:string,concepts:string,passage:string,kind:string,similarity:number){
 if(/\b\w+\s*\+\s*[a-z]|\bin combination with\b|\bcombined with\b|\badded to\b|\badjunct\b|\bco-intervention/i.test(passage))return false
 if(!['trial','review','guideline'].includes(kind)||!(similarity>=.44))return false
 if(/\d|\b(always|everyone|never|guarantee|completely|instantly|cures?|safe|harmless|only|all|every)\b/i.test(claim))return false
 const words=new Set(roots(concepts)),text=new Set(roots(passage))
 if(words.size<2||[...words].some(w=>!text.has(w)))return false
 const nutrient=claim.match(/\bvitamin\s+([a-z])\b/i)?.[0]
 if(nutrient&&!passage.toLowerCase().includes(nutrient.toLowerCase()))return false
 if(/\b(background|objective|hypothesis|propos\w*|suggested|aim\w*|investigat\w*|in vitro|animal\w*|might|unclear|protocol|designed|rationale)\b/i.test(passage))return false
 if(/\b(prevent|protect|avoid|incidence)\w*/i.test(claim)&&!/\b(prevent\w*|incidence|occurrence|onset|risk of (?:acquiring|developing))\b/i.test(passage))return false
 if(/\b(duration|shorten|days|length)\w*/i.test(claim)&&!/\b(duration|shorten\w*|days|length)\b/i.test(passage))return false
 if(/\bcauses?\b/i.test(claim)&&!/\bcaus(?:al|ed|es|ation)\b/i.test(passage))return false
 const narrow=/\b(?:infants?|children|adolescents?|pregnan\w*|postoperative|chemotherapy|hospitalized|mice|athletes?|smokers?|deficien\w*|subgroup|high[- ]dose)\b/gi
 const population=(v:string)=>[...new Set(v.toLowerCase().match(narrow)||[])].sort().join(' ')
 if(population(passage)!==population(claim))return false
 return /\b(?:found|observed|showed|reduc\w*|decreas\w*|increas\w*|improv\w*|significant\w*|compared|lowered|effective|ineffective|did not|no effect|no difference|benefit\w*)\b/i.test(passage)
}

// Convert simple affirmative yes/no questions to a proposition for comparison.
// Leave compound, negative, personal and open questions unscored.
export function statement(raw:string){
 const q=raw.trim().replace(/[.?]+$/,'').trim()
 if(/^(what|when|why|where|who|which|how|should|could|will|would|has|have|may)\b/i.test(q)||/\b(or|and|but|not|neither|never|cannot|without)\b|n['’]t\b|[?;]/i.test(q))return ''
 const m=q.match(/^(do|does|can)\s+(.{1,80}?)\s+(help|work|lower|boost|improve|reduce|prevent|protect|ease|change|increase|raise|affect|cause|treat|support|make|damage|lead|relieve|reverse|cure)\s+(.+)$/i)
 if(m)return m[2]+' '+(m[1].toLowerCase()==='can'?'can ':'')+m[3]+(m[1].toLowerCase()==='does'?'s':'')+' '+m[4]
 if(/^(is|are|do|does|can|did)\b/i.test(q)||raw.trim().endsWith('?'))return ''
 return q
}
