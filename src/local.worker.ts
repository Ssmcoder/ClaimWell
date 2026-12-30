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
        if (res.status === 200) {
          const full = new Uint8Array(await res.arrayBuffer())
          if (full.byteLength < 1 || full.byteLength > 100000000) throw Error('Invalid asset length')
          bytes = full
          offset = full.length
          report(offset)
          break
        }
        const header = res.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/)
        if (
          res.status !== 206 ||
          !header ||
          +header[1] !== offset ||
          +header[3] > 100000000 ||
          +header[2] !== Math.min(end, +header[3] - 1)
        )
          throw Error('Invalid asset range')
        const piece = new Uint8Array(await res.arrayBuffer())
        bytes ??= new Uint8Array(+header[3])
        if (bytes.length !== +header[3] || !piece.length || piece.length !== +header[2] - offset + 1)
          throw Error('Incomplete asset')
        bytes.set(piece, offset)
        offset += piece.length
        report(offset)
        break
      } catch (e) {
        if (tries >= 2) throw e
        await new Promise((done) => setTimeout(done, 700 * (tries + 1)))
      }
    }
  }
  if (!(await verify(bytes))) throw Error('Model failed integrity check')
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
  return originalFetch(input, init)
}
const wasm = env.backends.onnx.wasm!
wasm.wasmPaths = location.origin + '/ort/'
wasm.numThreads = 1
let speech: any,
  embed: any,
  tokenizer: any,
  model: any,
  ready = false
self.onmessage = async ({ data }) => {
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
      self.postMessage({ scores })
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
        chunk_length_s: 28,
        stride_length_s: 4,
      })
      self.postMessage({ text: res.text, chunks: res.chunks })
    } else {
      embed ??= await (pipeline as any)('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
        dtype: 'q8',
        device: 'wasm',
        local_files_only: true,
      })
      let out = (await embed(data.texts, { pooling: 'mean', normalize: true })).tolist()
      if (data.encode) {
        self.postMessage({ vector: out[0] })
        return
      }
      let scores = out
        .slice(1)
        .map((v: number[], i: number) => ({ i, score: v.reduce((sum, x, j) => sum + x * out[0][j], 0) }))
      self.postMessage({
        matches: scores.sort((a: any, b: any) => b.score - a.score).slice(0, data.limit || 3),
      })
    }
  } catch (e) {
    self.postMessage({ error: String(e).slice(0, 220) })
  }
}
