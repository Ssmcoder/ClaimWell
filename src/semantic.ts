// Normalized MiniLM vectors are shipped in a separate, content-checked int8 file.
// Runtime compares word vectors to independent sentence vectors and to topic labels.
type Group={id:string,phrases:number[]}
type Model={words:Record<string,number>,groups:Group[],labels:number[],hash:string,count:number}
export type Topic={name:string,url:string,score:number}
export type Match={id:string,score:number,eligible:boolean}
type Row={id:string,slots:string[][]}
const stop=new Set('a an the of or have with if taking are at can as is it do does did really will has help helps that on in i when would should using use your you from many every how for to by people true my regularly still than too much going push daily taking eating everyday'.split(' '))
const pieces=(v:string)=>(v.toLowerCase().match(/[a-z][a-z0-9]*/g)||[]).filter(x=>!stop.has(x))
function roots(w:string){return w.replace(/ies$/,'y').replace(/(?:es|ing|ed|s)$/,'').replace(/e$/,'')}
export function clean(v:string){
 return v.toLowerCase().normalize('NFKC').replace(/^(?:i heard |i read |i saw |people say |is it true )(?:that )?/,'').replace(/[–—-]/g,' ').replace(/\bvit(?:amin)?\s*c\b/g,'ascorbic acid').replace(/\b(?:bp|b p)\b/g,'blood pressure').replace(/\b(?:strolls?|strolling)\b/g,'walking').replace(/\b(?:cardiac|cardiovascular)\b/g,'heart').replace(/\bsniffles\b/g,'colds').replace(/\bmmr\b/g,'vaccines').replace(/\bacv\b/g,'apple cider vinegar').replace(/\bibs\b/g,'irritable bowel syndrome').replace(/\basd\b/g,'autism').replace(/\bjetlag\b/g,'jet lag').replace(/[^a-z0-9]+/g,' ').trim()
}
const counter=/\b(?:not|no|none|cannot|can t|won t|isn t|don t|doesn t|doesnt|never|neither|without|unlikely|ineffective|fails?|lack|myth|false|opposite|except|unless|rather|instead|unrelated|disprove|negligible|little|hardly|nor|zero|only|guarantee\w*|everyone|always|permanent\w*|instantly|everybody|all|100|completely|solely|replace\w*|vs|versus|more than|less than)\b/
function safe(row:Row,v:string){
 const s=clean(v),id=row.id
 if(/\b(?:hardly|won t|didn t|isnt|doesn t|aren t|aren't|untrue|cannot|doubt|lie|lack|avoidance|falsehood|ineffectiv\w*)\b/.test(s))return false
 if(/\b(?:no|not|never)\b/i.test(v)||v.length>180||/[^\x20-\x7e’“”–—]/.test(v)||counter.test(s)||/[\d%]/.test(s.replace(/\btype 2\b/g,'').replace(id==='sleep'?/\b7 hours\b/:/^$/,''))||/\b(mg|ml|mcg|grams?|pills? daily|babies|infants?|teens?|newborn|elderly|pregnan\w*|children|kids?|toddler|patients?|chemotherapy|surgery|seniors?|postoperative|breastfeeding)\b/.test(id==='ginger'?s.replace(/\bpregnan\w*/g,''):s))return false
 // Both entities and the relation must be expressed. Do not borrow a conclusion for a reversed direction.
 const tokens=s.split(' ').map(roots)
 const slots=row.slots.map((group,role)=>group.map(p=>clean(p).split(' ').filter(w=>!stop.has(w)||(role===1&&/^helps?$/.test(w))).map(roots)).filter(t=>t.length))
 const positions=slots.map(group=>group.filter(g=>g.every(t=>tokens.includes(t))).map(g=>tokens.indexOf(g[0])))
 if(id==='salt'&&/\b(linked to|associated with|cause|raise|increase|push up)\b/.test(s))positions[1].push(1)
 if(id==='hydration'&&/\bhelps?\b/.test(s))positions[1].push(1)
 if(positions.some(p=>!p.length)||Math.min(...positions[0])>=Math.max(...positions[2]))return false
 if(id==='salt'&&/\b(?:can|does|is) (?:sodium|salt) (?:help|good|prevent)/.test(s))return false
 if(/\b(?:reduce|lower|less|avoid|limit|stop|quit|prevent|preventing|decrease|cut|reduce|stopping|quitting|reducing|reduces|lessening|low|stopped|avoid|lowering)\b/.test(tokens.slice(0,Math.min(...positions[0])).join(' ')))return false
 const allowed=new Set([...slots.flat(2),...Array.from(stop).map(roots),...'often daily regularly make keep having actually eating consuming taking using drinking help may might can could more also much us our good at least too really body exercise week everyday healthy regularly better frequent someone risk chances chance contracting getting catching get give person causes cause connection linked between known make lead give about day habit protect consumption intake food foods claim say reduce lower high large eating help some improve benefits prevent general'.split(' ').map(roots)])
 if(tokens.some(t=>!allowed.has(t)))return false
 if(['salt','vaccines','smoking'].includes(id)&&/\b(reduce\w*|less|lower\w*|decreas\w*|prevent\w*|protect\w*|cuts?|quit\w*|stopp\w*|avoid\w*)\b/.test(s))return false
 if(id==='salt'&&/\b(low|reduce|limiting|limit|less|cutting)\b/.test(s))return false
 if(['garlic','ginger','melatonin','peppermint','handwashing','walking'].includes(id)&&/\b(cures?|heals?|cause[sd]?|rais\w*|worsen\w*|eliminat\w*|bad|revers\w*)\b/.test(s))return false
 if(['vitamin-c','antibiotics','flu'].includes(id)&&/\b(shorten\w*|duration|sever\w*|symptoms?|faster|days?|treating symptoms|after|reduces severity)\b/.test(s))return false
 if(id==='ginger'&&!/\b(morning sickness|pregnan\w*)\b/.test(s))return false
 if(id==='sleep'&&!/\b(seven|7)\b/.test(s))return false
 if(id==='walking'&&/\b(cure|prevent|reduce|disease|attack|stroke|heart failure)\w*/.test(s))return false
 return true
}
export function makeIndex(index:Model,topics:string[][],bytes:Int8Array,shapes:Row[]){
 const D=384,inv=new Float32Array(index.count)
 if(index.count*D!==bytes.length||index.labels.length!==topics.length||shapes.some((r,i)=>r.id!==index.groups[i]?.id))throw Error('Invalid vector index')
 for(let i=0;i<inv.length;i++){let n=0;for(let j=0;j<D;j++)n+=bytes[i*D+j]**2;inv[i]=1/Math.sqrt(n||1)}
 const mappings=new Map<string,string>()
 for(const word of Object.keys(index.words))mappings.set(roots(word),word)
 const ids=(text:string)=>[...new Set(pieces(clean(text).replace(/\bpush(?:es)? up\b/g,'raises')).map(token=>index.words[token]??index.words[mappings.get(roots(token))||'']).filter(x=>Number.isInteger(x)))]
 function embed(text:string){
  const v=new Float32Array(D)
  const found=ids(text)
  for(const i of found)for(let j=0;j<D;j++)v[j]+=bytes[i*D+j]*inv[i]
  let sq=0;for(let j=0;j<D;j++)sq+=v[j]*v[j];const norm=Math.sqrt(sq)||1
  for(let j=0;j<D;j++)v[j]/=norm
  return v
 }
 function score(v:ArrayLike<number>,i:number){let n=0;for(let j=0;j<D;j++)n+=v[j]*bytes[i*D+j];return n*inv[i]}
 function lookup(text:string,encoded?:number[]){
  const v=encoded||embed(text)
  const ranked=index.groups.map((g,k)=>{
    const sims=g.phrases.map(i=>score(v,i)).sort((a,b)=>b-a)
    const top=sims.slice(0,3),strength=top.length?top.reduce((a,b)=>a+b,0)/top.length:0
    return {id:g.id,score:strength,eligible:strength>=(encoded ? .62:.39)&&!!shapes[k]&&safe(shapes[k],text)}
  }).sort((a,b)=>b.score-a.score)
  const found=ranked.length>=2&&ranked[0].eligible&&ranked[0].score-ranked[1].score>.025?ranked[0].id:undefined
  const tokens=new Set(pieces(clean(text)).map(roots))
  const related=topics.map(([name,url,...aliases],i)=>{
    const similarity=score(v,index.labels[i])
    const exact=[name,...aliases].map(term=>pieces(clean(term))).filter(w=>w.length>0&&w.every(t=>tokens.has(roots(t))))
    const max=Math.max(0,...exact.map(w=>w.length))
    const direct=max>0
    const opposite=(name==='Low Blood Pressure'&&!/\b(hypotension|low blood pressure)\b/.test(clean(text)))||(name==='High Blood Pressure'&&/\b(low blood pressure|hypotension)\b/.test(clean(text)))
    const unrelated=/^blood$|^burns$|^alcohol/i.test(name)&&!clean(text).split(' ').includes(name.toLowerCase())
    return {name,url,score:similarity+(direct ? .15*max:0)-(opposite||unrelated?2:0),direct:direct&&!unrelated&&!opposite}
  }).filter(a=>a.score>0&&(a.direct||a.score>(encoded ? .72:.71))).sort((a,b)=>b.score-a.score).slice(0,3)
  return {ranked:ranked.slice(0,3),found,related}
 }
 return {lookup}
}
let pending:Promise<ReturnType<typeof makeIndex>>|undefined
export function indexForBrowser(shapes:Row[]){
 if(pending)return pending
 const signal=AbortSignal.timeout(9000)
 const read=async (file:string)=>{const r=await fetch('/semantic/'+file,{credentials:'omit',referrerPolicy:'no-referrer',signal});if(!r.ok)throw Error();return r}
 pending=Promise.all([read('index.json').then(r=>r.json()),read('topics.json').then(r=>r.json()),read('mini.bin').then(r=>r.arrayBuffer())]).then(async ([index,topics,buffer])=>{
   const sum=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('')
   if(index.hash!==sum)throw Error('Vector checksum')
   return makeIndex(index,topics.topics,new Int8Array(buffer),shapes)
 }).catch(e=>{pending=undefined;throw e})
 return pending
}
