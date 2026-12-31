import {mkdirSync,copyFileSync,readdirSync,existsSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
for(const f of JSON.parse(readFileSync('public/models/manifest.json'))){
 const dest='public/models/'+f.path
 if(!existsSync(dest)&&existsSync('dist/models/'+f.path)){
   mkdirSync(dest.substring(0,dest.lastIndexOf('/')),{recursive:true})
   copyFileSync('dist/models/'+f.path,dest)
 }
 if(!existsSync(dest)){
   if(!(f.repo==='udgamlabs/Shruti-ONNX'||/^Xenova\/[\w-]+$/.test(f.repo))||!f.path.startsWith(f.repo+'/')||f.path.includes('..')||!/^[a-f0-9]{40}$/.test(f.revision))throw Error('Invalid model path')
   const url='https://huggingface.co/'+f.repo+'/resolve/'+f.revision+'/'+f.path.slice(f.repo.length+1)
   for(let attempt=0;attempt<4;attempt++){
     try{
       const res=await fetch(url,{signal:AbortSignal.timeout(120000)})
       if(!res.ok)throw Error('Model host returned '+res.status)
       const bytes=new Uint8Array(await res.arrayBuffer())
       if(createHash('sha256').update(bytes).digest('hex')!==f.sha256)throw Error('Invalid checksum')
       mkdirSync(dest.substring(0,dest.lastIndexOf('/')),{recursive:true})
       writeFileSync(dest,bytes)
       break
     }catch(e){
       if(attempt===3)throw Error(f.path+': '+e.message)
       await new Promise(resolve=>setTimeout(resolve,1500*(attempt+1)))
     }
   }
 }
 if(createHash('sha256').update(readFileSync(dest)).digest('hex')!==f.sha256)throw Error('Invalid model checksum for '+f.path)
}
const copy=(src,name)=>{mkdirSync('public/'+name.split('/')[0],{recursive:true});copyFileSync('node_modules/'+src,'public/'+name)}
copy('@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2','font/dm.woff2')
copy('tesseract.js/dist/worker.min.js','ocr/worker.min.js')
for(const f of readdirSync('node_modules/tesseract.js-core'))if(f.endsWith('lstm.wasm.js'))copy('tesseract.js-core/'+f,'ocr/'+f)
for(const code of ['eng','hin','ori'])copy('@tesseract.js-data/'+code+'/4.0.0_best_int/'+code+'.traineddata.gz','ocr/'+code+'.traineddata.gz')
for(const f of readdirSync('node_modules/onnxruntime-web/dist'))if(f.match(/^ort-wasm-simd-threaded\.asyncify\.(mjs|wasm)$/))copy('onnxruntime-web/dist/'+f,'ort/'+f)
const runtimeSHA=createHash('sha256').update(readFileSync('public/ort/ort-wasm-simd-threaded.asyncify.wasm')).digest('hex')
if(!readFileSync('src/local.worker.ts','utf8').includes("'"+runtimeSHA+"'"))throw Error('Unrecognized WebAssembly runtime. Verify the pinned version before release.')

copy('shruti-onnx/index.mjs','ort/shruti-0.2.0.mjs')
copy('shruti-onnx/LICENSE','ort/shruti-LICENSE.txt')
const voiceWasm='ort-wasm-simd-threaded.wasm'
copy('onnxruntime-web/dist/'+voiceWasm,'ort/'+voiceWasm)
const voiceSHA=createHash('sha256').update(readFileSync('public/ort/'+voiceWasm)).digest('hex')
if(!readFileSync('src/voice.worker.ts','utf8').includes("'"+voiceSHA+"'"))throw Error('Unrecognized voice runtime.')
