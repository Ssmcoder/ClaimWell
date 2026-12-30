import { useState, useRef, useEffect } from 'react'
import { UploadCloud, RotateCw, ScanText, Volume2, LoaderCircle, Trash2 } from 'lucide-react'
import { words } from './i18n'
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
type Props = { mode: number; lang: Lang; onRead: (s: string) => void; shared?: File }
export function Media({ mode, lang, onRead, shared }: Props) {
  const w = words(lang)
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
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )
  useEffect(
    () => () => {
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
  async function select(f: File) {
    clear()
    if (!f) return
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
      !f.type.startsWith(video ? 'video/' : 'audio/') ||
      !(/ftyp|OggS|RIFF|ID3|\x1aE\xdf\xa3|fLaC/.test(head) || bytes[0] === 255)
    ) {
      fail('Use a supported audio or video file.')
      return
    }
    set(f)
    url(URL.createObjectURL(f))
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
  async function read(frame = false) {
    if (!file) return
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
        const media = document.getElementById('player') as HTMLMediaElement
        if (!Number.isFinite(media.duration) || media.duration > 60)
          throw Error('Only clips up to 60 seconds are supported.')
        const c = new AudioContext({ sampleRate: 16000 })
        let data
        try {
          data = await c.decodeAudioData(await file.arrayBuffer())
        } finally {
          await c.close()
        }
        if (data.duration > 60) throw Error('Only clips up to 60 seconds are supported.')
        const audio = data.getChannelData(0)
        if (!audio.some((x) => Math.abs(x) > 0.007)) throw Error('No audible speech detected.')
        const out = await compute({ audio, lang }, ctrl.signal, download)
        text = out.text
        chunk(out.chunks || [])
      }
      if (ctrl.signal.aborted) return
      if (!text.trim() || text.length > 16000) throw Error('No usable text. Try a smaller passage.')
      onRead(text.trim())
    } catch (e: any) {
      ocr.current?.terminate()
      ocr.current = null
      if (!ctrl.signal.aborted)
        fail(
          e.message?.startsWith('Only') || e.message?.startsWith('No ')
            ? e.message
            : 'Could not read this file locally. Paste the wording instead.',
        )
    } finally {
      if (!ctrl.signal.aborted) setBusy('')
    }
  }
  return (
    <div className="media">
      {!file ? (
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
            {w(
              image
                ? 'PNG, JPEG or WebP · 8 MB maximum · Text only, no medical scans'
                : 'Up to 60 seconds · 20 MB · English or Hindi speech · Browser-supported formats',
            )}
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
              {w(
                image
                  ? 'Drag over a region to hide it or choose a crop.'
                  : 'Listen and verify the transcript.',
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
          ) : video ? (
            <video controls id="player" src={preview} />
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
            <button className="soft" disabled={!image && lang === 'or'} onClick={() => read()}>
              {image ? <ScanText /> : <Volume2 />}
              {w(image ? 'Read screenshot' : 'Transcribe audio')}
            </button>
          )}
          {video && !busy && (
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
            : lang === 'or'
              ? 'Odia audio is unavailable. Paste a transcript.'
              : 'Use recordings you have permission to process. Only the audio track is transcribed. Never submit a personal medical record.',
        )}
      </small>
      {error && (
        <p className="error" role="alert">
          {w(error)}
        </p>
      )}
    </div>
  )
}
