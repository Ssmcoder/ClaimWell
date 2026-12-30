import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,BookOpen,LoaderCircle,ScanSearch,Sparkles} from 'lucide-react'
import {Live} from './Live'
import {SourceNote} from './Evidence'
import {compute} from './Media'
import {useLanguage} from './i18n'
import {indexForBrowser} from './semantic'
import {keywords} from './checker'
import type {Library,Result} from './shared'
import shapes from './shapes.json'
import briefs from './briefs.json'

type Hit=ReturnType<Awaited<ReturnType<typeof indexForBrowser>>['lookup']>
const answers:Record<string,{url:string,source:string,q:string,answers:string[],checked:string}>=briefs
const newTab={target:'_blank',rel:'noreferrer noopener'}
type Props={result:Result,lib:Library,saved:string[],save:(s:string)=>void,reload:()=>void}
export function Resolution({result:r,lib,saved,save,reload}:Props){
 const {l,tr,date}=useLanguage()
 const [hit,update]=useState<Hit>(),[busy,stage]=useState('local'),[failed,fail]=useState(false),[skip,reject]=useState(false),[mb,download]=useState(0)
 const ctrl=useRef(new AbortController())
 const typed=r.text.trim(),raw=keywords(typed)
 const input=/[ऀ-ॿ଀-୿]/u.test(typed)?raw:typed
 useEffect(()=>{
   let active=true
   indexForBrowser(shapes).then(x=>{if(active)update(x.lookup(input))}).catch(()=>{if(active)fail(true)}).finally(()=>{if(active)stage('')})
   return()=>{active=false;ctrl.current.abort()}
 },[input])
 async function deep(){
   const run=ctrl.current=new AbortController()
   fail(false);stage('deep');download(0)
   try{
    const related=await indexForBrowser(shapes)
    const out=await compute({texts:[input],encode:true},run.signal,download)
    if(!run.signal.aborted){update(related.lookup(input,out.vector));reject(false);stage('done')}
   }catch{if(!run.signal.aborted){fail(true);stage('')}}
 }
 const id=skip||input!==typed?'':(hit?.found||'')
 const article=lib.entries.find(e=>e.id===id)
 const brief=answers[id]
 const fresh=brief&&(Date.now()-Date.parse(brief.checked))<90*86400000
 const matched=!!article||!!fresh
 const loading=busy==='local'||busy==='deep'
 const top=hit?.ranked[0]
 const hint=top&&top.score>.40?lib.entries.find(e=>e.id===top.id):null
 if(busy==='local')return <p role="status"><LoaderCircle className="spin"/> {tr('Checking meaning…','अर्थ जाँच रहे हैं…','ଅର୍ଥ ଯାଞ୍ଚ ଚାଲିଛି…')}</p>
 return <>
 {matched?<><div className="matchline"><span><ScanSearch/>{tr('Matched by meaning','अर्थ से मिलान','ଅର୍ଥ ଅନୁସାରେ ମେଳ')}</span>
 <button className="link" onClick={()=>reject(true)}>{tr('Different meaning?','अर्थ अलग है?','ଅର୍ଥ ଅଲଗା କି?')}</button></div>
 {article?<SourceNote entry={article} lib={lib} saved={saved} save={save} reload={reload} compact/>:<div className="bottomline-note">
 <h2>{tr('What the evidence says','साक्ष्य क्या बताते हैं','ପ୍ରମାଣ କଣ କହେ')}</h2>
 <p className="answer">{brief.answers[l==='en'?0:l==='hi'?1:2]}</p>
 <a className="pubLink" {...newTab} href={brief.url}><BookOpen/> {brief.source} · {date(brief.checked)} <ArrowUpRight/></a>
 </div>}
 </>:<>
 <div className="unresolved">
 <h2>{tr('Check the evidence for this claim','इस दावे के साक्ष्य जाँचें','ଏହି ଦାବିର ପ୍ରମାଣ ଦେଖନ୍ତୁ')}</h2>
 <p>{tr('The wording needs a closer look. Confirm the keywords below to get a conclusion based on live sources.','इस कथन पर और जाँच चाहिए। ताज़ा स्रोतों पर आधारित निष्कर्ष के लिए नीचे दिए शब्द जाँचें।','ଏହି ବାକ୍ୟ ପାଇଁ ଅଧିକ ଯାଞ୍ଚ ଦରକାର। ସଦ୍ୟ ସୂତ୍ରରୁ ନିଷ୍କର୍ଷ ପାଇଁ ତଳେ ଥିବା ଶବ୍ଦ ଦେଖନ୍ତୁ।')}</p>
 {hint&&!skip&&<a className="pubLink" href={'#note/'+hint.id}>{tr('Related question','संबंधित सवाल','ସମ୍ବନ୍ଧିତ ପ୍ରଶ୍ନ')} · {l==='en'?hint.title:hint[l]} ↗</a>}
 </div>
 {hit&&input&&input.length<=380&&busy!=='done'&&!skip&&<div className="deep">
 {loading?<button className="soft" onClick={()=>{ctrl.current.abort();stage('')}}><LoaderCircle className="spin"/>{tr('Cancel','रद्द करें','ବାତିଲ')} {mb>0&&mb+' MB'}</button>:
 <button className="link" onClick={deep}><Sparkles/>{tr('Refine meaning with MiniLM','MiniLM से अर्थ और जाँचें','MiniLM ସହ ଅର୍ଥ ଯାଞ୍ଚ କରନ୍ତୁ')}</button>}
 <small>{tr('Optional on-device English model · about 52 MB on first use.','वैकल्पिक अंग्रेज़ी मॉडल · पहली बार करीब 52 MB।','ଇଚ୍ଛାଧୀନ ଇଂରାଜୀ ମଡେଲ · ପ୍ରଥମେ ପ୍ରାୟ ୫୨ MB।')}</small>
 </div>}
 {busy==='done'&&<small>{tr('Full sentence checked. No matching conclusion passed the scope checks.','पूरा वाक्य जाँचा। मेल खाता निष्कर्ष नहीं मिला।','ପୂରା ବାକ୍ୟ ଯାଞ୍ଚ ହେଲା। ମେଳ ଥିବା ନିଷ୍କର୍ଷ ମିଳିଲା ନାହିଁ।')}</small>}
 </>}
 {failed&&<p role="status">{tr('The local model is unavailable. Live research is still available.','स्थानीय मॉडल उपलब्ध नहीं। ऑनलाइन शोध कर सकते हैं।','ସ୍ଥାନୀୟ ମଡେଲ ଉପଲବ୍ଧ ନାହିଁ। ଅନଲାଇନ ଗବେଷଣା କରିପାରିବେ।')}</p>}
 <Live key={id} note={article} claim={typed} risk={r.level} suggested={brief?.q} grounded={matched}/>
 {!!hit?.related.length&&<details className="similar"><summary>{tr('Related topics from MedlinePlus.gov','MedlinePlus.gov के संबंधित विषय','MedlinePlus.gov ର ସମ୍ବନ୍ଧିତ ବିଷୟ')}</summary>
 <small>{tr('English reference topics. A similar subject may have a different outcome.','अंग्रेज़ी संदर्भ। मिलते विषय का परिणाम अलग हो सकता है।','ଇଂରାଜୀ ସନ୍ଦର୍ଭ। ସମାନ ବିଷୟର ଫଳ ଭିନ୍ନ ହୋଇପାରେ।')}</small>
 {hit.related.map(t=><a className="pubLink" {...newTab} key={t.url} href={t.url} lang="en">{t.name}<ArrowUpRight/></a>)}</details>}
 </>
}
