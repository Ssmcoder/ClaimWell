import {directScope,statement} from './scope'
import {TopicVideo} from './Videos'
import {useRef,useState,useEffect} from 'react'
import {Globe2,Search,ArrowUpRight,LoaderCircle,BookOpen,Sparkles,ChevronDown} from 'lucide-react'
import {external,keywords,catalog} from './checker'
import {useLanguage} from './i18n'
import {compute} from './Media'
import type {Entry} from './shared'

type RecordType='review'|'guideline'|'trial'|'observational'|'other'
type Paper={pmcid?:string,sourcePmc?:boolean,title:string,pmid:string,url:string,doi:string,journal:string,year:string,passage:string,author:string,license:string,providers:string[],type:RecordType}
type Packet={guidance?:{title:string,url:string,passage:string,overlap:number}[],records:Paper[],checked:string,providers:Record<string,string>}
type Comparison={id:string,relation:'same'|'opposite'|'unclear',relevance:number}
const newTab={target:'_blank',rel:'noopener noreferrer'}
export function compare(p:Paper,claim:string,similarity:number,scores:number[]):Comparison{
 const eligible=directScope(claim,keywords(claim),p.passage,p.type,similarity)
 const [against,forIt]=scores
 return {id:p.pmid,relevance:similarity,relation:eligible&&forIt>=.86?'same':eligible&&against>=.86?'opposite':'unclear'}
}
export function Live({claim='',note,risk='low',suggested='',grounded=false}:{claim?:string,note?:Entry,risk?:string,suggested?:string,grounded?:boolean}){
 const {tr,l,date,w}=useLanguage()
 const [q,edit]=useState(()=>note?.query||suggested||keywords(claim)),[packet,show]=useState<Packet>(),[busy,work]=useState(''),[err,fail]=useState(''),[comparisons,set]=useState<Comparison[]>([]),[count,more]=useState(4),[filter,choose]=useState('all'),[recent,sort]=useState(false)
 const [auto,enable]=useState(false)
 const [mb,download]=useState(0)
 const current=useRef(new AbortController())
 const stop=()=>{current.current.abort();work('')}
 useEffect(()=>()=>current.current.abort(),[])
 const papers=packet?.records||[]
 const original=note?catalog.find(x=>x.id===note.id)?.aliases[0]||note.title:statement(claim)
 const usable=(papers:Paper[])=>papers.filter(p=>p.passage&&p.passage.length>=48&&!/\b(protocol|in vitro|mice|rats|murine|animal model|cell lines?)\b/i.test(p.title+' '+p.passage))
 const records=usable(papers)
 const canRead=!/\?$/.test(original.trim())&&original.length>=8&&original.length<=360&&/^[\x20-\x7e’“”]+$/.test(original)
 const recordTypes={
  all:tr('All study types','सभी अध्ययन','ସବୁ ଅଧ୍ୟୟନ'),
  review:tr('Systematic review or meta-analysis','व्यवस्थित समीक्षा या मेटा-विश्लेषण','ବ୍ୟବସ୍ଥିତ ସମୀକ୍ଷା ବା ମେଟା ବିଶ୍ଳେଷଣ'),
  guideline:tr('Guideline','दिशानिर्देश','ନିର୍ଦ୍ଦେଶାବଳୀ'),
  trial:tr('Randomized trial','यादृच्छिक परीक्षण','ଯାଦୃଚ୍ଛିକ ପରୀକ୍ଷଣ'),
  observational:tr('Observational study','अवलोकन अध्ययन','ପର୍ଯ୍ୟବେକ୍ଷଣ ଅଧ୍ୟୟନ'),
  other:tr('Other publication','अन्य प्रकाशन','ଅନ୍ୟ ପ୍ରକାଶନ')
 }
 const reasons={
  review:tr('Combines multiple studies. Check differences in the groups and how consistently results agree.','कई अध्ययनों का सार। समूहों के अंतर और नतीजों की समानता जाँचें।','ଅନେକ ଅଧ୍ୟୟନର ସାର। ଗୋଷ୍ଠୀର ତଫାତ ଓ ଫଳର ମେଳ ଦେଖନ୍ତୁ।'),
  guideline:tr('Check who issued this guidance, when it was updated and who it applies to.','जारीकर्ता, तारीख और लक्षित समूह जाँचें।','ପ୍ରକାଶକ, ତାରିଖ ଓ ଲକ୍ଷ୍ୟ ଗୋଷ୍ଠୀ ଦେଖନ୍ତୁ।'),
  trial:tr('Compare both groups, the amount tested, follow-up time and side effects.','दोनों समूह, मात्रा, अवधि और दुष्प्रभाव देखें।','ଉଭୟ ଗୋଷ୍ଠୀ, ମାତ୍ରା, ଅବଧି ଓ ପାର୍ଶ୍ୱପ୍ରଭାବ ଦେଖନ୍ତୁ।'),
  observational:tr('A link may reflect other differences between groups. It cannot establish cause on its own.','समूहों के अन्य अंतर भी असर डाल सकते हैं। सिर्फ़ संबंध से कारण तय नहीं होता।','ଗୋଷ୍ଠୀର ଅନ୍ୟ ତଫାତର ପ୍ରଭାବ ଥାଇପାରେ। କେବଳ ସମ୍ପର୍କରୁ କାରଣ ଜଣାଯାଏ ନାହିଁ।'),
  other:tr('Check the design in the original. Lab results and study plans cannot establish a benefit in humans.','मूल अध्ययन देखें। प्रयोगशाला और अध्ययन योजना से लोगों में लाभ सिद्ध नहीं होता।','ମୂଳ ଅଧ୍ୟୟନ ଦେଖନ୍ତୁ। ପରୀକ୍ଷାଗାର ଓ ଯୋଜନାରୁ ମଣିଷଙ୍କ ଲାଭ ପ୍ରମାଣିତ ହୁଏ ନାହିଁ।')
 }
 function reset(){show(undefined);set([]);fail('');more(4);choose('all');sort(false)}
 async function run(){
  stop();reset()
  const ctrl=current.current=new AbortController()
  work('search')
  try{const data=await external({terms:q.trim()},ctrl.signal)
    if(!Array.isArray(data?.records)||!data.providers)throw Error()
    if(!ctrl.signal.aborted){
      show(data)
      const next=usable(data.records)
      if(auto&&canRead&&risk==='low'&&next.length)await analyze(next)
    }
  }catch(e:any){if(!ctrl.signal.aborted)fail(e.message||'offline')}
  finally{if(!ctrl.signal.aborted)work('')}
 }
 async function analyze(selected=records){
   stop();fail('');set([]);sort(false);choose('all');more(6)
   const ctrl=current.current=new AbortController()
   try{
     work('rank');download(0)
     const response=await compute({texts:[original,...selected.map(r=>r.title+'. '+r.passage)],limit:6},ctrl.signal,download)
     const matches=response.matches as {i:number,score:number}[]
     if(ctrl.signal.aborted)return
     work('read');download(0)
     const {scores}=await compute({pairs:matches.map(m=>({claim:original,text:selected[m.i].passage}))},ctrl.signal,download)
     if(!ctrl.signal.aborted)set(matches.map((m,i)=>compare(selected[m.i],original,m.score,scores[i])))
   }catch{if(!ctrl.signal.aborted)fail('model')}
   finally{if(!ctrl.signal.aborted)work('')}
 }
 const shown=papers.filter(p=>filter==='all'||p.type===filter)
 const score=(p:Paper)=>comparisons.find(c=>c.id===p.pmid)?.relevance??-2
 if(recent)shown.sort((a,b)=>Number(b.year)-Number(a.year))
 else if(comparisons.length)shown.sort((a,b)=>score(b)-score(a))
 const reviews=papers.filter(p=>p.type==='review'||p.type==='guideline').length
 const match=comparisons.filter(x=>x.relation==='same').length,against=comparisons.filter(x=>x.relation==='opposite').length
 const relation={same:tr('Possibly consistent','संभवतः सहमत','ସମ୍ଭବତଃ ସହମତ'),opposite:tr('Possible contradiction','संभवतः विरोध','ସମ୍ଭାବ୍ୟ ବିରୋଧ'),unclear:tr('Unclear or indirect','अस्पष्ट या अप्रत्यक्ष','ଅସ୍ପଷ୍ଟ ବା ପରୋକ୍ଷ')}
 const reading=match&&against
  ?tr('The excerpts point in different directions. Compare the groups, follow-up periods and outcomes before drawing a conclusion.','अंश अलग-अलग संकेत देते हैं। निष्कर्ष से पहले समूह, अवधि और परिणाम मिलाएँ।','ଅଂଶର ସଙ୍କେତ ଅଲଗା। ନିଷ୍କର୍ଷ ପୂର୍ବରୁ ଗୋଷ୍ଠୀ, ଅବଧି ଓ ଫଳ ମିଳାନ୍ତୁ।')
  :match>=2
  ?tr('Several excerpts use wording consistent with the claim. Check the linked studies for overlapping samples and missing qualifications.','कई अंश दावे से मेल खाते हैं। मूल शोध में देखें कि लोग वही तो नहीं थे या शर्तें छूटी तो नहीं।','ଅନେକ ଅଂଶ ଦାବି ସହ ମିଶୁଛି। ମୂଳ ଅଧ୍ୟୟନରେ ସମାନ ନମୁନା ବା ଛାଡ଼ିଥିବା ସର୍ତ୍ତ ଦେଖନ୍ତୁ।')
  :against>=2
  ?tr('Several excerpts challenge the claim. Read the original results to check whether they tested the same outcome.','कई अंश दावे के विपरीत हैं। देखें कि मूल शोध का परिणाम वही था या नहीं।','ଅନେକ ଅଂଶ ଦାବି ବିରୋଧରେ ଅଛି। ମୂଳ ଗବେଷଣାରେ ସେହି ଫଳ ମପାଗଲା କି ଦେଖନ୍ତୁ।')
  :tr('Too little direct agreement to draw a conclusion. Try specifying a population and a measurable outcome.','निष्कर्ष के लिए सीधा मेल अपर्याप्त है। समूह और मापने योग्य परिणाम स्पष्ट करें।','ନିଷ୍କର୍ଷ ପାଇଁ ସିଧାସଳଖ ମେଳ କମ୍। ଗୋଷ୍ଠୀ ଓ ମାପିବା ଯୋଗ୍ୟ ଫଳ ସ୍ପଷ୍ଟ କରନ୍ତୁ।')
 const guides=packet?.guidance??[]
 const available=packet&&Object.values(packet.providers).some(v=>v!=='unavailable')
 const detail=records.find(p=>comparisons.some(c=>c.id===p.pmid&&c.relation!=='unclear'))
 const guidanceOnly=!papers.length&&guides.some(g=>g.passage)
 const hasSome=match+against>0
 const finalLabel=!available?tr('Sources unavailable','स्रोत उपलब्ध नहीं','ସୂତ୍ର ଉପଲବ୍ଧ ନାହିଁ')
 :match&&against?tr('Conflicting evidence signals','परस्पर विरोधी संकेत','ବିପରୀତ ସଙ୍କେତ')
 :match>=2?tr('Some direct support in the excerpts','अंशों में कुछ सीधा समर्थन','ଅଂଶରେ କିଛି ସିଧା ସମର୍ଥନ')
 :against>=2?tr('Several passages challenge the claim','कई अंश दावे के विरुद्ध हैं','କିଛି ଅଂଶ ଦାବି ବିରୋଧରେ')
 :hasSome?tr('One relevant excerpt, no independent confirmation','एक प्रासंगिक अंश, स्वतंत्र पुष्टि नहीं','ଗୋଟିଏ ପ୍ରାସଙ୍ଗିକ ଅଂଶ, ସ୍ୱାଧୀନ ନିଶ୍ଚିତତା ନାହିଁ')
 :guidanceOnly?tr('Public guidance found, clinical evidence unresolved','जन स्वास्थ्य की जानकारी मिली, नैदानिक प्रमाण अनिर्णीत','ଜନସ୍ୱାସ୍ଥ୍ୟ ସୂଚନା ମିଳିଲା, ଡାକ୍ତରୀ ପ୍ରମାଣ ଅନିର୍ଣ୍ଣିତ')
 :!comparisons.length&&records.length&&canRead&&risk==='low'?tr('Relevant research found, comparison pending','संबंधित शोध मिला, तुलना बाकी','ସମ୍ବନ୍ଧିତ ଗବେଷଣା ମିଳିଲା, ତୁଳନା ବାକି')
 :tr('Insufficient evidence for a firm verdict','पक्के निष्कर्ष के लिए अपर्याप्त साक्ष्य','ଦୃଢ଼ ନିଷ୍କର୍ଷ ପାଇଁ ଅପର୍ଯ୍ୟାପ୍ତ ପ୍ରମାଣ')
 const explanation=!available?tr('The sources did not respond. No conclusion can be drawn.','स्रोत ने उत्तर नहीं दिया। निष्कर्ष संभव नहीं।','ସୂତ୍ର ଉତ୍ତର ଦେଲା ନାହିଁ। ନିଷ୍କର୍ଷ ସମ୍ଭବ ନୁହେଁ।')
 :comparisons.length?reading
 :risk!=='low'?tr('This topic calls for professional judgment. The articles below cannot determine what is safe for an individual.','इस विषय में विशेषज्ञ की राय चाहिए। लेख से किसी व्यक्ति की सुरक्षा तय नहीं होती।','ଏଥିପାଇଁ ବିଶେଷଜ୍ଞ ମତ ଦରକାର। ଲେଖାରୁ ବ୍ୟକ୍ତିର ସୁରକ୍ଷା ଜଣାଯାଏ ନାହିଁ।')
 :guidanceOnly?tr('Read the matched MedlinePlus information below. A topic summary alone cannot settle the specific wording.','नीचे MedlinePlus की जानकारी पढ़ें। केवल विषय के सार से दावा तय नहीं होता।','ତଳେ MedlinePlus ସୂଚନା ଦେଖନ୍ତୁ। କେବଳ ବିଷୟ ସାରରୁ ଦାବିର ନିଷ୍କର୍ଷ ହୁଏନାହିଁ।')
 :!papers.length?tr('No usable study was returned. This leaves the claim unresolved. Try the key treatment and outcome alone.','उपयोगी शोध नहीं मिला। दावा अनिर्णीत है। केवल उपाय और परिणाम खोजें।','ଉପଯୋଗୀ ଅଧ୍ୟୟନ ମିଳିଲା ନାହିଁ। ଦାବି ଅନିର୍ଣ୍ଣିତ। କେବଳ ଉପାୟ ଓ ଫଳ ଖୋଜନ୍ତୁ।')
 :!records.length?tr('Publication titles alone cannot establish the effect. Read the results and check who was included.','केवल शीर्षक से असर तय नहीं होता। नतीजे और शामिल समूह देखें।','କେବଳ ଶୀର୍ଷକରୁ ପ୍ରଭାବ ଜଣାଯାଏ ନାହିଁ। ଫଳ ଓ ଗୋଷ୍ଠୀ ଦେଖନ୍ତୁ।')
 :tr('Related research is available. Check whether the studies tested the same outcome in the same population. The passages can be compared below.','संबंधित शोध मिला। देखें कि क्या समूह और परिणाम वही हैं। नीचे अंशों की तुलना करें।','ସମ୍ବନ୍ଧିତ ଗବେଷଣା ମିଳିଲା। ସମାନ ଗୋଷ୍ଠୀ ଓ ଫଳ କି ଦେଖନ୍ତୁ। ତଳେ ଅଂଶ ତୁଳନା କରନ୍ତୁ।')
 const errText=err==='model'?tr('Local model could not run. You can still read every paper.','स्थानीय मॉडल नहीं चला। सभी शोध फिर भी पढ़ सकते हैं।','ସ୍ଥାନୀୟ ମଡେଲ ଚାଲିଲା ନାହିଁ। ସବୁ ଗବେଷଣା ପଢ଼ିପାରିବେ।'):err==='invalid'?tr('Use up to 12 general English keywords. Remove personal words, punctuation and search operators.','12 तक सामान्य अंग्रेज़ी शब्द दें। निजी जानकारी, विराम चिह्न और खोज ऑपरेटर हटाएँ।','୧୨ଟି ପର୍ଯ୍ୟନ୍ତ ସାଧାରଣ ଇଂରାଜୀ ଶବ୍ଦ ଦିଅନ୍ତୁ। ନିଜ ତଥ୍ୟ, ବିରାମ ଚିହ୍ନ ଓ ସର୍ଚ୍ଚ ଅପରେଟର ହଟାନ୍ତୁ।'):err==='limit'?tr('Search limit reached. Try again in a minute.','एक मिनट बाद फिर कोशिश करें।','ଏକ ମିନିଟ୍ ପରେ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'):tr('Search unavailable. Try again later.','खोज उपलब्ध नहीं। बाद में प्रयास करें।','ଖୋଜା ଉପଲବ୍ଧ ନାହିଁ। ପରେ ଚେଷ୍ଟା କରନ୍ତୁ।')
 return <section className="research live">
 <h3><Globe2/>{tr('Live medical research','नया चिकित्सा शोध','ସଦ୍ୟ ଡାକ୍ତରୀ ଗବେଷଣା')}</h3>
 <p>{tr('Check the English keywords and remove names. Search sends only these terms to PubMed, PubMed Central, MedlinePlus and Europe PMC through ClaimWell.','अंग्रेज़ी शब्द जाँचें और नाम हटाएँ। खोजने पर केवल ये शब्द ClaimWell द्वारा PubMed, PubMed Central, MedlinePlus और Europe PMC को भेजे जाते हैं।','ଇଂରାଜୀ ଶବ୍ଦ ଦେଖି ନାମ ହଟାନ୍ତୁ। ଖୋଜିଲେ କେବଳ ଏହି ଶବ୍ଦ ClaimWell ମାଧ୍ୟମରେ PubMed, PubMed Central, MedlinePlus ଓ Europe PMC କୁ ଯାଏ।')}</p>
 {!note&&<TopicVideo terms={q}/>}
 {claim&&canRead&&risk==='low'&&<label className="includeAI"><input type="checkbox" checked={auto} disabled={!!busy} onChange={e=>enable(e.target.checked)}/><span>{tr('Include on-device AI comparison','डिवाइस पर एआई तुलना भी करें','ଏହି ଯନ୍ତ୍ରରେ ଏଆଇ ତୁଳନା କରନ୍ତୁ')}<small>{tr('Up to 6 eligible passages · around 150 MB the first time','6 तक योग्य अंश · पहली बार करीब 150 MB','୬ଟି ପର୍ଯ୍ୟନ୍ତ ଯୋଗ୍ୟ ଅଂଶ · ପ୍ରଥମେ ପ୍ରାୟ ୧୫୦ MB')}</small></span></label>}
 <form className="row" onSubmit={e=>{e.preventDefault();if(!busy&&q.trim())run()}}>
 <input className="terms" aria-label={tr('Research keywords','खोज शब्द','ଖୋଜା ଶବ୍ଦ')} placeholder={tr('e.g. ginger nausea','जैसे ginger nausea','ଯେପରି ginger nausea')} value={q} autoComplete="off" spellCheck="false" maxLength={90} onChange={e=>{reset();edit(e.target.value)}} disabled={!!busy}/>
 {busy?<button key="stop" type="button" onClick={stop}><LoaderCircle className="spin"/>{w('Cancel')}</button>:<button key="submit" type="submit" disabled={q.trim().length<2} className="primary"><Search/>{tr('Search studies','शोध खोजें','ଗବେଷଣା ଖୋଜନ୍ତୁ')}</button>}
 </form>
 {busy&&<p role="status">{busy==='search'?tr('Checking publication records…','प्रकाशन जाँच रहे हैं…','ପ୍ରକାଶନ ଯାଞ୍ଚ ହେଉଛି…'):busy==='rank'?'MiniLM · '+tr('Finding relevant passages…','अंश खोज रहे हैं…','ଅଂଶ ଖୋଜାଯାଉଛି…'):'DeBERTa · '+tr('Comparing passages…','अंशों की तुलना…','ଅଂଶ ତୁଳନା ହେଉଛି…')} {busy!=='search'&&mb>0&&<b>{mb} MB</b>}</p>}
 {err&&<p role="alert" className="error">{errText}</p>}
 {packet&&<>
 <div className="provider" role="status">{Object.entries(packet.providers).map(([provider,state])=><span key={provider} className={state==='ok'?'ok':'gap'}>{provider} · {state==='ok'?tr('Connected','जुड़ा','ସଂଯୁକ୍ତ'):state==='empty'?tr('No records','कुछ नहीं मिला','କିଛି ମିଳିଲା ନାହିଁ'):tr('Unavailable','अनुपलब्ध','ଅନୁପଲବ୍ଧ')}</span>)}<small>{date(packet.checked)}</small></div>
 {claim&&!note&&!grounded&&<div className="synthesis" aria-live="polite">
 <span className="eyebrow">{tr('Conclusion from this search','इस खोज का निष्कर्ष','ଏହି ଖୋଜାର ନିଷ୍କର୍ଷ')}</span>
 <h3>{finalLabel}</h3><p>{explanation}</p>
 {detail&&<details open={l==='en'}><summary>{tr('A result to check in context','संदर्भ सहित जाँचने योग्य नतीजा','ସନ୍ଦର୍ଭ ସହ ଦେଖିବା ଫଳ')} · {recordTypes[detail.type]}</summary>
 <blockquote lang="en">{detail.passage}</blockquote><small>{detail.author} · {detail.license.toUpperCase()} · <a {...newTab} href={detail.url}>PMID {detail.pmid} ↗</a></small></details>}
 {!!comparisons.length&&<div className="row ids">{comparisons.filter(c=>c.relation!=='unclear').map(c=><a key={c.id} href={'https://pubmed.ncbi.nlm.nih.gov/'+c.id+'/'} {...newTab}>{relation[c.relation]} · PMID {c.id} ↗</a>)}</div>}
 </div>}
 {!!guides.length&&<div className="guidance"><h4>{tr('Public health guidance','जन स्वास्थ्य के स्रोत','ଜନସ୍ୱାସ୍ଥ୍ୟ ସୂତ୍ର')} · MedlinePlus.gov</h4>
 {guides.map(x=><div key={x.url}><a {...newTab} className="pubLink" lang="en" href={x.url}>{x.title}<ArrowUpRight/></a>
 {x.passage&&<details open={l==='en'}><summary>{tr('Original excerpt','मूल अंग्रेज़ी अंश','ମୂଳ ଇଂରାଜୀ ଅଂଶ')}</summary><blockquote lang="en">{x.passage}</blockquote></details>}</div>)}</div>}
 {!papers.length?guides.length?null:<p>{tr('No usable records returned. Try fewer terms. A failed search cannot disprove a claim.','उपयोगी शोध नहीं मिला। कम शब्द आज़माएँ। विफल खोज से दावा गलत सिद्ध नहीं होता।','ଉପଯୋଗୀ ଗବେଷଣା ମିଳିଲା ନାହିଁ। କମ୍ ଶବ୍ଦ ଦିଅନ୍ତୁ। ବିଫଳ ଖୋଜାରୁ ଦାବି ଭୁଲ ପ୍ରମାଣ ହୁଏ ନାହିଁ।')}</p>:<>
 <div className="digest">
 <h4>{papers.length} {tr('unique records','अलग प्रकाशन','ଭିନ୍ନ ପ୍ରକାଶନ')} · {reviews} {tr('reviews or guidelines','समीक्षाएँ या दिशानिर्देश','ସମୀକ୍ଷା ବା ନିର୍ଦ୍ଦେଶାବଳୀ')}</h4>
 <p>{tr('Study counts cannot settle a claim. Check the population and outcome, read the whole paper and check for updates on PubMed.','सिर्फ़ संख्या से निष्कर्ष न निकालें। समूह और परिणाम जाँचें, पूरा शोध पढ़ें और PubMed पर नए सुधार देखें।','କେବଳ ସଂଖ୍ୟାରୁ ନିଷ୍କର୍ଷ ନିଅନ୍ତୁ ନାହିଁ। ଗୋଷ୍ଠୀ ଓ ଫଳ ଦେଖନ୍ତୁ, ପୂରା ଗବେଷଣା ପଢ଼ନ୍ତୁ ଓ PubMed ରେ ସଂଶୋଧନ ଦେଖନ୍ତୁ।')}</p>
 {claim&&canRead&&records.length>0&&risk==='low'&&!comparisons.length&&!busy&&<>
 <button className="soft" disabled={!!busy} onClick={()=>analyze()}><Sparkles/>{tr('Compare passages with AI','एआई से अंश मिलाएँ','ଏଆଇ ସହ ଅଂଶ ମିଳାନ୍ତୁ')}</button>
 <small>MiniLM + DeBERTa · {tr('On device, English only, up to 6 open extracts. First use downloads about 150 MB.','इसी डिवाइस पर 6 तक खुले अंग्रेज़ी अंश। पहली बार लगभग 150 MB डाउनलोड।','ଏହି ଯନ୍ତ୍ରରେ ୬ଟି ଯାଏଁ ଖୋଲା ଇଂରାଜୀ ଅଂଶ। ପ୍ରଥମ ଥର ପ୍ରାୟ ୧୫୦ MB ଡାଉନଲୋଡ୍।')}</small></>}
 {claim&&(!canRead||risk!=='low'||!records.length)&&<small>{tr('AI needs a short, general English statement and reusable extracts. Phrase questions as statements. Higher-risk claims need professional review.','एआई के लिए प्रश्न की जगह छोटा सामान्य अंग्रेज़ी कथन और उपयोग योग्य सार चाहिए। जोखिम भरे दावों पर विशेषज्ञ समीक्षा ज़रूरी है।','ଏଆଇ ପାଇଁ ପ୍ରଶ୍ନ ବଦଳରେ ଛୋଟ ସାଧାରଣ ଇଂରାଜୀ ବାକ୍ୟ ଓ ବ୍ୟବହାରଯୋଗ୍ୟ ସାର ଦରକାର। ବିପଦପୂର୍ଣ୍ଣ ଦାବି ପାଇଁ ବିଶେଷଜ୍ଞ ସମୀକ୍ଷା ଦରକାର।')}</small>}
 {!!comparisons.length&&<div className="comparison" role="status">
 <strong>{tr('AI reading of selected passages','चुने अंशों की एआई तुलना','ବଛା ଅଂଶର ଏଆଇ ତୁଳନା')}</strong>
 {(grounded||note)&&<p>{reading}</p>}
 <details><summary>{tr('Compared statement','तुलना का कथन','ତୁଳନାର ବାକ୍ୟ')}</summary><p lang="en">“{original}”</p></details>
 {relation.same} · {match}<br/>{relation.opposite} · {against}<br/>{relation.unclear} · {comparisons.length-match-against}
 <small>{tr('These labels compare wording. One sentence can omit limits, harms or the comparator. No clinical verdict follows.','ये संकेत शब्दों की तुलना करते हैं। एक वाक्य में सीमाएँ, नुकसान या तुलना छूट सकती है। चिकित्सकीय निष्कर्ष नहीं निकाला जा सकता।','ଏହା ଶବ୍ଦର ତୁଳନା। ଗୋଟିଏ ବାକ୍ୟରେ ସୀମା, କ୍ଷତି ବା ତୁଳନା ଛାଡ଼ି ହୋଇପାରେ। ଡାକ୍ତରୀ ନିଷ୍କର୍ଷ ହୁଏ ନାହିଁ।')}</small></div>}
 </div>
 <div className="between filters"><select aria-label={recordTypes.all} value={filter} onChange={e=>{choose(e.target.value);more(4)}}>{Object.entries(recordTypes).filter(([k])=>k==='all'||papers.some(p=>p.type===k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
 <button aria-pressed={recent} onClick={()=>sort(!recent)}>{tr('Newest first','नवीनतम पहले','ନୂଆ ଆଗେ')}<ChevronDown/></button></div>
 {shown.slice(0,count).map(p=>{
 const ai=comparisons.find(c=>c.id===p.pmid)
 const detail=<><a className="studyTitle" lang="en" href={p.url} {...newTab}>{p.title}<ArrowUpRight/></a>
 <small>{p.journal} · {p.providers.join(' + ')}</small>
 {p.passage&&<><blockquote lang="en">{p.passage}</blockquote><small>{p.author} · {p.sourcePmc?<a href={'https://pmc.ncbi.nlm.nih.gov/articles/'+p.pmcid+'/'} {...newTab}>PubMed Central</a>:<a href={'https://europepmc.org/article/MED/'+p.pmid} {...newTab}>Europe PMC</a>} · <a href={p.license.startsWith('cc by')?'https://creativecommons.org/licenses/by/'+(p.license.endsWith('3.0')?'3.0':'4.0')+'/':'https://creativecommons.org/publicdomain/zero/1.0/'} {...newTab}>{p.license.toUpperCase()}</a></small></>}</>
 return <article key={p.pmid} className="record">
 <div className="between"><b>{p.year} · {recordTypes[p.type]}</b>{ai&&<span className="pill">{relation[ai.relation]}</span>}</div>
 {l==='en'?detail:<details><summary>{tr('Original publication','मूल अंग्रेज़ी प्रकाशन देखें','ମୂଳ ଇଂରାଜୀ ପ୍ରକାଶନ ଦେଖନ୍ତୁ')}</summary>{detail}</details>}
 <p>{reasons[p.type]}</p>
 <div className="row ids"><a href={p.url} {...newTab}>PMID {p.pmid}<ArrowUpRight/></a>{p.doi&&<a {...newTab} href={'https://doi.org/'+p.doi}>DOI {p.doi}<ArrowUpRight/></a>}</div>
 </article>})}
 {count<shown.length&&<button className="soft" onClick={()=>more(count+5)}>{tr('Show more studies','और शोध देखें','ଆଉ ଗବେଷଣା ଦେଖନ୍ତୁ')} ({shown.length-count})</button>}
 </>}
 <details><summary><BookOpen/>{tr('Check other sources','अन्य स्रोत जाँचें','ଅନ୍ୟ ସୂତ୍ର ଦେଖନ୍ତୁ')}</summary><p>{tr('Trial listings describe research plans. Medicine labels explain approved uses and warnings. Each link sends the same search terms to its publisher.','परीक्षण सूची में शोध योजना है। दवा लेबल में स्वीकृत उपयोग और चेतावनी हैं। लिंक खोलने पर वही शब्द साइट को जाते हैं।','ପରୀକ୍ଷଣ ତାଲିକାରେ ଯୋଜନା ଅଛି। ଔଷଧ ଲେବେଲରେ ଅନୁମୋଦିତ ବ୍ୟବହାର ଓ ଚେତାବନୀ ଅଛି। ଲିଙ୍କ୍ ଖୋଲିଲେ ସେହି ଶବ୍ଦ ସାଇଟ୍‌କୁ ଯାଏ।')}</p>
 <div className="row ids">{[['ClinicalTrials.gov','https://clinicaltrials.gov/search?term='],['DailyMed','https://dailymed.nlm.nih.gov/dailymed/search.cfm?query='],['Cochrane','https://www.cochrane.org/search/site/'],['PubMed','https://pubmed.ncbi.nlm.nih.gov/?term=']].map(([name,url])=><a key={name} {...newTab} href={url+encodeURIComponent(q.trim())}>{name}<ArrowUpRight/></a>)}</div></details>
 </>}
 </section>
}
