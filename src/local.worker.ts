import {env,pipeline,AutoTokenizer,AutoModelForSequenceClassification} from '@huggingface/transformers'
env.allowRemoteModels=false
env.allowLocalModels=true
env.localModelPath='/models/'
env.useBrowserCache=false
env.useWasmCache=false
const wasm=env.backends.onnx.wasm!
wasm.wasmPaths=location.origin+'/ort/'
wasm.numThreads=1
let speech:any, embed:any
self.onmessage=async({data})=>{
try{
if(data.pairs){
 const path='Xenova/nli-deberta-v3-xsmall'
 const tokenizer=await AutoTokenizer.from_pretrained(path,{local_files_only:true})
 const model=await AutoModelForSequenceClassification.from_pretrained(path,{dtype:'q8',device:'wasm',local_files_only:true})
 const scores=[]
 for(const {claim,text} of data.pairs.slice(0,6)){
  const inputs=tokenizer(text,{text_pair:claim,padding:true,truncation:true,max_length:256})
  const logits=(await model(inputs)).logits.tolist()[0] as number[]
  if(logits.length!==3||!logits.every(Number.isFinite))throw Error('Invalid logits')
  const exp=logits.map(n=>Math.exp(n-Math.max(...logits)))
  const sum=exp.reduce((a,b)=>a+b,0)
  scores.push(exp.map(n=>n/sum)) // contradiction, entailment, neutral
 }
 self.postMessage({scores})
}else if(data.audio){
speech??=await (pipeline as any)('automatic-speech-recognition','Xenova/whisper-tiny',{dtype:'q8',device:'wasm',local_files_only:true})
const res=await speech(data.audio,{task:'transcribe',language:data.lang==='hi'?'hindi':'english',return_timestamps:true,chunk_length_s:28,stride_length_s:4})
self.postMessage({text:res.text,chunks:res.chunks})
}else{
embed??=await (pipeline as any)('feature-extraction','Xenova/all-MiniLM-L6-v2',{dtype:'q8',device:'wasm',local_files_only:true})
let out=(await embed(data.texts,{pooling:'mean',normalize:true})).tolist()
let scores=out.slice(1).map((v:number[],i:number)=>({i,score:v.reduce((sum,x,j)=>sum+x*out[0][j],0)}))
self.postMessage({matches:scores.sort((a:any,b:any)=>b.score-a.score).slice(0,data.limit||3)})}
}catch(e){self.postMessage({error:String(e).slice(0,220)})}
}
