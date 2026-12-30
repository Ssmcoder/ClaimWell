// The file picker can supply a blank MIME type, especially on phones.
// Infer a playback type from the container, never from a file extension alone.
export function mediaType(head: string, declared: string, video: boolean) {
  const type = declared.toLowerCase().split(';')[0].trim()
  const generic = !type || type === 'application/octet-stream' || type === 'application/ogg'
  if (!generic && !/^(audio|video)\//.test(type)) return ''
  const fallback = video ? 'video/' : 'audio/'
  let mime = ''
  if (head.slice(4, 8) === 'ftyp') mime = fallback + 'mp4'
  else if (head.startsWith('\x1aE\xdf\xa3')) mime = fallback + 'webm'
  else if (head.startsWith('OggS')) mime = 'audio/ogg'
  else if (head.startsWith('RIFF') && head.slice(8, 12) === 'WAVE') mime = 'audio/wav'
  else if (head.startsWith('fLaC')) mime = 'audio/flac'
  else if (head.startsWith('ID3') || (head.charCodeAt(0) === 255 && (head.charCodeAt(1) & 224) === 224))
    mime = 'audio/mpeg'
  return mime && (generic ? mime : declared)
}
export async function decodeSpeech(input: File, signal: AbortSignal) {
  const ctx = new AudioContext()
  try {
    const decoded = await ctx.decodeAudioData(await input.arrayBuffer())
    if (!Number.isFinite(decoded.duration) || !decoded.length || !decoded.numberOfChannels)
      throw Error('decode')
    if (decoded.duration > 120) throw Error('duration')
    signal.throwIfAborted()
    const mono = new Float32Array(decoded.length)
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const channel = decoded.getChannelData(c)
      for (let i = 0; i < mono.length; i++) mono[i] += channel[i] / decoded.numberOfChannels
    }
    if (decoded.sampleRate === 16000) return mono
    try {
      const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000)
      const src = offline.createBufferSource()
      src.buffer = offline.createBuffer(1, mono.length, decoded.sampleRate)
      src.buffer.copyToChannel(mono, 0)
      src.connect(offline.destination)
      src.start()
      return (await offline.startRendering()).getChannelData(0).slice()
    } catch {
      throw Error('resample')
    }
  } finally {
    await ctx.close().catch(() => {})
  }
}
