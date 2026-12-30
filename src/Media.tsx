import { useState, useRef, useEffect } from 'react'
import { UploadCloud, RotateCw, ScanText, Volume2, LoaderCircle, Trash2 } from 'lucide-react'
import { Capture } from './Capture'
import { useLanguage, words } from './i18n'
import type { Lang } from './shared'
// Serialize requests so media and claim checks cannot receive each other's results.
let shared: Worker | undefined, idle: number | undefined
let pending = Promise.resolve()
function release() {
  window.clearTimeout(idle)
  shared?.terminate()
  shared = undefined
}
export function compute(data: object, signal: AbortSignal, progress?: (n: number) => void): Promise<any> {
  const next = pending.then(
    () =>
      new Promise((resolve, reject) => {
        if (signal.aborted) {
          reject(Error('Cancelled'))
          return
        }
        window.clearTimeout(idle)
        const worker = (shared ??= new Worker(new URL('./local.worker.ts', import.meta.url), {
          type: 'module',
        }))
        const finish = (e?: Error, value?: unknown) => {
          signal.removeEventListener('abort', cancel)
          clearTimeout(timeout)
          worker.onmessage = null
          worker.onerror = null
          if (e) {
            release()
            reject(e)
          } else {
            idle = window.setTimeout(release, 180000)
            resolve(value)
          }
        }
        const cancel = () => finish(Error('Cancelled'))
        const timeout = setTimeout(() => finish(Error('Local model timed out.')), 480000)
        signal.addEventListener('abort', cancel, { once: true })
        worker.onmessage = (e) => {
          if (typeof e.data.download === 'number') {
            progress?.(e.data.download)
            return
          }
          if (e.data.error) finish(Error(e.data.error))
          else finish(undefined, e.data)
        }
        worker.onerror = () => finish(Error('Worker could not start.'))
        worker.postMessage(data)
      }),
  )
  pending = next.then(
    () => {},
    () => {},
  )
  return next
}
type Props = {
  mode: number
  lang: Lang
  onRead: (s: string) => void
  onBusy: (b: boolean) => void
  shared?: File
}
export function Media({ mode, lang, onRead, shared, onBusy }: Props) {
  const w = words(lang)
  const { tr } = useLanguage()
  const [locked, lock] = useState(false),
    [speech, speak] = useState(lang === 'hi' ? 'hi' : 'en')
  const captured = useRef<File | undefined>(undefined)
  const selection = useRef(0)
  useEffect(() => {
    if (shared && mode === 2) select(shared)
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
    captured.current = undefined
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
  async function select(f: File, auto = false, recording = false) {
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
    } else if (
      !(f.type.startsWith('audio/') || (video && f.type.startsWith('video/'))) ||
      !(/ftyp|OggS|RIFF|ID3|\x1aE\xdf\xa3|fLaC/.test(head) || bytes[0] === 255)
    ) {
      fail('Use a supported audio or video file.')
      return
    }
    if (token !== selection.current) return
    set(f)
    if (recording) captured.current = f
    const address = URL.createObjectURL(f)
    url(address)
    if (auto) void read(false, f, address)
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
  async function read(frame = false, input = file, address = preview) {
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
          const movie = document.getElementById('player') as HTMLVideoElement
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
        if (input !== captured.current) {
          const duration = await new Promise<number>((resolve, reject) => {
            const media = document.createElement('audio')
            const timer = setTimeout(() => finish(), 9000)
            const finish = (seconds?: number) => {
              clearTimeout(timer)
              ctrl.signal.removeEventListener('abort', abort)
              media.onloadedmetadata = null
              media.ondurationchange = null
              media.onerror = null
              media.removeAttribute('src')
              media.load()
              if (!seconds || !Number.isFinite(seconds)) reject(Error())
              else resolve(seconds)
            }
            const abort = () => finish()
            ctrl.signal.addEventListener('abort', abort, { once: true })
            media.preload = 'metadata'
            media.onloadedmetadata = () => {
              if (media.duration !== Infinity) return finish(media.duration)
              // Browser-recorded WebM can omit duration. Seek to the end of
              // the bounded local blob and still enforce the decoded limit.
              media.ondurationchange = () => {
                if (Number.isFinite(media.duration)) finish(media.duration)
              }
              try {
                media.currentTime = 1e8
              } catch {
                finish()
              }
            }
            media.onerror = abort
            media.src = address
          })
          if (duration > 120) throw Error('duration')
        }
        if (ctrl.signal.aborted) return
        const c = new AudioContext({ sampleRate: 16000 })
        let data
        try {
          data = await c.decodeAudioData(await input.arrayBuffer())
        } finally {
          await c.close()
        }
        if (data.duration > 120) throw Error('duration')
        if (ctrl.signal.aborted) return
        const audio = new Float32Array(data.length)
        for (let ch = 0; ch < data.numberOfChannels; ch++) {
          const channel = data.getChannelData(ch)
          for (let i = 0; i < channel.length; i++) audio[i] += channel[i] / data.numberOfChannels
        }
        if (!audio.some((x) => Math.abs(x) > 0.007)) throw Error('No audible speech detected.')
        const out = await compute({ audio, lang: speech }, ctrl.signal, download)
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
          e.message === 'duration'
            ? tr('Choose a clip under two minutes.', 'दो मिनट से छोटी क्लिप चुनें।', 'ଦୁଇ ମିନିଟରୁ ଛୋଟ କ୍ଲିପ ବାଛନ୍ତୁ।')
            : e.message?.startsWith('Only') || e.message?.startsWith('No ')
              ? e.message
              : 'Could not read this file locally. Paste the wording instead.',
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
              receive={(f, recorded) => {
                void select(f, true, recorded)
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
            accept={image ? 'image/png,image/jpeg,image/webp' : video ? 'video/*' : 'audio/*'}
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
            <video playsInline controls id="player" src={preview} />
          ) : (
            <audio id="player" controls src={preview} />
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
                const m = document.getElementById('player') as HTMLMediaElement
                m.currentTime = c.timestamp[0]
                m.play()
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
