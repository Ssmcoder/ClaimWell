import * as ort from 'onnxruntime-web/wasm'
import { issue, startDownloads, weights } from './download'
import manifest from './weights.json'
import { packFor } from './dictation'
import type { Lang } from './shared'

async function load(lang: Lang) {
  startDownloads(1, true)
  ort.env.wasm.numThreads = 1
  const binary = await weights(
    new URL('/ort/ort-wasm-simd-threaded.wasm', location.origin),
    '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
  )
  ort.env.wasm.wasmBinary = await binary.arrayBuffer()
  // Load the pinned browser ESM directly. The package also has optional
  // Node and digit-formatting imports which are not used for dictation.
  const modulePath = '/ort/shruti-0.2.0.mjs'
  const { createShruti } = await import(/* @vite-ignore */ modulePath) as typeof import('shruti-onnx')
  const pack = packFor(lang)
  return createShruti({
    ort,
    language: pack,
    baseUrl: 'udgamlabs/Shruti-ONNX/' + pack + '/onnx-int8/',
    fetchFn(path) {
      const file = manifest.find((entry) => entry.path === path)
      if (!file) throw Error('Unrecognized speech component')
      return weights(new URL('/models/' + file.path, location.origin), file.sha256)
    },
  })
}

// Serialize phrases and reuse a ready model across completed turns with the same language pack.
let pending = Promise.resolve()
let recognizer: Awaited<ReturnType<typeof load>>
let language: Lang
self.onmessage = ({ data }) => {
  pending = pending.then(async () => {
    if (data.lang) {
      language = data.lang
      recognizer ??= await load(language)
      self.postMessage({ ready: true })
    } else if (data.samples) {
      const result = await recognizer.transcribe(data.samples, { language, beams: language === 'hi' ? 5 : 3, loops: 'cut' })
      self.postMessage({ text: result.text.trim() })
    } else if (data.end) self.postMessage({ finished: true })
  }).catch(() => {
    self.postMessage({ error: issue || 'runtime' })
    self.close()
  })
}
