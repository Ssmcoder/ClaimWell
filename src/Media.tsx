import { useState, useRef, useEffect } from 'react'
import { UploadCloud, RotateCw, ScanText, Volume2, LoaderCircle, Trash2 } from 'lucide-react'
import { Capture } from './Capture'
import { useLanguage, words } from './i18n'
import type { Lang } from './shared'
import { compute } from './compute'
export { compute } from './compute'
import { mediaType, decodeSpeech } from './audio'
const messages: Record<string, string> = {
  duration: 'Choose a clip under two minutes.',
  decode: 'Cannot decode the audio track. Try a WAV, MP3 or a video with supported audio.',
  resample: 'This browser could not convert the sound to 16 kHz. Try another browser.',
  missing: 'Missing model files (404). Reload the app. For local development, run npm run build.',
  download: 'The model download was incomplete. Check your connection and retry.',
  integrity: 'The downloaded model failed verification and was blocked. Reload to try again.',
  runtime: 'The local AI engine (ONNX/WebAssembly) could not start. Close other tabs or try another browser.',
  timeout: 'Transcription timed out. Use a shorter clip.',
  empty: 'No speech recognized. Check the spoken language and try a clearer recording.',
  speech: 'Audio transcription failed on this device. Try a shorter clip or paste the transcript.',
  worker: 'The local AI engine (ONNX/WebAssembly) could not start. Close other tabs or try another browser.',
}
type Props = {
  mode: number
  lang: Lang
  onRead: (s: string) => void
  onBusy: (b: boolean) => void
  shared?: File
  onSharedUsed?: () => void
}
export function Media({ mode, lang, onRead, shared, onSharedUsed, onBusy }: Props) {
  const w = words(lang)
  const { tr } = useLanguage()
  const [locked, lock] = useState(false),
    [speech, speak] = useState(lang === 'hi' ? 'hi' : 'en')
  const selection = useRef(0)
  useEffect(() => {
    if (shared && mode === 2) {
      select(shared)
      onSharedUsed?.()
    }
  }, [shared])
  const [file, set] = useState<File>(),
    [preview, url] = useState(''),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(''),
    [rot, turn] = useState(0),
    [boxes, mask] = useState<number[][]>([]),
    [crop, clip] = useState<number[]>(),
    [tool, toolSet] = useState('Hide'),
    [chunks, chunk] = useState<any[]>([])
  const board = useRef<HTMLCanvasElement>(null),
    player = useRef<HTMLMediaElement | null>(null),
    start = useRef<number[]>([]),
    controller = useRef(new AbortController()),
    ocr = useRef<any>(null)
  const image = mode === 2,
    video = mode === 4
  const [mb, download] = useState(0)
  useEffect(() => {
    onBusy(locked || !!busy)
    return () => onBusy(false)
  }, [locked, busy, onBusy])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  useEffect(
    () => () => {
      selection.current++
      controller.current.abort()
      ocr.current?.terminate()
    },
    [],
  )
  function cancel() {
    controller.current.abort()
    ocr.current?.terminate()
    ocr.current = null
    setBusy('')
  }
  function clear() {
    selection.current++
    cancel()
    fail('')
    url('')
    set(undefined)
    mask([])
    clip(undefined)
    turn(0)
    chunk([])
    onRead('')
  }
  async function select(f: File, auto = false) {
    if (!f) return
    clear()
    const token = selection.current
    if (f.size > 1024 * 1024 * (image ? 8 : 20) || f.size < 12) {
      fail('Use a file within the size limit.')
      return
    }
    let bytes = new Uint8Array(await f.slice(0, 36).arrayBuffer()),
      head = Array.from(bytes, (b) => String.fromCharCode(b)).join('')
    const kind = head.startsWith('\x89PNG\r\n\x1a\n')
      ? 'png'
      : head.startsWith('\xff\xd8\xff')
        ? 'jpeg'
        : head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP'
          ? 'webp'
          : ''
    if (image) {
      if (!kind || f.type !== 'image/' + kind) {
        fail('Select a valid PNG, JPEG or WebP screenshot.')
        return
      }
      if (kind !== 'jpeg' && /acTL|ANIM/.test(new TextDecoder('latin1').decode(await f.arrayBuffer()))) {
        fail('Animated images are not supported.')
        return
      }
      try {
        const b = await createImageBitmap(f)
        const ok = b.width * b.height <= 16000000
        b.close()
        if (!ok) throw Error()
      } catch {
        fail('Invalid image or over 16 megapixels.')
        return
      }
    } else {
      const mime = mediaType(head, f.type, video)
      if (!mime) {
        fail('Use a supported audio or video file.')
        return
      }
      if (mime !== f.type) f = new File([f], f.name, { type: mime })
    }
    if (token !== selection.current) return
    set(f)
    const address = URL.createObjectURL(f)
    url(address)
    if (auto) void read(false, f)
  }
  useEffect(() => {
    if (!image || !preview) return
    let img = new Image()
    img.onload = () => {
      let c = board.current
      if (!c) return
      const swapped = rot % 180 !== 0
      c.width = swapped ? img.height : img.width
      c.height = swapped ? img.width : img.height
      const x = c.getContext('2d')!
      x.save()
      x.translate(c.width / 2, c.height / 2)
      x.rotate((rot * Math.PI) / 180)
      x.drawImage(img, -img.width / 2, -img.height / 2)
      x.restore()
      x.fillStyle = '#132526'
      boxes.forEach(([a, b, w, h]) => x.fillRect(a, b, w, h))
      if (crop) {
        x.strokeStyle = '#00806a'
        x.lineWidth = Math.max(2, c.width / 250)
        x.strokeRect(crop[0], crop[1], crop[2], crop[3])
      }
    }
    img.src = preview
    return () => {
      img.onload = null
    }
  }, [preview, rot, boxes, crop])
  function pos(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = e.currentTarget,
      b = c.getBoundingClientRect()
    return [
      Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * c.width,
      Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)) * c.height,
    ]
  }
  async function read(frame = false, input = file) {
    if (!input) return
    const ctrl = new AbortController()
    controller.current = ctrl
    fail('')
    download(0)
    try {
      let text = ''
      if (image || frame) {
        setBusy('Reading image locally…')
        const { createWorker } = await import('tesseract.js')
        const base = location.origin + '/ocr'
        const worker = await createWorker(lang === 'or' ? 'ori+eng' : lang === 'hi' ? 'hin+eng' : 'eng', 1, {
          workerPath: base + '/worker.min.js',
          langPath: base,
          corePath: base,
          workerBlobURL: false,
          cacheMethod: 'none',
        })
        ocr.current = worker
        if (ctrl.signal.aborted) {
          worker.terminate()
          return
        }
        const rectangle = crop
          ? {
              left: Math.floor(crop[0]),
              top: Math.floor(crop[1]),
              width: Math.floor(crop[2]),
              height: Math.floor(crop[3]),
            }
          : undefined
        let surface = board.current
        if (frame) {
          const movie = player.current as HTMLVideoElement | null
          if (!movie) throw Error()
          movie.pause()
          if (!movie.videoWidth || movie.videoWidth * movie.videoHeight > 16000000) throw Error()
          surface = document.createElement('canvas')
          surface.width = movie.videoWidth
          surface.height = movie.videoHeight
          surface.getContext('2d')!.drawImage(movie, 0, 0)
        }
        const out = await worker.recognize(surface!, rectangle ? { rectangle } : {})
        text = out.data.text
        await worker.terminate()
        ocr.current = null
      } else {
        setBusy('Transcribing on this device…')
        chunk([])
        if (ctrl.signal.aborted) return
        const audio = await decodeSpeech(input, ctrl.signal)
        if (ctrl.signal.aborted) return
        if (!audio.some((x) => Math.abs(x) > 0.007)) throw Error('No audible speech detected.')
        const out = await compute({ audio, lang: speech }, ctrl.signal, download, [audio.buffer])
        text = out.text
        if (!ctrl.signal.aborted)
          chunk((out.chunks || []).filter((c: any) => Number.isFinite(c.timestamp?.[0])))
      }
      if (ctrl.signal.aborted) return
      if (!text.trim() || text.length > 16000) throw Error('No usable text. Try a smaller passage.')
      onRead(text.trim())
    } catch (e: any) {
      ocr.current?.terminate()
      ocr.current = null
      if (!ctrl.signal.aborted)
        fail(
          messages[e?.message] ||
            (e?.message?.startsWith('No ')
              ? e.message
              : image || frame
                ? 'Could not read this file locally. Paste the wording instead.'
                : messages.decode),
        )
    } finally {
      if (!ctrl.signal.aborted) setBusy('')
    }
  }
  return (
    <div className="media">
      {!image && (
        <>
          <div className="speechChoice">
            <label>
              {tr('Spoken language', 'बोली गई भाषा', 'କଥିତ ଭାଷା')}{' '}
              <select disabled={!!busy || locked} value={speech} onChange={(e) => speak(e.target.value)}>
                <option value="en">{tr('English', 'अंग्रेज़ी', 'ଇଂରାଜୀ')}</option>
                <option value="hi">{tr('Hindi', 'हिन्दी', 'ହିନ୍ଦୀ')}</option>
              </select>
            </label>
            <small>
              {tr(
                'Up to 2 minutes · 20 MB · Processed on this device',
                '2 मिनट तक · 20 MB · इसी डिवाइस पर',
                '୨ ମିନିଟ ପର୍ଯ୍ୟନ୍ତ · ୨୦ MB · ଏହି ଡିଭାଇସରେ',
              )}
            </small>
          </div>
          {!file && (
            <Capture
              video={video}
              lock={(value) => {
                lock(value)
                if (value) fail('')
              }}
              receive={(f) => {
                void select(f, true)
              }}
              onText={(text) => {
                fail('')
                onRead(text)
              }}
            />
          )}
        </>
      )}
      {locked ? null : !file ? (
        <label
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            select(e.dataTransfer.files[0])
          }}
        >
          <UploadCloud />
          <strong>
            {w(
              image
                ? 'Choose or drop a screenshot'
                : video
                  ? 'Choose or drop a short video'
                  : 'Choose or drop a voice note',
            )}
          </strong>
          <small>
            {image
              ? w('PNG, JPEG or WebP · 8 MB maximum · Text only, no medical scans')
              : tr('Browser-supported formats', 'ब्राउज़र द्वारा समर्थित फ़ॉर्मेट', 'ବ୍ରାଉଜର ସମର୍ଥିତ ଫର୍ମାଟ')}
          </small>
          <input
            className="sr"
            type="file"
            accept={
              image
                ? 'image/png,image/jpeg,image/webp'
                : 'audio/*,video/*,.wav,.mp3,.m4a,.mp4,.mov,.webm,.ogg,.flac'
            }
            onChange={(e) => select(e.target.files![0])}
          />
        </label>
      ) : (
        <>
          <div className="between">
            <b>
              {image
                ? w('Drag over a region to hide it or choose a crop.')
                : tr(
                    'Check names, numbers and words like “not” in the transcript.',
                    'टेक्स्ट में नाम, अंक और “नहीं” जैसे शब्द जाँचें।',
                    'ଲେଖାରେ ନାମ, ସଂଖ୍ୟା ଓ “ନାହିଁ” ଭଳି ଶବ୍ଦ ଯାଞ୍ଚ କରନ୍ତୁ।',
                  )}
            </b>
            <button onClick={clear}>
              <Trash2 /> {w('Remove')}
            </button>
          </div>
          {image ? (
            <>
              <canvas
                ref={board}
                onPointerDown={(e) => {
                  start.current = pos(e)
                  e.currentTarget.setPointerCapture(e.pointerId)
                }}
                onPointerUp={(e) => {
                  const [x, y] = start.current,
                    [a, b] = pos(e),
                    rect = [Math.min(a, x), Math.min(b, y), Math.abs(a - x), Math.abs(b - y)]
                  if (rect[2] > 5 && rect[3] > 5) tool === 'Hide' ? mask([...boxes, rect]) : clip(rect)
                }}
              />
              <div className="row">
                {['Hide', 'Crop'].map((k) => (
                  <button key={k} aria-pressed={k === tool} onClick={() => toolSet(k)}>
                    {w(k)}
                  </button>
                ))}
                <button
                  onClick={() => {
                    clip(undefined)
                    mask([])
                  }}
                >
                  {w('Reset')}
                </button>
                <button disabled={boxes.length > 0 || !!crop} onClick={() => turn(rot + 90)}>
                  <RotateCw />
                  {w('Rotate')}
                </button>
              </div>
            </>
          ) : video && file.type.startsWith('video/') ? (
            <video
              ref={(node) => {
                player.current = node
              }}
              playsInline
              controls
              id="player"
              src={preview}
            />
          ) : (
            <audio
              ref={(node) => {
                player.current = node
              }}
              id="player"
              controls
              src={preview}
            />
          )}
          {busy ? (
            <button onClick={cancel}>
              <LoaderCircle className="spin" />
              {w(busy)} {mb > 0 && mb + ' MB · '}
              {w('Cancel')}
            </button>
          ) : (
            <button className="soft" onClick={() => read()}>
              {image ? <ScanText /> : <Volume2 />}
              {w(image ? 'Read screenshot' : 'Transcribe audio')}
            </button>
          )}
          {video && file.type.startsWith('video/') && !busy && (
            <>
              <button className="soft" onClick={() => read(true)}>
                <ScanText />
                {w('Read video frame')}
              </button>
              <small>{w('Pause on text, then read the frame. Verify names and numbers.')}</small>
            </>
          )}
          {chunks.map((c, i) => (
            <button
              className="chunk"
              key={i}
              onClick={() => {
                const m = player.current
                if (!m) return
                m.currentTime = c.timestamp[0]
                void m.play().catch(() => fail(messages.decode))
              }}
            >
              {Math.round(c.timestamp[0])}s · {c.text}
            </button>
          ))}
        </>
      )}
      <small>
        {w(
          image
            ? 'Images stay in your browser. Check names, numbers and negations before proceeding.'
            : 'Use recordings you have permission to process. Only the audio track is transcribed. Never submit a personal medical record.',
        )}
      </small>
      {!image && lang === 'or' && <small>ଓଡ଼ିଆ ପାଇଁ ଲେଖା ବା ଉପଶୀର୍ଷକ ଦିଅନ୍ତୁ। ଅଡିଓ କେବଳ ହିନ୍ଦୀ ଓ ଇଂରାଜୀରେ।</small>}
      {error && (
        <p className="error" role="alert">
          {w(error)}
        </p>
      )}
    </div>
  )
}
