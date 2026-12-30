// Regenerate only from public data, never from reader submissions.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pipeline,env} from '@huggingface/transformers'
const read=f=>JSON.parse(readFileSync(f,'utf8'))
const {topics}=read('public/semantic/topics.json'),shapes=read('src/shapes.json')
const repo='Xenova/all-MiniLM-L6-v2'
for(const f of read('public/models/manifest.json').filter(x=>x.repo===repo)){
 if(createHash('sha256').update(readFileSync('public/models/'+f.path)).digest('hex')!==f.sha256)throw Error('Verify MiniLM weights before building')
}
env.allowRemoteModels=false
env.localModelPath='./public/models/'
const encoder=await pipeline('feature-extraction',repo,{device:'cpu',dtype:'q8',local_files_only:true,session_options:{intraOpNumThreads:4,interOpNumThreads:1}})
const unique=new Map(),strings=[]
function index(text){
 const key=text.toLowerCase().trim()
 if(!unique.has(key)){unique.set(key,strings.length);strings.push(key)}
 return unique.get(key)
}
const groups=shapes.map(({id,slots})=>{
 // These are retrieval prompts, not facts. Limit the cross product deterministically.
 const ids=new Set()
 for(let k=0;k<48;k++){
  const [a,b,c]=slots
  const line=[a[k%a.length],b[(Math.floor(k/a.length)+k)%b.length],c[(Math.floor(k/b.length)+k*3)%c.length]].join(' ')
  ids.add(index([line,'is it true that '+line+'?','people say '+line,'does research show that '+line+'?'][k%4]))
 }
 return {id,phrases:[...ids]}
})
const labels=topics.map(([title,,...aliases])=>index([title,...aliases.slice(0,2)].join(' / ')))
const extras='prevention pressure muscles sleep tired fat gain belly lose weight foods foods remedy home cure treatment causes disease effect benefit health harmful better worse prevent improves effective manage symptom daily reduce risk breakfast cancer cold heart help drinking eating lower increase reduce broken protect naturally avoid protect bad good healthy weakness treatment sugar high low headache migraine anxiety drink herbal pill harms relief damage infection fruit milk juice build evening sick catches immunity flu medicine recovery tablets severe longer increased lowering raises lowers'
const terms=new Set((strings.join(' ')+' '+topics.flat().filter(s=>!s.includes('://')).join(' ')+' '+extras).toLowerCase().match(/[a-z][a-z0-9]{2,}/g))
const words=Object.fromEntries([...terms].sort().map(t=>[t,index(t)]))
const bytes=Buffer.alloc(strings.length*384)
console.log({prototypes:groups.reduce((n,g)=>n+g.phrases.length,0),labels:labels.length,words:terms.size,vectors:strings.length})
// Bucket by sequence length to minimize padding.
const order=strings.map((_,i)=>i).sort((i,j)=>strings[i].length-strings[j].length)
for(let n=0;n<order.length;n+=32){
 const slice=order.slice(n,n+32)
 const vec=await encoder(slice.map(i=>strings[i]),{pooling:'mean',normalize:true})
 for(let i=0;i<slice.length;i++)for(let j=0;j<384;j++){
   const v=vec.data[384*i+j]
   if(!Number.isFinite(v))throw Error('Invalid embedding')
   bytes.writeInt8(Math.max(-127,Math.min(127,Math.round(v*456))),384*slice[i]+j)
 }
 if(n%1280===0)console.log('Embedded',n+slice.length)
}
const hash=createHash('sha256').update(bytes).digest('hex')
writeFileSync('public/semantic/mini.bin',bytes)
writeFileSync('public/semantic/index.json',JSON.stringify({repo,hash,groups,labels,words,count:strings.length})+'\n')
console.log('Index',bytes.length,hash)
await encoder.dispose()
