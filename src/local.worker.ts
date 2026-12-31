import { issue, missing, weights, startDownloads } from './download'
import manifest from './weights.json'
import { env, pipeline, AutoTokenizer, AutoModelForSequenceClassification } from '@huggingface/transformers'
env.allowRemoteModels = false
env.allowLocalModels = true
env.localModelPath = '/models/'
env.useBrowserCache = false
env.useWasmCache = false

const originalFetch = env.fetch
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
let embed: any,
  tokenizer: any,
  model: any,
  ready = false
self.onmessage = async ({ data }) => {
  startDownloads(data.id)
  const reply = (payload: object) => self.postMessage({ ...payload, id: data.id })
  try {
    // Load the pinned runtime through the same verified, retryable path as the models.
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
      error: issue || (/onnx|wasm|webassembly|memory|backend/i.test(String(e)) ? 'runtime' : 'inference'),
    })
  }
}
