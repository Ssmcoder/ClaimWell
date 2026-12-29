// A high model score on its own cannot make an excerpt directly relevant.
// Require the endpoint, intervention and subject in the actual quoted text.
function roots(s:string){return s.toLowerCase().match(/[a-z]{3,}/g)?.map(w=>w.replace(/(ing|ed|s)$/,''))||[]}
export function directScope(claim:string,concepts:string,passage:string,kind:string,similarity:number){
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
