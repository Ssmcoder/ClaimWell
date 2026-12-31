declare module 'shruti-onnx' {
  type SpeechLanguage = 'en' | 'hi' | 'or'
  export function createShruti(options: {
    ort: typeof import('onnxruntime-web/wasm')
    language: 'hi' | 'or'
    baseUrl: string
    fetchFn: (path: string) => Promise<Response>
  }): Promise<{
    transcribe(samples: Float32Array, options: {
      language: SpeechLanguage
      beams: number
      loops: 'cut'
    }): Promise<{ text: string }>
  }>
}
