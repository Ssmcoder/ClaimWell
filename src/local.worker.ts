import { assetRange } from './assetRange'
import manifest from './weights.json'
import { env, pipeline, AutoTokenizer, AutoModelForSequenceClassification } from '@huggingface/transformers'
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = '/models/'
env.useBrowserCache = false
env.useWasmCache = false

// Only published model weights and the pinned inference runtime are cached. Text, files and inference results never enter this cache.
const downloads = new Map<string, number>()
const originalFetch = env.fetch
let issue = ''
function missing() {
  issue = 'missing'
  console.warn(
    'ClaimWell model or runtime file missing (404). Run npm run build to prepare /ort/ and /models/.',
  )
}
async function weights(url: URL, sha: string) {
  const key = location.origin + '/models/by-sha256/' + sha
  let cache: Cache | undefined
  try {
    cache = await caches.open('cw-models-1')
  } catch {}
  const verify = async (bytes: Uint8Array<ArrayBuffer>) => {
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('')
    return hash === sha
  }
  const response = (bytes: Uint8Array<ArrayBuffer>) =>
    new Response(bytes, {
      headers: { 'content-length': String(bytes.length), 'content-type': 'application/octet-stream' },
    })
  try {
    const old = await cache?.match(key)
    if (old) {
      const bytes = new Uint8Array(await old.arrayBuffer())
      if (await verify(bytes)) return response(bytes)
      await cache?.delete(key)
    }
  } catch {}
  const report = (n: number) => {
    downloads.set(sha, n)
    self.postMessage({
      id: activeId,
      download: Math.round(([...downloads.values()].reduce((a, b) => a + b, 0) / 1048576) * 10) / 10,
    })
  }
  // A failed transfer retries only its current piece. Hosts that ignore Range may send the full file.
  const stride = 4 * 1024 * 1024
  let bytes: Uint8Array<ArrayBuffer> | undefined
  let offset = 0
  while (!bytes || offset < bytes.length) {
    const end = Math.min(offset + stride, bytes?.length ?? Infinity) - 1
    for (let tries = 0; ; tries++) {
      try {
        const res = await fetch(url, {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(65000),
          headers: { Range: 'bytes=' + offset + '-' + end },
        })
        if (res.status === 404) {
          missing()
          throw Error('missing')
        }
        if (res.status === 200) {
          const full = new Uint8Array(await res.arrayBuffer())
          if (full.byteLength < 1 || full.byteLength > 100000000) throw Error('Invalid asset length')
          bytes = full
          offset = full.length
          report(offset)
          break
        }
        if (res.status !== 206) throw Error('Invalid asset range')
        const range = assetRange(res.headers.get('content-range'), offset, end, bytes?.length)
        const piece = new Uint8Array(await res.arrayBuffer())
        if (piece.length !== range.length) throw Error('Incomplete asset')
        bytes ??= new Uint8Array(range.total)
        bytes.set(piece, offset)
        offset += piece.length
        report(offset)
        break
      } catch (e) {
        if (issue === 'missing') throw e
        if (tries >= 2) {
          issue = 'download'
          throw e
        }
        await new Promise((done) => setTimeout(done, 700 * (tries + 1)))
      }
    }
  }
  if (!(await verify(bytes))) {
    issue = 'integrity'
    throw Error('integrity')
  }
  try {
    await cache?.put(key, response(bytes))
  } catch {}
  return response(bytes)
}
env.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.origin)
  const file = manifest.find((m) => '/models/' + m.path === url.pathname)
  if (
    url.origin === location.origin &&
    file?.path.endsWith('.onnx') &&
    (!init?.method || init.method === 'GET')
  )
    return weights(url, file.sha256)
  const res = await originalFetch(input, init)
  if (res.status === 404 && url.origin === location.origin && /^\/(models|ort)\//.test(url.pathname))
    missing()
  return res
}
const wasm = env.backends.onnx.wasm!
wasm.wasmPaths = location.origin + '/ort/'
wasm.numThreads = 1
let speech: any,
  embed: any,
  tokenizer: any,
  model: any,
  ready = false
let activeId = 0
self.onmessage = async ({ data }) => {
  activeId = data.id
  issue = ''
  const reply = (payload: object) => self.postMessage({ ...payload, id: data.id })
  try {
    // Load the pinned runtime through the same verified, retryable path as the models.
    downloads.clear()
    if (!ready) {
      const binary = await weights(
        new URL('/ort/ort-wasm-simd-threaded.asyncify.wasm', location.origin),
        'ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec',
      )
      wasm.wasmBinary = await binary.arrayBuffer()
      ready = true
    }
    if (data.pairs) {
      const path = 'Xenova/nli-deberta-v3-xsmall'
      tokenizer ??= await AutoTokenizer.from_pretrained(path, { local_files_only: true })
      model ??= await AutoModelForSequenceClassification.from_pretrained(path, {
        dtype: 'q8',
        device: 'wasm',
        local_files_only: true,
      })
      const scores = []
      for (const { claim, text } of data.pairs.slice(0, 6)) {
        const inputs = tokenizer(text, { text_pair: claim, padding: true, truncation: true, max_length: 256 })
        const logits = (await model(inputs)).logits.tolist()[0] as number[]
        if (logits.length !== 3 || !logits.every(Number.isFinite)) throw Error('Invalid logits')
        const exp = logits.map((n) => Math.exp(n - Math.max(...logits)))
        const sum = exp.reduce((a, b) => a + b, 0)
        scores.push(exp.map((n) => n / sum)) // contradiction, entailment, neutral
      }
      reply({ scores })
    } else if (data.audio) {
      speech ??= await (pipeline as any)('automatic-speech-recognition', 'Xenova/whisper-tiny', {
        dtype: 'q8',
        device: 'wasm',
        local_files_only: true,
      })
      const res = await speech(data.audio, {
        task: 'transcribe',
        language: data.lang === 'hi' ? 'hindi' : 'english',
        return_timestamps: true,
        no_repeat_ngram_size: 3,
        chunk_length_s: 28,
        stride_length_s: 4,
      })
      if (!res.text?.trim()) return reply({ error: 'empty' })
      reply({ text: res.text, chunks: res.chunks })
    } else {
      embed ??= await (pipeline as any)('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
        dtype: 'q8',
        device: 'wasm',
        local_files_only: true,
      })
      let out = (await embed(data.texts, { pooling: 'mean', normalize: true })).tolist()
      if (data.encode) {
        reply({ vector: out[0] })
        return
      }
      let scores = out
        .slice(1)
        .map((v: number[], i: number) => ({ i, score: v.reduce((sum, x, j) => sum + x * out[0][j], 0) }))
      reply({
        matches: scores.sort((a: any, b: any) => b.score - a.score).slice(0, data.limit || 3),
      })
    }
  } catch (e) {
    reply({
      error: issue || (/onnx|wasm|webassembly|memory|backend/i.test(String(e)) ? 'runtime' : 'speech'),
    })
  }
}
